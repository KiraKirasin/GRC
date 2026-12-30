import type { Express } from 'express';
import type { PrismaClient } from '@prisma/client';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import multer from 'multer';
import { requirePermission } from './auth/middleware.js';
import { auditFromRequest } from './audit.js';
import { attachmentWriteLimiter } from './rateLimit.js';

const UPLOAD_ROOT = path.resolve(process.env.DOCUMENT_UPLOAD_DIR || path.join(process.cwd(), 'uploads', 'documents'));

function parseJsonArray(value: unknown): unknown[] {
  if (typeof value !== 'string') return [];
  try { const parsed = JSON.parse(value); return Array.isArray(parsed) ? parsed : []; } catch { return []; }
}

export interface DocumentFileMeta {
  id: string;
  evidenceId: string;
  name: string;
  storedName: string;
  size: number;
  type: string;
  uploadedAt: string;
}

function normalizeFiles(raw: unknown): DocumentFileMeta[] {
  return parseJsonArray(raw).map((item, i) => {
    if (typeof item === 'string') return { id: `legacy-${i}`, evidenceId: `legacy-${i}`, name: item, storedName: '', size: 0, type: '', uploadedAt: '' };
    if (!item || typeof item !== 'object') return { id: `unknown-${i}`, evidenceId: `unknown-${i}`, name: 'file', storedName: '', size: 0, type: '', uploadedAt: '' };
    const o = item as Record<string, unknown>;
    const id = String(o.id || `doc-att-${i}`);
    return { id, evidenceId: String(o.evidenceId || id), name: String(o.name || 'file'), storedName: String(o.storedName || ''), size: Number(o.size || 0), type: String(o.type || o.mimeType || ''), uploadedAt: String(o.uploadedAt || '') };
  });
}

function serializeDocument(row: Record<string, any>) {
  return {
    ...row,
    files: normalizeFiles(row.files),
    links: parseJsonArray(row.links).filter((item): item is string => typeof item === 'string'),
    uploadedAt: new Date(row.uploadedAt).toISOString(),
    updatedAt: new Date(row.updatedAt).toISOString(),
  };
}

function documentDir(id: string) { return path.join(UPLOAD_ROOT, id); }

const upload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, UPLOAD_ROOT),
    filename: (_req, file, cb) => cb(null, `${crypto.randomUUID()}${path.extname(file.originalname).slice(0, 32)}`),
  }),
  limits: { fileSize: 25 * 1024 * 1024, files: 10 },
  fileFilter: (_req, file, cb) => {
    const allowed = ['.pdf', '.doc', '.docx', '.xls', '.xlsx', '.csv', '.txt', '.png', '.jpg', '.jpeg', '.msg'];
    cb(null, allowed.includes(path.extname(file.originalname).toLowerCase()));
  },
});

export function registerDocumentRoutes(app: Express, prisma: PrismaClient) {
  app.get('/api/documents', async (req, res) => {
    try {
      const rows = await prisma.gRCDocument.findMany({ orderBy: { uploadedAt: 'desc' } });
      const visible = rows.filter((row) => !row.company || Boolean(req.user?.companies[row.company]));
      res.json(visible.map((row) => serializeDocument(row as unknown as Record<string, any>)));
    } catch (error) { console.error(error); res.status(500).json({ error: 'Failed to load documents' }); }
  });

  app.post('/api/documents', requirePermission('documents:write'), async (req, res) => {
    try {
      const body = req.body || {};
      const created = await prisma.gRCDocument.create({ data: {
        company: String(body.company || 'NovaPay LLC'), title: String(body.title || '').trim() || 'Untitled document',
        type: String(body.type || 'other'), framework: String(body.framework || ''), status: body.status === 'archived' ? 'archived' : 'active',
        files: JSON.stringify([]), links: JSON.stringify(Array.isArray(body.links) ? body.links.filter((x: unknown) => typeof x === 'string' && x.trim()) : []),
        evidenceDate: String(body.evidenceDate || ''), expiresAt: String(body.expiresAt || ''),
      } });
      await auditFromRequest(prisma, req, { category: 'data', action: 'create', entityType: 'document', entityId: created.id, entityLabel: created.title, summary: `Created document ${created.title}` });
      res.status(201).json(serializeDocument(created as unknown as Record<string, any>));
    } catch (error) { console.error(error); res.status(500).json({ error: 'Failed to create document' }); }
  });

  app.patch('/api/documents/:id', requirePermission('documents:write'), async (req, res) => {
    try {
      const existing = await prisma.gRCDocument.findUnique({ where: { id: req.params.id } });
      if (!existing) return res.status(404).json({ error: 'Document not found' });
      const body = req.body || {};
      const data: Record<string, string> = {};
      for (const key of ['company','title','type','framework','status','evidenceDate','expiresAt'] as const) if (body[key] !== undefined) data[key] = String(body[key] ?? '');
      if (body.links !== undefined) data.links = JSON.stringify(Array.isArray(body.links) ? body.links.filter((x: unknown) => typeof x === 'string' && x.trim()) : []);
      const updated = await prisma.gRCDocument.update({ where: { id: existing.id }, data });
      await auditFromRequest(prisma, req, { category: 'data', action: 'update', entityType: 'document', entityId: updated.id, entityLabel: updated.title, summary: `Updated document ${updated.title}` });
      res.json(serializeDocument(updated as unknown as Record<string, any>));
    } catch (error) { console.error(error); res.status(500).json({ error: 'Failed to update document' }); }
  });

  app.delete('/api/documents/:id', requirePermission('documents:write'), attachmentWriteLimiter, async (req, res) => {
    try {
      const existing = await prisma.gRCDocument.findUnique({ where: { id: req.params.id } });
      if (!existing) return res.status(404).json({ error: 'Document not found' });
      const files = normalizeFiles(existing.files);
      for (const file of files) { if (file.storedName) { const filePath = path.join(documentDir(existing.id), file.storedName); if (fs.existsSync(filePath)) fs.unlinkSync(filePath); } }
      await prisma.gRCDocument.delete({ where: { id: existing.id } });
      await auditFromRequest(prisma, req, { category: 'data', action: 'delete', entityType: 'document', entityId: existing.id, entityLabel: existing.title, summary: `Deleted document ${existing.title}` });
      res.status(204).end();
    } catch (error) { console.error(error); res.status(500).json({ error: 'Failed to delete document' }); }
  });

  app.post('/api/documents/:id/files', requirePermission('documents:write'), attachmentWriteLimiter, upload.array('files', 10), async (req, res) => {
    try {
      const existing = await prisma.gRCDocument.findUnique({ where: { id: req.params.id } });
      if (!existing) return res.status(404).json({ error: 'Document not found' });
      const dir = documentDir(existing.id); fs.mkdirSync(dir, { recursive: true });
      const current = normalizeFiles(existing.files);
      const files = (req.files as Express.Multer.File[]) || [];
      const added: DocumentFileMeta[] = [];
      for (const file of files) {
        const evidenceId = crypto.randomUUID();
        const storedName = `${crypto.randomUUID()}${path.extname(file.originalname).slice(0, 32)}`;
        fs.renameSync(file.path, path.join(dir, storedName));
        added.push({ id: crypto.randomUUID(), evidenceId, name: file.originalname, storedName, size: file.size, type: file.mimetype, uploadedAt: new Date().toISOString() });
        await prisma.evidence.create({ data: {
          id: evidenceId, company: existing.company, title: file.originalname, type: 'file', source: 'document', sourceId: existing.id,
          value: file.originalname, framework: existing.framework, evidenceDate: existing.evidenceDate, expiresAt: existing.expiresAt,
          attachments: JSON.stringify([{ id: storedName, name: file.originalname, storedName, size: file.size, mimeType: file.mimetype }]),
        } });
      }
      const updated = await prisma.gRCDocument.update({ where: { id: existing.id }, data: { files: JSON.stringify([...current, ...added]) } });
      await auditFromRequest(prisma, req, { category: 'data', action: 'attach', entityType: 'document-file', entityId: existing.id, entityLabel: existing.title, summary: `Uploaded ${added.length} file(s) to document ${existing.title}` });
      res.json(serializeDocument(updated as unknown as Record<string, any>));
    } catch (error) { console.error(error); res.status(500).json({ error: 'Failed to upload document files' }); }
  });

  app.get('/api/documents/:id/files/:fileId', async (req, res) => {
    try {
      const existing = await prisma.gRCDocument.findUnique({ where: { id: req.params.id } });
      if (!existing) return res.status(404).json({ error: 'Document not found' });
      if (!req.user?.companies[existing.company]) return res.status(403).json({ error: 'Access denied' });
      const file = normalizeFiles(existing.files).find((item) => item.id === req.params.fileId);
      if (!file?.storedName) return res.status(404).json({ error: 'File not found' });
      const filePath = path.join(documentDir(existing.id), file.storedName);
      if (!fs.existsSync(filePath)) return res.status(404).json({ error: 'File not found on disk' });
      res.setHeader('Content-Disposition', `inline; filename="${encodeURIComponent(file.name)}"`);
      res.sendFile(filePath);
    } catch (error) { console.error(error); res.status(500).json({ error: 'Failed to download document file' }); }
  });

  app.delete('/api/documents/:id/files/:fileId', requirePermission('documents:write'), attachmentWriteLimiter, async (req, res) => {
    try {
      const existing = await prisma.gRCDocument.findUnique({ where: { id: req.params.id } });
      if (!existing) return res.status(404).json({ error: 'Document not found' });
      const current = normalizeFiles(existing.files);
      const file = current.find((item) => item.id === req.params.fileId);
      if (!file) return res.status(404).json({ error: 'File not found' });
      if (file.storedName) { const filePath = path.join(documentDir(existing.id), file.storedName); if (fs.existsSync(filePath)) fs.unlinkSync(filePath); }
      await prisma.evidence.deleteMany({ where: { id: file.evidenceId } });
      await prisma.gRCDocument.update({ where: { id: existing.id }, data: { files: JSON.stringify(current.filter((item) => item.id !== file.id)) } });
      await auditFromRequest(prisma, req, { category: 'data', action: 'detach', entityType: 'document-file', entityId: existing.id, entityLabel: existing.title, summary: `Deleted file ${file.name} from document ${existing.title}` });
      res.status(204).end();
    } catch (error) { console.error(error); res.status(500).json({ error: 'Failed to delete document file' }); }
  });
}
