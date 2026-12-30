import type { Express } from 'express';
import type { PrismaClient } from '@prisma/client';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import multer from 'multer';
import { requirePermission } from './auth/middleware.js';
import { auditFromRequest, computeChanges } from './audit.js';
import { attachmentWriteLimiter } from './rateLimit.js';

const UPLOAD_ROOT = path.resolve(process.env.RISK_UPLOAD_DIR || path.join(process.cwd(), 'uploads', 'risks'));

function parseJson(value: unknown, fallback: unknown = []) {
  if (typeof value !== 'string') return fallback;
  try { return JSON.parse(value); } catch { return fallback; }
}

export interface RiskAttachmentMeta {
  id: string;
  evidenceId?: string;
  name: string;
  storedName: string;
  size: number;
  mimeType: string;
  uploadedAt: string;
}

function normalizeAttachments(raw: unknown): RiskAttachmentMeta[] {
  if (!Array.isArray(raw)) return [];
  return raw.map((item, i) => {
    if (typeof item === 'string') return { id: `legacy-${i}`, name: item, storedName: '', size: 0, mimeType: '', uploadedAt: '' };
    if (item && typeof item === 'object') {
      const o = item as Record<string, unknown>;
      return {
        id: String(o.id || `risk-att-${i}`),
        evidenceId: String(o.evidenceId || ''),
        name: String(o.name || 'file'),
        storedName: String(o.storedName || ''),
        size: Number(o.size || 0),
        mimeType: String(o.mimeType || o.type || ''),
        uploadedAt: String(o.uploadedAt || ''),
      };
    }
    return { id: `unknown-${i}`, name: 'file', storedName: '', size: 0, mimeType: '', uploadedAt: '' };
  });
}

function serializeRisk(risk: Record<string, any>) {
  const jsonFields: Record<string, unknown[]> = {
    existingControls: [], mitigations: [], frameworkMappings: [],
  };
  for (const key of Object.keys(jsonFields)) {
    jsonFields[key] = Array.isArray(parseJson(risk[key], [])) ? parseJson(risk[key], []) : [];
  }
  const acceptance = parseJson(risk.acceptance, {});
  return {
    ...risk,
    existingControls: jsonFields.existingControls,
    mitigations: jsonFields.mitigations,
    frameworkMappings: jsonFields.frameworkMappings,
    acceptance: acceptance && typeof acceptance === 'object' ? acceptance : {},
    reassessments: Array.isArray(risk.reassessments)
      ? risk.reassessments.map((item: Record<string, any>) => ({
          id: String(item.id || ''),
          reassessmentDate: String(item.reassessmentDate || ''),
          reason: String(item.reason || ''),
          likelihood: Number(item.likelihood) || 1,
          impact: Number(item.impact) || 1,
          controlLevel: Number(item.controlLevel) || 1,
          createdBy: String(item.createdBy || ''),
          createdAt: item.createdAt ? new Date(item.createdAt).toISOString() : '',
        }))
      : [],
    attachments: normalizeAttachments(parseJson(risk.attachments, [])),
    createdDate: String(risk.createdDate || ''),
    createdAt: new Date(risk.createdAt).toISOString(),
    updatedAt: new Date(risk.updatedAt).toISOString(),
  };
}

function riskUploadDir(id: string) { return path.join(UPLOAD_ROOT, id); }

const upload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => {
      cb(null, UPLOAD_ROOT);
    },
    filename: (_req, file, cb) => {
      const ext = path.extname(file.originalname).slice(0, 32);
      cb(null, `${crypto.randomUUID()}${ext}`);
    },
  }),
  limits: { fileSize: 25 * 1024 * 1024, files: 10 },
  fileFilter: (_req, file, cb) => {
    const allowed = ['.pdf', '.doc', '.docx', '.xls', '.xlsx', '.csv', '.txt', '.png', '.jpg', '.jpeg', '.msg'];
    cb(null, allowed.includes(path.extname(file.originalname).toLowerCase()));
  },
});

export function registerRiskRoutes(app: Express, prisma: PrismaClient) {
  app.get('/api/risks', async (req, res) => {
    try {
      const rows = await prisma.riskItem.findMany({
        include: { reassessments: { orderBy: { reassessmentDate: 'desc' } } },
        orderBy: { updatedAt: 'desc' },
      });
      const visible = rows.filter((row) => {
        if (row.confidential && !canViewConfidential(req)) return false;
        if (!row.company) return true;
        const companies = req.user?.companies || {};
        return Boolean(companies[row.company]);
      });
      res.json(visible.map((row) => serializeRisk(row as unknown as Record<string, any>)));
    } catch (error) {
      console.error(error);
      res.status(500).json({ error: 'Failed to load risks' });
    }
  });

  app.get('/api/risks/:id', async (req, res) => {
    try {
      const riskId = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
      const existing = await prisma.riskItem.findUnique({
        where: { id: riskId },
        include: { reassessments: { orderBy: { reassessmentDate: 'desc' } } },
      });
      if (!existing) return res.status(404).json({ error: 'Risk not found' });
      if (existing.company && !req.user?.companies[existing.company]) return res.status(403).json({ error: 'Access denied' });
      if (existing.confidential && !canViewConfidential(req)) return res.status(403).json({ error: 'Access denied' });
      res.json(serializeRisk(existing as unknown as Record<string, any>));
    } catch (error) {
      console.error(error);
      res.status(500).json({ error: 'Failed to load risk' });
    }
  });

  app.post('/api/risks', requirePermission('risks:write'), async (req, res) => {
    try {
      const body = req.body || {};
      const company = String(body.company || '').trim();
      if (company && !req.user?.companies[company]) return res.status(403).json({ error: 'Access denied' });
      if (Boolean(body.confidential) && !canViewConfidential(req)) {
        return res.status(403).json({ error: 'Only admin, auditor or approver roles can create confidential risks' });
      }
      const validationError = validateComplianceRisk(body);
      if (validationError) return res.status(400).json({ error: validationError });
      if (body.registerType === 'compliance') {
        const code = String(body.riskCode || '').trim();
        if (!/^КР-\d{2}-\d{2}\/\d{4}-\d+$/.test(code)) return res.status(400).json({ error: 'Invalid compliance risk code' });
        const duplicate = await prisma.riskItem.findFirst({ where: { riskCode: code } });
        if (duplicate) return res.status(409).json({ error: 'Compliance risk code already exists' });
      }
      let criterionId = Number(body.criterionId);
      if (!criterionId) {
        let criterion = await prisma.riskCriterion.findFirst({ orderBy: { id: 'asc' } });
        if (!criterion) {
          criterion = await prisma.riskCriterion.create({ data: { category: 'General', categoryKey: 'general', subcategory: 'General', subcategoryKey: 'general', criterion: 'General risk', criterionKey: 'general', source: 'GRC' } });
        }
        criterionId = criterion.id;
      }
      const created = await prisma.riskItem.create({
        data: {
          criterionId: criterionId,
          riskCode: String(body.riskCode || ''),
          registerType: body.registerType === 'compliance' ? 'compliance' : 'general',
          title: String(body.title || ''), company: String(body.company || ''), assets: String(body.assets || ''),
          category: String(body.category || ''), domain: String(body.domain || ''), businessUnit: String(body.businessUnit || ''),
          riskOwner: String(body.riskOwner || body.owner || ''), technicalOwner: String(body.technicalOwner || ''),
          status: String(body.status || 'identified'), createdDate: String(body.createdDate || ''), lastAssessment: String(body.lastAssessment || ''),
          businessImpact: String(body.businessImpact || ''), threat: String(body.threat || ''), vulnerability: String(body.vulnerability || ''),
          descriptionTemplate: String(body.descriptionTemplate || 'short'), description: String(body.description || ''),
          inherentLikelihood: Number(body.inherentLikelihood) || 1, inherentImpact: Number(body.inherentImpact) || 1,
          residualLikelihood: Number(body.residualLikelihood) || 1, residualImpact: Number(body.residualImpact) || 1,
          existingControls: JSON.stringify(Array.isArray(body.existingControls) ? body.existingControls : []),
          mitigationsEnabled: Boolean(body.mitigationsEnabled), mitigations: JSON.stringify(Array.isArray(body.mitigations) ? body.mitigations : []),
          frameworkMappings: JSON.stringify(Array.isArray(body.frameworkMappings) ? body.frameworkMappings : []),
          acceptance: JSON.stringify(body.acceptance && typeof body.acceptance === 'object' ? body.acceptance : {}),
          notes: String(body.notes || ''), discoveryDate: String(body.discoveryDate || ''), occurrenceDate: String(body.occurrenceDate || ''),
          complianceSubcategory: String(body.complianceSubcategory || ''), process: String(body.process || ''),
          managementMethod: String(body.managementMethod || ''), managementReason: String(body.managementReason || ''),
          operationalRiskRegistered: Boolean(body.operationalRiskRegistered), nbuFlag: Boolean(body.nbuFlag),
          resolutionDate: String(body.resolutionDate || ''), lossType: String(body.lossType || ''), controlLevel: Number(body.controlLevel) || 1,
          reassessmentReason: String(body.reassessmentReason || ''), reassessmentDate: String(body.reassessmentDate || ''),
          reassessmentLikelihood: Number(body.reassessmentLikelihood) || 1, reassessmentImpact: Number(body.reassessmentImpact) || 1,
          reassessmentControlLevel: Number(body.reassessmentControlLevel) || 1,
          confidential: Boolean(body.confidential), monitoring: String(body.monitoring || ''), attachments: JSON.stringify([]),
          owner: String(body.owner || body.riskOwner || ''), treatmentPlan: String(body.treatmentPlan || ''),
        },
      });
      await auditFromRequest(prisma, req, { category: 'data', action: 'create', entityType: 'risk', entityId: created.id, entityLabel: created.riskCode || created.title, summary: `Created risk ${created.riskCode || created.title}` });
      if (body.registerType === 'compliance' && String(body.reassessmentDate || '').trim()) {
        await prisma.riskReassessment.create({
          data: {
            riskId: created.id,
            reassessmentDate: String(body.reassessmentDate),
            reason: String(body.reassessmentReason || ''),
            likelihood: Number(body.reassessmentLikelihood) || 1,
            impact: Number(body.reassessmentImpact) || 1,
            controlLevel: Number(body.reassessmentControlLevel) || 1,
            createdBy: String(req.user?.email || req.user?.name || ''),
          },
        });
      }
      const withHistory = await prisma.riskItem.findUnique({
        where: { id: created.id },
        include: { reassessments: { orderBy: { reassessmentDate: 'desc' } } },
      });
      res.status(201).json(serializeRisk((withHistory || created) as unknown as Record<string, any>));
    } catch (error) { console.error(error); res.status(500).json({ error: 'Failed to create risk' }); }
  });

  app.patch('/api/risks/:id', requirePermission('risks:write'), async (req, res) => {
    try {
      const riskId = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
      const existing = await prisma.riskItem.findUnique({
        where: { id: riskId },
        include: { reassessments: { orderBy: { reassessmentDate: 'desc' } } },
      });
      if (!existing) return res.status(404).json({ error: 'Risk not found' });
      if (existing.company && !req.user?.companies[existing.company]) return res.status(403).json({ error: 'Access denied' });
      const body = req.body || {};
      if (existing.confidential && !canViewConfidential(req)) return res.status(403).json({ error: 'Confidential risk access denied' });
      if (Boolean(body.confidential) && !canViewConfidential(req)) return res.status(403).json({ error: 'Confidential risk access denied' });
      if (body.riskCode !== undefined && String(existing.registerType) === 'compliance') {
        const duplicate = await prisma.riskItem.findFirst({ where: { riskCode: String(body.riskCode).trim(), NOT: { id: existing.id } } });
        if (duplicate) return res.status(409).json({ error: 'Compliance risk code already exists' });
      }
      const validationError = validateComplianceRisk(body, existing as unknown as Record<string, any>);
      if (validationError) return res.status(400).json({ error: validationError });
      const data: Record<string, unknown> = {};
      const stringFields = ['riskCode','registerType','title','assets','category','domain','company','businessUnit','riskOwner','technicalOwner','status','createdDate','lastAssessment','businessImpact','threat','vulnerability','descriptionTemplate','description','notes','discoveryDate','occurrenceDate','complianceSubcategory','process','managementMethod','managementReason','resolutionDate','lossType','reassessmentReason','reassessmentDate','monitoring','owner','treatmentPlan'] as const;
      for (const key of stringFields) if (body[key] !== undefined) data[key] = String(body[key] ?? '');
      for (const key of ['inherentLikelihood','inherentImpact','residualLikelihood','residualImpact','controlLevel','reassessmentLikelihood','reassessmentImpact','reassessmentControlLevel'] as const) if (body[key] !== undefined) data[key] = Number(body[key]) || 1;
      for (const key of ['mitigationsEnabled','operationalRiskRegistered','nbuFlag','confidential'] as const) if (body[key] !== undefined) data[key] = Boolean(body[key]);
      for (const key of ['existingControls','mitigations','frameworkMappings'] as const) if (body[key] !== undefined) data[key] = JSON.stringify(Array.isArray(body[key]) ? body[key] : []);
      if (body.acceptance !== undefined) data.acceptance = JSON.stringify(body.acceptance && typeof body.acceptance === 'object' ? body.acceptance : {});
      const updated = await prisma.riskItem.update({ where: { id: existing.id }, data: data as any });
      const reassessmentDate = String(body.reassessmentDate ?? existing.reassessmentDate ?? '').trim();
      if (String(existing.registerType) === 'compliance' && reassessmentDate) {
        const reassessmentReason = String(body.reassessmentReason ?? existing.reassessmentReason ?? '').trim();
        const likelihood = Number(body.reassessmentLikelihood ?? existing.reassessmentLikelihood) || 1;
        const impact = Number(body.reassessmentImpact ?? existing.reassessmentImpact) || 1;
        const controlLevel = Number(body.reassessmentControlLevel ?? existing.reassessmentControlLevel) || 1;
        const existingHistory = Array.isArray(existing.reassessments) ? existing.reassessments : [];
        const alreadyRecorded = existingHistory.some((item: any) =>
          item.reassessmentDate === reassessmentDate && item.reason === reassessmentReason &&
          item.likelihood === likelihood && item.impact === impact && item.controlLevel === controlLevel
        );
        if (!alreadyRecorded) {
          await prisma.riskReassessment.create({
            data: {
              riskId: existing.id,
              reassessmentDate,
              reason: reassessmentReason,
              likelihood,
              impact,
              controlLevel,
              createdBy: String(req.user?.email || req.user?.name || ''),
            },
          });
        }
      }
      await auditFromRequest(prisma, req, { category: 'data', action: 'update', entityType: 'risk', entityId: updated.id, entityLabel: updated.riskCode || updated.title, summary: `Updated risk ${updated.riskCode || updated.title}`, changes: computeChanges(serializeRisk(existing as unknown as Record<string, any>), serializeRisk(updated as unknown as Record<string, any>)) });
      const withHistory = await prisma.riskItem.findUnique({
        where: { id: updated.id },
        include: { reassessments: { orderBy: { reassessmentDate: 'desc' } } },
      });
      res.json(serializeRisk((withHistory || updated) as unknown as Record<string, any>));
    } catch (error) { console.error(error); res.status(500).json({ error: 'Failed to update risk' }); }
  });

  app.delete('/api/risks/:id', requirePermission('risks:write'), attachmentWriteLimiter, async (req, res) => {
    try {
      const riskId = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
      const existing = await prisma.riskItem.findUnique({ where: { id: riskId } });
      if (!existing) return res.status(404).json({ error: 'Risk not found' });
      if (existing.company && !req.user?.companies[existing.company]) return res.status(403).json({ error: 'Access denied' });
      if (existing.confidential && !canViewConfidential(req)) return res.status(403).json({ error: 'Confidential risk access denied' });
      await prisma.riskItem.delete({ where: { id: existing.id } });
      await auditFromRequest(prisma, req, { category: 'data', action: 'delete', entityType: 'risk', entityId: existing.id, entityLabel: existing.riskCode || existing.title, summary: `Deleted risk ${existing.riskCode || existing.title}` });
      res.status(204).end();
    } catch (error) { console.error(error); res.status(500).json({ error: 'Failed to delete risk' }); }
  });

  app.post('/api/risks/:id/attachments', requirePermission('risks:write'), attachmentWriteLimiter, upload.array('files', 10), async (req, res) => {
    try {
      const riskId = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
      const existing = await prisma.riskItem.findUnique({ where: { id: riskId } });
      if (!existing) return res.status(404).json({ error: 'Risk not found' });
      if (existing.company && !req.user?.companies[existing.company]) return res.status(403).json({ error: 'Access denied' });
      if (existing.confidential && !['admin', 'auditor', 'approver'].includes(req.user?.role || '')) return res.status(403).json({ error: 'Confidential risk access denied' });
      const dir = riskUploadDir(existing.id); fs.mkdirSync(dir, { recursive: true });
      const current = normalizeAttachments(parseJson(existing.attachments, []));
      const added: RiskAttachmentMeta[] = [];
      for (const file of (req.files as Express.Multer.File[]) || []) {
        const finalName = `${crypto.randomUUID()}${path.extname(file.originalname).slice(0, 32)}`;
        const finalPath = path.join(dir, finalName);
        fs.renameSync(file.path, finalPath);
        const attachmentId = crypto.randomUUID();
        const evidence = await prisma.evidence.create({
          data: {
            company: String(existing.company || ''), title: file.originalname, type: 'file', source: 'risk', sourceId: existing.id,
            value: file.originalname, riskCode: existing.riskCode, evidenceDate: existing.discoveryDate || existing.createdDate,
            attachments: JSON.stringify([{ id: attachmentId, name: file.originalname, storedName: finalName, size: file.size, type: file.mimetype, uploadedAt: new Date().toISOString() }]),
          },
        });
        await prisma.evidenceBinding.create({ data: { evidenceId: evidence.id, targetType: 'risk', targetId: existing.id, scope: 'compliance_incident', attachedBy: req.user?.email || '' } });
        added.push({ id: attachmentId, evidenceId: evidence.id, name: file.originalname, storedName: finalName, size: file.size, mimeType: file.mimetype, uploadedAt: new Date().toISOString() });
      }
      const updated = await prisma.riskItem.update({ where: { id: existing.id }, data: { attachments: JSON.stringify([...current, ...added]) } });
      await auditFromRequest(prisma, req, { category: 'data', action: 'attach', entityType: 'risk-attachment', entityId: existing.id, entityLabel: existing.riskCode || existing.title, summary: `Uploaded ${added.length} attachment(s) to risk ${existing.riskCode || existing.title}` });
      res.json(serializeRisk(updated as unknown as Record<string, any>));
    } catch (error) { console.error(error); res.status(500).json({ error: 'Failed to upload risk attachments' }); }
  });

  app.get('/api/risks/:id/attachments/:attachmentId', async (req, res) => {
    try {
      const riskId = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
      const attachmentId = Array.isArray(req.params.attachmentId) ? req.params.attachmentId[0] : req.params.attachmentId;
      const existing = await prisma.riskItem.findUnique({ where: { id: riskId } });
      if (!existing) return res.status(404).json({ error: 'Risk not found' });
      if (existing.company && !req.user?.companies[existing.company]) return res.status(403).json({ error: 'Access denied' });
      if (existing.confidential && !['admin', 'auditor', 'approver'].includes(req.user?.role || '')) return res.status(403).json({ error: 'Confidential risk access denied' });
      const attachment = normalizeAttachments(parseJson(existing.attachments, [])).find((item) => item.id === attachmentId);
      if (!attachment?.storedName) return res.status(404).json({ error: 'Attachment not found' });
      const filePath = path.join(riskUploadDir(existing.id), attachment.storedName);
      if (!fs.existsSync(filePath)) return res.status(404).json({ error: 'Attachment file not found' });
      res.setHeader('Content-Disposition', `inline; filename="${encodeURIComponent(attachment.name)}"`);
      res.sendFile(filePath);
    } catch (error) { console.error(error); res.status(500).json({ error: 'Failed to download attachment' }); }
  });

  app.delete('/api/risks/:id/attachments/:attachmentId', requirePermission('risks:write'), attachmentWriteLimiter, async (req, res) => {
    try {
      const riskId = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
      const existing = await prisma.riskItem.findUnique({ where: { id: riskId } });
      if (!existing) return res.status(404).json({ error: 'Risk not found' });
      if (existing.company && !req.user?.companies[existing.company]) return res.status(403).json({ error: 'Access denied' });
      if (existing.confidential && !['admin', 'auditor', 'approver'].includes(req.user?.role || '')) return res.status(403).json({ error: 'Confidential risk access denied' });
      const attachmentId = Array.isArray(req.params.attachmentId) ? req.params.attachmentId[0] : req.params.attachmentId;
      const current = normalizeAttachments(parseJson(existing.attachments, []));
      const attachment = current.find((item) => item.id === attachmentId);
      if (!attachment) return res.status(404).json({ error: 'Attachment not found' });
      const filePath = path.join(riskUploadDir(existing.id), attachment.storedName);
      if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
      if (attachment.evidenceId) {
        await prisma.evidenceBinding.deleteMany({ where: { evidenceId: attachment.evidenceId, targetType: 'risk', targetId: existing.id } });
        const remainingBindings = await prisma.evidenceBinding.count({ where: { evidenceId: attachment.evidenceId } });
        if (remainingBindings === 0) await prisma.evidence.deleteMany({ where: { id: attachment.evidenceId } });
      }
      const next = current.filter((item) => item.id !== attachment.id);
      await prisma.riskItem.update({ where: { id: existing.id }, data: { attachments: JSON.stringify(next) } });
      await auditFromRequest(prisma, req, { category: 'data', action: 'detach', entityType: 'risk-attachment', entityId: existing.id, entityLabel: existing.riskCode || existing.title, summary: `Deleted attachment ${attachment.name} from risk ${existing.riskCode || existing.title}` });
      res.status(204).end();
    } catch (error) { console.error(error); res.status(500).json({ error: 'Failed to delete attachment' }); }
  });

  function canViewConfidential(req: any) {
    return ['admin', 'auditor', 'approver'].includes(req.user?.role);
  }

  function validateComplianceRisk(body: Record<string, any>, existing?: Record<string, any>) {
    if ((body.registerType || existing?.registerType) !== 'compliance') return null;
    const today = new Date().toISOString().slice(0, 10);
    const createdDate = String(body.createdDate ?? existing?.createdDate ?? '');
    const discoveryDate = String(body.discoveryDate ?? existing?.discoveryDate ?? '');
    const occurrenceDate = String(body.occurrenceDate ?? existing?.occurrenceDate ?? '');
    const resolutionDate = String(body.resolutionDate ?? existing?.resolutionDate ?? '');
    const reassessmentDate = String(body.reassessmentDate ?? existing?.reassessmentDate ?? '');
    const status = String(body.status ?? existing?.status ?? 'open');
    if (createdDate && createdDate > today) return 'Registration date cannot be in the future';
    if (discoveryDate && createdDate && discoveryDate > createdDate) return 'Discovery date cannot be after registration date';
    if (occurrenceDate && discoveryDate && occurrenceDate > discoveryDate) return 'Occurrence date cannot be after discovery date';
    if (status === 'closed' && (!resolutionDate || resolutionDate > today)) return 'A valid resolution date is required for closed risks';
    if (reassessmentDate && createdDate && (reassessmentDate < createdDate || reassessmentDate > today)) return 'Invalid reassessment date';
    for (const key of ['inherentLikelihood','inherentImpact','reassessmentLikelihood','reassessmentImpact','controlLevel','reassessmentControlLevel']) {
      if (body[key] !== undefined) {
        const value = Number(body[key]);
        if (!Number.isInteger(value) || value < 1 || value > 4) return `${key} must be in range 1–4`;
      }
    }
    if (reassessmentDate) {
      if (createdDate && reassessmentDate < createdDate) return 'Invalid reassessment date';
      if (reassessmentDate > today) return 'Reassessment date cannot be in the future';
      const deadline = reassessmentDeadlineFor(reassessmentDate);
      if (deadline && reassessmentDate > deadline) return `Reassessment date must be no later than ${deadline}`;
      if (!String(body.reassessmentReason ?? existing?.reassessmentReason ?? '').trim()) return 'Reassessment reason is required';
    }

    if (Array.isArray(body.mitigations)) {
      for (const mitigation of body.mitigations) {
        if (!mitigation || typeof mitigation !== 'object') return 'Invalid mitigation action';
        const dueDate = String(mitigation.dueDate || '').trim();
        const title = String(mitigation.title || '').trim();
        if (dueDate && dueDate < today) return 'Mitigation due date cannot be in the past';
        if (dueDate && title && dueDate > '') {
          const owners = Array.isArray(mitigation.owners) ? mitigation.owners : [];
          if (!String(mitigation.owner || '').trim() && owners.length === 0) return 'Mitigation owner is required';
        }
      }
    }
    const managementMethod = String(body.managementMethod ?? existing?.managementMethod ?? '').trim();
    if (managementMethod === 'Прийняття') {
      const acceptanceRaw = body.acceptance ?? existing?.acceptance ?? {};
      const acceptance = typeof acceptanceRaw === 'string' ? parseJson(acceptanceRaw, {}) : acceptanceRaw;
      const reason = String(body.managementReason ?? existing?.managementReason ?? '').trim();
      const acceptedBy = String((acceptance as any)?.acceptedBy || '').trim();
      const expiration = String((acceptance as any)?.expiration || '').trim();
      if (!reason) return 'Compliance risk acceptance reason is required';
      if (!acceptedBy) return 'Compliance risk acceptance approver is required';
      if (!expiration) return 'Compliance risk acceptance expiration is required';
      if (expiration < today) return 'Compliance risk acceptance expiration cannot be in the past';
    }
    return null;
  }

  function isWorkingDay(date: Date) {
    const day = date.getDay();
    return day !== 0 && day !== 6;
  }

  function advanceWorkingDays(start: Date, count: number) {
    const result = new Date(start);
    let added = 0;
    while (added < count) {
      result.setDate(result.getDate() + 1);
      if (isWorkingDay(result)) added += 1;
    }
    return result.toISOString().slice(0, 10);
  }

  function reassessmentDeadlineFor(dateValue: string) {
    const date = new Date(`${dateValue}T00:00:00Z`);
    if (Number.isNaN(date.getTime())) return '';
    const quarter = Math.floor(date.getUTCMonth() / 3);
    const quarterEnd = new Date(Date.UTC(date.getUTCFullYear(), (quarter + 1) * 3, 0));
    return advanceWorkingDays(quarterEnd, 15);
  }
}
