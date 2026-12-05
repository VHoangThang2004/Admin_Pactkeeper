import type {
  AdminPermissionKey,
  AuditLogSeverity,
  CounselRole,
  RoleDefinition,
} from '../types';

export interface PermissionDescriptor {
  key: AdminPermissionKey;
  label: string;
  group:
    | 'Server & Infrastructure'
    | 'Players & Balances'
    | 'Matches & Logs'
    | 'Balance & Versions'
    | 'Game Content & Economy'
    | 'Payments & Top-Up'
    | 'Support'
    | 'Security & Access';
  description: string;
  risk: AuditLogSeverity;
}

export const PERMISSION_CATALOG: PermissionDescriptor[] = [
  {
    key: 'dashboard.view',
    label: 'Dashboard & Server Health',
    group: 'Server & Infrastructure',
    description: 'CCU, server health, ports & diagnostics',
    risk: 'LOW',
  },
  {
    key: 'server.killswitch',
    label: 'Server Killswitches',
    group: 'Server & Infrastructure',
    description: 'Block login, queue & force stop',
    risk: 'CRITICAL',
  },
  {
    key: 'system.config',
    label: 'System Configuration',
    group: 'Server & Infrastructure',
    description: 'Maintenance, game ports, limits & flags',
    risk: 'CRITICAL',
  },
  {
    key: 'players.view',
    label: 'View Players',
    group: 'Players & Balances',
    description: 'Profiles, story & match history',
    risk: 'LOW',
  },
  {
    key: 'players.ban',
    label: 'Ban / Unban Players',
    group: 'Players & Balances',
    description: 'Suspend or restore accounts',
    risk: 'HIGH',
  },
  {
    key: 'treasury.adjust',
    label: 'Edit Player Economy & Stats',
    group: 'Players & Balances',
    description: 'Gold, Gems, stats, units & gear',
    risk: 'CRITICAL',
  },
  {
    key: 'matches.view',
    label: 'View Matches',
    group: 'Matches & Logs',
    description: 'Live & past match sessions',
    risk: 'LOW',
  },
  {
    key: 'matches.logs',
    label: 'View Server Logs',
    group: 'Matches & Logs',
    description: 'Read & export match server logs',
    risk: 'MEDIUM',
  },
  {
    key: 'balance.view',
    label: 'View Balance Analytics',
    group: 'Balance & Versions',
    description: 'Winrate, pickrate & patch stats',
    risk: 'LOW',
  },
  {
    key: 'balance.manage',
    label: 'Publish Game Versions',
    group: 'Balance & Versions',
    description: 'Version, download links & notes',
    risk: 'CRITICAL',
  },
  {
    key: 'rewards.view',
    label: 'View Quests & Rewards',
    group: 'Game Content & Economy',
    description: 'Browse quests & reward rules',
    risk: 'LOW',
  },
  {
    key: 'rewards.manage',
    label: 'Manage Quests & Rewards',
    group: 'Game Content & Economy',
    description: 'Create, edit & toggle rules',
    risk: 'HIGH',
  },
  {
    key: 'events.view',
    label: 'View Live Events',
    group: 'Game Content & Economy',
    description: 'View live events, schedules & cycles',
    risk: 'LOW',
  },
  {
    key: 'events.manage',
    label: 'Manage Live Events',
    group: 'Game Content & Economy',
    description: 'Activate, re-cycle & turn off events',
    risk: 'HIGH',
  },
  {
    key: 'shops.manage',
    label: 'Manage Gem Shops',
    group: 'Game Content & Economy',
    description: 'Schedule & edit shop items',
    risk: 'HIGH',
  },
  {
    key: 'gacha.manage',
    label: 'Manage Gacha Banners',
    group: 'Game Content & Economy',
    description: 'Banners, pity & reward pools',
    risk: 'HIGH',
  },
  {
    key: 'content.manage',
    label: 'Manage Game Content',
    group: 'Game Content & Economy',
    description: 'Units, gear, chapters & skills',
    risk: 'HIGH',
  },
  {
    key: 'payments.view',
    label: 'View PayOS Revenue',
    group: 'Payments & Top-Up',
    description: 'VND revenue, charts & receipts',
    risk: 'MEDIUM',
  },
  {
    key: 'payments.manage',
    label: 'Manage Top-Up Packs',
    group: 'Payments & Top-Up',
    description: 'Create, delete & toggle packs',
    risk: 'HIGH',
  },
  {
    key: 'support.chat',
    label: 'Live Support Desk (Chat & Tickets)',
    group: 'Support',
    description: 'Reply to live chat & resolve tickets',
    risk: 'LOW',
  },
  {
    key: 'security.accounts',
    label: 'Manage Staff Accounts',
    group: 'Security & Access',
    description: 'Create, lock & reset staff',
    risk: 'CRITICAL',
  },
  {
    key: 'security.roles',
    label: 'Manage Roles & Permissions',
    group: 'Security & Access',
    description: 'Edit RBAC permission matrix',
    risk: 'CRITICAL',
  },
  {
    key: 'security.audit',
    label: 'View Audit & Login Logs',
    group: 'Security & Access',
    description: 'Admin actions & login history',
    risk: 'HIGH',
  },
];

const ALL_PERMISSIONS: AdminPermissionKey[] = PERMISSION_CATALOG.map((p) => p.key);
const VALID_PERMISSION_SET = new Set<string>(ALL_PERMISSIONS);

export function sanitizePermissions(raw: unknown): AdminPermissionKey[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<AdminPermissionKey>();
  for (const item of raw) {
    if (typeof item === 'string' && VALID_PERMISSION_SET.has(item)) {
      seen.add(item as AdminPermissionKey);
    }
  }
  return Array.from(seen);
}

export const ADMIN_EXCLUSIVE_PERMISSIONS: AdminPermissionKey[] = [
  'security.accounts',
  'security.roles',
  'security.audit',
];

export function isAdminExclusivePermission(permission: AdminPermissionKey | string): boolean {
  return ADMIN_EXCLUSIVE_PERMISSIONS.includes(permission as AdminPermissionKey);
}

export const DEFAULT_ROLE_DEFINITIONS: RoleDefinition[] = [
  {
    id: 'role-admin',
    name: 'Admin',
    description: 'Full admin access & settings',
    permissions: ALL_PERMISSIONS,
    isSystemDefault: true,
    source: 'SYSTEM_DEFAULT',
  },
  {
    id: 'role-moderator',
    name: 'Moderator',
    description: 'Players, matches & bans',
    permissions: [
      'players.view',
      'players.ban',
      'matches.view',
      'balance.view',
      'rewards.view',
    ],
    isSystemDefault: true,
    source: 'SYSTEM_DEFAULT',
  },
  {
    id: 'role-tech-support',
    name: 'Technical Support',
    description: 'Server health, logs & support',
    permissions: [
      'dashboard.view',
      'server.killswitch',
      'matches.view',
      'matches.logs',
      'support.chat',
    ],
    isSystemDefault: true,
    source: 'SYSTEM_DEFAULT',
  },
];

export function resolveDefaultRolePermissions(role: CounselRole | string): AdminPermissionKey[] {
  const lower = role.trim().toLowerCase();
  if (lower === 'admin' || lower === 'server') {
    return ALL_PERMISSIONS;
  }
  if (lower === 'moderator' || lower === 'mod') {
    return DEFAULT_ROLE_DEFINITIONS[1].permissions;
  }
  if (
    lower === 'technical support' ||
    lower === 'technicalsupport' ||
    lower === 'techsupport' ||
    lower === 'support' ||
    lower === 'cskh'
  ) {
    return DEFAULT_ROLE_DEFINITIONS[2].permissions;
  }
  return [];
}

export function hasPermission(
  role: CounselRole | string,
  permission: AdminPermissionKey,
  explicitPermissions?: AdminPermissionKey[] | null
): boolean {
  const lower = role.trim().toLowerCase();
  if (lower === 'server') return true;

  // Security & Governance permissions are strictly exclusive to Admin
  if (isAdminExclusivePermission(permission)) {
    return lower === 'admin';
  }

  // All other permissions are configurable for Admin, Moderator, and Technical Support.
  // When explicitPermissions is provided (including an empty array []), enforce it strictly;
  // only fall back to default role permissions when explicitPermissions is null/undefined.
  if (explicitPermissions != null) {
    return explicitPermissions.includes(permission);
  }
  return resolveDefaultRolePermissions(role).includes(permission);
}

export function hasAnyPermission(
  role: CounselRole | string,
  requiredPermissions: AdminPermissionKey[],
  explicitPermissions?: AdminPermissionKey[] | null
): boolean {
  return requiredPermissions.some((perm) => hasPermission(role, perm, explicitPermissions));
}

const LANDING_ROUTE_ORDER: Array<{ path: string; permissions: AdminPermissionKey[] }> = [
  { path: '/', permissions: ['dashboard.view'] },
  { path: '/infrastructure', permissions: ['dashboard.view', 'server.killswitch', 'system.config'] },
  { path: '/players', permissions: ['players.view'] },
  { path: '/matches', permissions: ['matches.view'] },
  { path: '/balance', permissions: ['balance.view', 'balance.manage'] },
  { path: '/rewards', permissions: ['rewards.view', 'rewards.manage'] },
  {
    path: '/events',
    permissions: ['events.view', 'events.manage'],
  },
  { path: '/shops', permissions: ['shops.manage'] },
  { path: '/support', permissions: ['support.chat'] },
  { path: '/gacha', permissions: ['gacha.manage'] },
  { path: '/content', permissions: ['content.manage'] },
  { path: '/payments', permissions: ['payments.view'] },
  { path: '/top-up', permissions: ['payments.manage'] },
  { path: '/security', permissions: ['security.accounts', 'security.roles', 'security.audit'] },
];

export function getDefaultLandingPath(
  role: CounselRole | string,
  explicitPermissions?: AdminPermissionKey[] | null
): string {
  const lower = role.trim().toLowerCase();
  if (lower === 'moderator' || lower === 'mod') {
    if (hasPermission(role, 'players.view', explicitPermissions)) {
      return '/players';
    }
  } else if (
    lower === 'admin' ||
    lower === 'server' ||
    lower === 'technical support' ||
    lower === 'technicalsupport' ||
    lower === 'techsupport' ||
    lower === 'support' ||
    lower === 'cskh'
  ) {
    if (hasPermission(role, 'dashboard.view', explicitPermissions)) {
      return '/';
    }
  }

  for (const candidate of LANDING_ROUTE_ORDER) {
    if (hasAnyPermission(role, candidate.permissions, explicitPermissions)) {
      return candidate.path;
    }
  }
  return '/login';
}
