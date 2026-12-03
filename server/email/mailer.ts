import nodemailer from 'nodemailer';
import type { Transporter } from 'nodemailer';

export type SendMailInput = {
  to: string | string[];
  subject: string;
  text: string;
  html?: string;
  sensitive?: boolean;
};

export type SmtpOverride = {
  host: string;
  port: number;
  secure: boolean;
  fromAddress: string;
};

let transporter: Transporter | null | undefined;
let dbOverride: SmtpOverride | null = null;

/** Set/replace the DB-backed SMTP config (takes precedence over SMTP_* env vars). Pass null to clear. */
export function setSmtpOverride(next: SmtpOverride | null): void {
  dbOverride = next;
  transporter = undefined;
}

export function getSmtpOverride(): SmtpOverride | null {
  return dbOverride;
}

function smtpConfigured(): boolean {
  if (dbOverride) return Boolean(dbOverride.host && dbOverride.fromAddress);
  return Boolean(process.env.SMTP_HOST && process.env.SMTP_FROM);
}

function getTransporter(): Transporter | null {
  if (transporter !== undefined) return transporter;
  if (!smtpConfigured()) {
    transporter = null;
    return null;
  }
  const host = dbOverride?.host || process.env.SMTP_HOST;
  const port = dbOverride ? dbOverride.port : Number(process.env.SMTP_PORT || 587);
  const secure = dbOverride ? dbOverride.secure : (process.env.SMTP_SECURE === 'true' || port === 465);
  transporter = nodemailer.createTransport({
    host,
    port,
    secure,
    // Internal relays on a plaintext port often advertise STARTTLS with a
    // certificate Node won't trust; opportunistic upgrade then fails with
    // ESOCKET. Skip it entirely when the config doesn't request TLS.
    ignoreTLS: !secure,
    auth:
      !dbOverride && process.env.SMTP_USER
        ? {
            user: process.env.SMTP_USER,
            pass: process.env.SMTP_PASS || '',
          }
        : undefined,
  });
  return transporter;
}

export function isEmailEnabled(): boolean {
  return smtpConfigured();
}

export async function verifySmtpConnection(): Promise<void> {
  const transport = getTransporter();
  if (!transport) throw new Error('SMTP is not configured');
  await transport.verify();
}

export function appOrigin(): string {
  return String(process.env.APP_ORIGIN || 'http://localhost:5200').replace(/\/$/, '');
}

/**
 * Send email via SMTP when configured; otherwise log to console (dev-safe fallback).
 * Never throws — callers should not fail business operations on mail errors.
 */
export async function sendMail(input: SendMailInput): Promise<{ sent: boolean; mode: 'smtp' | 'log' }> {
  const toList = (Array.isArray(input.to) ? input.to : [input.to])
    .map((e) => String(e || '').trim().toLowerCase())
    .filter(Boolean);
  if (toList.length === 0) {
    return { sent: false, mode: 'log' };
  }

  const from = dbOverride?.fromAddress || process.env.SMTP_FROM || 'noreply@localhost';
  const transport = getTransporter();

  if (!transport) {
    console.info(input.sensitive
      ? `[email:log] sensitive email not sent to=${toList.join(',')} subject=${JSON.stringify(input.subject)}`
      : `[email:log] to=${toList.join(',')} subject=${JSON.stringify(input.subject)}\n${input.text}`);
    return { sent: !input.sensitive, mode: 'log' };
  }

  try {
    await transport.sendMail({
      from,
      to: toList.join(', '),
      subject: input.subject,
      text: input.text,
      html: input.html || `<pre style="font-family:sans-serif;white-space:pre-wrap">${escapeHtml(input.text)}</pre>`,
    });
    return { sent: true, mode: 'smtp' };
  } catch (error) {
    console.error('[email] Failed to send:', error);
    console.info(input.sensitive
      ? `[email:fallback-log] sensitive email not sent to=${toList.join(',')} subject=${JSON.stringify(input.subject)}`
      : `[email:fallback-log] to=${toList.join(',')} subject=${JSON.stringify(input.subject)}\n${input.text}`);
    return { sent: false, mode: 'log' };
  }
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
