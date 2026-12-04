export type NavGroupId = 'operations' | 'liveops' | 'governance';

export interface NavLayoutConfig {
  groupOrder: NavGroupId[];
  groupItems: Record<NavGroupId, string[]>;
}

export const NAV_GROUP_LABELS: Record<NavGroupId, string> = {
  operations: 'Operations',
  liveops: 'Game Management',
  governance: 'Security',
};

export const DEFAULT_NAV_GROUP_ORDER: readonly NavGroupId[] = [
  'operations',
  'liveops',
  'governance',
];

export const DEFAULT_NAV_GROUP_ITEMS: Readonly<Record<NavGroupId, readonly string[]>> = {
  operations: ['/', '/infrastructure', '/players', '/matches', '/support', '/payments'],
  liveops: ['/balance', '/rewards', '/events', '/shops', '/gacha', '/content', '/top-up'],
  governance: ['/security'],
};

const VALID_GROUPS = new Set<NavGroupId>(DEFAULT_NAV_GROUP_ORDER);

const DEFAULT_PATH_GROUP = new Map<string, NavGroupId>(
  DEFAULT_NAV_GROUP_ORDER.flatMap((groupId) =>
    DEFAULT_NAV_GROUP_ITEMS[groupId].map((path) => [path, groupId] as const),
  ),
);

export function createDefaultNavLayout(): NavLayoutConfig {
  return {
    groupOrder: [...DEFAULT_NAV_GROUP_ORDER],
    groupItems: {
      operations: [...DEFAULT_NAV_GROUP_ITEMS.operations],
      liveops: [...DEFAULT_NAV_GROUP_ITEMS.liveops],
      governance: [...DEFAULT_NAV_GROUP_ITEMS.governance],
    },
  };
}

export function normalizeNavLayout(raw: unknown): NavLayoutConfig {
  const fallback = createDefaultNavLayout();
  if (!raw || typeof raw !== 'object') {
    return fallback;
  }

  const candidate = raw as Partial<NavLayoutConfig>;
  const rawOrder = Array.isArray(candidate.groupOrder) ? candidate.groupOrder : [];
  const groupOrder: NavGroupId[] = [];
  const seenGroups = new Set<NavGroupId>();

  for (const entry of rawOrder) {
    if (typeof entry === 'string' && VALID_GROUPS.has(entry as NavGroupId)) {
      const groupId = entry as NavGroupId;
      if (!seenGroups.has(groupId)) {
        seenGroups.add(groupId);
        groupOrder.push(groupId);
      }
    }
  }
  for (const groupId of DEFAULT_NAV_GROUP_ORDER) {
    if (!seenGroups.has(groupId)) {
      seenGroups.add(groupId);
      groupOrder.push(groupId);
    }
  }

  const rawItems =
    candidate.groupItems && typeof candidate.groupItems === 'object'
      ? (candidate.groupItems as Partial<Record<NavGroupId, unknown>>)
      : {};

  const groupItems: Record<NavGroupId, string[]> = {
    operations: [],
    liveops: [],
    governance: [],
  };
  const seenPaths = new Set<string>();

  for (const groupId of DEFAULT_NAV_GROUP_ORDER) {
    const list = Array.isArray(rawItems[groupId]) ? (rawItems[groupId] as unknown[]) : [];
    for (const item of list) {
      if (typeof item === 'string' && DEFAULT_PATH_GROUP.has(item) && !seenPaths.has(item)) {
        seenPaths.add(item);
        groupItems[groupId].push(item);
      }
    }
  }

  for (const [path, defaultGroup] of DEFAULT_PATH_GROUP.entries()) {
    if (!seenPaths.has(path)) {
      seenPaths.add(path);
      groupItems[defaultGroup].push(path);
    }
  }

  return { groupOrder, groupItems };
}

export function isDefaultNavLayout(layout: NavLayoutConfig): boolean {
  if (layout.groupOrder.length !== DEFAULT_NAV_GROUP_ORDER.length) return false;
  for (let i = 0; i < DEFAULT_NAV_GROUP_ORDER.length; i += 1) {
    if (layout.groupOrder[i] !== DEFAULT_NAV_GROUP_ORDER[i]) return false;
  }

  for (const groupId of DEFAULT_NAV_GROUP_ORDER) {
    const current = layout.groupItems[groupId];
    const defaults = DEFAULT_NAV_GROUP_ITEMS[groupId];
    if (current.length !== defaults.length) return false;
    for (let i = 0; i < defaults.length; i += 1) {
      if (current[i] !== defaults[i]) return false;
    }
  }

  return true;
}

export function reorderNavGroup(
  layout: NavLayoutConfig,
  sourceGroup: NavGroupId,
  targetGroup: NavGroupId,
  position: 'before' | 'after',
): NavLayoutConfig {
  if (sourceGroup === targetGroup) return layout;

  const remaining = layout.groupOrder.filter((g) => g !== sourceGroup);
  const targetIdx = remaining.indexOf(targetGroup);
  if (targetIdx === -1) return layout;

  const insertIdx = position === 'before' ? targetIdx : targetIdx + 1;
  const nextOrder = [
    ...remaining.slice(0, insertIdx),
    sourceGroup,
    ...remaining.slice(insertIdx),
  ];

  return {
    ...layout,
    groupOrder: nextOrder,
  };
}

export function moveNavGroupStep(
  layout: NavLayoutConfig,
  groupId: NavGroupId,
  direction: 'up' | 'down',
  visibleGroups: NavGroupId[],
): NavLayoutConfig {
  const idx = visibleGroups.indexOf(groupId);
  if (idx === -1) return layout;

  const neighborIdx = direction === 'up' ? idx - 1 : idx + 1;
  if (neighborIdx < 0 || neighborIdx >= visibleGroups.length) return layout;

  const neighborGroup = visibleGroups[neighborIdx];
  return reorderNavGroup(
    layout,
    groupId,
    neighborGroup,
    direction === 'up' ? 'before' : 'after',
  );
}

export function moveNavItem(
  layout: NavLayoutConfig,
  sourcePath: string,
  targetGroup: NavGroupId,
  targetPath?: string,
  position: 'before' | 'after' = 'before',
): NavLayoutConfig {
  if (targetPath && targetPath === sourcePath) return layout;
  if (!DEFAULT_PATH_GROUP.has(sourcePath)) return layout;

  const nextGroupItems: Record<NavGroupId, string[]> = {
    operations: layout.groupItems.operations.filter((p) => p !== sourcePath),
    liveops: layout.groupItems.liveops.filter((p) => p !== sourcePath),
    governance: layout.groupItems.governance.filter((p) => p !== sourcePath),
  };

  const targetList = [...nextGroupItems[targetGroup]];
  if (targetPath) {
    const targetIdx = targetList.indexOf(targetPath);
    if (targetIdx !== -1) {
      const insertIdx = position === 'before' ? targetIdx : targetIdx + 1;
      targetList.splice(insertIdx, 0, sourcePath);
    } else {
      targetList.push(sourcePath);
    }
  } else {
    targetList.push(sourcePath);
  }

  nextGroupItems[targetGroup] = targetList;

  return {
    ...layout,
    groupItems: nextGroupItems,
  };
}

export function moveNavItemStep(
  layout: NavLayoutConfig,
  groupId: NavGroupId,
  path: string,
  direction: 'up' | 'down',
  visiblePathsInGroup: string[],
): NavLayoutConfig {
  const idx = visiblePathsInGroup.indexOf(path);
  if (idx === -1) return layout;

  const neighborIdx = direction === 'up' ? idx - 1 : idx + 1;
  if (neighborIdx < 0 || neighborIdx >= visiblePathsInGroup.length) return layout;

  const neighborPath = visiblePathsInGroup[neighborIdx];
  return moveNavItem(
    layout,
    path,
    groupId,
    neighborPath,
    direction === 'up' ? 'before' : 'after',
  );
}
