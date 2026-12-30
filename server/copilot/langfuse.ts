import crypto from 'node:crypto';

export interface LangfuseConfig {
  secretKey: string;
  publicKey: string;
  baseUrl: string;
}

export function langfuseConfig(): LangfuseConfig | null {
  const secretKey = process.env.LANGFUSE_SECRET_KEY || '';
  const publicKey = process.env.LANGFUSE_PUBLIC_KEY || '';
  const baseUrl = (process.env.LANGFUSE_BASE_URL || '').replace(/`/g, '').replace(/\/$/, '');
  if (!secretKey || !publicKey || !baseUrl) return null;
  return { secretKey, publicKey, baseUrl };
}

export async function logCopilotTrace(input: {
  userId?: string;
  userEmail?: string;
  model: string;
  provider: string;
  prompt: string;
  completion?: string;
  error?: string;
  startTime: number;
}): Promise<void> {
  const config = langfuseConfig();
  if (!config) return;

  const traceId = crypto.randomUUID();
  const generationId = crypto.randomUUID();
  const start = new Date(input.startTime).toISOString();
  const end = new Date().toISOString();
  const auth = Buffer.from(`${config.publicKey}:${config.secretKey}`).toString('base64');

  const traceIdHex = crypto.randomBytes(16).toString('hex');
  const spanIdHex = crypto.randomBytes(8).toString('hex');
  const startUnixNano = `${BigInt(input.startTime) * 1_000_000n}`;
  const endUnixNano = `${BigInt(Date.now()) * 1_000_000n}`;

  const otlpBody = {
    resourceSpans: [{
      resource: {
        attributes: [
          { key: 'service.name', value: { stringValue: 'novapay-grc-copilot' } },
          { key: 'gen_ai.system', value: { stringValue: input.provider } },
          { key: 'gen_ai.request.model', value: { stringValue: input.model } },
          { key: 'user.id', value: { stringValue: input.userId || input.userEmail || 'anonymous' } },
        ],
      },
      scopeSpans: [{
        scope: { name: 'novapay.grc.copilot', version: '1.0.0' },
        spans: [{
          traceId: traceIdHex,
          spanId: spanIdHex,
          name: 'ciso-copilot-chat',
          kind: 1,
          startTimeUnixNano,
          endTimeUnixNano,
          attributes: [
            { key: 'gen_ai.operation.name', value: { stringValue: 'chat' } },
            { key: 'gen_ai.prompt', value: { stringValue: input.prompt } },
            ...(input.completion ? [{ key: 'gen_ai.completion', value: { stringValue: input.completion } }] : []),
            ...(input.error ? [{ key: 'gen_ai.error', value: { stringValue: input.error } }] : []),
          ],
          status: { code: input.error ? 2 : 1 },
        }],
      }],
    }],
  };

  const response = await fetch(`${config.baseUrl}/api/public/otel/v1/traces`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Basic ${auth}`,
    },
    body: JSON.stringify(otlpBody),
    signal: AbortSignal.timeout(5000),
  }).catch((error) => {
    console.error('[langfuse] OTLP trace delivery failed:', error instanceof Error ? error.message : 'unknown error');
    return null;
  });

  if (response && !response.ok) {
    console.error(`[langfuse] Trace delivery failed (${response.status})`);
  }
}
