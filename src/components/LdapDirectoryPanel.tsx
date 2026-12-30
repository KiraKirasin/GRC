import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { apiFetch } from '../lib/api';

type SyncResult = { created: number; updated: number; total: number };

export default function LdapDirectoryPanel() {
  const { t } = useTranslation();
  const [configured, setConfigured] = useState<boolean | null>(null);
  const [checking, setChecking] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  const refreshStatus = async () => {
    try {
      const response = await apiFetch('/api/integrations/ldap/status');
      if (!response.ok) throw new Error();
      const data = await response.json() as { configured: boolean };
      setConfigured(data.configured);
    } catch {
      setConfigured(false);
    }
  };

  useEffect(() => { void refreshStatus(); }, []);

  const testConnection = async () => {
    setChecking(true);
    setMessage(null);
    try {
      const response = await apiFetch('/api/integrations/ldap/test', { method: 'POST' });
      const data = await response.json() as { error?: string };
      if (!response.ok) throw new Error(data.error || t('integrations.ldapTestFailed'));
      setMessage({ ok: true, text: t('integrations.ldapTestSuccess') });
    } catch (error) {
      setMessage({ ok: false, text: error instanceof Error ? error.message : t('integrations.ldapTestFailed') });
    } finally {
      setChecking(false);
      await refreshStatus();
    }
  };

  const syncUsers = async () => {
    if (!window.confirm(t('integrations.ldapSyncConfirm'))) return;
    setSyncing(true);
    setMessage(null);
    try {
      const response = await apiFetch('/api/integrations/ldap/sync', { method: 'POST' });
      const data = await response.json() as SyncResult & { error?: string };
      if (!response.ok) throw new Error(data.error || t('integrations.ldapSyncFailed'));
      setMessage({
        ok: true,
        text: t('integrations.ldapSyncSuccess', data),
      });
    } catch (error) {
      setMessage({ ok: false, text: error instanceof Error ? error.message : t('integrations.ldapSyncFailed') });
    } finally {
      setSyncing(false);
    }
  };

  return (
    <section className="mb-6 border border-gray-200 bg-white p-5 rounded-lg">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="font-semibold text-gray-900">{t('integrations.ldapTitle')}</h3>
          <p className="text-sm text-gray-500 mt-1">{t('integrations.ldapDescription')}</p>
        </div>
        <span className={`text-xs font-medium ${configured ? 'text-emerald-700' : 'text-gray-500'}`}>
          {configured === null
            ? t('integrations.ldapChecking')
            : configured ? t('integrations.ldapConfigured') : t('integrations.ldapNotConfigured')}
        </span>
      </div>
      <p className="mt-3 text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded p-3">
        {t('integrations.ldapAccessNote')}
      </p>
      <div className="mt-4 flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => void testConnection()}
          disabled={checking || !configured}
          className="px-3 py-2 text-sm border border-gray-300 text-gray-700 rounded hover:bg-gray-50 disabled:opacity-50"
        >
          {checking ? t('integrations.ldapCheckingConnection') : t('integrations.ldapTestConnection')}
        </button>
        <button
          type="button"
          onClick={() => void syncUsers()}
          disabled={syncing || !configured}
          className="px-3 py-2 text-sm bg-brand-600 text-white rounded hover:bg-brand-700 disabled:opacity-50"
        >
          {syncing ? t('integrations.ldapSyncing') : t('integrations.ldapSyncUsers')}
        </button>
      </div>
      {message && (
        <p className={`mt-3 text-sm ${message.ok ? 'text-emerald-700' : 'text-red-600'}`} role="status">
          {message.text}
        </p>
      )}
    </section>
  );
}