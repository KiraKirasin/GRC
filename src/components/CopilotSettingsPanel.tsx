import { FormEvent, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { apiFetch } from '../lib/api';

type CopilotConfig = {
  defaultProvider: 'vertex_ai' | 'openai' | 'litellm';
  allowUserSelection: boolean;
  vertexProject: string;
  vertexLocation: string;
  vertexFlashModel: string;
  vertexProModel: string;
  vertexAccessTokenConfigured: boolean;
  vertexAccessTokenMasked: string;
  openaiApiKeyConfigured: boolean;
  openaiApiKeyMasked: string;
  openaiBaseUrl: string;
  openaiModel: string;
  litellmConfigured: boolean;
  litellmBaseUrl: string;
  litellmFlashModel: string;
  litellmHydrogenModel: string;
  langfuseConfigured: boolean;
};

const initial: CopilotConfig = {
  defaultProvider: 'litellm', allowUserSelection: true,
  vertexProject: '', vertexLocation: 'us-central1', vertexFlashModel: 'gemini-2.5-flash', vertexProModel: 'gemini-2.5-pro',
  vertexAccessTokenConfigured: false, vertexAccessTokenMasked: '',
  openaiApiKeyConfigured: false, openaiApiKeyMasked: '', openaiBaseUrl: 'https://api.openai.com/v1', openaiModel: 'gpt-4o-mini',
  litellmConfigured: false, litellmBaseUrl: 'https://litellm.ai.novapay.com', litellmFlashModel: 'ciso-gemini-3.1-flash-lite', litellmHydrogenModel: 'ciso-gemini-4-hydrogen', langfuseConfigured: false,
};

export default function CopilotSettingsPanel() {
  const { t } = useTranslation();
  const [form, setForm] = useState(initial);
  const [vertexToken, setVertexToken] = useState('');
  const [openaiKey, setOpenaiKey] = useState('');
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void apiFetch('/api/admin/copilot/config').then(async res => {
      if (res.ok) setForm(await res.json() as CopilotConfig);
    });
  }, []);

  const save = async (event: FormEvent) => {
    event.preventDefault(); setBusy(true); setMessage(null);
    try {
      const res = await apiFetch('/api/admin/copilot/config', {
        method: 'PUT',
        body: JSON.stringify({ ...form, vertexAccessToken: vertexToken, openaiApiKey: openaiKey }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || t('copilot.settingsSaveFailed'));
      setForm(data); setVertexToken(''); setOpenaiKey('');
      setMessage({ ok: true, text: t('copilot.settingsSaved') });
    } catch (error) {
      setMessage({ ok: false, text: error instanceof Error ? error.message : t('copilot.settingsSaveFailed') });
    } finally { setBusy(false); }
  };

  const test = async (provider: 'vertex' | 'openai' | 'litellm') => {
    setMessage(null);
    const res = await apiFetch('/api/admin/copilot/test', { method: 'POST', body: JSON.stringify({ provider }) });
    const data = await res.json();
    setMessage({ ok: res.ok, text: res.ok ? t('copilot.testSuccess') : data.error || t('copilot.testFailed') });
  };

  return (
    <section className="mb-6 border border-gray-200 bg-white p-5 rounded-lg">
      <h3 className="font-semibold text-gray-900">{t('copilot.settingsTitle')}</h3>
      <p className="text-sm text-gray-500 mt-1">{t('copilot.settingsDescription')}</p>
      <form onSubmit={save} className="mt-4 space-y-5">
        <div className="grid md:grid-cols-2 gap-4">
          <div>
            <label className="block text-sm font-medium mb-1">{t('copilot.defaultProvider')}</label>
            <select value={form.defaultProvider} onChange={e => setForm({ ...form, defaultProvider: e.target.value as CopilotConfig['defaultProvider'] })} className="w-full border rounded-lg px-3 py-2 text-sm">
              <option value="vertex_ai">Vertex AI (Gemini)</option><option value="openai">OpenAI</option><option value="litellm">LiteLLM</option>
            </select>
          </div>
          <label className="flex items-center gap-2 pt-6 text-sm"><input type="checkbox" checked={form.allowUserSelection} onChange={e => setForm({ ...form, allowUserSelection: e.target.checked })} />{t('copilot.allowModelSelection')}</label>
        </div>
        <div className="rounded-lg border p-4 space-y-3">
          <div className="flex justify-between"><b className="text-sm">Vertex AI</b><button type="button" onClick={() => void test('vertex')} className="text-brand-600 text-xs">{t('copilot.testConnection')}</button></div>
          <input value={form.vertexProject} onChange={e => setForm({ ...form, vertexProject: e.target.value })} placeholder="Google Cloud project ID" className="w-full border rounded px-3 py-2 text-sm" />
          <div className="grid md:grid-cols-2 gap-3"><input value={form.vertexLocation} onChange={e => setForm({ ...form, vertexLocation: e.target.value })} placeholder="Location" className="border rounded px-3 py-2 text-sm" /><input type="password" value={vertexToken} onChange={e => setVertexToken(e.target.value)} placeholder={form.vertexAccessTokenMasked || 'Access token'} className="border rounded px-3 py-2 text-sm" /></div>
          <div className="grid md:grid-cols-2 gap-3"><input value={form.vertexFlashModel} onChange={e => setForm({ ...form, vertexFlashModel: e.target.value })} placeholder="Flash model" className="border rounded px-3 py-2 text-sm" /><input value={form.vertexProModel} onChange={e => setForm({ ...form, vertexProModel: e.target.value })} placeholder="Pro model" className="border rounded px-3 py-2 text-sm" /></div>
          <p className="text-xs text-gray-500">{t('copilot.vertexTokenHint')}</p>
        </div>
        <div className="rounded-lg border p-4 space-y-3">
          <div className="flex justify-between"><b className="text-sm">OpenAI</b><button type="button" onClick={() => void test('openai')} className="text-brand-600 text-xs">{t('copilot.testConnection')}</button></div>
          <input type="password" value={openaiKey} onChange={e => setOpenaiKey(e.target.value)} placeholder={form.openaiApiKeyMasked || 'API key'} className="w-full border rounded px-3 py-2 text-sm" />
          <div className="grid md:grid-cols-2 gap-3"><input value={form.openaiBaseUrl} onChange={e => setForm({ ...form, openaiBaseUrl: e.target.value })} placeholder="Base URL" className="border rounded px-3 py-2 text-sm" /><input value={form.openaiModel} onChange={e => setForm({ ...form, openaiModel: e.target.value })} placeholder="Model" className="border rounded px-3 py-2 text-sm" /></div>
        </div>
        <div className="rounded-lg border p-4 space-y-3">
          <div className="flex justify-between items-center"><b className="text-sm">LiteLLM</b><button type="button" onClick={() => void test('litellm')} className="text-brand-600 text-xs">{t('copilot.testConnection')}</button></div>
          <input value={form.litellmBaseUrl} readOnly className="w-full border rounded px-3 py-2 text-sm bg-gray-50" />
          <div className="grid md:grid-cols-2 gap-3">
            <input value={form.litellmFlashModel} readOnly className="border rounded px-3 py-2 text-sm bg-gray-50" />
            <input value={form.litellmHydrogenModel} readOnly className="border rounded px-3 py-2 text-sm bg-gray-50" />
          </div>
          <p className="text-xs text-gray-500">{form.litellmConfigured ? t('copilot.litellmConfigured') : t('copilot.litellmMissing')}</p>
          <p className="text-xs text-gray-500">{form.langfuseConfigured ? t('copilot.langfuseConfigured') : t('copilot.langfuseOptional')}</p>
        </div>
        {message && <p className={`text-sm ${message.ok ? 'text-emerald-700' : 'text-red-600'}`}>{message.text}</p>}
        <button disabled={busy} className="px-4 py-2 bg-brand-600 text-white rounded-lg text-sm disabled:opacity-50">{t('common.save')}</button>
      </form>
    </section>
  );
}
