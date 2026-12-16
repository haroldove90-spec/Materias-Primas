import { RoleType, User } from '../types';

export const ALL_ROLE_TYPES: RoleType[] = [
  'admin',
  'production',
  'warehouse',
  'sales',
  'delivery',
  'hr',
  'tracking',
];

export const ROLE_PERMISSION_PREFIX = 'role:';

export const ROLE_DISPLAY_META: Record<
  RoleType,
  { label: string; shortLabel: string; badgeClass: string }
> = {
  admin: {
    label: 'Administrador',
    shortLabel: 'Admin',
    badgeClass: 'bg-amber-100 text-amber-900 border-amber-300',
  },
  production: {
    label: 'Producción',
    shortLabel: 'Producción',
    badgeClass: 'bg-cyan-100 text-cyan-900 border-cyan-300',
  },
  warehouse: {
    label: 'Almacén',
    shortLabel: 'Almacén',
    badgeClass: 'bg-orange-100 text-orange-900 border-orange-300',
  },
  sales: {
    label: 'Ventas',
    shortLabel: 'Ventas',
    badgeClass: 'bg-purple-100 text-purple-900 border-purple-300',
  },
  delivery: {
    label: 'Reparto',
    shortLabel: 'Reparto',
    badgeClass: 'bg-blue-100 text-blue-900 border-blue-300',
  },
  hr: {
    label: 'Recursos Humanos',
    shortLabel: 'RH',
    badgeClass: 'bg-teal-100 text-teal-900 border-teal-300',
  },
  tracking: {
    label: 'Rastreo GPS',
    shortLabel: 'Rastreo',
    badgeClass: 'bg-emerald-100 text-emerald-900 border-emerald-300',
  },
};

export function isValidRoleType(val: unknown): val is RoleType {
  return typeof val === 'string' && (ALL_ROLE_TYPES as string[]).includes(val);
}

/**
 * Strips internal multi-role persistence tokens (`role:*`) from permissions array for clean UI display.
 */
export function stripRoleTokens(permissions?: unknown): string[] {
  if (!Array.isArray(permissions)) return [];
  return permissions
    .filter((p): p is string => typeof p === 'string' && !p.startsWith(ROLE_PERMISSION_PREFIX));
}

/**
 * Extracts all explicitly assigned roles from a raw Supabase or local User record.
 * Always includes the primary `role` first, plus any valid entries in `roles` or `role:*` tokens in `permissions`.
 */
export function extractRolesFromUserRecord(raw?: {
  role?: unknown;
  roles?: unknown;
  permissions?: unknown;
} | null): RoleType[] {
  if (!raw) return [];
  const primary: RoleType = isValidRoleType(raw.role) ? raw.role : 'sales';
  const result: RoleType[] = [primary];

  const addIfValid = (candidate: unknown) => {
    if (isValidRoleType(candidate) && !result.includes(candidate)) {
      result.push(candidate);
    }
  };

  if (Array.isArray(raw.roles)) {
    raw.roles.forEach(addIfValid);
  }

  if (Array.isArray(raw.permissions)) {
    raw.permissions.forEach((p) => {
      if (typeof p === 'string' && p.startsWith(ROLE_PERMISSION_PREFIX)) {
        addIfValid(p.slice(ROLE_PERMISSION_PREFIX.length));
      }
    });
  }

  return result;
}

/**
 * Encodes clean permissions + additional role tokens (`role:<extra>`) into `permissions` JSONB
 * so multi-role assignments sync seamlessly with Supabase Cloud without requiring schema changes.
 */
export function encodePermissionsWithRoles(
  permissions: string[] | undefined,
  primaryRole: RoleType,
  roles?: RoleType[]
): string[] {
  const cleanPerms = stripRoleTokens(permissions);
  const explicitRoles = extractRolesFromUserRecord({ role: primaryRole, roles });
  const extraTokens = explicitRoles
    .filter((r) => r !== primaryRole)
    .map((r) => `${ROLE_PERMISSION_PREFIX}${r}`);
  return Array.from(new Set([...cleanPerms, ...extraTokens]));
}

/**
 * Returns the explicit list of roles assigned to a user (primary role first).
 */
export function getUserExplicitRoles(user?: Partial<User> | null): RoleType[] {
  return extractRolesFromUserRecord(user);
}

/**
 * Returns true if the user has Administrator access (either as primary role or additional role).
 */
export function isUserAdmin(user?: Partial<User> | null): boolean {
  if (!user) return false;
  return getUserExplicitRoles(user).includes('admin');
}

/**
 * Returns all roles the user is authorized to open and switch between inside their dashboard.
 * Administrators automatically have access to all 7 operational roles.
 */
export function getUserAccessibleRoles(user?: Partial<User> | null): RoleType[] {
  if (!user) return [];
  const explicit = getUserExplicitRoles(user);
  if (explicit.includes('admin')) {
    return [...ALL_ROLE_TYPES];
  }
  return explicit;
}

/**
 * Checks whether a user can log into or switch to the requested role.
 */
export function userCanAccessRole(user: Partial<User> | null | undefined, targetRole: RoleType): boolean {
  return getUserAccessibleRoles(user).includes(targetRole);
}

/**
 * Formats a user's assigned roles as a readable comma-separated Spanish string.
 */
export function formatUserRolesList(user?: Partial<User> | null): string {
  return getUserExplicitRoles(user)
    .map((r) => ROLE_DISPLAY_META[r]?.label || r)
    .join(', ');
}
