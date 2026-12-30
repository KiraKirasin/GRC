import { useEffect, useRef, useState } from 'react';
import { Navigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useCompliance } from '../context/ComplianceContext';
import { usePermission } from '../context/AuthContext';
import { apiFetch } from '../lib/api';

export default function CopilotPage() {
  const { t } = useTranslation();
  const canUseCopilot = usePermission('copilot:use');
  const { chatMessages, addChatMessage, clearChat } = useCompliance();
  const [input, setInput] = useState('');
  const [attachments, setAttachments] = useState<File[]>([]);
  const [sending, setSending] = useState(false);
  const [provider, setProvider] = useState<'vertex_ai' | 'openai' | 'litellm' | 'local_fallback' | null>(null);
  const [models, setModels] = useState<Array<{ id: string; label: string; provider: string }>>([]);
  const [selectedModel, setSelectedModel] = useState('auto');
  const [allowModelSelection, setAllowModelSelection] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!canUseCopilot) return;
    void apiFetch('/api/copilot/status')
      .then(async (res) => {
        if (!res.ok) return;
        const data = await res.json();
        setProvider(data.provider);
        setModels(data.options || []);
        setAllowModelSelection(Boolean(data.allowUserSelection));
      })
      .catch(() => undefined);
  }, [canUseCopilot]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [chatMessages, sending]);

  if (!canUseCopilot) {
    return <Navigate to="/" replace />;
  }

  const askCopilot = async (text: string) => {
    const message = text.trim() || (attachments.length ? t('copilot.analyzeFilesPrompt') : '');
    if ((!message && attachments.length === 0) || sending) return;

    const attachmentNames = attachments.map(file => file.name);
    const displayMessage = attachmentNames.length
      ? `${message}\n${t('copilot.attachedFilesLabel')}: ${attachmentNames.join(', ')}`
      : message;
    addChatMessage({ role: 'user', content: displayMessage });
    setInput('');
    setSending(true);

    try {
      const history = chatMessages.slice(-12).map((m) => ({
        role: m.role,
        content: m.content,
      }));

      const body = new FormData();
      body.set('message', message);
      body.set('history', JSON.stringify(history));
      body.set('model', selectedModel);
      attachments.forEach(file => body.append('files', file));

      const res = await apiFetch('/api/copilot/chat', {
        method: 'POST',
        body,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || t('copilot.error'));
      }
      if (data.provider) setProvider(data.provider);
      addChatMessage({ role: 'assistant', content: data.reply || t('copilot.error') });
    } catch (err) {
      addChatMessage({
        role: 'assistant',
        content: err instanceof Error ? err.message : t('copilot.error'),
      });
    } finally {
      setSending(false);
    }
  };

  const handleSend = () => {
    void askCopilot(input);
  };

  const addAttachments = (files: FileList | null) => {
    if (!files) return;
    setAttachments(previous => {
      const next = [...previous];
      for (const file of Array.from(files)) {
        if (next.length >= 5) break;
        if (file.size > 5 * 1024 * 1024) continue;
        if (!next.some(item => item.name === file.name && item.size === file.size && item.lastModified === file.lastModified)) {
          next.push(file);
        }
      }
      return next;
    });
  };

  const providerLabel =
    provider === 'vertex_ai'
      ? t('copilot.providerVertex')
      : provider === 'openai'
      ? t('copilot.providerOpenAI')
      : provider === 'litellm'
      ? t('copilot.providerLiteLLM')
      : provider === 'local_fallback'
        ? t('copilot.providerLocal')
        : null;

  return (
    <div>
      <div className="flex items-center justify-between mb-6 gap-3 flex-wrap">
        <div>
          <h2 className="text-2xl font-bold text-gray-900">{t('copilot.title')}</h2>
          <p className="text-sm text-gray-500 mt-1">{t('copilot.description')}</p>
          {providerLabel && (
            <p className="text-xs text-gray-400 mt-1">{providerLabel}</p>
          )}
        </div>
        {(chatMessages.length > 0 || attachments.length > 0) && (
          <button
            onClick={() => { clearChat(); setAttachments([]); }}
            className="px-3 py-1.5 text-sm text-gray-500 hover:text-gray-700 border border-gray-300 rounded-lg"
          >
            {t('copilot.clearChat')}
          </button>
        )}
      </div>

      <div
        className="bg-white rounded-xl shadow-sm border border-gray-200 flex flex-col"
        style={{ height: 'calc(100vh - 240px)' }}
      >
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {chatMessages.map((msg) => (
            <div
              key={msg.id}
              className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
            >
              <div
                className={`max-w-[80%] rounded-xl px-4 py-3 ${
                  msg.role === 'user' ? 'bg-brand-600 text-white' : 'bg-gray-100 text-gray-900'
                }`}
              >
                <p className="text-sm whitespace-pre-wrap">{msg.content}</p>
                <p
                  className={`text-xs mt-1 ${
                    msg.role === 'user' ? 'text-brand-200' : 'text-gray-400'
                  }`}
                >
                  {new Date(msg.timestamp).toLocaleTimeString()}
                </p>
              </div>
            </div>
          ))}
          {sending && (
            <div className="flex justify-start">
              <div className="bg-gray-100 text-gray-500 rounded-xl px-4 py-3 text-sm">
                {t('copilot.thinking')}
              </div>
            </div>
          )}
          <div ref={bottomRef} />
        </div>

        <div className="border-t border-gray-200 p-4">
          {attachments.length > 0 && (
            <div className="mb-3 flex flex-wrap gap-2">
              {attachments.map((file, index) => (
                <span key={`${file.name}-${file.lastModified}`} className="inline-flex items-center gap-2 max-w-full rounded-md border border-gray-200 bg-gray-50 px-2.5 py-1.5 text-xs text-gray-700">
                  <span className="truncate">{file.name}</span>
                  <button
                    type="button"
                    onClick={() => setAttachments(previous => previous.filter((_, itemIndex) => itemIndex !== index))}
                    aria-label={t('copilot.removeAttachment', { name: file.name })}
                    className="shrink-0 text-gray-500 hover:text-red-600"
                  >
                    &times;
                  </button>
                </span>
              ))}
              <p className="w-full text-xs text-gray-400">{t('copilot.attachmentsRetainedHint')}</p>
            </div>
          )}
          <div className="flex gap-3">
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && !e.shiftKey && handleSend()}
              placeholder={t('copilot.placeholder')}
              disabled={sending}
              className="flex-1 px-4 py-2.5 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-brand-500 focus:border-brand-500 outline-none disabled:opacity-50"
            />
            <button
              onClick={handleSend}
              disabled={sending || (!input.trim() && attachments.length === 0)}
              className="px-5 py-2.5 bg-brand-600 text-white rounded-lg hover:bg-brand-700 text-sm font-medium disabled:opacity-50"
            >
              {t('copilot.send')}
            </button>
          </div>
          <label className="mt-3 inline-flex cursor-pointer items-center gap-2 text-sm text-gray-600 hover:text-gray-900">
            <span>{t('copilot.attachFiles')}</span>
            <input
              type="file"
              multiple
              accept=".txt,.md,.json,.csv,.xls,.xlsx"
              disabled={sending || attachments.length >= 5}
              onChange={event => { addAttachments(event.target.files); event.target.value = ''; }}
              className="sr-only"
            />
          </label>
        </div>
      </div>

      {allowModelSelection && models.length > 0 && (
        <div className="mb-3 flex items-center justify-end gap-2">
          <label className="text-sm text-gray-500">{t('copilot.model')}</label>
          <select value={selectedModel} onChange={e => setSelectedModel(e.target.value)} className="px-3 py-2 border border-gray-300 rounded-lg text-sm">
            <option value="auto">{t('copilot.autoModel')}</option>
            {models.map(model => <option key={model.id} value={model.id}>{model.label}</option>)}
          </select>
        </div>
      )}
    </div>
  );
}
