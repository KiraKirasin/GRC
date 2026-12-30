import 'dotenv/config';
import cors from 'cors';
import express from 'express';
import path from 'path';
import { PrismaClient } from '@prisma/client';
import { PrismaLibSql } from '@prisma/adapter-libsql';
import { registerProjectRoutes } from './projects.js';
import { registerPolicyRoutes } from './policies.js';
import { createAuthenticateUnlessPublic } from './auth/middleware.js';
import { registerAuthRoutes } from './auth/routes.js';
import { requirePermission } from './auth/middleware.js';
import { registerAuditRoutes } from './audit-routes.js';
import { auditFromRequest, computeChanges } from './audit.js';
import { registerCopilotRoutes } from './copilot/routes.js';
import { registerCopilotAdminRoutes } from './copilot/admin-routes.js';
import { registerSystemRoutes } from './systems.js';
import { registerAssetRoutes } from './assets.js';
import { registerInformationSystemRoutes } from './information-systems.js';
import { registerAdminImportRoutes } from './admin-import.js';
import { backfillMissingSystemCodes } from './is-registry-codes.js';
import { actsAsControlOwner, userOwnsControl } from './auth/ownership.js';
import { roleForCompany } from './auth/permissions.js';
import { registerEmailTemplateRoutes } from './email/template-routes.js';
import { registerCompanyRoutes } from './companies.js';
import { setSmtpOverride } from './email/mailer.js';
import { controlAssessmentStatus, normalizeControlAssessment } from './control-status.js';
import { registerDashboardPreferenceRoutes } from './dashboard-preferences.js';
import { registerRiskRoutes } from './risks.js';
import { registerDocumentRoutes } from './documents.js';
import { registerEvidenceRoutes } from './evidence.js';

const PORT = Number(process.env.PORT || 3100);
const adapter = new PrismaLibSql({ url: process.env.DATABASE_URL || 'file:./grc.db' });
const prisma = new PrismaClient({ adapter });

void prisma.smtpSetting.findUnique({ where: { id: 'default' } })
  .then((saved) => {
    if (saved) setSmtpOverride({ host: saved.host, port: saved.port, secure: saved.secure, fromAddress: saved.fromAddress });
  })
  .catch((err) => console.error('[email] Failed to load SMTP settings:', err));

const app = express();
// Needed so express-rate-limit keys by real client IP behind Caddy/proxy.
app.set('trust proxy', 1);
app.use(cors({
  origin: true,
  credentials: false,
  allowedHeaders: ['Authorization', 'Content-Type'],
}));
app.use(express.json({ limit: '1mb' }));
app.use(createAuthenticateUnlessPublic(prisma));

registerAuthRoutes(app, prisma);
registerCompanyRoutes(app, prisma);
registerAuditRoutes(app, prisma);
registerEmailTemplateRoutes(app, prisma);
registerDashboardPreferenceRoutes(app, prisma);

function parseJsonArray<T>(value: string, fallback: T[] = []): T[] {
  try {
    const parsed = JSON.parse(value);
    return Array.isArray(parsed) ? parsed : fallback;
  } catch {
    return fallback;
  }
}

function serializeControl(control: NonNullable<Awaited<ReturnType<typeof prisma.gRCControl.findFirst>>>) {
  return {
    ...control,
    ...controlAssessmentStatus(control as unknown as Record<string, unknown>),
    evidence: parseJsonArray<string>(control.evidence),
    evidenceLinks: parseJsonArray<string>(control.evidenceLinks),
    attachments: parseJsonArray<string>(control.attachments),
    accessList: parseJsonArray(control.accessList),
  };
}

const CONTROL_AUDIT_FIELDS = [
  'controlCode', 'title', 'description', 'framework', 'category', 'status',
  'implementationStatus', 'evidenceStatus', 'designAssessment', 'operatingEffectiveness',
  'owner', 'evidence', 'evidenceLinks', 'attachments', 'controlDesign',
  'source', 'accessList', 'lastReviewed',
] as const;

app.get('/api/health', (_req, res) => {
  res.json({ ok: true });
});

app.get('/api/controls', async (req, res) => {
  try {
    let controls = await prisma.gRCControl.findMany({ orderBy: { title: 'asc' } });
    if (actsAsControlOwner(req.user)) {
      controls = controls.filter((c) => userOwnsControl(req.user, c));
    }

    const controlIds = controls.map(control => control.id);
    const projectControls = controlIds.length === 0
      ? []
      : await prisma.projectControl.findMany({
        where: { sourceControlId: { in: controlIds } },
        select: {
          sourceControlId: true,
          evidence: true,
          evidenceLinks: true,
          attachments: true,
          owner: true,
          accessList: true,
          project: { select: { company: true } },
        },
      });

    const projectEvidence = new Map<string, {
      evidence: string[];
      evidenceLinks: string[];
      attachments: string[];
    }>();
    for (const projectControl of projectControls) {
      if (!projectControl.sourceControlId ||
        roleForCompany(req.user?.companies || {}, projectControl.project.company) === null ||
        (actsAsControlOwner(req.user) && !userOwnsControl(req.user, projectControl))) {
        continue;
      }
      const current = projectEvidence.get(projectControl.sourceControlId) || {
        evidence: [],
        evidenceLinks: [],
        attachments: [],
      };
      current.evidence.push(...parseJsonArray<string>(projectControl.evidence));
      current.evidenceLinks.push(...parseJsonArray<string>(projectControl.evidenceLinks));
      current.attachments.push(...parseJsonArray<string>(projectControl.attachments));
      projectEvidence.set(projectControl.sourceControlId, current);
    }

    res.json(controls.map(control => {
      const serialized = serializeControl(control);
      const additional = projectEvidence.get(control.id);
      if (!additional) return serialized;
      return {
        ...serialized,
        evidence: [...new Set([...serialized.evidence, ...additional.evidence])],
        evidenceLinks: [...new Set([...serialized.evidenceLinks, ...additional.evidenceLinks])],
        attachments: [...new Set([...serialized.attachments, ...additional.attachments])],
      };
    }));
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Failed to load controls' });
  }
});

app.post('/api/controls', requirePermission('controls:write'), async (req, res) => {
  try {
    const body = req.body;
    const created = await prisma.gRCControl.create({
      data: {
        controlCode: body.controlCode || '',
        title: body.title,
        description: body.description || '',
        framework: body.framework || '',
        category: body.category || '',
        status: body.status || 'pending',
        ...normalizeControlAssessment(body),
        evidence: JSON.stringify(body.evidence || []),
        evidenceLinks: JSON.stringify(body.evidenceLinks || []),
        attachments: JSON.stringify(body.attachments || []),
        controlDesign: body.controlDesign || '',
        source: body.source || '',
        accessList: JSON.stringify(body.accessList || []),
        lastReviewed: body.lastReviewed || '',
      },
    });

    await auditFromRequest(prisma, req, {
      category: 'data',
      action: 'create',
      entityType: 'control',
      entityId: created.id,
      entityLabel: created.controlCode || created.title,
      summary: `Created control ${created.controlCode || created.title}`,
      changes: {
        title: { from: null, to: created.title },
        framework: { from: null, to: created.framework },
        category: { from: null, to: created.category },
        status: { from: null, to: created.status },
      },
    });

    res.status(201).json(serializeControl(created));
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Failed to create control' });
  }
});

app.patch('/api/controls/:id', requirePermission('controls:write'), async (req, res) => {
  try {
    const { id } = req.params;
    const body = req.body;
    const existing = await prisma.gRCControl.findUnique({ where: { id } });
    if (!existing) return res.status(404).json({ error: 'Control not found' });

    const data: Record<string, string> = {};
    for (const key of ['controlCode', 'title', 'description', 'framework', 'category', 'status', 'owner', 'controlDesign', 'source', 'lastReviewed'] as const) {
      if (body[key] !== undefined) data[key] = body[key];
    }
    Object.assign(data, normalizeControlAssessment({
      ...existing,
      ...body,
    }));

    const updated = await prisma.gRCControl.update({ where: { id }, data });

    const before: Record<string, unknown> = {};
    const after: Record<string, unknown> = {};
    for (const key of CONTROL_AUDIT_FIELDS) {
      before[key] = existing[key];
      after[key] = updated[key];
    }

    await auditFromRequest(prisma, req, {
      category: 'data',
      action: 'update',
      entityType: 'control',
      entityId: updated.id,
      entityLabel: updated.controlCode || updated.title,
      summary: `Updated control ${updated.controlCode || updated.title}`,
      changes: computeChanges(before, after, [...CONTROL_AUDIT_FIELDS]),
    });

    res.json(serializeControl(updated));
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Failed to update control' });
  }
});

app.delete('/api/controls/:id', requirePermission('controls:delete'), async (req, res) => {
  try {
    const existing = await prisma.gRCControl.findUnique({ where: { id: req.params.id } });
    if (!existing) return res.status(404).json({ error: 'Control not found' });

    await prisma.gRCControl.delete({ where: { id: req.params.id } });

    await auditFromRequest(prisma, req, {
      category: 'data',
      action: 'delete',
      severity: 'warning',
      entityType: 'control',
      entityId: existing.id,
      entityLabel: existing.controlCode || existing.title,
      summary: `Deleted control ${existing.controlCode || existing.title}`,
      changes: {
        title: { from: existing.title, to: null },
        framework: { from: existing.framework, to: null },
      },
    });

    res.status(204).end();
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Failed to delete control' });
  }
});

registerProjectRoutes(app, prisma);
registerPolicyRoutes(app, prisma);
registerSystemRoutes(app, prisma);
registerAssetRoutes(app, prisma);
registerInformationSystemRoutes(app, prisma);
registerAdminImportRoutes(app, prisma);
registerCopilotRoutes(app, prisma);
registerCopilotAdminRoutes(app, prisma);
registerRiskRoutes(app, prisma);
registerDocumentRoutes(app, prisma);
registerEvidenceRoutes(app, prisma);

// Production: serve built SPA from Vite `dist/`
if (process.env.NODE_ENV === 'production') {
  const distPath = path.resolve(process.cwd(), 'dist');
  app.use(express.static(distPath));
  app.get(/^(?!\/api).*/, (_req, res) => {
    res.sendFile(path.join(distPath, 'index.html'));
  });
}

app.listen(PORT, () => {
  console.log(`GRC API listening on http://localhost:${PORT}`);
  void backfillMissingSystemCodes(prisma).then((n) => {
    if (n > 0) console.log(`Assigned system IDs to ${n} information system(s).`);
  }).catch((err) => console.error('IS registry ID backfill failed:', err));
});
