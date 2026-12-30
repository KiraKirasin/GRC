import crypto from 'node:crypto';

const PREFIX = 'enc:v1:';

function key(): Buffer {
  const secret = process.env.COPILOT_SECRET_ENCRYPTION_KEY || process.env.JWT_SECRET;
  if (!secret) throw new Error('COPILOT_SECRET_ENCRYPTION_KEY or JWT_SECRET is required to store Copilot credentials');
  return crypto.createHash('sha256').update(secret).digest();
}

export function encryptSecret(value: string): string {
  if (!value) return '';
  if (process.env.NODE_ENV === 'production' && !process.env.COPILOT_SECRET_ENCRYPTION_KEY) {
    throw new Error('COPILOT_SECRET_ENCRYPTION_KEY is required in production');
  }
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key(), iv);
  const encrypted = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()]);
  return `${PREFIX}${iv.toString('base64url')}.${cipher.getAuthTag().toString('base64url')}.${encrypted.toString('base64url')}`;
}

export function decryptSecret(value: string): string {
  if (!value) return '';
  if (!value.startsWith(PREFIX)) return value;
  const [ivText, tagText, encryptedText] = value.slice(PREFIX.length).split('.');
  const decipher = crypto.createDecipheriv('aes-256-gcm', key(), Buffer.from(ivText, 'base64url'));
  decipher.setAuthTag(Buffer.from(tagText, 'base64url'));
  return Buffer.concat([decipher.update(Buffer.from(encryptedText, 'base64url')), decipher.final()]).toString('utf8');
}

export function maskSecret(value: string): string {
  if (!value) return '';
  return value.length <= 8 ? '••••••••' : `${value.slice(0, 3)}••••••••${value.slice(-4)}`;
}
