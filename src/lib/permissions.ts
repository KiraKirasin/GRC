export const USER_ROLES = [
  'admin',
  'auditor',
  'approver',
  'implementer',
  'reviewer',
  'control_owner',
  'app_manager',
] as const;
export type UserRole = (typeof USER_ROLES)[number];

export const COMPANIES = [
  'NovaPay LLC',
  'Novapay Solutions',
  'Novapay Moldova',
  'NovaPay EU UAB',
] as const;

export type CompanyName = string;

/** Per-company role assignment. Missing key = no access. */
export type CompanyAccessMap = Partial<Record<CompanyName, UserRole>>;

export const PERMISSIONS = {
  'app:read': ['admin', 'auditor', 'approver', 'implementer', 'reviewer', 'control_owner', 'app_manager'],
  'controls:write': ['admin', 'approver', 'implementer', 'auditor'],
  'controls:delete': ['admin', 'approver', 'auditor'],
  'controls:approve': ['admin', 'approver', 'auditor'],
  'controls:review': ['admin', 'reviewer', 'auditor'],
  'projects:write': ['admin', 'approver', 'implementer'],
  'projects:delete': ['admin', 'approver'],
  'project-controls:write': ['admin', 'implementer', 'approver', 'control_owner', 'auditor'],
  'project-controls:review': ['admin', 'reviewer', 'approver', 'auditor'],
  'project-controls:attachments': ['admin', 'implementer', 'control_owner', 'auditor'],
  'project-controls:approve': ['admin', 'approver', 'auditor'],
  'tasks:write': ['admin', 'implementer', 'approver', 'auditor'],
  'policies:write': ['admin', 'approver', 'implementer', 'auditor'],
  'documents:write': ['admin', 'auditor'],
  'systems-registry:read': ['admin', 'auditor', 'approver', 'implementer', 'reviewer', 'control_owner', 'app_manager'],
  'systems-registry:write': ['admin', 'app_manager'],
  'systems-registry:link': ['admin', 'app_manager', 'approver', 'auditor', 'implementer', 'control_owner'],
  'users:manage': ['admin'],
  'email-templates:read': ['admin'],
  'email-templates:write': ['admin'],
  'audit:read': ['admin', 'auditor'],
  'copilot:use': ['admin', 'auditor', 'approver', 'implementer', 'reviewer', 'control_owner', 'app_manager'],
  'copilot:admin': ['admin'],
} as const satisfies Record<string, readonly UserRole[]>;

export type Permission = keyof typeof PERMISSIONS;

export const ROLE_CAPABILITY_MATRIX: {
  key: 'readAll' | 'manageUsers' | 'readAudit' | 'writeDelete';
  admin: boolean | string;
  approver: boolean | string;
  implementer: boolean | string;
  reviewer: boolean | string;
  auditor: boolean | string;
  control_owner: boolean | string;
  app_manager: boolean | string;
}[] = [
  {
    key: 'readAll',
    admin: true,
    approver: true,
    implementer: true,
    reviewer: true,
    auditor: true,
    control_owner: 'ownControls',
    app_manager: true,
  },
  {
    key: 'manageUsers',
    admin: true,
    approver: false,
    implementer: false,
    reviewer: false,
    auditor: false,
    control_owner: false,
    app_manager: false,
  },
  {
    key: 'readAudit',
    admin: true,
    approver: false,
    implementer: false,
    reviewer: false,
    auditor: true,
    control_owner: false,
    app_manager: false,
  },
  {
    key: 'writeDelete',
    admin: true,
    approver: 'most',
    implementer: 'createEdit',
    reviewer: 'review',
    auditor: 'controlsPoliciesTasks',
    control_owner: 'ownControlsEdit',
    app_manager: 'systemsRegistry',
  },
];

const ROLE_RANK: Record<UserRole, number> = {
  admin: 7,
  approver: 6,
  app_manager: 5,
  implementer: 4,
  reviewer: 3,
  auditor: 2,
  control_owner: 1,
};

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  /** Highest privilege among company roles (derived). */
  role: UserRole;
  /** Per-company roles. */
  companies: CompanyAccessMap;
  active: boolean;
  mustChangePassword: boolean;
  createdAt: string;
  updatedAt: string;
}

export function isUserRole(value: string): value is UserRole {
  return (USER_ROLES as readonly string[]).includes(value);
}

export function isCompanyName(value: string): value is CompanyName {
  return typeof value === 'string' && value.trim().length > 0 && value.length <= 200;
}

export function roleHasPermission(role: UserRole, permission: Permission): boolean {
  return (PERMISSIONS[permission] as readonly string[]).includes(role);
}

export function roleLabel(role: UserRole): string {
  return role
    .split('_')
    .map(part => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

export function primaryRoleFromAccess(access: CompanyAccessMap): UserRole {
  let best: UserRole | null = null;
  for (const role of Object.values(access)) {
    if (!role || !isUserRole(role)) continue;
    if (!best || ROLE_RANK[role] > ROLE_RANK[best]) best = role;
  }
  return best || 'auditor';
}

export function companyNamesFromAccess(access: CompanyAccessMap): CompanyName[] {
  return Object.entries(access)
    .filter(([company, role]) => isCompanyName(company) && typeof role === 'string' && isUserRole(role))
    .map(([company]) => company)
    .sort((a, b) => a.localeCompare(b));
}

export function roleForCompany(access: CompanyAccessMap, company: string): UserRole | null {
  if (!isCompanyName(company)) return null;
  const role = access[company];
  return role && isUserRole(role) ? role : null;
}

export function accessHasPermission(
  access: CompanyAccessMap,
  permission: Permission,
  company?: string,
): boolean {
  if (company) {
    const role = roleForCompany(access, company);
    return role ? roleHasPermission(role, permission) : false;
  }
  return Object.values(access).some(
    role => role && isUserRole(role) && roleHasPermission(role, permission),
  );
}

/** Normalize companies whether stored as map or legacy string[]. */
export function normalizeUserAccess(user: AuthUser): CompanyAccessMap {
  const raw = user.companies as unknown;
  if (!raw) return {};
  if (Array.isArray(raw)) {
    const access: CompanyAccessMap = {};
    const fallback = isUserRole(user.role) ? user.role : 'auditor';
    for (const item of raw) {
      if (typeof item === 'string' && isCompanyName(item)) access[item] = fallback;
    }
    return access;
  }
  if (typeof raw === 'object') {
    const access: CompanyAccessMap = {};
    for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
      if (isCompanyName(key) && typeof value === 'string' && isUserRole(value)) {
        access[key] = value;
      }
    }
    return access;
  }
  return {};
}

export function userCanAccessCompany(user: AuthUser | null | undefined, company: string): boolean {
  if (!user) return false;
  if (user.role === 'admin') return true;
  return roleForCompany(normalizeUserAccess(user), company) !== null;
}

export function userHasPermission(
  user: AuthUser | null | undefined,
  permission: Permission,
  company?: string,
): boolean {
  if (!user) return false;
  // Primary role (e.g. admin) always counts — covers stale sessions & empty maps
  if (isUserRole(user.role) && roleHasPermission(user.role, permission)) {
    if (!company) return true;
    // Company-scoped: admin still has all companies
    if (user.role === 'admin') return true;
  }
  return accessHasPermission(normalizeUserAccess(user), permission, company);
}

/** Can user link IS Registry entries into a project scope? */
export function canLinkRegistryToProject(
  user: AuthUser | null | undefined,
  projectCompany?: string,
): boolean {
  if (!user || !projectCompany) return false;
  if (user.role === 'admin') return true;
  const access = normalizeUserAccess(user);
  return (
    accessHasPermission(access, 'systems-registry:link', projectCompany) ||
    accessHasPermission(access, 'projects:write', projectCompany) ||
    accessHasPermission(access, 'project-controls:write', projectCompany)
  );
}

export function actsAsControlOwner(user: AuthUser | null | undefined): boolean {
  if (!user) return false;
  if (user.role === 'control_owner') return true;
  const roles = Object.values(normalizeUserAccess(user));
  return roles.length > 0 && roles.every((r) => r === 'control_owner');
}

export function userOwnsControl(
  user: AuthUser | null | undefined,
  control: { owner?: string | null; accessList?: unknown },
): boolean {
  if (!user) return false;
  const email = user.email.trim().toLowerCase();
  const name = user.name.trim().toLowerCase();
  const owner = String(control.owner || '').trim().toLowerCase();
  if (owner && (owner === email || owner === name)) return true;

  let list: unknown[] = [];
  if (typeof control.accessList === 'string') {
    try {
      const parsed = JSON.parse(control.accessList);
      list = Array.isArray(parsed) ? parsed : [];
    } catch {
      list = [];
    }
  } else if (Array.isArray(control.accessList)) {
    list = control.accessList;
  }

  return list.some((entry) => {
    if (!entry || typeof entry !== 'object') return false;
    const row = entry as { email?: unknown; role?: unknown; name?: unknown };
    const entryEmail = typeof row.email === 'string' ? row.email.trim().toLowerCase() : '';
    const entryName = typeof row.name === 'string' ? row.name.trim().toLowerCase() : '';
    const role = typeof row.role === 'string' ? row.role.trim().toLowerCase() : '';
    if (entryEmail && entryEmail === email) {
      return !role || role === 'owner' || role === 'control_owner';
    }
    if (entryName && entryName === name && (!role || role === 'owner' || role === 'control_owner')) {
      return true;
    }
    return false;
  });
}
