import type { Express } from 'express';
import type { PrismaClient } from '@prisma/client';
import { auditFromRequest } from '../audit.js';
import { requirePermission } from '../auth/middleware.js';
import {
  loadCopilotRuntimeConfig,
  runCopilotAgent,
  type CopilotChatMessage,
  type CopilotModelChoice,
} from './agent.js';
import { logCopilotTrace } from './langfuse.js';

export function registerCopilotRoutes(app: Express, prisma: PrismaClient) {
  app.get('/api/copilot/status', requirePermission('copilot:use'), async (req, res) => {
    const cfg = await loadCopilotRuntimeConfig(prisma);
    const isAdmin = req.user?.role === 'admin';
    const options = [
      ...(cfg.vertex ? [
        { id: 'vertex_flash', label: cfg.vertex.flashModel, provider: 'vertex_ai' },
        { id: 'vertex_pro', label: cfg.vertex.proModel, provider: 'vertex_ai' },
      ] : []),
      ...(cfg.litellm ? [
        { id: 'gemini_flash_lite', label: cfg.litellm.flashModel, provider: 'litellm' },
        { id: 'gemini_hydrogen', label: cfg.litellm.hydrogenModel, provider: 'litellm' },
      ] : []),
      ...(isAdmin && cfg.openai ? [{ id: 'openai', label: cfg.openai.model, provider: 'openai' }] : []),
    ];
    res.json({
      provider: cfg.defaultProvider,
      configured: options.length > 0,
      allowUserSelection: cfg.allowUserSelection,
      options,
    });
  });

  /**
  * CISO Copilot chat — Vertex AI Gemini when configured, then Azure OpenAI;
  * otherwise returns a grounded local fallback from the GRC database.
   * Admin-only.
   */
  app.post('/api/copilot/chat', requirePermission('copilot:use'), async (req, res) => {
    try {
      const message = String(req.body?.message || '').trim();
      const startTime = Date.now();
      if (!message) {
        return res.status(400).json({ error: 'message is required' });
      }
      if (message.length > 4000) {
        return res.status(400).json({ error: 'message is too long' });
      }

      const rawHistory = Array.isArray(req.body?.history) ? req.body.history : [];
      const history: CopilotChatMessage[] = rawHistory
        .slice(-12)
        .filter(
          (m: unknown): m is CopilotChatMessage =>
            Boolean(m) &&
            typeof m === 'object' &&
            (m as CopilotChatMessage).role &&
            typeof (m as CopilotChatMessage).content === 'string' &&
            ((m as CopilotChatMessage).role === 'user' ||
              (m as CopilotChatMessage).role === 'assistant'),
        )
        .map((m: CopilotChatMessage) => ({
          role: m.role,
          content: String(m.content).slice(0, 4000),
        }));

      const cfg = await loadCopilotRuntimeConfig(prisma);
      const isAdmin = req.user?.role === 'admin';
      const requested = String(req.body?.model || 'auto') as CopilotModelChoice;
      const allowed = ['auto', ...(cfg.allowUserSelection ? ['vertex_flash', 'vertex_pro', 'gemini_flash_lite', 'gemini_hydrogen'] : []), ...(isAdmin ? ['openai'] : [])];
      if (!allowed.includes(requested)) return res.status(400).json({ error: 'Model selection is not allowed' });
      if (!isAdmin && requested === 'openai') return res.status(403).json({ error: 'OpenAI selection is administrator-only' });
      if (requested === 'openai' && !cfg.openai) return res.status(400).json({ error: 'OpenAI is not configured' });
      if ((requested === 'vertex_flash' || requested === 'vertex_pro') && !cfg.vertex) {
        return res.status(400).json({ error: 'Vertex AI is not configured' });
      }
      if ((requested === 'gemini_flash_lite' || requested === 'gemini_hydrogen') && !cfg.litellm) {
        return res.status(400).json({ error: 'LiteLLM is not configured' });
      }

      const { reply, provider, model } = await runCopilotAgent(
        prisma,
        history,
        message,
        !isAdmin && requested === 'auto' ? 'vertex_flash' : requested,
      );

      await auditFromRequest(prisma, req, {
        category: 'data',
        action: 'create',
        entityType: 'user',
        entityLabel: 'copilot',
        summary: `CISO Copilot reply via ${provider}`,
        metadata: {
          provider,
          model,
          messagePreview: message.slice(0, 120),
        },
      }).catch(() => undefined);

      void logCopilotTrace({
        userId: req.user?.id,
        userEmail: req.user?.email,
        model,
        provider,
        prompt: message,
        completion: reply,
        startTime,
      });

      res.json({
        reply,
        provider: isAdmin ? cfg.defaultProvider : 'vertex_ai',
        model,
        microsoftCopilot: false,
      });
    } catch (error) {
      console.error(error);
      const errorMessage = error instanceof Error ? error.message : 'Copilot agent failed';
      void logCopilotTrace({
        userId: req.user?.id,
        userEmail: req.user?.email,
        model: String(req.body?.model || 'auto'),
        provider: 'unknown',
        prompt: String(req.body?.message || '').slice(0, 4000),
        error: errorMessage,
        startTime: Date.now(),
      });
      res.status(500).json({
        error: errorMessage,
      });
    }
  });
}
