import type { Express, Request } from 'express';
import type { PrismaClient } from '@prisma/client';

function parseJsonArray(value: unknown): unknown[] {
  if (Array.isArray(value)) return value;
  return [];
}

function parseJsonObject(value: unknown): Record<string, unknown> {
  if (value && typeof value === 'object' && !Array.isArray(value)) return value as Record<string, unknown>;
  return {};
}

export function registerDashboardPreferenceRoutes(app: Express, prisma: PrismaClient) {
  app.get('/api/dashboard/preferences', async (req: Request, res) => {
    if (!req.user) return res.status(401).json({ error: 'Authentication required' });
    try {
      const delegate = (prisma as unknown as {
        dashboardPreference: {
          findUnique(args: { where: { userId: string } }): Promise<{
            layout: string; filters: string; hidden: string;
          } | null>;
        };
      }).dashboardPreference;
      const saved = await delegate.findUnique({ where: { userId: req.user.id } });
      res.json({
        layout: parseJsonArray(saved ? JSON.parse(saved.layout) : []),
        filters: parseJsonObject(saved ? JSON.parse(saved.filters) : {}),
        hidden: parseJsonArray(saved ? JSON.parse(saved.hidden) : []),
      });
    } catch (error) {
      console.error(error);
      res.status(500).json({ error: 'Failed to load dashboard preferences' });
    }
  });

  app.put('/api/dashboard/preferences', async (req: Request, res) => {
    if (!req.user) return res.status(401).json({ error: 'Authentication required' });
    try {
      const body = req.body || {};
      const layout = Array.isArray(body.layout) ? body.layout.map(String).slice(0, 30) : [];
      const hidden = Array.isArray(body.hidden) ? body.hidden.map(String).slice(0, 30) : [];
      const filters = body.filters && typeof body.filters === 'object' && !Array.isArray(body.filters)
        ? body.filters
        : {};

      const delegate = (prisma as unknown as {
        dashboardPreference: {
          upsert(args: {
            where: { userId: string };
            create: { userId: string; layout: string; filters: string; hidden: string };
            update: { layout: string; filters: string; hidden: string };
          }): Promise<unknown>;
        };
      }).dashboardPreference;
      await delegate.upsert({
        where: { userId: req.user.id },
        create: {
          userId: req.user.id,
          layout: JSON.stringify(layout),
          filters: JSON.stringify(filters),
          hidden: JSON.stringify(hidden),
        },
        update: {
          layout: JSON.stringify(layout),
          filters: JSON.stringify(filters),
          hidden: JSON.stringify(hidden),
        },
      });
      res.json({ layout, filters, hidden });
    } catch (error) {
      console.error(error);
      res.status(500).json({ error: 'Failed to save dashboard preferences' });
    }
  });
}
