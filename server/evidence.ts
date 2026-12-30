import type { Express } from 'express';
import type { PrismaClient } from '@prisma/client';
import crypto from 'crypto';
import { requirePermission } from './auth/middleware.js';
import { auditFromRequest } from './audit.js';

export type EvidenceSource = 'document' | 'project' | 'control' | 'system' | 'asset' | 'task' | 'risk';

export interface EvidenceSearchContext {
  company?: string;
  controlCode?: string;
  controlTitle?: string;
  framework?: string;
  requirements?: string[];
  systemIds?: string[];
  assetIds?: string[];
  riskCode?: string;
  riskTitle?: string;
  riskDescription?: string;
  riskCategory?: string;
  registrationDate?: string;
  discoveryDate?: string;
  occurrenceDate?: string;
  resolutionDate?: string;
  reassessmentDate?: string;
  projectDate?: string;
  projectTargetDate?: string;
  controlLastReviewed?: string;
  evidenceFrom?: string;
  evidenceTo?: string;
}

export interface EvidenceSuggestion {
  id: string;
  source: EvidenceSource;
  title: string;
  value: string;
  url?: string;
  framework?: string;
  controlCode?: string;
  riskCode?: string;
  score: number;
  reasons: string[];
  evidenceDate?: string;
  expiresAt?: string;
}

function normalize(value: string) {
  return value.toLowerCase().replace(/[_\-.\/]/g, ' ').replace(/[^\p{L}\p{N}\s]/gu, ' ').replace(/\s+/g, ' ').trim();
}

function parseJsonArray(value: unknown): unknown[] {
  if (typeof value !== 'string') return [];
  try { const parsed = JSON.parse(value); return Array.isArray(parsed) ? parsed : []; } catch { return []; }
}

function dateInRange(date: string, from?: string, to?: string) {
  if (!date) return false;
  if (from && date < from) return false;
  if (to && date > to) return false;
  return true;
}

export function registerEvidenceRoutes(app: Express, prisma: PrismaClient) {
  app.post('/api/evidence/search', async (req, res) => {
    try {
      const context = (req.body || {}) as EvidenceSearchContext;
      const company = String(context.company || '');
      const allowedCompanies = req.user?.companies || {};
      if (company && !allowedCompanies[company]) return res.status(403).json({ error: 'Access denied' });

      const evidenceRows = await prisma.evidence.findMany({
        where: company ? { company } : undefined,
        include: { bindings: true },
        orderBy: { updatedAt: 'desc' },
      });

      const suggestions: EvidenceSuggestion[] = evidenceRows.map((row) => {
        let score = 0;
        const reasons: string[] = [];
        const haystack = normalize([row.title, row.value, row.url, row.framework, row.controlCode, row.riskCode].join(' '));

        if (context.controlCode && normalize(row.controlCode).includes(normalize(context.controlCode))) { score += 40; reasons.push('match: control code'); }
        if (context.controlTitle && haystack.includes(normalize(context.controlTitle))) { score += 30; reasons.push('match: control title'); }
        if (context.framework && normalize(row.framework) === normalize(context.framework)) { score += 20; reasons.push('match: framework'); }
        for (const requirement of context.requirements || []) {
          if (normalize(requirement) && haystack.includes(normalize(requirement))) { score += 15; reasons.push('match: framework requirement'); break; }
        }
        if (context.riskCode && normalize(row.riskCode).includes(normalize(context.riskCode))) { score += 25; reasons.push('match: risk code'); }
        if (context.riskTitle && haystack.includes(normalize(context.riskTitle))) { score += 15; reasons.push('match: risk title'); }
        if (context.riskCategory && haystack.includes(normalize(context.riskCategory))) { score += 10; reasons.push('match: risk category'); }

        if (row.evidenceDate && dateInRange(row.evidenceDate, context.evidenceFrom, context.evidenceTo)) { score += 15; reasons.push('evidence is in requested period'); }
        if (context.occurrenceDate && row.evidenceDate) {
          const end = context.discoveryDate || context.registrationDate || context.evidenceTo;
          if (row.evidenceDate >= context.occurrenceDate && (!end || row.evidenceDate <= end)) { score += 25; reasons.push('evidence overlaps incident period'); }
        }
        if (row.expiresAt && row.expiresAt < new Date().toISOString().slice(0, 10)) { score -= 20; reasons.push('expired evidence'); }

        if (context.controlLastReviewed && row.evidenceDate && row.evidenceDate < context.controlLastReviewed) { score -= 10; reasons.push('evidence predates last review'); }

        return {
          id: row.id,
          source: row.source as EvidenceSource,
          title: row.title,
          value: row.value,
          url: row.url || undefined,
          framework: row.framework || undefined,
          controlCode: row.controlCode || undefined,
          riskCode: row.riskCode || undefined,
          score: Math.max(0, Math.min(100, score)),
          reasons,
          evidenceDate: row.evidenceDate || undefined,
          expiresAt: row.expiresAt || undefined,
        };
      });

      const documents = await prisma.gRCDocument.findMany({
        where: company ? { company } : undefined,
        orderBy: { updatedAt: 'desc' },
      });
      for (const document of documents) {
        const files = parseJsonArray(document.files);
        for (let fileIndex = 0; fileIndex < files.length; fileIndex += 1) {
          const rawFile = files[fileIndex];
          if (!rawFile || typeof rawFile !== 'object') continue;
          const file = rawFile as Record<string, unknown>;
          const evidenceId = String(file.evidenceId || `document:${document.id}:${fileIndex}`);
          const title = String(file.name || document.title);
          let score = 0;
          const reasons: string[] = [];
          const haystack = normalize([title, document.title, document.framework].join(' '));
          if (context.framework && normalize(document.framework) === normalize(context.framework)) { score += 20; reasons.push('match: framework'); }
          if (context.controlCode && haystack.includes(normalize(context.controlCode))) { score += 40; reasons.push('match: control code'); }
          if (context.controlTitle && haystack.includes(normalize(context.controlTitle))) { score += 30; reasons.push('match: control title'); }
          if (context.riskCode && haystack.includes(normalize(context.riskCode))) { score += 25; reasons.push('match: risk code'); }
          if (context.riskTitle && haystack.includes(normalize(context.riskTitle))) { score += 15; reasons.push('match: risk title'); }
          if (document.evidenceDate && dateInRange(document.evidenceDate, context.evidenceFrom, context.evidenceTo)) { score += 15; reasons.push('evidence is in requested period'); }
          if (document.expiresAt && document.expiresAt < new Date().toISOString().slice(0, 10)) { score -= 20; reasons.push('expired evidence'); }
          if (score > 0) suggestions.push({
            id: evidenceId,
            source: 'document', title,
            value: String(file.name || document.title),
            framework: document.framework || undefined,
            controlCode: context.controlCode,
            riskCode: context.riskCode,
            score: Math.max(0, Math.min(100, score)), reasons,
            evidenceDate: document.evidenceDate || undefined,
            expiresAt: document.expiresAt || undefined,
          });
        }
      }

      const unique = new Map<string, EvidenceSuggestion>();
      for (const suggestion of suggestions) {
        const existing = unique.get(suggestion.id);
        if (!existing || suggestion.score > existing.score) unique.set(suggestion.id, suggestion);
      }

      res.json([...unique.values()].filter((item) => item.score > 0).sort((a, b) => b.score - a.score).slice(0, 50));
    } catch (error) { console.error(error); res.status(500).json({ error: 'Failed to search evidence' }); }
  });

  app.post('/api/evidence/bind', requirePermission('evidence:write'), async (req, res) => {
    try {
      const body = req.body || {};
      const evidenceId = String(body.evidenceId || '');
      const targetType = String(body.targetType || '');
      const targetId = String(body.targetId || '');
      if (!evidenceId || !targetType || !targetId) return res.status(400).json({ error: 'evidenceId, targetType and targetId are required' });
      let evidence = await prisma.evidence.findUnique({ where: { id: evidenceId } });
      if (!evidence && targetType === 'risk') {
        const documents = await prisma.gRCDocument.findMany({ orderBy: { updatedAt: 'desc' } });
        for (const document of documents) {
          const files = parseJsonArray(document.files);
          const file = evidenceId.startsWith(`document:${document.id}:`)
            ? files[Number(evidenceId.slice(`document:${document.id}:`.length))] as Record<string, unknown> | undefined
            : files.find((raw) => {
                if (!raw || typeof raw !== 'object') return false;
                return String((raw as Record<string, unknown>).evidenceId || '') === evidenceId;
              }) as Record<string, unknown> | undefined;
          if (!file) continue;
          evidence = await prisma.evidence.findFirst({
            where: { source: 'document', sourceId: document.id, value: String(file.name || document.title) },
          });
          if (!evidence) evidence = await prisma.evidence.create({
            data: {
              company: document.company,
              title: String(file.name || document.title),
              type: 'file',
              source: 'document',
              sourceId: document.id,
              value: String(file.name || document.title),
              framework: document.framework,
              riskCode: String(body.riskCode || ''),
              evidenceDate: document.evidenceDate,
              expiresAt: document.expiresAt,
              attachments: JSON.stringify([file]),
            },
          });
          break;
        }
      }
      if (!evidence) return res.status(404).json({ error: 'Evidence not found' });
      if (targetType === 'risk') {
        const risk = await prisma.riskItem.findUnique({ where: { id: targetId } });
        if (!risk) return res.status(404).json({ error: 'Risk not found' });
        if (risk.company && req.user?.companies[risk.company] === undefined) return res.status(403).json({ error: 'Access denied' });
        if (risk.confidential && !['admin', 'auditor', 'approver'].includes(req.user?.role || '')) return res.status(403).json({ error: 'Confidential risk access denied' });
      }

      const binding = await prisma.evidenceBinding.upsert({
        where: { evidenceId_targetType_targetId_scope: { evidenceId: evidence.id, targetType, targetId, scope: String(body.scope || '') } },
        update: { attachedBy: req.user?.email || '', note: String(body.note || '') },
        create: { evidenceId: evidence.id, targetType, targetId, scope: String(body.scope || ''), attachedBy: req.user?.email || '', note: String(body.note || '') },
      });

      await auditFromRequest(prisma, req, { category: 'data', action: 'attach', entityType: 'evidence-binding', entityId: binding.id, entityLabel: evidence.title, summary: `Bound evidence ${evidence.title} to ${targetType} ${targetId}` });
      res.status(201).json(binding);
    } catch (error) { console.error(error); res.status(500).json({ error: 'Failed to bind evidence' }); }
  });
}
