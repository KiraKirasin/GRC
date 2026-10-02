import type { Express } from 'express';
import type { PrismaClient } from '@prisma/client';
import { requirePermission } from './auth/middleware.js';
import { auditFromRequest } from './audit.js';
import { COMPANIES } from './auth/permissions.js';

const COMPANY_FIELDS = ['country', 'city', 'address', 'management'] as const;

export function registerCompanyRoutes(app: Express, prisma: PrismaClient) {
  app.get('/api/companies', requirePermission('app:read'), async (_req, res) => {
    try {
      const companies = await prisma.company.findMany({ orderBy: { legalName: 'asc' } });
      const present = new Set(companies.map(company => company.legalName));
      const legacy = COMPANIES.filter(legalName => !present.has(legalName)).map(legalName => ({
        id: `legacy:${legalName}`,
        legalName,
        country: '',
        city: '',
        address: '',
        management: '',
        createdAt: new Date(0).toISOString(),
        updatedAt: new Date(0).toISOString(),
      }));
      res.json([...companies, ...legacy].sort((a, b) => a.legalName.localeCompare(b.legalName)));
    } catch (error) {
      console.error(error);
      res.status(500).json({ error: 'Failed to load companies' });
    }
  });

  app.post('/api/companies', requirePermission('users:manage'), async (req, res) => {
    try {
      const body = req.body || {};
      const legalName = String(body.legalName || '').trim();
      if (!legalName || legalName.length > 200) {
        return res.status(400).json({ error: 'Legal name is required (maximum 200 characters)' });
      }
      const values = Object.fromEntries(COMPANY_FIELDS.map(field => [field, String(body[field] || '').trim()])) as Record<typeof COMPANY_FIELDS[number], string>;
      const company = await prisma.company.create({ data: { legalName, ...values } });
      await auditFromRequest(prisma, req, {
        category: 'data', action: 'create', entityType: 'company', entityId: company.id,
        entityLabel: company.legalName, summary: `Created company ${company.legalName}`,
      });
      res.status(201).json(company);
    } catch (error) {
      if ((error as { code?: string }).code === 'P2002') {
        return res.status(409).json({ error: 'A company with this legal name already exists' });
      }
      console.error(error);
      res.status(500).json({ error: 'Failed to create company' });
    }
  });

  app.patch('/api/companies/:id', requirePermission('users:manage'), async (req, res) => {
    try {
      const existing = await prisma.company.findUnique({ where: { id: req.params.id } });
      if (!existing) return res.status(404).json({ error: 'Company not found' });
      const body = req.body || {};
      const legalName = body.legalName === undefined ? existing.legalName : String(body.legalName).trim();
      if (!legalName || legalName.length > 200) {
        return res.status(400).json({ error: 'Legal name is required (maximum 200 characters)' });
      }
      const values = Object.fromEntries(COMPANY_FIELDS.map(field => [
        field,
        body[field] === undefined ? existing[field] : String(body[field] || '').trim(),
      ])) as Record<typeof COMPANY_FIELDS[number], string>;
      const renamed = legalName !== existing.legalName;

      const company = await prisma.$transaction(async tx => {
        if (renamed) {
          const users = await tx.user.findMany({ select: { id: true, companies: true } });
          for (const user of users) {
            let access: Record<string, unknown>;
            try { access = JSON.parse(user.companies || '{}') as Record<string, unknown>; } catch { continue; }
            if (Object.prototype.hasOwnProperty.call(access, existing.legalName)) {
              access[legalName] = access[existing.legalName];
              delete access[existing.legalName];
              await tx.user.update({ where: { id: user.id }, data: { companies: JSON.stringify(access) } });
            }
          }
          await tx.project.updateMany({ where: { company: existing.legalName }, data: { company: legalName } });
          await tx.policy.updateMany({ where: { company: existing.legalName }, data: { company: legalName } });
          await tx.gRCDocument.updateMany({ where: { company: existing.legalName }, data: { company: legalName } });
          await tx.informationSystem.updateMany({ where: { company: existing.legalName }, data: { company: legalName } });
        }
        return tx.company.update({ where: { id: existing.id }, data: { legalName, ...values } });
      });

      await auditFromRequest(prisma, req, {
        category: 'data', action: 'update', entityType: 'company', entityId: company.id,
        entityLabel: company.legalName, summary: `Updated company ${company.legalName}`,
        changes: {
          legalName: { from: existing.legalName, to: company.legalName },
          country: { from: existing.country, to: company.country },
          city: { from: existing.city, to: company.city },
          address: { from: existing.address, to: company.address },
          management: { from: existing.management, to: company.management },
        },
      });
      res.json(company);
    } catch (error) {
      if ((error as { code?: string }).code === 'P2002') {
        return res.status(409).json({ error: 'A company with this legal name already exists' });
      }
      console.error(error);
      res.status(500).json({ error: 'Failed to update company' });
    }
  });
}
