import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Badge, type BadgeVariant } from '@astryxdesign/core/Badge';
import { Banner } from '@astryxdesign/core/Banner';
import { Button } from '@astryxdesign/core/Button';
import { Card } from '@astryxdesign/core/Card';
import { CheckboxInput } from '@astryxdesign/core/CheckboxInput';
import { Dialog, DialogHeader } from '@astryxdesign/core/Dialog';
import { EmptyState } from '@astryxdesign/core/EmptyState';
import { Grid } from '@astryxdesign/core/Grid';
import { HStack } from '@astryxdesign/core/HStack';
import { Heading } from '@astryxdesign/core/Heading';
import { IconButton } from '@astryxdesign/core/IconButton';
import { Selector, type SelectorOptionData } from '@astryxdesign/core/Selector';
import { StatusDot } from '@astryxdesign/core/StatusDot';
import { Tab, TabList } from '@astryxdesign/core/TabList';
import { Table, pixel, proportional, type TableColumn } from '@astryxdesign/core/Table';
import { Text } from '@astryxdesign/core/Text';
import { TextArea } from '@astryxdesign/core/TextArea';
import { TextInput } from '@astryxdesign/core/TextInput';
import { VStack } from '@astryxdesign/core/VStack';
import {
  Activity,
  CheckCircle2,
  Clock,
  Download,
  Eye,
  FileClock,
  Key,
  KeyRound,
  Lock,
  LogOut,
  Plus,
  RefreshCw,
  RotateCcw,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Unlock,
  UserCheck,
  UserPlus,
  Users,
} from 'lucide-react';
import { ConsolePage } from '../components/ConsolePage';
import {
  buildAuditLogsCsv,
  clearLocalSecurityBuffers,
  createAdminAccount,
  createRoleDefinition,
  deleteAdminAccount,
  fetchAdminAccounts,
  fetchAuditLogs,
  fetchLoginHistory,
  fetchMyEffectivePermissions,
  fetchRoleDefinitions,
  resetAdminAccountPassword,
  revokeAdminAccountSessions,
  saveRolePermissions,
  toggleAdminAccountLock,
  updateAdminAccountRole,
} from '../services/adminSecurityService';
import { formatRemainingDuration, getTokenExpiryMs } from '../utils/authSession';
import {
  ADMIN_EXCLUSIVE_PERMISSIONS,
  DEFAULT_ROLE_DEFINITIONS,
  isAdminExclusivePermission,
  PERMISSION_CATALOG,
} from '../utils/permissions';
import type {
  AdminAccountStatus,
  AdminAccountSummary,
  AdminPermissionKey,
  AuditLogEntry,
  AuditLogSeverity,
  CounselRole,
  LoginHistoryEntry,
  LoginHistoryStatus,
  RoleDefinition,
} from '../types';

export interface SecurityGovernanceProps {
  currentUsername: string;
  currentRole: CounselRole | string;
  onCurrentPermissionsUpdated?: (perms: AdminPermissionKey[]) => void;
}

type GovernanceTab = 'accounts' | 'roles' | 'audit' | 'logins';
type AccountStatusFilter = 'ALL' | AdminAccountStatus;
type AuditCategoryFilter = 'ALL' | AuditLogEntry['category'];
type AuditSeverityFilter = 'ALL' | AuditLogSeverity;
type AuditStatusFilter = 'ALL' | 'SUCCESS' | 'FAILED';
type LoginStatusFilter = 'ALL' | LoginHistoryStatus;

type AdminAccountRow = AdminAccountSummary & Record<string, unknown>;
type AuditLogRow = AuditLogEntry & Record<string, unknown>;
type LoginHistoryRow = LoginHistoryEntry & Record<string, unknown>;

interface ConfirmDialogDetailItem {
  label: string;
  value: string;
  tone?: 'neutral' | 'added' | 'removed';
}

interface ConfirmDialogState {
  title: string;
  message: string;
  details?: ConfirmDialogDetailItem[];
  destructive?: boolean;
  onConfirm: () => Promise<void>;
}

const ACCOUNT_STATUS_OPTIONS: SelectorOptionData[] = [
  { value: 'ALL', label: 'All Statuses' },
  { value: 'ACTIVE', label: 'Active' },
  { value: 'LOCKED', label: 'Locked' },
  { value: 'DISABLED', label: 'Disabled' },
];

const AUDIT_CATEGORY_OPTIONS: SelectorOptionData[] = [
  { value: 'ALL', label: 'All Categories' },
  { value: 'AUTH', label: 'Authentication' },
  { value: 'SERVER', label: 'Server Ops' },
  { value: 'PLAYER', label: 'Players' },
  { value: 'TREASURY', label: 'Balances' },
  { value: 'GACHA', label: 'Gacha' },
  { value: 'REWARD', label: 'Rewards & Quests' },
  { value: 'SHOP', label: 'In-Game Shops' },
  { value: 'CONTENT', label: 'SRPG Content' },
  { value: 'PAYMENT', label: 'Payments' },
  { value: 'SECURITY', label: 'Security' },
];

const AUDIT_SEVERITY_OPTIONS: SelectorOptionData[] = [
  { value: 'ALL', label: 'All Severities' },
  { value: 'CRITICAL', label: 'Critical' },
  { value: 'HIGH', label: 'High' },
  { value: 'MEDIUM', label: 'Medium' },
  { value: 'LOW', label: 'Low' },
];

const AUDIT_STATUS_OPTIONS: SelectorOptionData[] = [
  { value: 'ALL', label: 'All Statuses' },
  { value: 'SUCCESS', label: 'Success' },
  { value: 'FAILED', label: 'Failed' },
];

const LOGIN_STATUS_OPTIONS: SelectorOptionData[] = [
  { value: 'ALL', label: 'All Statuses' },
  { value: 'SUCCESS', label: 'Success' },
  { value: 'FAILED', label: 'Failed' },
  { value: 'DENIED_PLAYER', label: 'Denied Player' },
  { value: 'LOGOUT', label: 'Logout' },
  { value: 'SESSION_EXPIRED', label: 'Session Expired' },
];

const SEVERITY_BADGE_MAP: Record<AuditLogSeverity, BadgeVariant> = {
  CRITICAL: 'error',
  HIGH: 'warning',
  MEDIUM: 'info',
  LOW: 'neutral',
};

const ACCOUNT_STATUS_BADGE_MAP: Record<AdminAccountStatus, BadgeVariant> = {
  ACTIVE: 'success',
  LOCKED: 'error',
  DISABLED: 'warning',
};

const LOGIN_STATUS_BADGE_MAP: Record<LoginHistoryStatus, BadgeVariant> = {
  SUCCESS: 'success',
  FAILED: 'error',
  DENIED_PLAYER: 'warning',
  LOGOUT: 'info',
  SESSION_EXPIRED: 'neutral',
};

const DATE_INPUT_CLASS =
  'h-8 rounded-lg border px-2.5 text-xs outline-none transition-colors focus:ring-2';

const DATE_INPUT_STYLE: React.CSSProperties = {
  backgroundColor: 'var(--color-surface-elevated, var(--color-surface))',
  borderColor: 'var(--color-border-primary)',
  color: 'var(--color-text-primary)',
};

function formatDateTime(value?: string): string {
  if (!value) return '—';
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return value;
  return parsed.toLocaleString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

function getRoleBadgeVariant(roleName: string): BadgeVariant {
  const lower = roleName.trim().toLowerCase();
  if (lower === 'admin' || lower === 'server') return 'purple';
  if (lower === 'moderator' || lower === 'mod') return 'info';
  if (lower.includes('support') || lower === 'cskh') return 'teal';
  return 'warning';
}

function isWithinDateRange(timestamp: string, fromDate: string, toDate: string): boolean {
  if (!fromDate && !toDate) return true;
  const parsed = new Date(timestamp);
  if (Number.isNaN(parsed.getTime())) return false;
  if (fromDate) {
    const startMs = new Date(`${fromDate}T00:00:00`).getTime();
    if (parsed.getTime() < startMs) return false;
  }
  if (toDate) {
    const endMs = new Date(`${toDate}T23:59:59.999`).getTime();
    if (parsed.getTime() > endMs) return false;
  }
  return true;
}

export const SecurityGovernance: React.FC<SecurityGovernanceProps> = ({
  currentUsername,
  currentRole,
  onCurrentPermissionsUpdated,
}) => {
  const [activeTab, setActiveTab] = useState<GovernanceTab>('accounts');
  const [loading, setLoading] = useState(true);
  const [lastSyncedAt, setLastSyncedAt] = useState<string>('');
  const [notices, setNotices] = useState<string[]>([]);
  const [feedback, setFeedback] = useState<{ status: 'success' | 'error'; title: string; detail: string } | null>(
    null
  );

  // Collections
  const [accounts, setAccounts] = useState<AdminAccountSummary[]>([]);
  const [roles, setRoles] = useState<RoleDefinition[]>(DEFAULT_ROLE_DEFINITIONS);
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);
  const [loginHistory, setLoginHistory] = useState<LoginHistoryEntry[]>([]);

  // Active JWT session expiry ticker
  const [nowMs, setNowMs] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 10_000);
    return () => window.clearInterval(timer);
  }, []);

  const tokenExpiryMs = useMemo(
    () => getTokenExpiryMs(sessionStorage.getItem('adminToken')),
    // Re-read when sync runs or ticker advances
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [nowMs, lastSyncedAt]
  );

  // Tab 1: Account Directory filters & modals
  const [accountQuery, setAccountQuery] = useState('');
  const [accountStatusFilter, setAccountStatusFilter] = useState<AccountStatusFilter>('ALL');

  const [isCreateAccountOpen, setIsCreateAccountOpen] = useState(false);
  const [createUsername, setCreateUsername] = useState('');
  const [createEmail, setCreateEmail] = useState('');
  const [createPassword, setCreatePassword] = useState('');
  const [createRole, setCreateRole] = useState<string>('Moderator');
  const [createFormError, setCreateFormError] = useState<string | null>(null);

  const [detailAccount, setDetailAccount] = useState<AdminAccountSummary | null>(null);
  const [detailRole, setDetailRole] = useState<string>('Moderator');
  const [detailPassword, setDetailPassword] = useState('');
  const [detailPasswordConfirm, setDetailPasswordConfirm] = useState('');
  const [detailPasswordError, setDetailPasswordError] = useState<string | null>(null);

  // Tab 2: RBAC Matrix state
  const [selectedRoleId, setSelectedRoleId] = useState<string>(DEFAULT_ROLE_DEFINITIONS[0].id);
  const [draftPermissions, setDraftPermissions] = useState<AdminPermissionKey[]>(
    DEFAULT_ROLE_DEFINITIONS[0].permissions
  );

  const [isCreateRoleOpen, setIsCreateRoleOpen] = useState(false);
  const [newRoleName, setNewRoleName] = useState('');
  const [newRoleDescription, setNewRoleDescription] = useState('');
  const [newRolePermissions, setNewRolePermissions] = useState<AdminPermissionKey[]>([
    'dashboard.view',
    'players.view',
  ]);
  const [newRoleError, setNewRoleError] = useState<string | null>(null);

  // Tab 3: Audit Log filters & detail modal
  const [auditQuery, setAuditQuery] = useState('');
  const [auditCategory, setAuditCategory] = useState<AuditCategoryFilter>('ALL');
  const [auditSeverity, setAuditSeverity] = useState<AuditSeverityFilter>('ALL');
  const [auditStatus, setAuditStatus] = useState<AuditStatusFilter>('ALL');
  const [auditDateFrom, setAuditDateFrom] = useState('');
  const [auditDateTo, setAuditDateTo] = useState('');
  const [inspectingAudit, setInspectingAudit] = useState<AuditLogEntry | null>(null);

  // Tab 4: Login History filters
  const [loginQuery, setLoginQuery] = useState('');
  const [loginStatus, setLoginStatus] = useState<LoginStatusFilter>('ALL');
  const [loginDateFrom, setLoginDateFrom] = useState('');
  const [loginDateTo, setLoginDateTo] = useState('');

  // Action execution & simple Yes/No confirmation state
  const [actionBusy, setActionBusy] = useState(false);
  const [confirmDialog, setConfirmDialog] = useState<ConfirmDialogState | null>(null);

  const loadSecuritySnapshot = useCallback(async () => {
    setLoading(true);
    try {
      const [accountsRes, rolesRes, auditsRes, loginsRes] = await Promise.all([
        fetchAdminAccounts(),
        fetchRoleDefinitions(),
        fetchAuditLogs(),
        fetchLoginHistory(),
      ]);

      // Never display internal machine "Server" accounts (e.g. gameserver) in Staff Accounts
      const staffOnlyAccounts = accountsRes.items.filter(
        (acc) => String(acc.role || '').trim().toLowerCase() !== 'server'
      );
      setAccounts(staffOnlyAccounts);

      const rawRoles = rolesRes.items.length > 0 ? rolesRes.items : DEFAULT_ROLE_DEFINITIONS;
      const nextRoles = rawRoles
        .filter((r) => r.name.trim().toLowerCase() !== 'server')
        .map((r) => {
          const isAdminRole = r.name.trim().toLowerCase() === 'admin';
          const normalizedPerms = isAdminRole
            ? Array.from(new Set([...r.permissions, ...ADMIN_EXCLUSIVE_PERMISSIONS]))
            : r.permissions.filter((p) => !isAdminExclusivePermission(p));
          return { ...r, permissions: normalizedPerms };
        });
      setRoles(nextRoles);
      setAuditLogs(auditsRes.items);
      setLoginHistory(loginsRes.items);

      setSelectedRoleId((prevId) => {
        const matched = nextRoles.find((r) => r.id === prevId) || nextRoles[0];
        if (matched) {
          setDraftPermissions([...matched.permissions]);
          return matched.id;
        }
        return prevId;
      });

      const activeNotices = [
        accountsRes.notice,
        rolesRes.notice,
        auditsRes.notice,
        loginsRes.notice,
      ].filter((msg): msg is string => Boolean(msg));
      setNotices(Array.from(new Set(activeNotices)));
      setLastSyncedAt(new Date().toLocaleTimeString());
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadSecuritySnapshot();
  }, [loadSecuritySnapshot]);

  // Derived collections & counts
  const availableRoleOptions = useMemo<SelectorOptionData[]>(() => {
    const names = Array.from(
      new Set([
        ...roles.map((r) => r.name),
        ...DEFAULT_ROLE_DEFINITIONS.map((r) => r.name),
      ])
    ).filter((name) => name.trim().toLowerCase() !== 'server');
    return names.map((name) => ({ value: name, label: name }));
  }, [roles]);

  const filteredAccounts = useMemo<AdminAccountRow[]>(() => {
    const q = accountQuery.trim().toLowerCase();
    return accounts
      .filter((acc) => String(acc.role || '').trim().toLowerCase() !== 'server')
      .filter((acc) => {
        if (accountStatusFilter !== 'ALL' && acc.status !== accountStatusFilter) {
          return false;
        }
        if (!q) return true;
        return (
          acc.username.toLowerCase().includes(q) ||
          (acc.email && acc.email.toLowerCase().includes(q)) ||
          String(acc.role).toLowerCase().includes(q) ||
          acc.id.toLowerCase().includes(q)
        );
      })
      .map((acc) => ({ ...acc }));
  }, [accounts, accountQuery, accountStatusFilter]);

  const selectedRole = useMemo(
    () => roles.find((r) => r.id === selectedRoleId) || roles[0] || DEFAULT_ROLE_DEFINITIONS[0],
    [roles, selectedRoleId]
  );

  const isSelectedRoleAdmin = useMemo(
    () => selectedRole.name.trim().toLowerCase() === 'admin',
    [selectedRole]
  );

  const roleDiffCount = useMemo(() => {
    const orig = new Set(selectedRole.permissions);
    const draft = new Set(draftPermissions);
    let diff = 0;
    for (const p of orig) if (!draft.has(p)) diff += 1;
    for (const p of draft) if (!orig.has(p)) diff += 1;
    return diff;
  }, [selectedRole, draftPermissions]);

  const permissionGroups = useMemo(() => {
    const groups = new Map<string, typeof PERMISSION_CATALOG>();
    for (const perm of PERMISSION_CATALOG) {
      const list = groups.get(perm.group) || [];
      list.push(perm);
      groups.set(perm.group, list);
    }
    return Array.from(groups.entries());
  }, []);

  const filteredAudits = useMemo<AuditLogRow[]>(() => {
    const q = auditQuery.trim().toLowerCase();
    return auditLogs
      .filter((entry) => {
        if (auditCategory !== 'ALL' && entry.category !== auditCategory) return false;
        if (auditSeverity !== 'ALL' && entry.severity !== auditSeverity) return false;
        if (auditStatus !== 'ALL' && entry.status !== auditStatus) return false;
        if (!isWithinDateRange(entry.timestamp, auditDateFrom, auditDateTo)) return false;
        if (!q) return true;
        return (
          entry.action.toLowerCase().includes(q) ||
          entry.actorUsername.toLowerCase().includes(q) ||
          (entry.targetLabel && entry.targetLabel.toLowerCase().includes(q)) ||
          (entry.targetId && entry.targetId.toLowerCase().includes(q)) ||
          (entry.rationale && entry.rationale.toLowerCase().includes(q))
        );
      })
      .map((entry) => ({ ...entry }));
  }, [auditLogs, auditQuery, auditCategory, auditSeverity, auditStatus, auditDateFrom, auditDateTo]);

  const filteredLogins = useMemo<LoginHistoryRow[]>(() => {
    const q = loginQuery.trim().toLowerCase();
    return loginHistory
      .filter((entry) => {
        if (loginStatus !== 'ALL' && entry.status !== loginStatus) return false;
        if (!isWithinDateRange(entry.timestamp, loginDateFrom, loginDateTo)) return false;
        if (!q) return true;
        return (
          entry.username.toLowerCase().includes(q) ||
          (entry.resolvedRole && entry.resolvedRole.toLowerCase().includes(q)) ||
          (entry.reason && entry.reason.toLowerCase().includes(q))
        );
      })
      .map((entry) => ({ ...entry }));
  }, [loginHistory, loginQuery, loginStatus, loginDateFrom, loginDateTo]);

  const activeDetailAccount = useMemo(
    () =>
      detailAccount
        ? accounts.find((acc) => acc.id === detailAccount.id) ?? detailAccount
        : null,
    [accounts, detailAccount]
  );

  const openAccountDetails = useCallback((account: AdminAccountSummary) => {
    setDetailAccount(account);
    setDetailRole(String(account.role));
    setDetailPassword('');
    setDetailPasswordConfirm('');
    setDetailPasswordError(null);
  }, []);

  const summaryStats = useMemo(() => {
    const activeAccounts = accounts.filter((a) => a.status === 'ACTIVE').length;
    const lockedAccounts = accounts.filter((a) => a.status === 'LOCKED').length;
    const criticalAudits = auditLogs.filter((a) => a.severity === 'CRITICAL').length;
    const failedAudits = auditLogs.filter((a) => a.status === 'FAILED').length;
    const deniedOrFailedLogins = loginHistory.filter(
      (l) => l.status === 'FAILED' || l.status === 'DENIED_PLAYER'
    ).length;
    return {
      activeAccounts,
      lockedAccounts,
      criticalAudits,
      failedAudits,
      deniedOrFailedLogins,
    };
  }, [accounts, auditLogs, loginHistory]);

  // Handlers
  const handleSelectRoleForMatrix = (roleItem: RoleDefinition) => {
    setSelectedRoleId(roleItem.id);
    setDraftPermissions([...roleItem.permissions]);
  };

  const toggleDraftPermission = (permKey: AdminPermissionKey, checked: boolean) => {
    // Security & Governance permissions are strictly locked to Admin only
    if (isAdminExclusivePermission(permKey)) return;
    setDraftPermissions((prev) => {
      if (checked) {
        return prev.includes(permKey) ? prev : [...prev, permKey];
      }
      return prev.filter((k) => k !== permKey);
    });
  };

  const runSecurityAction = useCallback(
    async (action: () => Promise<void>, errorTitle: string) => {
      if (actionBusy) return;
      setActionBusy(true);
      try {
        await action();
      } catch (err) {
        setFeedback({
          status: 'error',
          title: errorTitle,
          detail: err instanceof Error ? err.message : 'Operation failed.',
        });
      } finally {
        setActionBusy(false);
      }
    },
    [actionBusy]
  );

  const handleCreateAccountSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedUser = createUsername.trim();
    if (trimmedUser.length < 3) {
      setCreateFormError('Username must be at least 3 characters.');
      return;
    }
    if (createPassword.length < 8) {
      setCreateFormError('Password must be at least 8 characters.');
      return;
    }

    const payload = {
      username: trimmedUser,
      password: createPassword,
      email: createEmail.trim() || undefined,
      role: createRole,
    };

    setCreateFormError(null);
    if (actionBusy) return;
    setActionBusy(true);
    try {
      await createAdminAccount(payload, 'Created by Admin');
      setIsCreateAccountOpen(false);
      setCreateUsername('');
      setCreateEmail('');
      setCreatePassword('');
      setFeedback({
        status: 'success',
        title: 'Account Created',
        detail: `Account "${payload.username}" created with role ${payload.role}.`,
      });
      await loadSecuritySnapshot();
    } catch (err) {
      setCreateFormError(err instanceof Error ? err.message : 'Failed to create account.');
    } finally {
      setActionBusy(false);
    }
  };

  const handleAssignDetailRole = () => {
    if (!activeDetailAccount) return;
    const targetAccount = activeDetailAccount;
    const nextRole = detailRole;
    if (nextRole === String(targetAccount.role)) return;

    setConfirmDialog({
      title: 'Change Role',
      message: 'Confirm role update for this account?',
      details: [
        { label: 'Account', value: targetAccount.username },
        { label: 'Role', value: `${targetAccount.role} → ${nextRole}` },
      ],
      onConfirm: () =>
        runSecurityAction(async () => {
          await updateAdminAccountRole(targetAccount, nextRole, 'Updated by Admin');
          setFeedback({
            status: 'success',
            title: 'Role Updated',
            detail: `${targetAccount.username} assigned to ${nextRole}.`,
          });
          await loadSecuritySnapshot();
        }, 'Failed to Update Role'),
    });
  };

  const handleResetDetailPassword = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeDetailAccount) return;
    if (detailPassword.length < 8) {
      setDetailPasswordError('New password must be at least 8 characters.');
      return;
    }
    if (detailPassword !== detailPasswordConfirm) {
      setDetailPasswordError('Passwords do not match.');
      return;
    }

    const targetAccount = activeDetailAccount;
    const nextPassword = detailPassword;
    setDetailPasswordError(null);

    setConfirmDialog({
      title: 'Reset Password',
      message: 'Confirm password reset for this account?',
      details: [
        { label: 'Account', value: targetAccount.username },
        { label: 'Role', value: String(targetAccount.role) },
        { label: 'Effect', value: 'Overwrite password and sign out other sessions' },
      ],
      destructive: true,
      onConfirm: async () => {
        if (actionBusy) return;
        setActionBusy(true);
        try {
          await resetAdminAccountPassword(targetAccount, nextPassword, 'Reset by Admin');
          setDetailPassword('');
          setDetailPasswordConfirm('');
          setFeedback({
            status: 'success',
            title: 'Password Reset Complete',
            detail: `Password updated for ${targetAccount.username}.`,
          });
          await loadSecuritySnapshot();
        } catch (err) {
          setDetailPasswordError(err instanceof Error ? err.message : 'Failed to reset password.');
        } finally {
          setActionBusy(false);
        }
      },
    });
  };

  const requestAccountLockToggle = useCallback(
    (acc: AdminAccountSummary) => {
      const nextStatus: AdminAccountStatus = acc.status === 'LOCKED' ? 'ACTIVE' : 'LOCKED';
      const isLocking = nextStatus === 'LOCKED';
      setConfirmDialog({
        title: isLocking ? 'Lock Account' : 'Unlock Account',
        message: isLocking
          ? 'Confirm locking this account?'
          : 'Confirm unlocking this account?',
        details: [
          { label: 'Account', value: acc.username },
          { label: 'Role', value: String(acc.role) },
          {
            label: 'Status',
            value: `${acc.status} → ${nextStatus}`,
            tone: isLocking ? 'removed' : 'added',
          },
        ],
        destructive: isLocking,
        onConfirm: () =>
          runSecurityAction(async () => {
            await toggleAdminAccountLock(
              acc,
              nextStatus,
              isLocking ? 'Locked by Admin' : 'Unlocked by Admin'
            );
            setFeedback({
              status: 'success',
              title: isLocking ? 'Account Locked' : 'Account Unlocked',
              detail: `${acc.username} is now ${nextStatus}.`,
            });
            await loadSecuritySnapshot();
          }, isLocking ? 'Failed to Lock Account' : 'Failed to Unlock Account'),
      });
    },
    [loadSecuritySnapshot, runSecurityAction]
  );

  const requestRevokeSessions = useCallback(
    (acc: AdminAccountSummary) => {
      setConfirmDialog({
        title: 'Sign Out Sessions',
        message: 'Confirm signing out all active sessions for this account?',
        details: [
          { label: 'Account', value: acc.username },
          { label: 'Role', value: String(acc.role) },
          { label: 'Effect', value: 'All active login sessions will expire immediately' },
        ],
        onConfirm: () =>
          runSecurityAction(async () => {
            await revokeAdminAccountSessions(acc, 'Sessions signed out by Admin');
            setFeedback({
              status: 'success',
              title: 'Sessions Signed Out',
              detail: `All active sessions ended for ${acc.username}.`,
            });
            await loadSecuritySnapshot();
          }, 'Failed to Sign Out Sessions'),
      });
    },
    [loadSecuritySnapshot, runSecurityAction]
  );

  const requestDeleteAccount = useCallback(
    (acc: AdminAccountSummary) => {
      setConfirmDialog({
        title: 'Delete Account',
        message: 'Permanently delete this account? This cannot be undone.',
        details: [
          { label: 'Account', value: acc.username },
          { label: 'Role', value: String(acc.role) },
          { label: 'Status', value: acc.status, tone: 'removed' },
        ],
        destructive: true,
        onConfirm: () =>
          runSecurityAction(async () => {
            await deleteAdminAccount(acc, 'Deleted by Admin');
            setDetailAccount(null);
            setFeedback({
              status: 'success',
              title: 'Account Deleted',
              detail: `Account "${acc.username}" has been deleted.`,
            });
            await loadSecuritySnapshot();
          }, 'Failed to Delete Account'),
      });
    },
    [loadSecuritySnapshot, runSecurityAction]
  );

  const requestSaveRoleMatrix = () => {
    if (roleDiffCount === 0) return;
    const targetRole = selectedRole;
    const permsCopy = isSelectedRoleAdmin
      ? Array.from(new Set([...draftPermissions, ...ADMIN_EXCLUSIVE_PERMISSIONS]))
      : draftPermissions.filter((p) => !isAdminExclusivePermission(p));

    const prevSet = new Set(targetRole.permissions);
    const nextSet = new Set(permsCopy);
    const labelByKey = new Map(PERMISSION_CATALOG.map((p) => [p.key, p.label]));
    const addedLabels = permsCopy
      .filter((key) => !prevSet.has(key))
      .map((key) => labelByKey.get(key) ?? key);
    const removedLabels = targetRole.permissions
      .filter((key) => !nextSet.has(key))
      .map((key) => labelByKey.get(key) ?? key);

    const details: ConfirmDialogDetailItem[] = [
      {
        label: 'Role',
        value: `${targetRole.name} (${permsCopy.length}/${PERMISSION_CATALOG.length} active)`,
      },
      ...addedLabels.map((label) => ({
        label: 'Enable',
        value: label,
        tone: 'added' as const,
      })),
      ...removedLabels.map((label) => ({
        label: 'Disable',
        value: label,
        tone: 'removed' as const,
      })),
    ];

    setConfirmDialog({
      title: 'Save Permissions',
      message: `Confirm saving ${roleDiffCount} permission change${roleDiffCount === 1 ? '' : 's'}?`,
      details,
      onConfirm: () =>
        runSecurityAction(async () => {
          await saveRolePermissions(targetRole, permsCopy, 'Permissions updated by Admin');
          if (
            onCurrentPermissionsUpdated &&
            targetRole.name.trim().toLowerCase() === String(currentRole).trim().toLowerCase()
          ) {
            const fresh = await fetchMyEffectivePermissions();
            onCurrentPermissionsUpdated(fresh ?? permsCopy);
          }
          setFeedback({
            status: 'success',
            title: 'Permissions Saved',
            detail: `Saved ${permsCopy.length} permissions for role "${targetRole.name}".`,
          });
          await loadSecuritySnapshot();
        }, 'Failed to Save Permissions'),
    });
  };

  const handleCreateRoleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = newRoleName.trim();
    if (trimmedName.length < 3) {
      setNewRoleError('Role name must be at least 3 characters.');
      return;
    }
    if (newRolePermissions.length === 0) {
      setNewRoleError('Select at least one permission for this role.');
      return;
    }
    const payload = {
      name: trimmedName,
      description: newRoleDescription.trim() || `Custom role: ${trimmedName}`,
      permissions: [...newRolePermissions],
    };

    setNewRoleError(null);
    if (actionBusy) return;
    setActionBusy(true);
    try {
      await createRoleDefinition(payload, 'Created by Admin');
      setIsCreateRoleOpen(false);
      setNewRoleName('');
      setNewRoleDescription('');
      setFeedback({
        status: 'success',
        title: 'Role Created',
        detail: `Created role "${payload.name}" with ${payload.permissions.length} permissions.`,
      });
      await loadSecuritySnapshot();
    } catch (err) {
      setNewRoleError(err instanceof Error ? err.message : 'Failed to create role.');
    } finally {
      setActionBusy(false);
    }
  };

  const handleExportAuditCsv = () => {
    const csvContent = buildAuditLogsCsv(filteredAudits);
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `pactkeeper-audit-logs-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
    URL.revokeObjectURL(url);
  };

  const handleClearSessionBuffers = () => {
    setConfirmDialog({
      title: 'Clear Cache',
      message: 'Confirm clearing cached data in this browser?',
      details: [
        { label: 'Scope', value: 'Local browser audit & login cache' },
        { label: 'Server Logs', value: 'Not affected' },
      ],
      onConfirm: () =>
        runSecurityAction(async () => {
          clearLocalSecurityBuffers();
          setFeedback({
            status: 'success',
            title: 'Local Cache Cleared',
            detail: 'Local browser cache cleared and reloaded from server.',
          });
          await loadSecuritySnapshot();
        }, 'Failed to Clear Cache'),
    });
  };

  // Table column schemas
  const accountColumns = useMemo<TableColumn<AdminAccountRow>[]>(
    () => [
      {
        key: 'username',
        header: 'Account',
        width: proportional(2, { minWidth: 200 }),
        renderCell: (row) => {
          const isSelf = row.username.toLowerCase() === currentUsername.toLowerCase();
          return (
            <VStack gap={0.5}>
              <HStack gap={2} vAlign="center" wrap="wrap">
                <Text weight="semibold" color="primary">
                  {row.username}
                </Text>
                {isSelf && <Badge variant="yellow" label="YOU" />}
              </HStack>
              <Text type="supporting" size="xsm" color="secondary">
                {row.email || `ID: ${row.id}`}
              </Text>
            </VStack>
          );
        },
      },
      {
        key: 'role',
        header: 'Role',
        width: pixel(195),
        renderCell: (row) => (
          <Badge variant={getRoleBadgeVariant(String(row.role))} label={String(row.role)} />
        ),
      },
      {
        key: 'status',
        header: 'Status',
        width: pixel(135),
        renderCell: (row) => (
          <Badge
            variant={ACCOUNT_STATUS_BADGE_MAP[row.status] ?? 'neutral'}
            label={row.status}
          />
        ),
      },
      {
        key: 'lastLoginAt',
        header: 'Last Login',
        width: proportional(1.4, { minWidth: 185 }),
        renderCell: (row) => (
          <Text size="sm" color={row.lastLoginAt ? 'primary' : 'secondary'} className="whitespace-nowrap">
            {row.lastLoginAt ? formatDateTime(row.lastLoginAt) : 'Never'}
          </Text>
        ),
      },
      {
        key: 'actions',
        header: 'Actions',
        width: pixel(135),
        align: 'end',
        renderCell: (row) => (
          <Button
            size="sm"
            variant="secondary"
            label="Details"
            icon={<Eye className="w-3.5 h-3.5" />}
            onClick={() => openAccountDetails(row)}
          />
        ),
      },
    ],
    [currentUsername, openAccountDetails]
  );

  const auditColumns = useMemo<TableColumn<AuditLogRow>[]>(
    () => [
      {
        key: 'timestamp',
        header: 'Time',
        width: pixel(180),
        renderCell: (row) => (
          <Text type="code" size="xsm" color="secondary" className="whitespace-nowrap">
            {formatDateTime(row.timestamp)}
          </Text>
        ),
      },
      {
        key: 'actorUsername',
        header: 'Account',
        width: pixel(175),
        renderCell: (row) => (
          <VStack gap={0.5}>
            <Text size="sm" weight="semibold" color="primary">
              {row.actorUsername}
            </Text>
            <Text type="supporting" size="xsm" color="secondary">
              {row.actorRole}
            </Text>
          </VStack>
        ),
      },
      {
        key: 'action',
        header: 'Action',
        width: proportional(1.6, { minWidth: 220 }),
        renderCell: (row) => (
          <VStack gap={1}>
            <Text type="code" size="sm" weight="semibold" color="primary">
              {row.action}
            </Text>
            <HStack gap={1.5} wrap="wrap">
              <Badge variant="neutral" label={row.category} />
              <Badge
                variant={row.source === 'BACKEND_API' ? 'info' : 'yellow'}
                label={row.source === 'BACKEND_API' ? 'SERVER' : 'LOCAL'}
              />
            </HStack>
          </VStack>
        ),
      },
      {
        key: 'severity',
        header: 'Severity',
        width: pixel(135),
        renderCell: (row) => (
          <Badge variant={SEVERITY_BADGE_MAP[row.severity] ?? 'neutral'} label={row.severity} />
        ),
      },
      {
        key: 'targetLabel',
        header: 'Target & Reason',
        width: proportional(1.8, { minWidth: 220 }),
        renderCell: (row) => (
          <VStack gap={0.5}>
            <Text size="sm" weight="medium" color="primary">
              {row.targetLabel || row.targetId || row.targetType || '—'}
            </Text>
            <Text type="supporting" size="xsm" color="secondary">
              {row.rationale || row.errorMessage || '—'}
            </Text>
          </VStack>
        ),
      },
      {
        key: 'status',
        header: 'Status',
        width: pixel(130),
        renderCell: (row) => (
          <Badge variant={row.status === 'FAILED' ? 'error' : 'success'} label={row.status} />
        ),
      },
      {
        key: 'inspect',
        header: '',
        width: pixel(72),
        align: 'end',
        renderCell: (row) => (
          <IconButton
            size="sm"
            variant="ghost"
            label={`View details for ${row.id}`}
            icon={<Eye className="w-4 h-4" />}
            onClick={() => setInspectingAudit(row)}
          />
        ),
      },
    ],
    []
  );

  const loginColumns = useMemo<TableColumn<LoginHistoryRow>[]>(
    () => [
      {
        key: 'timestamp',
        header: 'Time',
        width: pixel(185),
        renderCell: (row) => (
          <Text type="code" size="xsm" color="secondary" className="whitespace-nowrap">
            {formatDateTime(row.timestamp)}
          </Text>
        ),
      },
      {
        key: 'username',
        header: 'Account',
        width: pixel(195),
        renderCell: (row) => (
          <VStack gap={0.5}>
            <Text size="sm" weight="semibold" color="primary">
              {row.username}
            </Text>
            <Text type="supporting" size="xsm" color="secondary">
              {row.resolvedRole || row.attemptedRole || 'Unknown'}
            </Text>
          </VStack>
        ),
      },
      {
        key: 'status',
        header: 'Status',
        width: pixel(165),
        renderCell: (row) => (
          <Badge variant={LOGIN_STATUS_BADGE_MAP[row.status] ?? 'neutral'} label={row.status} />
        ),
      },
      {
        key: 'reason',
        header: 'Details',
        width: proportional(1.8, { minWidth: 260 }),
        renderCell: (row) => (
          <VStack gap={1}>
            <Text size="sm" color="primary">
              {row.reason || 'Portal login'}
            </Text>
            <Badge
              variant={row.source === 'BACKEND_API' ? 'info' : 'yellow'}
              label={row.source === 'BACKEND_API' ? 'SERVER' : 'LOCAL'}
            />
          </VStack>
        ),
      },
    ],
    []
  );

  const sessionRemainingLabel = useMemo(() => {
    if (tokenExpiryMs === null) return 'No expiry claim in token';
    return formatRemainingDuration(tokenExpiryMs - nowMs);
  }, [tokenExpiryMs, nowMs]);

  const topBanner =
    feedback || notices.length > 0 ? (
      <VStack gap={2}>
        {feedback && (
          <Banner
            status={feedback.status}
            title={feedback.title}
            description={feedback.detail}
            isDismissable
            onDismiss={() => setFeedback(null)}
          />
        )}
        {notices.length > 0 && (
          <Banner
            status="info"
            title="Security API Fallback / Notice"
            description={notices.join(' | ')}
            isDismissable
            onDismiss={() => setNotices([])}
          />
        )}
      </VStack>
    ) : undefined;

  return (
    <ConsolePage
      badge="SECURITY & ACCESS"
      badgeVariant="purple"
      icon={<ShieldCheck className="w-6 h-6 text-amber-500" />}
      meta={
        <HStack gap={2} vAlign="center" wrap="wrap">
          <HStack gap={1.5} vAlign="center">
            <UserCheck className="w-3.5 h-3.5 text-amber-500" />
            <Text size="xsm" weight="bold" color="primary">
              {currentUsername}
            </Text>
            <Badge
              variant={getRoleBadgeVariant(String(currentRole))}
              label={String(currentRole)}
            />
          </HStack>

          <HStack gap={1} vAlign="center">
            <Clock className="w-3.5 h-3.5 text-sky-500" />
            <Badge
              variant={
                tokenExpiryMs !== null && tokenExpiryMs - nowMs < 300_000
                  ? 'warning'
                  : 'info'
              }
              label={`TTL ${sessionRemainingLabel}`}
            />
          </HStack>

          <Badge
            variant="neutral"
            label={`${summaryStats.activeAccounts}/${accounts.length} Active Staff • ${summaryStats.criticalAudits} Critical`}
          />

          <Badge
            variant={summaryStats.deniedOrFailedLogins > 0 ? 'warning' : 'success'}
            icon={<Activity className="w-3 h-3" />}
            label={`${summaryStats.deniedOrFailedLogins} Auth Alerts`}
          />

          {lastSyncedAt && (
            <HStack gap={1} vAlign="center">
              <StatusDot variant="success" label="Security snapshot synchronized" />
              <Text type="code" size="xsm" color="secondary">
                {lastSyncedAt}
              </Text>
            </HStack>
          )}
        </HStack>
      }
      title="Security & Access"
      subtitle="Manage staff accounts, role permissions, audit logs, and login history"
      actions={
        <HStack gap={2} wrap="wrap" vAlign="center">
          <Button
            variant="secondary"
            size="sm"
            label="Refresh"
            icon={<RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />}
            onClick={() => void loadSecuritySnapshot()}
            isDisabled={loading}
          />
          <Button
            variant="secondary"
            size="sm"
            label="Clear Cache"
            icon={<Trash2 className="w-4 h-4" />}
            onClick={handleClearSessionBuffers}
          />
          <Button
            variant="primary"
            size="sm"
            label="New Account"
            icon={<UserPlus className="w-4 h-4" />}
            onClick={() => {
              setCreateFormError(null);
              setIsCreateAccountOpen(true);
            }}
          />
        </HStack>
      }
      banner={topBanner}
      toolbar={
        <div className="flex flex-wrap items-center justify-between gap-2">
          <TabList
            value={activeTab}
            onChange={(val) => setActiveTab(val as GovernanceTab)}
            role="tablist"
          >
            <Tab
              value="accounts"
              panelId="panel-accounts"
              label="Staff Accounts"
              icon={<Users className="w-4 h-4" />}
              endContent={<Badge variant="neutral" label={accounts.length} />}
            />
            <Tab
              value="roles"
              panelId="panel-roles"
              label="RBAC Permissions"
              icon={<Shield className="w-4 h-4" />}
              endContent={<Badge variant="purple" label={roles.length} />}
            />
            <Tab
              value="audit"
              panelId="panel-audit"
              label="Audit Log"
              icon={<FileClock className="w-4 h-4" />}
              endContent={<Badge variant="warning" label={auditLogs.length} />}
            />
            <Tab
              value="logins"
              panelId="panel-logins"
              label="Login History"
              icon={<KeyRound className="w-4 h-4" />}
              endContent={<Badge variant="info" label={loginHistory.length} />}
            />
          </TabList>

          {activeTab === 'roles' && roleDiffCount > 0 && (
            <Badge
              variant="warning"
              label={`${roleDiffCount} Unsaved Change${roleDiffCount > 1 ? 's' : ''} (${selectedRole.name})`}
            />
          )}
        </div>
      }
    >
      {/* Main Tab Body Card */}
      <Card padding={4}>
        <VStack gap={4}>

          {/* TAB 1: STAFF ACCOUNTS */}
          {activeTab === 'accounts' && (
            <div key="panel-accounts" role="tabpanel" id="panel-accounts" className="pk-tab-panel">
              <VStack gap={4}>
                <HStack justify="between" vAlign="end" gap={3} wrap="wrap">
                  <HStack gap={3} vAlign="end" wrap="wrap" className="flex-1 min-w-[260px]">
                    <div className="flex-1 min-w-[220px] max-w-md">
                      <TextInput
                        label="Search Accounts"
                        type="search"
                        value={accountQuery}
                        onChange={setAccountQuery}
                        placeholder="Search username, email, or role..."
                      />
                    </div>
                    <div className="w-44">
                      <Selector
                        label="Status"
                        options={ACCOUNT_STATUS_OPTIONS}
                        value={accountStatusFilter}
                        onChange={(val) => setAccountStatusFilter(val as AccountStatusFilter)}
                      />
                    </div>
                  </HStack>
                </HStack>

                {filteredAccounts.length === 0 ? (
                  <EmptyState
                    title={loading ? 'Loading accounts...' : 'No Accounts Found'}
                    description={
                      loading
                        ? 'Loading staff accounts from the server.'
                        : 'Try clearing your search filter or create a new account.'
                    }
                    icon={<Users className="w-8 h-8" />}
                    actions={
                      !loading ? (
                        <Button
                          variant="secondary"
                          label="New Account"
                          icon={<UserPlus className="w-4 h-4" />}
                          onClick={() => setIsCreateAccountOpen(true)}
                        />
                      ) : undefined
                    }
                  />
                ) : (
                  <div className="pk-table-scroll rounded-lg border border-[var(--color-border-subtle)]">
                    <div className="min-w-[860px]">
                      <Table
                        columns={accountColumns}
                        data={filteredAccounts}
                        idKey="id"
                        density="balanced"
                        hasHover
                        aria-label="Staff Accounts"
                      />
                    </div>
                  </div>
                )}
              </VStack>
            </div>
          )}

          {/* TAB 2: RBAC PERMISSIONS MATRIX */}
          {activeTab === 'roles' && (
            <div role="tabpanel" id="panel-roles">
              <Grid columns={{ minWidth: 300, max: 3, repeat: 'fit' }} gap={4}>
                {/* Role selector rail (1 column on wide grid, full width on narrow) */}
                <VStack gap={3}>
                  <HStack justify="between" vAlign="center">
                    <Heading level={3} type="display-3">
                      Roles
                    </Heading>
                    <Button
                      size="sm"
                      variant="primary"
                      label="New Role"
                      icon={<Plus className="w-4 h-4" />}
                      onClick={() => {
                        setNewRoleError(null);
                        setIsCreateRoleOpen(true);
                      }}
                    />
                  </HStack>

                  <VStack gap={2}>
                    {roles.map((r) => {
                      const isSelected = r.id === selectedRole.id;
                      const shortRoleSummary =
                        DEFAULT_ROLE_DEFINITIONS.find(
                          (d) => d.name.toLowerCase() === r.name.trim().toLowerCase()
                        )?.description || r.description;
                      return (
                        <Card
                          key={r.id}
                          variant={isSelected ? 'default' : 'muted'}
                          padding={3}
                          onClick={() => handleSelectRoleForMatrix(r)}
                          className={`cursor-pointer transition-all ${
                            isSelected ? 'ring-2 ring-amber-500/60' : 'hover:opacity-95'
                          }`}
                        >
                          <VStack gap={1}>
                            <HStack justify="between" vAlign="center" gap={2}>
                              <HStack gap={2} vAlign="center">
                                <Badge variant={getRoleBadgeVariant(r.name)} label={r.name} />
                                {r.isSystemDefault && <Badge variant="neutral" label="SYSTEM" />}
                              </HStack>
                              <Text type="code" size="xsm" color="secondary">
                                {r.permissions.length}/{PERMISSION_CATALOG.length}
                              </Text>
                            </HStack>
                            {shortRoleSummary && (
                              <Text type="supporting" size="xsm" color="secondary" maxLines={1}>
                                {shortRoleSummary}
                              </Text>
                            )}
                          </VStack>
                        </Card>
                      );
                    })}
                  </VStack>
                </VStack>

                {/* Permission Matrix Editor */}
                <div className="lg:col-span-2">
                  <VStack gap={4}>
                    <Card variant="muted" padding={4}>
                      <HStack justify="between" vAlign="center" gap={3} wrap="wrap">
                        <HStack gap={2} vAlign="center" wrap="wrap">
                          <Heading level={3} type="display-3">
                            {selectedRole.name}
                          </Heading>
                          <Badge
                            variant="info"
                            label={`${draftPermissions.length}/${PERMISSION_CATALOG.length} active`}
                          />
                          {roleDiffCount > 0 && (
                            <Badge variant="warning" label={`${roleDiffCount} unsaved`} />
                          )}
                        </HStack>

                        <HStack gap={2} wrap="wrap">
                          <Button
                            size="sm"
                            variant="secondary"
                            label="Select All"
                            onClick={() => {
                              const allAllowed = PERMISSION_CATALOG.map((p) => p.key).filter(
                                (k) => isSelectedRoleAdmin || !isAdminExclusivePermission(k)
                              );
                              setDraftPermissions(allAllowed);
                            }}
                          />
                          <Button
                            size="sm"
                            variant="secondary"
                            label="Reset"
                            icon={<RotateCcw className="w-3.5 h-3.5" />}
                            isDisabled={roleDiffCount === 0}
                            onClick={() => setDraftPermissions([...selectedRole.permissions])}
                          />
                          <Button
                            size="sm"
                            variant="primary"
                            label="Save"
                            icon={<CheckCircle2 className="w-3.5 h-3.5" />}
                            isDisabled={roleDiffCount === 0}
                            onClick={requestSaveRoleMatrix}
                          />
                        </HStack>
                      </HStack>
                    </Card>

                    <VStack gap={3}>
                      {permissionGroups.map(([groupName, groupPerms]) => (
                        <Card key={groupName} variant="default" padding={4}>
                          <VStack gap={3}>
                            <HStack justify="between" vAlign="center">
                              <HStack gap={2} vAlign="center">
                                <Text weight="bold" color="primary">
                                  {groupName}
                                </Text>
                                {groupName === 'Security & Access' && (
                                  <Badge variant="error" label="ADMIN ONLY" />
                                )}
                              </HStack>
                              <Badge
                                variant="neutral"
                                label={`${groupPerms.filter((p) => (isAdminExclusivePermission(p.key) ? isSelectedRoleAdmin : draftPermissions.includes(p.key))).length}/${groupPerms.length}`}
                              />
                            </HStack>

                            <Grid columns={{ minWidth: 260, max: 2, repeat: 'fit' }} gap={3}>
                              {groupPerms.map((perm) => {
                                const isAdminOnlyPerm = isAdminExclusivePermission(perm.key);
                                const isChecked = isAdminOnlyPerm
                                  ? isSelectedRoleAdmin
                                  : draftPermissions.includes(perm.key);
                                return (
                                  <Card key={perm.key} variant="muted" padding={3}>
                                    <div className="flex items-start justify-between gap-2.5">
                                      <div className="min-w-0 flex-1">
                                        <CheckboxInput
                                          label={perm.label}
                                          description={perm.description}
                                          value={isChecked}
                                          isDisabled={isAdminOnlyPerm}
                                          disabledMessage="Admin only"
                                          onChange={(checked) =>
                                            toggleDraftPermission(perm.key, checked)
                                          }
                                        />
                                      </div>
                                      <div className="shrink-0 whitespace-nowrap pt-0.5">
                                        <Badge
                                          variant={SEVERITY_BADGE_MAP[perm.risk]}
                                          label={perm.risk}
                                        />
                                      </div>
                                    </div>
                                  </Card>
                                );
                              })}
                            </Grid>
                          </VStack>
                        </Card>
                      ))}
                    </VStack>
                  </VStack>
                </div>
              </Grid>
            </div>
          )}

          {/* TAB 3: AUDIT LOG */}
          {activeTab === 'audit' && (
            <div role="tabpanel" id="panel-audit">
              <VStack gap={4}>
                <Grid columns={{ minWidth: 170, max: 6, repeat: 'fit' }} gap={2}>
                  <TextInput
                    label="Search Audit Log"
                    type="search"
                    value={auditQuery}
                    onChange={setAuditQuery}
                    placeholder="Action, account, target..."
                  />
                  <Selector
                    label="Category"
                    options={AUDIT_CATEGORY_OPTIONS}
                    value={auditCategory}
                    onChange={(val) => setAuditCategory(val as AuditCategoryFilter)}
                  />
                  <Selector
                    label="Severity"
                    options={AUDIT_SEVERITY_OPTIONS}
                    value={auditSeverity}
                    onChange={(val) => setAuditSeverity(val as AuditSeverityFilter)}
                  />
                  <Selector
                    label="Status"
                    options={AUDIT_STATUS_OPTIONS}
                    value={auditStatus}
                    onChange={(val) => setAuditStatus(val as AuditStatusFilter)}
                  />
                  <VStack gap={1}>
                    <label
                      htmlFor="audit-date-from"
                      className="text-xs font-medium"
                      style={{ color: 'var(--color-text-secondary)' }}
                    >
                      From Date
                    </label>
                    <input
                      id="audit-date-from"
                      type="date"
                      value={auditDateFrom}
                      onChange={(e) => setAuditDateFrom(e.target.value)}
                      className={DATE_INPUT_CLASS}
                      style={DATE_INPUT_STYLE}
                    />
                  </VStack>
                  <VStack gap={1}>
                    <label
                      htmlFor="audit-date-to"
                      className="text-xs font-medium"
                      style={{ color: 'var(--color-text-secondary)' }}
                    >
                      To Date
                    </label>
                    <input
                      id="audit-date-to"
                      type="date"
                      value={auditDateTo}
                      onChange={(e) => setAuditDateTo(e.target.value)}
                      className={DATE_INPUT_CLASS}
                      style={DATE_INPUT_STYLE}
                    />
                  </VStack>
                </Grid>

                <HStack justify="between" vAlign="center" wrap="wrap" gap={2}>
                  <Text size="sm" color="secondary">
                    Showing {filteredAudits.length} of {auditLogs.length} audit events
                  </Text>
                  <HStack gap={2} wrap="wrap">
                    {(auditQuery ||
                      auditCategory !== 'ALL' ||
                      auditSeverity !== 'ALL' ||
                      auditStatus !== 'ALL' ||
                      auditDateFrom ||
                      auditDateTo) && (
                      <Button
                        size="sm"
                        variant="ghost"
                        label="Reset Filters"
                        onClick={() => {
                          setAuditQuery('');
                          setAuditCategory('ALL');
                          setAuditSeverity('ALL');
                          setAuditStatus('ALL');
                          setAuditDateFrom('');
                          setAuditDateTo('');
                        }}
                      />
                    )}
                    <Button
                      size="sm"
                      variant="secondary"
                      label="Export Filtered CSV"
                      icon={<Download className="w-4 h-4" />}
                      onClick={handleExportAuditCsv}
                      isDisabled={filteredAudits.length === 0}
                    />
                  </HStack>
                </HStack>

                {filteredAudits.length === 0 ? (
                  <EmptyState
                    title="No Audit Events Match Current Filters"
                    description="Adjust the date range, category, or search term to inspect administrative audit history."
                    icon={<FileClock className="w-8 h-8" />}
                  />
                ) : (
                  <div className="pk-scrollable-panel pk-sticky-table rounded-lg border border-[var(--color-border-subtle)]">
                    <div className="min-w-[1140px]">
                      <Table
                        columns={auditColumns}
                        data={filteredAudits}
                        idKey="id"
                        density="compact"
                        hasHover
                        aria-label="Security Audit Log"
                      />
                    </div>
                  </div>
                )}
              </VStack>
            </div>
          )}

          {/* TAB 4: LOGIN HISTORY */}
          {activeTab === 'logins' && (
            <div key="panel-logins" role="tabpanel" id="panel-logins" className="pk-tab-panel">
              <VStack gap={4}>
                <Grid columns={{ minWidth: 190, max: 4, repeat: 'fit' }} gap={3}>
                  <TextInput
                    label="Search Login History"
                    type="search"
                    value={loginQuery}
                    onChange={setLoginQuery}
                    placeholder="Username, role, or details..."
                  />
                  <Selector
                    label="Status"
                    options={LOGIN_STATUS_OPTIONS}
                    value={loginStatus}
                    onChange={(val) => setLoginStatus(val as LoginStatusFilter)}
                  />
                  <VStack gap={1}>
                    <label
                      htmlFor="login-date-from"
                      className="text-xs font-medium"
                      style={{ color: 'var(--color-text-secondary)' }}
                    >
                      From Date
                    </label>
                    <input
                      id="login-date-from"
                      type="date"
                      value={loginDateFrom}
                      onChange={(e) => setLoginDateFrom(e.target.value)}
                      className={DATE_INPUT_CLASS}
                      style={DATE_INPUT_STYLE}
                    />
                  </VStack>
                  <VStack gap={1}>
                    <label
                      htmlFor="login-date-to"
                      className="text-xs font-medium"
                      style={{ color: 'var(--color-text-secondary)' }}
                    >
                      To Date
                    </label>
                    <input
                      id="login-date-to"
                      type="date"
                      value={loginDateTo}
                      onChange={(e) => setLoginDateTo(e.target.value)}
                      className={DATE_INPUT_CLASS}
                      style={DATE_INPUT_STYLE}
                    />
                  </VStack>
                </Grid>

                <HStack justify="between" vAlign="center" wrap="wrap" gap={2}>
                  <Text size="sm" color="secondary">
                    Showing {filteredLogins.length} of {loginHistory.length} login events
                  </Text>
                  {(loginQuery || loginStatus !== 'ALL' || loginDateFrom || loginDateTo) && (
                    <Button
                      size="sm"
                      variant="ghost"
                      label="Reset Filters"
                      onClick={() => {
                        setLoginQuery('');
                        setLoginStatus('ALL');
                        setLoginDateFrom('');
                        setLoginDateTo('');
                      }}
                    />
                  )}
                </HStack>

                {filteredLogins.length === 0 ? (
                  <EmptyState
                    title="No Login Records Found"
                    description="Login, logout, and failed sign-in events will appear here."
                    icon={<KeyRound className="w-8 h-8" />}
                  />
                ) : (
                  <div className="pk-table-scroll rounded-lg border border-[var(--color-border-subtle)]">
                    <div className="min-w-[815px]">
                      <Table
                        columns={loginColumns}
                        data={filteredLogins}
                        idKey="id"
                        density="compact"
                        hasHover
                        aria-label="Login History"
                      />
                    </div>
                  </div>
                )}
              </VStack>
            </div>
          )}
        </VStack>
      </Card>

      {/* DIALOG: Create Staff Account */}
      <Dialog
        isOpen={isCreateAccountOpen}
        onOpenChange={(open) => {
          if (!open) {
            setIsCreateAccountOpen(false);
            setCreateFormError(null);
          }
        }}
        purpose="form"
        width={480}
        maxHeight="90dvh"
      >
        <form onSubmit={handleCreateAccountSubmit} className="flex flex-col flex-1 min-h-0 gap-3">
          <div className="shrink-0">
            <DialogHeader
              title="Create Account"
              subtitle="Add a new staff account."
              startContent={<UserPlus className="w-5 h-5 text-amber-500" />}
              onOpenChange={(open) => {
                if (!open) setIsCreateAccountOpen(false);
              }}
            />
          </div>

          <div className="flex-1 min-h-0 overflow-y-auto pr-1">
            <VStack gap={3}>
              {createFormError && (
                <Banner
                  status="error"
                  title="Validation Error"
                  description={createFormError}
                  collapsible={false}
                />
              )}

              <TextInput
                label="Username"
                value={createUsername}
                onChange={setCreateUsername}
                placeholder="e.g. mod_01"
                isRequired
              />
              <TextInput
                label="Email (optional)"
                type="email"
                value={createEmail}
                onChange={setCreateEmail}
                placeholder="staff@pactkeeper.gg"
              />
              <TextInput
                label="Password"
                type="password"
                value={createPassword}
                onChange={setCreatePassword}
                placeholder="Minimum 8 characters"
                isRequired
              />
              <Selector
                label="Role"
                options={availableRoleOptions}
                value={createRole}
                onChange={(val) => setCreateRole(String(val))}
              />
            </VStack>
          </div>

          <div className="shrink-0 pt-3 border-t border-[var(--color-border-subtle)]">
            <HStack justify="end" gap={2} wrap="wrap">
              <Button
                variant="secondary"
                label="Cancel"
                onClick={() => setIsCreateAccountOpen(false)}
              />
              <Button
                type="submit"
                variant="primary"
                label="Create Account"
              />
            </HStack>
          </div>
        </form>
      </Dialog>

      {/* DIALOG: Account Details (Read / Update Role / Reset Password / Lock / Sign Out / Delete) */}
      <Dialog
        isOpen={activeDetailAccount !== null}
        onOpenChange={(open) => {
          if (!open) {
            setDetailAccount(null);
            setDetailPassword('');
            setDetailPasswordConfirm('');
            setDetailPasswordError(null);
          }
        }}
        purpose="form"
        width={560}
        maxHeight="88dvh"
      >
        {activeDetailAccount && (() => {
          const isSelf =
            activeDetailAccount.username.toLowerCase() === currentUsername.toLowerCase();
          const isLocked = activeDetailAccount.status === 'LOCKED';
          const roleChanged = detailRole !== String(activeDetailAccount.role);

          return (
            <div className="flex flex-col flex-1 min-h-0 gap-3">
              <div className="shrink-0">
                <DialogHeader
                  title="Account Details"
                  subtitle={activeDetailAccount.username}
                  startContent={<Users className="w-5 h-5 text-amber-500" />}
                  onOpenChange={(open) => {
                    if (!open) {
                      setDetailAccount(null);
                      setDetailPassword('');
                      setDetailPasswordConfirm('');
                      setDetailPasswordError(null);
                    }
                  }}
                />
              </div>

              <div className="flex-1 min-h-0 overflow-y-auto pr-1">
                <VStack gap={3}>
                  {/* Account Summary */}
                  <Card variant="muted" padding={3}>
                    <VStack gap={3}>
                      <HStack justify="between" vAlign="center" gap={2} wrap="wrap">
                        <HStack gap={2} vAlign="center" wrap="wrap">
                          <Text weight="semibold" color="primary">
                            {activeDetailAccount.username}
                          </Text>
                          {isSelf && <Badge variant="yellow" label="YOU" />}
                        </HStack>
                        <HStack gap={1.5} wrap="wrap">
                          <Badge
                            variant={getRoleBadgeVariant(String(activeDetailAccount.role))}
                            label={String(activeDetailAccount.role)}
                          />
                          <Badge
                            variant={
                              ACCOUNT_STATUS_BADGE_MAP[activeDetailAccount.status] ?? 'neutral'
                            }
                            label={activeDetailAccount.status}
                          />
                        </HStack>
                      </HStack>

                      <Grid columns={{ minWidth: 200, max: 2, repeat: 'fit' }} gap={2}>
                        <VStack gap={0.5}>
                          <Text type="supporting" size="xsm" color="secondary">
                            Email
                          </Text>
                          <Text size="sm" color="primary">
                            {activeDetailAccount.email || '—'}
                          </Text>
                        </VStack>
                        <VStack gap={0.5}>
                          <Text type="supporting" size="xsm" color="secondary">
                            Account ID
                          </Text>
                          <Text type="code" size="xsm" color="primary">
                            {activeDetailAccount.id}
                          </Text>
                        </VStack>
                        <VStack gap={0.5}>
                          <Text type="supporting" size="xsm" color="secondary">
                            Created
                          </Text>
                          <Text size="sm" color="primary">
                            {formatDateTime(activeDetailAccount.createdAt)}
                          </Text>
                        </VStack>
                        <VStack gap={0.5}>
                          <Text type="supporting" size="xsm" color="secondary">
                            Last Login
                          </Text>
                          <Text size="sm" color="primary">
                            {activeDetailAccount.lastLoginAt
                              ? formatDateTime(activeDetailAccount.lastLoginAt)
                              : 'Never'}
                          </Text>
                        </VStack>
                      </Grid>
                    </VStack>
                  </Card>

                  {/* Update Role */}
                  <Card padding={3}>
                    <VStack gap={2}>
                      <HStack gap={1.5} vAlign="center">
                        <Shield className="w-4 h-4 text-amber-500" />
                        <Text size="sm" weight="semibold" color="primary">
                          Role
                        </Text>
                      </HStack>
                      <HStack gap={2} vAlign="end" wrap="wrap">
                        <div className="flex-1 min-w-[200px]">
                          <Selector
                            label="Assigned Role"
                            options={availableRoleOptions}
                            value={detailRole}
                            onChange={(val) => setDetailRole(String(val))}
                            isDisabled={isSelf}
                          />
                        </div>
                        <Button
                          size="sm"
                          variant="primary"
                          label="Save Role"
                          isDisabled={isSelf || !roleChanged}
                          onClick={handleAssignDetailRole}
                        />
                      </HStack>
                      {isSelf && (
                        <Text type="supporting" size="xsm" color="secondary">
                          You cannot change your own role.
                        </Text>
                      )}
                    </VStack>
                  </Card>

                  {/* Reset Password */}
                  <Card padding={3}>
                    <form onSubmit={handleResetDetailPassword}>
                      <VStack gap={2}>
                        <HStack gap={1.5} vAlign="center">
                          <Key className="w-4 h-4 text-amber-500" />
                          <Text size="sm" weight="semibold" color="primary">
                            Reset Password
                          </Text>
                        </HStack>
                        {detailPasswordError && (
                          <Banner
                            status="error"
                            title="Invalid Password"
                            description={detailPasswordError}
                            collapsible={false}
                          />
                        )}
                        <Grid columns={{ minWidth: 200, max: 2, repeat: 'fit' }} gap={2}>
                          <TextInput
                            label="New Password"
                            type="password"
                            value={detailPassword}
                            onChange={setDetailPassword}
                            placeholder="Min 8 characters"
                          />
                          <TextInput
                            label="Confirm Password"
                            type="password"
                            value={detailPasswordConfirm}
                            onChange={setDetailPasswordConfirm}
                            placeholder="Repeat password"
                          />
                        </Grid>
                        <HStack justify="end">
                          <Button
                            type="submit"
                            size="sm"
                            variant="secondary"
                            label="Reset Password"
                            icon={<Key className="w-3.5 h-3.5" />}
                            isDisabled={!detailPassword && !detailPasswordConfirm}
                          />
                        </HStack>
                      </VStack>
                    </form>
                  </Card>

                  {/* Status, Sessions & Delete */}
                  <Card padding={3}>
                    <VStack gap={2}>
                      <Text size="sm" weight="semibold" color="primary">
                        Account Actions
                      </Text>
                      <HStack gap={2} wrap="wrap">
                        <Button
                          size="sm"
                          variant={isLocked ? 'primary' : 'secondary'}
                          label={isLocked ? 'Unlock Account' : 'Lock Account'}
                          icon={
                            isLocked ? (
                              <Unlock className="w-3.5 h-3.5" />
                            ) : (
                              <Lock className="w-3.5 h-3.5" />
                            )
                          }
                          isDisabled={isSelf || actionBusy}
                          onClick={() => requestAccountLockToggle(activeDetailAccount)}
                        />
                        <Button
                          size="sm"
                          variant="secondary"
                          label="Sign Out Sessions"
                          icon={<LogOut className="w-3.5 h-3.5" />}
                          isDisabled={actionBusy}
                          onClick={() => requestRevokeSessions(activeDetailAccount)}
                        />
                        <Button
                          size="sm"
                          variant="destructive"
                          label="Delete Account"
                          icon={<Trash2 className="w-3.5 h-3.5" />}
                          isDisabled={isSelf || actionBusy}
                          onClick={() => requestDeleteAccount(activeDetailAccount)}
                        />
                      </HStack>
                      {isSelf && (
                        <Text type="supporting" size="xsm" color="secondary">
                          You cannot lock or delete your own active account.
                        </Text>
                      )}
                    </VStack>
                  </Card>
                </VStack>
              </div>

              <div className="shrink-0 pt-3 border-t border-[var(--color-border-subtle)]">
                <HStack justify="end" wrap="wrap">
                  <Button
                    variant="secondary"
                    label="Close"
                    onClick={() => {
                      setDetailAccount(null);
                      setDetailPassword('');
                      setDetailPasswordConfirm('');
                      setDetailPasswordError(null);
                    }}
                  />
                </HStack>
              </div>
            </div>
          );
        })()}
      </Dialog>

      {/* DIALOG: Create Custom Role */}
      <Dialog
        isOpen={isCreateRoleOpen}
        onOpenChange={(open) => {
          if (!open) {
            setIsCreateRoleOpen(false);
            setNewRoleError(null);
          }
        }}
        purpose="form"
        width={620}
        maxHeight="90dvh"
      >
        <form onSubmit={handleCreateRoleSubmit} className="flex flex-col flex-1 min-h-0 gap-3">
          <div className="shrink-0">
            <DialogHeader
              title="Create Role"
              subtitle="Create a new role and select its permissions."
              startContent={<ShieldAlert className="w-5 h-5 text-amber-500" />}
              onOpenChange={(open) => {
                if (!open) setIsCreateRoleOpen(false);
              }}
            />
          </div>

          <div className="flex-1 min-h-0 overflow-y-auto pr-1">
            <VStack gap={3}>
              {newRoleError && (
                <Banner
                  status="error"
                  title="Role Definition Incomplete"
                  description={newRoleError}
                  collapsible={false}
                />
              )}

              <TextInput
                label="Role Name"
                value={newRoleName}
                onChange={setNewRoleName}
                placeholder="e.g. Economy Auditor"
                isRequired
              />
              <TextArea
                label="Description"
                value={newRoleDescription}
                onChange={setNewRoleDescription}
                rows={2}
                placeholder="Describe scope of responsibility and escalation boundaries..."
              />

              <VStack gap={2}>
                <Text size="sm" weight="semibold" color="primary">
                  Select Initial Capabilities ({newRolePermissions.length} selected)
                </Text>
                <div className="space-y-2">
                  {PERMISSION_CATALOG.filter((perm) => !isAdminExclusivePermission(perm.key)).map(
                    (perm) => (
                      <Card key={perm.key} variant="muted" padding={2}>
                        <div className="flex items-center justify-between gap-2.5">
                          <div className="min-w-0 flex-1">
                            <CheckboxInput
                              label={perm.label}
                              description={perm.description}
                              value={newRolePermissions.includes(perm.key)}
                              onChange={(checked) => {
                                setNewRolePermissions((prev) =>
                                  checked
                                    ? prev.includes(perm.key)
                                      ? prev
                                      : [...prev, perm.key]
                                    : prev.filter((k) => k !== perm.key)
                                );
                              }}
                            />
                          </div>
                          <div className="shrink-0 whitespace-nowrap">
                            <Badge variant={SEVERITY_BADGE_MAP[perm.risk]} label={perm.risk} />
                          </div>
                        </div>
                      </Card>
                    )
                  )}
                </div>
              </VStack>
            </VStack>
          </div>

          <div className="shrink-0 pt-3 border-t border-[var(--color-border-subtle)]">
            <HStack justify="end" gap={2} wrap="wrap">
              <Button
                variant="secondary"
                label="Cancel"
                onClick={() => setIsCreateRoleOpen(false)}
              />
              <Button
                type="submit"
                variant="primary"
                label="Create Role"
                isDisabled={actionBusy}
              />
            </HStack>
          </div>
        </form>
      </Dialog>

      {/* DIALOG: Forensic Audit Event Inspector */}
      <Dialog
        isOpen={inspectingAudit !== null}
        onOpenChange={(open) => {
          if (!open) setInspectingAudit(null);
        }}
        purpose="info"
        width={620}
        maxHeight="90dvh"
      >
        {inspectingAudit && (
          <div className="flex flex-col flex-1 min-h-0 gap-3">
            <div className="shrink-0">
              <DialogHeader
                title={inspectingAudit.action}
                subtitle={`Audit Record ${inspectingAudit.id} • ${formatDateTime(inspectingAudit.timestamp)}`}
                startContent={<FileClock className="w-5 h-5 text-amber-500" />}
                onOpenChange={(open) => {
                  if (!open) setInspectingAudit(null);
                }}
              />
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto pr-1">
              <VStack gap={4}>
                <HStack gap={2} wrap="wrap">
                  <Badge
                    variant={SEVERITY_BADGE_MAP[inspectingAudit.severity]}
                    label={inspectingAudit.severity}
                  />
                  <Badge variant="neutral" label={inspectingAudit.category} />
                  <Badge
                    variant={inspectingAudit.status === 'FAILED' ? 'error' : 'success'}
                    label={inspectingAudit.status}
                  />
                  <Badge
                    variant={inspectingAudit.source === 'BACKEND_API' ? 'info' : 'yellow'}
                    label={inspectingAudit.source}
                  />
                </HStack>

                <Grid columns={{ minWidth: 220, max: 2, repeat: 'fit' }} gap={3}>
                  <Card variant="muted" padding={3}>
                    <VStack gap={0.5}>
                      <Text type="supporting" size="xsm" color="secondary">
                        Account
                      </Text>
                      <Text size="sm" weight="semibold" color="primary">
                        {inspectingAudit.actorUsername} ({inspectingAudit.actorRole})
                      </Text>
                    </VStack>
                  </Card>
                  <Card variant="muted" padding={3}>
                    <VStack gap={0.5}>
                      <Text type="supporting" size="xsm" color="secondary">
                        Target
                      </Text>
                      <Text size="sm" weight="semibold" color="primary">
                        {[inspectingAudit.targetType, inspectingAudit.targetLabel, inspectingAudit.targetId]
                          .filter(Boolean)
                          .join(' / ') || '—'}
                      </Text>
                    </VStack>
                  </Card>
                </Grid>

                {inspectingAudit.rationale && (
                  <Card variant="muted" padding={3}>
                    <VStack gap={1}>
                      <Text type="supporting" size="xsm" color="secondary">
                        Reason
                      </Text>
                      <Text size="sm" color="primary">
                        {inspectingAudit.rationale}
                      </Text>
                    </VStack>
                  </Card>
                )}

                {inspectingAudit.errorMessage && (
                  <Banner
                    status="error"
                    title="Error"
                    description={inspectingAudit.errorMessage}
                    collapsible={false}
                  />
                )}

                {(inspectingAudit.beforeState || inspectingAudit.afterState) && (
                  <Grid columns={{ minWidth: 240, max: 2, repeat: 'fit' }} gap={3}>
                    {inspectingAudit.beforeState && (
                      <Card variant="muted" padding={3}>
                        <VStack gap={1}>
                          <Text type="supporting" size="xsm" color="secondary">
                            Before State
                          </Text>
                          <pre className="text-[11px] font-mono overflow-x-auto whitespace-pre-wrap break-all">
                            {JSON.stringify(inspectingAudit.beforeState, null, 2)}
                          </pre>
                        </VStack>
                      </Card>
                    )}
                    {inspectingAudit.afterState && (
                      <Card variant="muted" padding={3}>
                        <VStack gap={1}>
                          <Text type="supporting" size="xsm" color="secondary">
                            After State
                          </Text>
                          <pre className="text-[11px] font-mono overflow-x-auto whitespace-pre-wrap break-all">
                            {JSON.stringify(inspectingAudit.afterState, null, 2)}
                          </pre>
                        </VStack>
                      </Card>
                    )}
                  </Grid>
                )}
              </VStack>
            </div>

            <div className="shrink-0 pt-3 border-t border-[var(--color-border-subtle)]">
              <HStack justify="end" wrap="wrap">
                <Button variant="primary" label="Close" onClick={() => setInspectingAudit(null)} />
              </HStack>
            </div>
          </div>
        )}
      </Dialog>

      {/* Simple Yes / No Confirmation Dialog */}
      <Dialog
        isOpen={confirmDialog !== null}
        onOpenChange={(open) => {
          if (!open && !actionBusy) setConfirmDialog(null);
        }}
        purpose="info"
        width={440}
        maxHeight="80dvh"
      >
        {confirmDialog && (
          <div className="flex flex-col flex-1 min-h-0 gap-3">
            <div className="shrink-0">
              <DialogHeader
                title={confirmDialog.title}
                onOpenChange={(open) => {
                  if (!open && !actionBusy) setConfirmDialog(null);
                }}
              />
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto pr-1">
              <VStack gap={3}>
                <Text size="sm" color="secondary">
                  {confirmDialog.message}
                </Text>

                {confirmDialog.details && confirmDialog.details.length > 0 && (
                  <Card variant="muted" padding={3}>
                    <VStack gap={2}>
                      {confirmDialog.details.map((item, idx) => (
                        <div
                          key={`${item.label}-${item.value}-${idx}`}
                          className="flex items-start justify-between gap-3"
                        >
                          <div className="shrink-0">
                            {item.tone === 'added' ? (
                              <Badge variant="success" label={`+ ${item.label}`} />
                            ) : item.tone === 'removed' ? (
                              <Badge variant="error" label={`- ${item.label}`} />
                            ) : (
                              <Text type="supporting" size="xsm" color="secondary">
                                {item.label}
                              </Text>
                            )}
                          </div>
                          <Text size="sm" weight="medium" color="primary" className="text-right">
                            {item.value}
                          </Text>
                        </div>
                      ))}
                    </VStack>
                  </Card>
                )}
              </VStack>
            </div>

            <div className="shrink-0 pt-3 border-t border-[var(--color-border-subtle)]">
              <HStack justify="end" gap={2}>
                <Button
                  size="sm"
                  variant="secondary"
                  label="No"
                  isDisabled={actionBusy}
                  onClick={() => setConfirmDialog(null)}
                />
                <Button
                  size="sm"
                  variant={confirmDialog.destructive ? 'destructive' : 'primary'}
                  label="Yes"
                  isDisabled={actionBusy}
                  onClick={async () => {
                    const action = confirmDialog.onConfirm;
                    setConfirmDialog(null);
                    await action();
                  }}
                />
              </HStack>
            </div>
          </div>
        )}
      </Dialog>
    </ConsolePage>
  );
};
