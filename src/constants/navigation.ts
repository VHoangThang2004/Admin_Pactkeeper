import {
  Award,
  CalendarClock,
  CreditCard,
  Database,
  LayoutDashboard,
  LifeBuoy,
  Package,
  Scale,
  Server,
  ShieldAlert,
  Sparkles,
  Store,
  Swords,
  Users,
} from 'lucide-react';
import type { AdminPermissionKey } from '../types';
import type { NavGroupId, NavLayoutConfig } from '../utils/navLayout';
import { hasAnyPermission, hasPermission } from '../utils/permissions';

export interface NavItemDef {
  path: string;
  label: string;
  icon: typeof LayoutDashboard;
  permissions: AdminPermissionKey[];
  group: NavGroupId;
}

export const NAV_ITEMS: NavItemDef[] = [
  {
    path: '/',
    label: 'Dashboard',
    icon: LayoutDashboard,
    permissions: ['dashboard.view'],
    group: 'operations',
  },
  {
    path: '/infrastructure',
    label: 'Infrastructure',
    icon: Server,
    permissions: ['dashboard.view', 'server.killswitch', 'system.config'],
    group: 'operations',
  },
  {
    path: '/players',
    label: 'Players',
    icon: Users,
    permissions: ['players.view'],
    group: 'operations',
  },
  {
    path: '/matches',
    label: 'Matches',
    icon: Swords,
    permissions: ['matches.view'],
    group: 'operations',
  },
  {
    path: '/support',
    label: 'Support',
    icon: LifeBuoy,
    permissions: ['support.chat'],
    group: 'operations',
  },
  {
    path: '/payments',
    label: 'Payments',
    icon: CreditCard,
    permissions: ['payments.view', 'payments.troubleshoot'],
    group: 'operations',
  },
  {
    path: '/balance',
    label: 'Balance & Versions',
    icon: Scale,
    permissions: ['balance.view', 'balance.manage'],
    group: 'liveops',
  },
  {
    path: '/rewards',
    label: 'Quests & Rewards',
    icon: Award,
    permissions: ['rewards.view', 'rewards.manage'],
    group: 'liveops',
  },
  {
    path: '/events',
    label: 'Events',
    icon: CalendarClock,
    permissions: ['rewards.view', 'rewards.manage', 'content.manage', 'system.config'],
    group: 'liveops',
  },
  {
    path: '/shops',
    label: 'Shops',
    icon: Store,
    permissions: ['shops.manage'],
    group: 'liveops',
  },
  {
    path: '/gacha',
    label: 'Gacha Banners',
    icon: Sparkles,
    permissions: ['gacha.manage'],
    group: 'liveops',
  },
  {
    path: '/content',
    label: 'Game Content',
    icon: Database,
    permissions: ['content.manage'],
    group: 'liveops',
  },
  {
    path: '/top-up',
    label: 'Top-Up Packs',
    icon: Package,
    permissions: ['payments.manage'],
    group: 'liveops',
  },
  {
    path: '/security',
    label: 'Security & Access',
    icon: ShieldAlert,
    permissions: ['security.accounts', 'security.roles', 'security.audit'],
    group: 'governance',
  },
];

export function getVisibleNavItems(
  role: string,
  permissions: AdminPermissionKey[],
): NavItemDef[] {
  const canFullPayments = hasPermission(role, 'payments.view', permissions);
  return NAV_ITEMS.filter((item) => hasAnyPermission(role, item.permissions, permissions)).map(
    (item) =>
      item.path === '/payments' && !canFullPayments
        ? { ...item, label: 'Payment Diagnostics', group: 'operations' as const }
        : item,
  );
}

export function getOrderedVisibleNavItems(
  role: string,
  permissions: AdminPermissionKey[],
  navLayout: NavLayoutConfig,
): NavItemDef[] {
  const visibleItems = getVisibleNavItems(role, permissions);
  const visibleMap = new Map(visibleItems.map((item) => [item.path, item]));
  const hiddenSet = new Set(navLayout.hiddenPaths);

  const orderedAll: NavItemDef[] = [];
  for (const groupId of navLayout.groupOrder) {
    for (const path of navLayout.groupItems[groupId]) {
      const item = visibleMap.get(path);
      if (item) {
        orderedAll.push(item);
      }
    }
  }

  const unhidden = orderedAll.filter((item) => !hiddenSet.has(item.path));
  return unhidden.length > 0 ? unhidden : orderedAll;
}
