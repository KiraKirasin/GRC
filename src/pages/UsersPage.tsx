import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { apiFetch } from '../lib/api';
import { useAuth, usePermission } from '../context/AuthContext';
import { useCompanyDirectory } from '../context/CompanyContext';
import {
  ROLE_CAPABILITY_MATRIX,
  USER_ROLES,
  companyNamesFromAccess,
  type AuthUser,
  type CompanyAccessMap,
  type CompanyName,
  type UserRole,
} from '../lib/permissions';

type FormCompanyRoles = Record<CompanyName, UserRole | ''>;

const emptyCompanyRoles = (companies: string[]): FormCompanyRoles =>
  Object.fromEntries(companies.map(company => [company, ''])) as FormCompanyRoles;

const emptyForm = (companies: string[]) => ({
  email: '',
  name: '',
  password: '',
  companyRoles: emptyCompanyRoles(companies),
  active: true,
});

function capabilityCell(value: boolean | string, t: (k: string) => string) {
  if (value === true) return <span className="text-emerald-600 font-medium">✓</span>;
  if (value === false) return <span className="text-gray-300">✗</span>;
  return <span className="text-xs text-amber-700 bg-amber-50 px-1.5 py-0.5 rounded">{t(`auth.cap.${value}`)}</span>;
}

function toAccessMap(roles: FormCompanyRoles): CompanyAccessMap {
  const access: CompanyAccessMap = {};
  for (const [company, role] of Object.entries(roles)) {
    if (role) access[company] = role;
  }
  return access;
}

function fromAccessMap(access: CompanyAccessMap | undefined, companies: string[]): FormCompanyRoles {
  const roles = emptyCompanyRoles([...new Set([...companies, ...Object.keys(access || {})])]);
  for (const company of Object.keys(roles)) {
    const role = access?.[company];
    roles[company] = role || '';
  }
  return roles;
}

export default function UsersPage() {
  const { t } = useTranslation();
  const canManage = usePermission('users:manage');
  const { user: currentUser } = useAuth();
  const { companyNames } = useCompanyDirectory();
  const [users, setUsers] = useState<AuthUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<AuthUser | null>(null);
  const [saving, setSaving] = useState(false);
  const [resendingWelcome, setResendingWelcome] = useState(false);
  const [form, setForm] = useState(() => emptyForm(companyNames));
  const [deleteTarget, setDeleteTarget] = useState<AuthUser | null>(null);
  const [deleting, setDeleting] = useState(false);

  const loadUsers = async () => {
    setLoading(true);
    try {
      const res = await apiFetch('/api/users');
      if (!res.ok) throw new Error('Failed to load users');
      setUsers(await res.json());
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load users');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (canManage) loadUsers();
  }, [canManage]);

  if (!canManage) {
    return (
      <div className="text-center py-16">
        <p className="text-gray-500">{t('auth.accessDenied')}</p>
      </div>
    );
  }

  const openCreate = () => {
    setEditing(null);
    setForm(emptyForm(companyNames));
    setShowForm(true);
    setError('');
    setSuccess('');
  };

  const openEdit = (user: AuthUser) => {
    setEditing(user);
    setForm({
      email: user.email,
      name: user.name,
      password: '',
      companyRoles: fromAccessMap(user.companies, companyNames),
      active: user.active,
    });
    setShowForm(true);
    setError('');
    setSuccess('');
  };

  const setCompanyRole = (company: CompanyName, role: UserRole | '') => {
    setForm(f => ({
      ...f,
      companyRoles: { ...f.companyRoles, [company]: role },
    }));
  };

  const closeForm = () => {
    setShowForm(false);
    setEditing(null);
    setError('');
    setForm(emptyForm(companyNames));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccess('');
    const companies = toAccessMap(form.companyRoles);
    if (companyNamesFromAccess(companies).length === 0) {
      setError(t('auth.selectCompanyRequired'));
      return;
    }

    setSaving(true);
    try {
      if (editing) {
        const body: Record<string, unknown> = {
          name: form.name,
          companies,
          active: form.active,
        };
        if (form.password.trim()) body.password = form.password;
        const res = await apiFetch(`/api/users/${editing.id}`, {
          method: 'PATCH',
          body: JSON.stringify(body),
        });
        if (!res.ok) {
          const data = await res.json().catch(() => ({}));
          setError(data.error || t('auth.updateFailed'));
          return;
        }
        setSuccess(t('auth.updateSuccess'));
      } else {
        const res = await apiFetch('/api/users', {
          method: 'POST',
          body: JSON.stringify({
            email: form.email,
            name: form.name,
            companies,
          }),
        });
        if (!res.ok) {
          const data = await res.json().catch(() => ({}));
          setError(data.error || t('auth.createFailed'));
          return;
        }
        const data = await res.json().catch(() => ({}));
        setSuccess(data.welcomeEmailSent ? t('auth.createSuccess') : t('auth.createSuccessEmailNotSent'));
      }

      await loadUsers();
      setTimeout(() => closeForm(), 400);
    } finally {
      setSaving(false);
    }
  };

  const toggleActive = async (user: AuthUser) => {
    setError('');
    const res = await apiFetch(`/api/users/${user.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ active: !user.active }),
    });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      setError(data.error || t('auth.updateFailed'));
      return;
    }
    loadUsers();
  };

  const resendWelcome = async () => {
    if (!editing || !window.confirm(t('auth.resendWelcomeConfirm', { email: editing.email }))) return;
    setError('');
    setSuccess('');
    setResendingWelcome(true);
    try {
      const res = await apiFetch(`/api/users/${editing.id}/resend-welcome`, { method: 'POST' });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || t('auth.resendWelcomeFailed'));
        return;
      }
      setSuccess(t('auth.resendWelcomeSuccess', { email: editing.email }));
      await loadUsers();
    } catch {
      setError(t('auth.resendWelcomeFailed'));
    } finally {
      setResendingWelcome(false);
    }
  };

  const confirmDelete = (user: AuthUser) => {
    setDeleteTarget(user);
    setError('');
  };

  const cancelDelete = () => {
    setDeleteTarget(null);
    setError('');
  };

  const deleteUser = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    setError('');
    setSuccess('');
    try {
      const res = await apiFetch(`/api/users/${deleteTarget.id}`, { method: 'DELETE' });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || t('auth.deleteFailed'));
        return;
      }
      setDeleteTarget(null);
      setSuccess(t('auth.deleteSuccess'));
      await loadUsers();
    } catch {
      setError(t('auth.deleteFailed'));
    } finally {
      setDeleting(false);
    }
  };

  const companyLabel = (c: string) => t(`auth.companies.${c}`, { defaultValue: c });

  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <div>
          <h2 className="text-2xl font-bold text-gray-900">{t('auth.usersTitle')}</h2>
          <p className="text-sm text-gray-500 mt-1">{t('auth.usersDescription')}</p>
        </div>
        <button
          onClick={openCreate}
          className="px-4 py-2 bg-brand-600 text-white rounded-lg hover:bg-brand-700 text-sm font-medium"
        >
          + {t('auth.addUser')}
        </button>
      </div>

      {error && !showForm && <p className="text-sm text-red-600 mb-4">{error}</p>}
      {success && !showForm && <p className="text-sm text-emerald-600 mb-4">{success}</p>}

      <div className="bg-white rounded-xl shadow-sm border border-gray-200 overflow-x-auto mb-6">
        <div className="px-4 py-3 border-b border-gray-100">
          <h3 className="text-sm font-semibold text-gray-900">{t('auth.permissionsMatrix')}</h3>
          <p className="text-xs text-gray-500 mt-0.5">{t('auth.permissionsMatrixHint')}</p>
        </div>
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-gray-200 bg-gray-50">
              <th className="text-left py-2.5 px-4 text-gray-500 font-medium">{t('auth.permission')}</th>
              {USER_ROLES.map(role => (
                <th key={role} className="text-center py-2.5 px-3 text-gray-500 font-medium capitalize">{role}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {ROLE_CAPABILITY_MATRIX.map(row => (
              <tr key={row.key} className="border-b border-gray-100">
                <td className="py-2.5 px-4 text-gray-800">{t(`auth.cap.${row.key}`)}</td>
                {USER_ROLES.map(role => (
                  <td key={role} className="py-2.5 px-3 text-center">
                    {capabilityCell(row[role], t)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {loading ? (
        <p className="text-gray-500">{t('common.loading')}</p>
      ) : (
        <div className="bg-white rounded-xl shadow-sm border border-gray-200 overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-gray-200 bg-gray-50">
                <th className="text-left py-3 px-4 text-gray-500 font-medium">{t('auth.name')}</th>
                <th className="text-left py-3 px-4 text-gray-500 font-medium">{t('auth.email')}</th>
                <th className="text-left py-3 px-4 text-gray-500 font-medium">{t('auth.companiesLabel')}</th>
                <th className="text-left py-3 px-4 text-gray-500 font-medium">{t('common.status')}</th>
                <th className="text-left py-3 px-4 text-gray-500 font-medium">{t('common.actions')}</th>
              </tr>
            </thead>
            <tbody>
              {users.map(u => {
                const assigned = companyNamesFromAccess(u.companies || {});
                return (
                  <tr key={u.id} className="border-b border-gray-100 hover:bg-gray-50/80">
                    <td className="py-3 px-4 font-medium text-gray-900">{u.name}</td>
                    <td className="py-3 px-4 text-gray-600">{u.email}</td>
                    <td className="py-3 px-4">
                      <div className="flex flex-wrap gap-1">
                        {assigned.map(c => (
                          <span key={c} className="text-[10px] px-1.5 py-0.5 rounded bg-gray-100 text-gray-700">
                            {companyLabel(c)}
                            <span className="text-brand-700 font-medium"> · {t(`auth.roles.${u.companies[c]}`, { defaultValue: u.companies[c] })}</span>
                          </span>
                        ))}
                        {!assigned.length && (
                          <span className="text-xs text-red-500">{t('auth.noCompanies')}</span>
                        )}
                      </div>
                    </td>
                    <td className="py-3 px-4">
                      <span className={`px-2 py-0.5 rounded text-xs ${u.active ? 'bg-emerald-100 text-emerald-700' : 'bg-gray-100 text-gray-600'}`}>
                        {u.active ? t('auth.active') : t('auth.inactive')}
                      </span>
                    </td>
                    <td className="py-3 px-4">
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => openEdit(u)}
                          className="px-2.5 py-1 text-xs font-medium rounded-lg bg-brand-600 text-white hover:bg-brand-700"
                        >
                          {t('auth.editAccess')}
                        </button>
                        <button
                          type="button"
                          onClick={() => toggleActive(u)}
                          className="px-2.5 py-1 text-xs font-medium rounded-lg border border-gray-200 text-gray-600 hover:bg-gray-50"
                        >
                          {u.active ? t('auth.deactivate') : t('auth.activate')}
                        </button>
                        {u.id !== currentUser?.id && (
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(u)}
                            className="px-2.5 py-1 text-xs font-medium rounded-lg text-red-600 border border-red-200 hover:bg-red-50"
                          >
                            {t('common.delete')}
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {showForm && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 p-4 overflow-y-auto">
          <div className="bg-white rounded-xl shadow-xl w-full max-w-xl p-6 my-8">
            <div className="flex items-start justify-between mb-4 gap-3">
              <div>
                <h3 className="text-lg font-semibold text-gray-900">
                  {editing ? t('auth.editUserAccess') : t('auth.addUser')}
                </h3>
                {editing && (
                  <p className="text-xs text-gray-500 mt-1">{editing.email}</p>
                )}
              </div>
              <button type="button" onClick={closeForm} className="text-gray-400 hover:text-gray-600 text-xl leading-none">&times;</button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">{t('auth.name')}</label>
                <input
                  type="text"
                  value={form.name}
                  onChange={e => setForm(f => ({ ...f, name: e.target.value }))}
                  required
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm"
                />
              </div>

              {!editing && (
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">{t('auth.email')}</label>
                  <input
                    type="email"
                    value={form.email}
                    onChange={e => setForm(f => ({ ...f, email: e.target.value }))}
                    required
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm"
                  />
                </div>
              )}

              {editing ? (
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">{t('auth.passwordOptional')}</label>
                  <input
                    type="password"
                    value={form.password}
                    onChange={e => setForm(f => ({ ...f, password: e.target.value }))}
                    minLength={form.password ? 8 : undefined}
                    autoComplete="new-password"
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm"
                  />
                  <p className="text-xs text-gray-500 mt-1">{t('auth.adminPasswordResetHint')}</p>
                  <button
                    type="button"
                    onClick={() => void resendWelcome()}
                    disabled={resendingWelcome || !editing.active}
                    className="mt-2 px-3 py-1.5 text-xs font-medium border border-gray-300 rounded-lg text-gray-700 hover:bg-gray-50 disabled:opacity-50"
                  >
                    {resendingWelcome ? t('common.loading') : t('auth.resendWelcome')}
                  </button>
                  {!editing.active && <p className="text-xs text-amber-700 mt-1">{t('auth.resendWelcomeInactive')}</p>}
                </div>
              ) : (
                <p className="text-xs text-gray-500">{t('auth.createSuccessEmailHint')}</p>
              )}

              <div className="border border-gray-200 rounded-lg p-3 bg-gray-50 space-y-3">
                <div>
                  <p className="text-sm font-semibold text-gray-900">{t('auth.companyAccessSection')}</p>
                  <p className="text-xs text-gray-500 mt-0.5">{t('auth.selectCompanies')}</p>
                </div>
                <div className="space-y-2">
                  {Object.keys(form.companyRoles).map(company => (
                    <div
                      key={company}
                      className="flex items-center gap-3 px-2.5 py-2 rounded-lg bg-white border border-gray-100"
                    >
                      <span className="flex-1 text-sm text-gray-800 min-w-0 truncate" title={companyLabel(company)}>
                        {companyLabel(company)}
                      </span>
                      <select
                        value={form.companyRoles[company]}
                        onChange={e => setCompanyRole(company, e.target.value as UserRole | '')}
                        className="w-40 shrink-0 px-2 py-1.5 border border-gray-300 rounded-lg text-sm bg-white"
                      >
                        <option value="">—</option>
                        {USER_ROLES.map(role => (
                          <option key={role} value={role}>
                            {t(`auth.roles.${role}`, { defaultValue: role })}
                          </option>
                        ))}
                      </select>
                    </div>
                  ))}
                </div>
              </div>

              {editing && (
                <label className="flex items-center gap-2 text-sm text-gray-700">
                  <input
                    type="checkbox"
                    checked={form.active}
                    onChange={e => setForm(f => ({ ...f, active: e.target.checked }))}
                    className="rounded border-gray-300 text-brand-600 focus:ring-brand-500"
                  />
                  {t('auth.active')}
                </label>
              )}

              {error && <p className="text-sm text-red-600">{error}</p>}
              {success && <p className="text-sm text-emerald-600">{success}</p>}

              <div className="flex justify-end gap-2 pt-1">
                <button type="button" onClick={closeForm} className="px-4 py-2 text-sm text-gray-600">
                  {t('common.cancel')}
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 text-sm bg-brand-600 text-white rounded-lg hover:bg-brand-700 disabled:opacity-50"
                >
                  {saving ? t('common.loading') : editing ? t('auth.saveAccess') : t('common.save')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {deleteTarget && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-xl shadow-xl w-full max-w-md p-6">
            <h3 className="text-lg font-semibold text-gray-900">{t('common.delete')}</h3>
            <p className="text-sm text-gray-600 mt-3">
              {t('auth.deleteUserConfirm', { name: deleteTarget.name, email: deleteTarget.email })}
            </p>
            <div className="flex justify-end gap-2 mt-6">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                disabled={deleting}
                className="px-4 py-2 text-sm text-gray-600"
              >
                {t('common.cancel')}
              </button>
              <button
                type="button"
                onClick={() => void deleteUser()}
                disabled={deleting}
                className="px-4 py-2 text-sm bg-red-600 text-white rounded-lg hover:bg-red-700 disabled:opacity-50"
              >
                {deleting ? t('common.loading') : t('common.delete')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
