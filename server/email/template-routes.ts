import type { Express } from 'express';
import type { PrismaClient } from '@prisma/client';
import { requirePermission } from '../auth/middleware.js';
import { isEmailEnabled, sendMail, setSmtpOverride, verifySmtpConnection } from './mailer.js';
import { EMAIL_PROCESSES, defaultTemplateRows, processLabel } from './templates.js';

export function registerEmailTemplateRoutes(app: Express, prisma: PrismaClient) {
  app.get('/api/integrations/smtp', requirePermission('users:manage'), async (_req, res) => {
    try {
      const saved = await prisma.smtpSetting.findUnique({ where: { id: 'default' } });
      res.json({
        configured: isEmailEnabled(),
        settings: saved
          ? { host: saved.host, port: saved.port, secure: saved.secure, fromAddress: saved.fromAddress }
          : null,
      });
    } catch (error) {
      console.error(error);
      res.status(500).json({ error: 'Failed to load SMTP settings' });
    }
  });

  app.put('/api/integrations/smtp', requirePermission('users:manage'), async (req, res) => {
    try {
      const host = String(req.body?.host || '').trim();
      const fromAddress = String(req.body?.fromAddress || '').trim();
      const port = Number(req.body?.port);
      const secure = Boolean(req.body?.secure);
      if (!host || host.length > 255) {
        return res.status(400).json({ error: 'A valid SMTP host is required' });
      }
      if (!Number.isInteger(port) || port < 1 || port > 65535) {
        return res.status(400).json({ error: 'Port must be an integer between 1 and 65535' });
      }
      if (!fromAddress || fromAddress.length > 255) {
        return res.status(400).json({ error: 'A "From" address is required' });
      }

      const saved = await prisma.smtpSetting.upsert({
        where: { id: 'default' },
        create: { id: 'default', host, port, secure, fromAddress, updatedBy: req.user?.email },
        update: { host, port, secure, fromAddress, updatedBy: req.user?.email },
      });
      setSmtpOverride({ host: saved.host, port: saved.port, secure: saved.secure, fromAddress: saved.fromAddress });
      res.json({ host: saved.host, port: saved.port, secure: saved.secure, fromAddress: saved.fromAddress });
    } catch (error) {
      console.error(error);
      res.status(500).json({ error: 'Failed to save SMTP settings' });
    }
  });

  app.post('/api/integrations/smtp/test', requirePermission('users:manage'), async (req, res) => {
    const to = String(req.body?.to || '').trim();
    if (to.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) {
      res.status(400).json({ error: 'A valid recipient email is required' });
      return;
    }

    try {
      await verifySmtpConnection();
      const result = await sendMail({
        to,
        subject: 'NovaPay GRC SMTP relay test',
        text: 'This is a test email from NovaPay GRC. The SMTP relay is configured and working.',
      });
      if (!result.sent || result.mode !== 'smtp') {
        res.status(502).json({ error: 'SMTP relay connection or delivery failed' });
        return;
      }
      res.json({ sent: true });
    } catch (error) {
      console.error('[email] SMTP test failed:', error);
      const code = String((error as { code?: string })?.code || '').trim();
      res.status(502).json({
        error: 'SMTP relay connection or delivery failed',
        reason: code || (error instanceof Error ? error.message : undefined),
      });
    }
  });

  app.get('/api/email-templates', requirePermission('email-templates:read'), async (_req, res) => {
    try {
      const rows = await prisma.emailTemplate.findMany({ orderBy: [{ process: 'asc' }, { locale: 'asc' }] });
      if (!rows.length) {
        const defaults = defaultTemplateRows();
        await prisma.emailTemplate.createMany({ data: defaults });
        return res.json(defaults);
      }
      res.json(rows.map(row => ({ ...row, processLabel: EMAIL_PROCESSES.includes(row.process as typeof EMAIL_PROCESSES[number]) ? processLabel(row.process as typeof EMAIL_PROCESSES[number]) : row.process })));
    } catch (error) {
      console.error(error);
      res.status(500).json({ error: 'Failed to load email templates' });
    }
  });

  app.post('/api/email-templates/seed', requirePermission('email-templates:write'), async (_req, res) => {
    try {
      const existing = await prisma.emailTemplate.findMany({ select: { process: true, locale: true } });
      const keys = new Set(existing.map(row => `${row.process}:${row.locale}`));
      const missing = defaultTemplateRows().filter(row => !keys.has(`${row.process}:${row.locale}`));
      if (missing.length) await prisma.emailTemplate.createMany({ data: missing });
      res.json({ created: missing.length });
    } catch (error) {
      console.error(error);
      res.status(500).json({ error: 'Failed to seed email templates' });
    }
  });

  app.post('/api/email-templates', requirePermission('email-templates:write'), async (req, res) => {
    try {
      const body = req.body || {};
      const process = String(body.process || '').trim();
      const locale = String(body.locale || 'uk').trim().toLowerCase();
      const name = String(body.name || '').trim();
      if (!process) return res.status(400).json({ error: 'Process is required' });
      if (!['uk', 'en', 'ru'].includes(locale)) {
        return res.status(400).json({ error: 'Locale must be uk, en, or ru' });
      }
      if (!name) return res.status(400).json({ error: 'Name is required' });

      const created = await prisma.emailTemplate.create({
        data: {
          process,
          locale,
          name,
          subject: String(body.subject || '').trim() || name,
          bodyText: String(body.bodyText || ''),
          bodyHtml: String(body.bodyHtml || ''),
          enabled: body.enabled === undefined ? true : Boolean(body.enabled),
        },
      });
      res.status(201).json({
        ...created,
        processLabel: EMAIL_PROCESSES.includes(created.process as typeof EMAIL_PROCESSES[number])
          ? processLabel(created.process as typeof EMAIL_PROCESSES[number])
          : created.process,
      });
    } catch (error: unknown) {
      console.error(error);
      const code = String((error as { code?: string })?.code || '');
      if (code === 'P2002') {
        return res.status(409).json({ error: 'A template for this process and language already exists' });
      }
      res.status(500).json({ error: 'Failed to create email template' });
    }
  });

  app.patch('/api/email-templates/:id', requirePermission('email-templates:write'), async (req, res) => {
    try {
      const body = req.body || {};
      const updated = await prisma.emailTemplate.update({
        where: { id: req.params.id },
        data: {
          name: String(body.name ?? ''),
          subject: String(body.subject ?? ''),
          bodyText: String(body.bodyText ?? ''),
          bodyHtml: String(body.bodyHtml ?? ''),
          enabled: Boolean(body.enabled),
        },
      });
      res.json(updated);
    } catch (error) {
      console.error(error);
      res.status(500).json({ error: 'Failed to update email template' });
    }
  });
}
