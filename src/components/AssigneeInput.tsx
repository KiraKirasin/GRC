import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { apiFetch } from '../lib/api';

type DirectoryUser = { name: string; email: string };

let directoryRequest: Promise<DirectoryUser[]> | undefined;

function loadDirectory(): Promise<DirectoryUser[]> {
  directoryRequest ??= apiFetch('/api/assignees')
    .then(async response => {
      if (!response.ok) throw new Error('Unable to load assignees');
      return response.json() as Promise<DirectoryUser[]>;
    })
    .catch(error => {
      directoryRequest = undefined;
      throw error;
    });
  return directoryRequest;
}

interface Props {
  value: string;
  onChange: (value: string) => void;
  className?: string;
  placeholder?: string;
  id?: string;
  disabled?: boolean;
}

export default function AssigneeInput({ value, onChange, className, placeholder, id, disabled = false }: Props) {
  const { t } = useTranslation();
  const [users, setUsers] = useState<DirectoryUser[]>([]);
  const [focused, setFocused] = useState(false);

  useEffect(() => {
    let active = true;
    void loadDirectory()
      .then(data => { if (active) setUsers(data); })
      .catch(() => { if (active) setUsers([]); });
    return () => { active = false; };
  }, []);

  const query = value.trim().toLocaleLowerCase();
  const matches = query
    ? users.filter(user => user.name.toLocaleLowerCase().startsWith(query) || user.email.toLocaleLowerCase().startsWith(query)).slice(0, 8)
    : [];
  const isRegisteredEmail = users.some(user => user.email.toLocaleLowerCase() === query);
  const isExternalEmail = query.includes('@') && !isRegisteredEmail;

  return (
    <div className="w-full">
      <div className="relative">
        <input
          id={id}
          type="text"
          disabled={disabled}
          autoComplete="off"
          value={value}
          onChange={event => onChange(event.target.value)}
          onFocus={() => setFocused(true)}
          onBlur={() => window.setTimeout(() => setFocused(false), 120)}
          placeholder={placeholder || t('assignee.searchPlaceholder')}
          className={className || 'w-full px-3 py-2 border border-gray-300 rounded-lg text-sm'}
          aria-autocomplete="list"
          aria-expanded={focused && matches.length > 0}
        />
        {focused && matches.length > 0 && (
          <ul className="absolute z-40 mt-1 max-h-52 w-full overflow-auto rounded border border-gray-200 bg-white py-1 shadow-lg" role="listbox">
            {matches.map(user => (
              <li key={user.email} role="option" aria-selected={user.email.toLocaleLowerCase() === query}>
                <button
                  type="button"
                  onMouseDown={event => event.preventDefault()}
                  onClick={() => { onChange(user.name); setFocused(false); }}
                    className="flex w-full flex-col px-3 py-2 text-left hover:bg-gray-50"
                >
                  <span className="text-sm text-gray-900">{user.name}</span>
                  <span className="text-xs text-gray-500">{user.email}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
      {isExternalEmail && (
        <p className="mt-1 text-xs text-amber-700" role="status">{t('assignee.externalWarning')}</p>
      )}
    </div>
  );
}