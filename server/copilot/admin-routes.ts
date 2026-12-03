import type { Express } from 'express';
import type { PrismaClient } from '@prisma/client';
import { requirePermission } from '../auth/middleware.js';
import { auditFromRequest } from '../audit.js';
import { decryptSecret, encryptSecret, maskSecret } from './secrets.js';
import { loadCopilotRuntimeConfig } from './agent.js';

function providerPayload(setting: NonNullable<Awaited<ReturnType<PrismaClient['copilotSetting']['findUnique']>>>) {
  const envProvider = process.env.COPILOT_DEFAULT_PROVIDER;
  return {
    defaultProvider: envProvider === 'litellm' || envProvider === 'openai' || envProvider === 'vertex_ai'
      ? envProvider
      : setting.defaultProvider,
    allowUserSelection: setting.allowUserSelection,
    vertexProject: setting.vertexProject,
    vertexLocation: setting.vertexLocation,
    vertexFlashModel: setting.vertexFlashModel,
    vertexProModel: setting.vertexProModel,
    vertexAccessTokenConfigured: Boolean(setting.vertexAccessToken),
    vertexAccessTokenMasked: setting.vertexAccessToken ? maskSecret(decryptSecret(setting.vertexAccessToken)) : '',
    openaiApiKeyConfigured: Boolean(setting.openaiApiKey),
    openaiApiKeyMasked: setting.openaiApiKey ? maskSecret(decryptSecret(setting.openaiApiKey)) : '',
    openaiBaseUrl: setting.openaiBaseUrl,
    openaiModel: setting.openaiModel,
    litellmConfigured: Boolean(process.env.LITELLM_API_KEY),
    litellmBaseUrl: process.env.LITELLM_BASE_URL || 'https://litellm.ai.novapay.com',
    litellmFlashModel: process.env.LITELLM_FLASH_MODEL || 'ciso-gemini-3.1-flash-lite',
    litellmHydrogenModel: process.env.LITELLM_HYDROGEN_MODEL || 'ciso-gemini-4-hydrogen',
    langfuseConfigured: Boolean(process.env.LANGFUSE_SECRET_KEY && process.env.LANGFUSE_PUBLIC_KEY && process.env.LANGFUSE_BASE_URL),
    updatedAt: setting.updatedAt,
  };
}

export function registerCopilotAdminRoutes(app: Express, prisma: PrismaClient) {
  app.get('/api/admin/copilot/config', requirePermission('copilot:admin'), async (_req, res) => {
    const saved = await prisma.copilotSetting.upsert({
      where: { id: 'default' },
      create: { id: 'default' },
      update: {},
    });
    res.json(providerPayload(saved));
  });

  app.put('/api/admin/copilot/config', requirePermission('copilot:admin'), async (req, res) => {
    const body = req.body || {};
    const existing = await prisma.copilotSetting.findUnique({ where: { id: 'default' } });
    const provider = body.defaultProvider === 'openai' ? 'openai' : body.defaultProvider === 'litellm' ? 'litellm' : 'vertex_ai';
    const vertexToken = String(body.vertexAccessToken || '').trim();
    const openaiKey = String(body.openaiApiKey || '').trim();

    const saved = await prisma.copilotSetting.upsert({
      where: { id: 'default' },
      create: { id: 'default', updatedBy: req.user?.email || '' },
      update: {
        defaultProvider: provider,
        allowUserSelection: body.allowUserSelection !== false,
        vertexProject: String(body.vertexProject || '').trim(),
        vertexLocation: String(body.vertexLocation || 'us-central1').trim(),
        vertexFlashModel: String(body.vertexFlashModel || 'gemini-2.5-flash').trim(),
        vertexProModel: String(body.vertexProModel || 'gemini-2.5-pro').trim(),
        ...(vertexToken ? { vertexAccessToken: encryptSecret(vertexToken) } : {}),
        openaiBaseUrl: String(body.openaiBaseUrl || 'https://api.openai.com/v1').trim().replace(/\/$/, ''),
        openaiModel: String(body.openaiModel || 'gpt-4o-mini').trim(),
        ...(openaiKey ? { openaiApiKey: encryptSecret(openaiKey) } : {}),
        updatedBy: req.user?.email || '',
      },
    });

    await auditFromRequest(prisma, req, {
      category: 'security', action: 'update', entityType: 'copilot_config', entityId: 'default',
      entityLabel: 'GRC Copilot configuration', summary: `Updated Copilot provider configuration to ${provider}`,
      metadata: {
        defaultProvider: provider,
        allowUserSelection: saved.allowUserSelection,
        vertexConfigured: Boolean(saved.vertexProject && (saved.vertexAccessToken || process.env.GOOGLE_APPLICATION_CREDENTIALS)),
        openaiConfigured: Boolean(saved.openaiApiKey),
        credentialsChanged: Boolean(vertexToken || openaiKey),
        previousProvider: existing?.defaultProvider,
      },
    });

    res.json(providerPayload(saved));
  });

  app.post('/api/admin/copilot/test', requirePermission('copilot:admin'), async (req, res) => {
    try {
      const cfg = await loadCopilotRuntimeConfig(prisma);
      const choice = req.body?.provider === 'openai' ? 'openai' : req.body?.provider === 'litellm' ? 'litellm' : 'vertex';
      if (choice === 'openai') {
        if (!cfg.openai) return res.status(400).json({ error: 'OpenAI is not configured' });
        const response = await fetch(`${cfg.openai.baseUrl.replace(/\/$/, '')}/models`, {
          headers: { Authorization: `Bearer ${cfg.openai.apiKey}` },
          signal: AbortSignal.timeout(15000),
        });
        if (!response.ok) return res.status(400).json({ error: `OpenAI test failed (${response.status})` });
      } else if (choice === 'litellm') {
        if (!cfg.litellm) return res.status(400).json({ error: 'LiteLLM API key is not configured on the server' });
        const response = await fetch(`${cfg.litellm.baseUrl.replace(/\/$/, '')}/models`, {
          headers: { Authorization: `Bearer ${cfg.litellm.apiKey}` },
          signal: AbortSignal.timeout(15000),
        });
        if (!response.ok) return res.status(400).json({ error: `LiteLLM test failed (${response.status})` });
      } else {
        if (!cfg.vertex?.project || !cfg.vertex.accessToken) {
          return res.status(400).json({ error: 'Vertex AI project and access token are required' });
        }
        const response = await fetch(
          `https://${cfg.vertex.location}-aiplatform.googleapis.com/v1/projects/${encodeURIComponent(cfg.vertex.project)}/locations/${encodeURIComponent(cfg.vertex.location)}/publishers/google/models/${encodeURIComponent(cfg.vertex.flashModel)}`,
          { headers: { Authorization: `Bearer ${cfg.vertex.accessToken}` }, signal: AbortSignal.timeout(15000) },
        );
        if (!response.ok) return res.status(400).json({ error: `Vertex AI test failed (${response.status})` });
      }
      res.json({ ok: true, provider: choice });
    } catch (error) {
      res.status(400).json({ error: error instanceof Error ? error.message : 'Connection test failed' });
    }
  });
}
