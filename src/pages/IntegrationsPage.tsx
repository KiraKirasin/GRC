import { FormEvent, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useCompliance } from '../context/ComplianceContext';
import { usePermission } from '../context/AuthContext';
import { apiFetch } from '../lib/api';
import { Integration, ConnectorConfig } from '../types';
import IntegrationConfigurator from '../components/IntegrationConfigurator';
import LdapDirectoryPanel from '../components/LdapDirectoryPanel';
import CopilotSettingsPanel from '../components/CopilotSettingsPanel';

const statusColors: Record<string, string> = {
  connected: 'bg-emerald-100 text-emerald-700',
  disconnected: 'bg-gray-100 text-gray-700',
  error: 'bg-red-100 text-red-700',
  configuring: 'bg-amber-100 text-amber-700',
};
const statusDots: Record<string, string> = {
  connected: 'bg-emerald-500',
  disconnected: 'bg-gray-400',
  error: 'bg-red-500',
  configuring: 'bg-amber-500',
};

const iconMap: Record<string, string> = {
  Cloud: '☁️',
  'Code Repository': '💻',
  'Project Management': '📋',
  Productivity: '📧',
  ITSM: '🔧',
  'Vulnerability Scanner': '🔍',
};

export default function IntegrationsPage() {
  const { t } = useTranslation();
  const { integrations, updateIntegration } = useCompliance();
  const canManage = usePermission('users:manage');
  const [configuringId, setConfiguringId] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [filterStatus, setFilterStatus] = useState('');
  const [smtpConfigured, setSmtpConfigured] = useState<boolean | null>(null);
  const [smtpForm, setSmtpForm] = useState({ host: '', port: '25', secure: false, fromAddress: '' });
  const [smtpSaving, setSmtpSaving] = useState(false);
  const [smtpFormMessage, setSmtpFormMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [smtpRecipient, setSmtpRecipient] = useState('');
  const [smtpSending, setSmtpSending] = useState(false);
  const [smtpMessage, setSmtpMessage] = useState<{ ok: boolean; text: string } | null>(null);

  const loadSmtpStatus = () => {
    apiFetch('/api/integrations/smtp')
      .then(async response => {
        if (!response.ok) throw new Error('SMTP status unavailable');
        const data = await response.json() as {
          configured: boolean;
          settings: { host: string; port: number; secure: boolean; fromAddress: string } | null;
        };
        setSmtpConfigured(data.configured);
        if (data.settings) {
          setSmtpForm({
            host: data.settings.host,
            port: String(data.settings.port),
            secure: data.settings.secure,
            fromAddress: data.settings.fromAddress,
          });
        }
      })
      .catch(() => setSmtpConfigured(false));
  };

  useEffect(() => {
    if (!canManage) return;
    loadSmtpStatus();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canManage]);

  const configuringIntegration = integrations.find(i => i.id === configuringId) || null;

  const filtered = integrations.filter(i => {
    const mSearch = !search || i.name.toLowerCase().includes(search.toLowerCase()) || i.type.toLowerCase().includes(search.toLowerCase());
    const mStatus = !filterStatus || i.status === filterStatus;
    return mSearch && mStatus;
  });

  const handleSaveConfig = (id: string, config: ConnectorConfig) => {
    updateIntegration(id, {
      config,
      status: 'connected',
      lastSync: new Date().toISOString(),
      lastError: undefined,
    });
    setConfiguringId(null);
  };

  const handleTestConnection = async (id: string, config: ConnectorConfig): Promise<boolean> => {
    await new Promise(r => setTimeout(r, 800));
    const integ = integrations.find(i => i.id === id);
    if (integ?.connectorType === 'm365') {
      return false;
    }
    return true;
  };

  const handleDisconnect = (id: string) => {
    updateIntegration(id, { status: 'disconnected', lastError: undefined });
  };

  const handleReconnect = (id: string) => {
    const integ = integrations.find(i => i.id === id);
    if (integ) {
      setConfiguringId(id);
    }
  };

  const handleSmtpSave = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSmtpSaving(true);
    setSmtpFormMessage(null);
    try {
      const response = await apiFetch('/api/integrations/smtp', {
        method: 'PUT',
        body: JSON.stringify({
          host: smtpForm.host.trim(),
          port: Number(smtpForm.port),
          secure: smtpForm.secure,
          fromAddress: smtpForm.fromAddress.trim(),
        }),
      });
      const data = await response.json() as { error?: string };
      if (!response.ok) throw new Error(data.error || t('integrations.smtpSaveFailed'));
      setSmtpFormMessage({ ok: true, text: t('integrations.smtpSaveSuccess') });
      loadSmtpStatus();
    } catch (error) {
      setSmtpFormMessage({
        ok: false,
        text: error instanceof Error ? error.message : t('integrations.smtpSaveFailed'),
      });
    } finally {
      setSmtpSaving(false);
    }
  };

  const handleSmtpTest = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSmtpSending(true);
    setSmtpMessage(null);
    try {
      const response = await apiFetch('/api/integrations/smtp/test', {
        method: 'POST',
        body: JSON.stringify({ to: smtpRecipient }),
      });
      const data = await response.json() as { error?: string; reason?: string };
      if (!response.ok) {
        const message = data.error || t('integrations.smtpTestFailed');
        throw new Error(data.reason ? `${message} (${data.reason})` : message);
      }
      setSmtpMessage({ ok: true, text: t('integrations.smtpTestSuccess') });
    } catch (error) {
      setSmtpMessage({
        ok: false,
        text: error instanceof Error ? error.message : t('integrations.smtpTestFailed'),
      });
    } finally {
      setSmtpSending(false);
    }
  };

  return (
    <div>
      <div className="mb-6">
        <h2 className="text-2xl font-bold text-gray-900">{t('integrations.title')}</h2>
        <p className="text-sm text-gray-500 mt-1">{t('integrations.description')}</p>
      </div>

      {canManage && (
        <CopilotSettingsPanel />
      )}

      {canManage && (
        <section className="mb-6 border border-gray-200 bg-white p-5 rounded-lg">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h3 className="font-semibold text-gray-900">{t('integrations.smtpTitle')}</h3>
              <p className="text-sm text-gray-500 mt-1">{t('integrations.smtpDescription')}</p>
            </div>
            <span className={`text-xs font-medium ${smtpConfigured ? 'text-emerald-700' : 'text-gray-500'}`}>
              {smtpConfigured === null
                ? t('integrations.smtpChecking')
                : smtpConfigured ? t('integrations.smtpConfigured') : t('integrations.smtpNotConfigured')}
            </span>
          </div>

          <form onSubmit={handleSmtpSave} className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="text-sm font-medium text-gray-700">
              {t('integrations.smtpHost')}
              <input
                type="text"
                required
                maxLength={255}
                placeholder="relay-mail.forpost.local"
                value={smtpForm.host}
                onChange={event => setSmtpForm({ ...smtpForm, host: event.target.value })}
                className="mt-1 w-full px-3 py-2 border border-gray-300 rounded text-sm"
              />
            </label>
            <label className="text-sm font-medium text-gray-700">
              {t('integrations.smtpPort')}
              <input
                type="number"
                required
                min={1}
                max={65535}
                placeholder="25"
                value={smtpForm.port}
                onChange={event => setSmtpForm({ ...smtpForm, port: event.target.value })}
                className="mt-1 w-full px-3 py-2 border border-gray-300 rounded text-sm"
              />
            </label>
            <label className="text-sm font-medium text-gray-700">
              {t('integrations.smtpFrom')}
              <input
                type="text"
                required
                maxLength={255}
                placeholder="NovaPay GRC <noreply@novapay.ua>"
                value={smtpForm.fromAddress}
                onChange={event => setSmtpForm({ ...smtpForm, fromAddress: event.target.value })}
                className="mt-1 w-full px-3 py-2 border border-gray-300 rounded text-sm"
              />
            </label>
            <label className="flex items-center gap-2 text-sm font-medium text-gray-700 mt-6">
              <input
                type="checkbox"
                checked={smtpForm.secure}
                onChange={event => setSmtpForm({ ...smtpForm, secure: event.target.checked })}
                className="rounded border-gray-300"
              />
              {t('integrations.smtpSecure')}
            </label>
            <div className="sm:col-span-2">
              <button
                type="submit"
                disabled={smtpSaving}
                className="px-4 py-2 text-sm bg-brand-600 text-white rounded hover:bg-brand-700 disabled:opacity-50"
              >
                {smtpSaving ? t('common.saving') : t('common.save')}
              </button>
            </div>
          </form>
          {smtpFormMessage && (
            <p className={`mt-2 text-sm ${smtpFormMessage.ok ? 'text-emerald-700' : 'text-red-600'}`} role="status">
              {smtpFormMessage.text}
            </p>
          )}

          <form onSubmit={handleSmtpTest} className="mt-4 pt-4 border-t border-gray-100 flex flex-wrap items-end gap-3">
            <label className="flex-1 min-w-[240px] text-sm font-medium text-gray-700">
              {t('integrations.smtpRecipient')}
              <input
                type="email"
                required
                maxLength={254}
                value={smtpRecipient}
                onChange={event => setSmtpRecipient(event.target.value)}
                className="mt-1 w-full px-3 py-2 border border-gray-300 rounded text-sm"
              />
            </label>
            <button
              type="submit"
              disabled={smtpSending || !smtpConfigured}
              className="px-4 py-2 text-sm border border-gray-300 text-gray-700 rounded hover:bg-gray-50 disabled:opacity-50"
            >
              {smtpSending ? t('integrations.smtpSending') : t('integrations.smtpSendTest')}
            </button>
          </form>
          {smtpMessage && (
            <p className={`mt-3 text-sm ${smtpMessage.ok ? 'text-emerald-700' : 'text-red-600'}`} role="status">
              {smtpMessage.text}
            </p>
          )}
        </section>
      )}

      {canManage && <LdapDirectoryPanel />}

      <div className="flex flex-wrap gap-3 mb-4">
        <input
          type="text"
          value={search}
          onChange={e => setSearch(e.target.value)}
          placeholder={t('common.search')}
          className="px-3 py-2 border border-gray-300 rounded-lg text-sm flex-1 min-w-[200px]"
        />
        <select
          value={filterStatus}
          onChange={e => setFilterStatus(e.target.value)}
          className="px-3 py-2 border border-gray-300 rounded-lg text-sm"
        >
          <option value="">{t('common.all')} — {t('common.status')}</option>
          {Object.keys(statusColors).map(s => (
            <option key={s} value={s}>{t(`integrations.statuses.${s}`)}</option>
          ))}
        </select>
      </div>

      {filtered.length === 0 ? (
        <div className="text-center py-16 bg-white rounded-xl shadow-sm border border-gray-200">
          <p className="text-gray-400 text-lg">{t('common.noResults')}</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filtered.map(integ => (
            <div
              key={integ.id}
              className="bg-white rounded-xl shadow-sm border border-gray-200 p-5 flex items-center gap-4 hover:shadow-md transition-shadow"
            >
              <span className="text-3xl shrink-0">{iconMap[integ.type] || '🔌'}</span>
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2 mb-1 flex-wrap">
                  <h3 className="font-semibold text-gray-900">{integ.name}</h3>
                  <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs font-medium ${statusColors[integ.status]}`}>
                    <span className={`w-1.5 h-1.5 rounded-full ${statusDots[integ.status]}`} />
                    {t(`integrations.statuses.${integ.status}`)}
                  </span>
                  {integ.version && (
                    <span className="text-xs text-gray-400">v{integ.version}</span>
                  )}
                </div>
                <p className="text-xs text-gray-400">{integ.type}</p>
                {integ.lastSync && (
                  <p className="text-xs text-gray-400 mt-1">
                    {t('integrations.lastSync')}: {new Date(integ.lastSync).toLocaleString()}
                  </p>
                )}
                {integ.status === 'error' && integ.lastError && (
                  <p className="text-xs text-red-500 mt-1 truncate" title={integ.lastError}>
                    {integ.lastError}
                  </p>
                )}
              </div>
              <div className="flex flex-col gap-1.5 shrink-0">
                <button
                  onClick={() => setConfiguringId(integ.id)}
                  className="px-3 py-1.5 text-xs bg-brand-600 text-white rounded-lg hover:bg-brand-700"
                >
                  {t('integrations.configure')}
                </button>
                {integ.status === 'disconnected' && (
                  <button
                    onClick={() => handleReconnect(integ.id)}
                    className="px-3 py-1.5 text-xs border border-brand-300 text-brand-600 rounded-lg hover:bg-brand-100"
                  >
                    {t('integrations.reConnect')}
                  </button>
                )}
                {integ.status === 'connected' && (
                  <button
                    onClick={() => handleDisconnect(integ.id)}
                    className="px-3 py-1.5 text-xs border border-red-300 text-red-500 rounded-lg hover:bg-red-50"
                  >
                    {t('integrations.disconnect')}
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {configuringIntegration && (
        <IntegrationConfigurator
          integration={configuringIntegration}
          onSave={handleSaveConfig}
          onTest={handleTestConnection}
          onDisconnect={handleDisconnect}
          onClose={() => setConfiguringId(null)}
        />
      )}
    </div>
  );
}
