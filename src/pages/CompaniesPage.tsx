import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { usePermission } from '../context/AuthContext';
import { useCompanyDirectory } from '../context/CompanyContext';
import { apiFetch } from '../lib/api';
import type { Company } from '../types';

const EMPTY_FORM = { legalName: '', country: '', city: '', address: '', management: '' };

export default function CompaniesPage() {
  const { t } = useTranslation();
  const canManage = usePermission('users:manage');
  const { companies, refreshCompanies } = useCompanyDirectory();
  const [editing, setEditing] = useState<Company | null>(null);
  const [creating, setCreating] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  if (!canManage) {
    return <div className="py-16 text-center text-gray-500">{t('auth.accessDenied')}</div>;
  }

  const openCreate = () => {
    setEditing(null);
    setCreating(true);
    setForm(EMPTY_FORM);
    setError('');
    setMessage('');
  };

  const openEdit = (company: Company) => {
    setEditing(company);
    setCreating(true);
    setForm({
      legalName: company.legalName,
      country: company.country,
      city: company.city,
      address: company.address,
      management: company.management,
    });
    setError('');
    setMessage('');
  };

  const save = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSaving(true);
    setError('');
    setMessage('');
    try {
      const response = await apiFetch(editing ? `/api/companies/${editing.id}` : '/api/companies', {
        method: editing ? 'PATCH' : 'POST',
        body: JSON.stringify(form),
      });
      const body = await response.json().catch(() => ({})) as { error?: string };
      if (!response.ok) throw new Error(body.error || t('companies.saveFailed'));
      await refreshCompanies();
      setCreating(false);
      setEditing(null);
      setMessage(editing ? t('companies.updated') : t('companies.created'));
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : t('companies.saveFailed'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-2xl font-bold text-gray-900">{t('companies.title')}</h2>
          <p className="mt-1 text-sm text-gray-500">{t('companies.description')}</p>
        </div>
        {!creating && (
          <button type="button" onClick={openCreate} className="rounded bg-brand-600 px-4 py-2 text-sm font-medium text-white hover:bg-brand-700">
            + {t('companies.add')}
          </button>
        )}
      </div>

      {(message || error) && (
        <p role="status" className={`rounded px-3 py-2 text-sm ${error ? 'bg-red-50 text-red-700' : 'bg-emerald-50 text-emerald-700'}`}>
          {error || message}
        </p>
      )}

      {creating && (
        <form onSubmit={event => void save(event)} className="space-y-4 border border-gray-200 bg-white p-5 rounded-lg">
          <h3 className="font-semibold text-gray-900">{editing ? t('companies.edit') : t('companies.add')}</h3>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <label className="text-sm font-medium text-gray-700">
              {t('companies.legalName')} *
              <input required maxLength={200} value={form.legalName} onChange={event => setForm({ ...form, legalName: event.target.value })} className="mt-1 w-full rounded border border-gray-300 px-3 py-2 text-sm" />
            </label>
            <label className="text-sm font-medium text-gray-700">
              {t('companies.country')}
              <input value={form.country} onChange={event => setForm({ ...form, country: event.target.value })} className="mt-1 w-full rounded border border-gray-300 px-3 py-2 text-sm" />
            </label>
            <label className="text-sm font-medium text-gray-700">
              {t('companies.city')}
              <input value={form.city} onChange={event => setForm({ ...form, city: event.target.value })} className="mt-1 w-full rounded border border-gray-300 px-3 py-2 text-sm" />
            </label>
            <label className="text-sm font-medium text-gray-700">
              {t('companies.address')}
              <input value={form.address} onChange={event => setForm({ ...form, address: event.target.value })} className="mt-1 w-full rounded border border-gray-300 px-3 py-2 text-sm" />
            </label>
            <label className="text-sm font-medium text-gray-700 md:col-span-2">
              {t('companies.management')}
              <textarea rows={3} value={form.management} onChange={event => setForm({ ...form, management: event.target.value })} className="mt-1 w-full rounded border border-gray-300 px-3 py-2 text-sm" />
            </label>
          </div>
          {error && <p className="text-sm text-red-600">{error}</p>}
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => { setCreating(false); setEditing(null); setError(''); }} className="px-4 py-2 text-sm text-gray-600">{t('common.cancel')}</button>
            <button type="submit" disabled={saving} className="rounded bg-brand-600 px-4 py-2 text-sm text-white disabled:opacity-50">
              {saving ? t('common.saving') : t('common.save')}
            </button>
          </div>
        </form>
      )}

      <div className="overflow-x-auto border border-gray-200 bg-white rounded-lg">
        <table className="min-w-full text-sm">
          <thead className="bg-gray-50 text-left text-gray-600">
            <tr>
              <th className="px-4 py-3">{t('companies.legalName')}</th>
              <th className="px-4 py-3">{t('companies.country')}</th>
              <th className="px-4 py-3">{t('companies.city')}</th>
              <th className="px-4 py-3">{t('companies.address')}</th>
              <th className="px-4 py-3">{t('companies.management')}</th>
              <th className="px-4 py-3">{t('common.actions')}</th>
            </tr>
          </thead>
          <tbody>
            {companies.map(company => (
              <tr key={company.id} className="border-t border-gray-100 align-top">
                <td className="px-4 py-3 font-medium text-gray-900">{company.legalName}</td>
                <td className="px-4 py-3">{company.country || '—'}</td>
                <td className="px-4 py-3">{company.city || '—'}</td>
                <td className="px-4 py-3">{company.address || '—'}</td>
                <td className="px-4 py-3 whitespace-pre-wrap">{company.management || '—'}</td>
                <td className="px-4 py-3">
                  <button type="button" onClick={() => openEdit(company)} className="text-brand-700 hover:underline">{t('common.edit')}</button>
                </td>
              </tr>
            ))}
            {companies.length === 0 && <tr><td colSpan={6} className="px-4 py-8 text-center text-gray-500">{t('companies.empty')}</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}
