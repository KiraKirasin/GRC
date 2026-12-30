import { Client, type Entry } from 'ldapts';

export type LdapDirectoryUser = { email: string; name: string };

function configuration() {
  const url = String(process.env.LDAP_URL || '').trim();
  const bindDn = String(process.env.LDAP_BIND_DN || '').trim();
  const bindPassword = String(process.env.LDAP_BIND_PASSWORD || '');
  const baseDn = String(process.env.LDAP_BASE_DN || '').trim();
  const startTls = process.env.LDAP_STARTTLS === 'true';
  if (!url || !bindDn || !bindPassword || !baseDn) {
    throw new Error('LDAP is not configured. Set LDAP_URL, LDAP_BASE_DN, LDAP_BIND_DN, and LDAP_BIND_PASSWORD.');
  }
  const protocol = new URL(url).protocol;
  if (protocol !== 'ldaps:' && !(protocol === 'ldap:' && startTls)) {
    throw new Error('LDAP must use LDAPS or LDAP with LDAP_STARTTLS=true.');
  }
  return { url, bindDn, bindPassword, baseDn };
}

export function isLdapConfigured(): boolean {
  try {
    configuration();
    return true;
  } catch {
    return false;
  }
}

async function withBoundClient<T>(run: (client: Client, baseDn: string) => Promise<T>): Promise<T> {
  const config = configuration();
  const client = new Client({ url: config.url, connectTimeout: 10_000, timeout: 15_000 });
  try {
    if (config.url.startsWith('ldap:')) await client.startTLS();
    await client.bind(config.bindDn, config.bindPassword);
    return await run(client, config.baseDn);
  } finally {
    await client.unbind().catch(() => undefined);
  }
}

export async function testLdapConnection(): Promise<void> {
  await withBoundClient(async (client, baseDn) => {
    await client.search(baseDn, {
      scope: 'base',
      filter: '(objectClass=*)',
      attributes: ['dn'],
      sizeLimit: 1,
      timeLimit: 10,
    });
  });
}

function attribute(entry: Entry, key: string): string {
  const value = entry[key];
  const first = Array.isArray(value) ? value[0] : value;
  if (Buffer.isBuffer(first)) return first.toString('utf8').trim();
  return String(first || '').trim();
}

export async function readLdapUsers(): Promise<LdapDirectoryUser[]> {
  return withBoundClient(async (client, baseDn) => {
    const filter = String(process.env.LDAP_USER_FILTER || '(&(objectClass=person)(mail=*))').trim();
    if (!filter.startsWith('(') || filter.length > 1000) {
      throw new Error('LDAP_USER_FILTER must be a valid LDAP filter.');
    }
    const emailAttribute = String(process.env.LDAP_EMAIL_ATTRIBUTE || 'mail').trim();
    const nameAttribute = String(process.env.LDAP_NAME_ATTRIBUTE || 'displayName').trim();
    const { searchEntries } = await client.search(baseDn, {
      scope: 'sub',
      filter,
      attributes: [emailAttribute, nameAttribute, 'cn'],
      sizeLimit: 1000,
      timeLimit: 30,
      paged: { pageSize: 250 },
    });
    const users = new Map<string, LdapDirectoryUser>();
    for (const entry of searchEntries) {
      const email = attribute(entry, emailAttribute).toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) continue;
      const name = attribute(entry, nameAttribute) || attribute(entry, 'cn') || email;
      users.set(email, { email, name });
    }
    return [...users.values()];
  });
}