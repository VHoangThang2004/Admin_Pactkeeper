import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Bookmark,
  CheckCircle2,
  Download,
  Flame,
  GitCompare,
  History,
  RefreshCw,
  Shield,
  Sparkles,
  Swords,
  Trash2,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Badge, type BadgeVariant } from '@astryxdesign/core/Badge';
import { Banner } from '@astryxdesign/core/Banner';
import { Button } from '@astryxdesign/core/Button';
import { Card } from '@astryxdesign/core/Card';
import { Divider } from '@astryxdesign/core/Divider';
import { EmptyState } from '@astryxdesign/core/EmptyState';
import { HStack } from '@astryxdesign/core/HStack';
import { Heading } from '@astryxdesign/core/Heading';
import { Icon } from '@astryxdesign/core/Icon';
import { MoreMenu } from '@astryxdesign/core/MoreMenu';
import { Selector, type SelectorOptionData } from '@astryxdesign/core/Selector';
import { Tab, TabList } from '@astryxdesign/core/TabList';
import { Table, pixel, proportional, type TableColumn } from '@astryxdesign/core/Table';
import { Text } from '@astryxdesign/core/Text';
import { VStack } from '@astryxdesign/core/VStack';
import { SensitiveActionModal } from './SensitiveActionModal';
import { recordAuditEvent } from '../services/adminSecurityService';
import {
  backfillBalanceSnapshots,
  compareBalanceVersions,
  deleteBalanceSnapshot,
  fetchBalanceSnapshotById,
} from '../services/balanceService';
import type {
  BalanceComparisonItem,
  BalanceComparisonResponse,
  BalanceEntityType,
  BalanceModeFilter,
  BalanceOutlierTransition,
  BalanceSnapshotSummary,
} from '../types';

const LIVE_TARGET_KEY = '__LIVE_CURRENT__';

type CompareRow = BalanceComparisonItem & { _rowKey: string } & Record<string, unknown>;
type SnapshotRow = BalanceSnapshotSummary & { _rowKey: string } & Record<string, unknown>;

const MODE_OPTIONS: SelectorOptionData[] = [
  { value: 'ALL', label: 'All Modes' },
  { value: 'PVP', label: 'PVP' },
  { value: 'RANKED', label: 'Ranked' },
  { value: 'FRIENDLY', label: 'Friendly' },
];

function formatDateTime(iso?: string): string {
  if (!iso) return '—';
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return iso;
  return parsed.toLocaleString('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatShortWindow(start?: string, end?: string): string {
  const fmtDate = (iso?: string) => {
    if (!iso) return 'Start';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return iso;
    return d.toLocaleDateString('vi-VN', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    });
  };
  return `${fmtDate(start)} → ${fmtDate(end)}`;
}

function getTriggerBadge(trigger: string): { label: string; variant: BadgeVariant } {
  const upper = trigger.toUpperCase();
  if (upper === 'AUTO_ON_VERSION_PUBLISH') {
    return { label: 'AUTO ARCHIVE', variant: 'yellow' };
  }
  if (upper === 'BACKFILL_HISTORY') {
    return { label: 'HISTORY SYNC', variant: 'info' };
  }
  if (upper === 'HOTFIX_BASELINE') {
    return { label: 'HOTFIX BASELINE', variant: 'purple' };
  }
  return { label: 'MANUAL', variant: 'cyan' };
}

function getOutlierTransitionBadge(status: BalanceOutlierTransition): {
  label: string;
  variant: BadgeVariant;
} {
  switch (status) {
    case 'RESOLVED':
      return { label: 'RESOLVED', variant: 'success' };
    case 'PERSISTING':
      return { label: 'PERSISTING', variant: 'yellow' };
    case 'NEW_OUTLIER':
      return { label: 'NEW OUTLIER', variant: 'error' };
    default:
      return { label: 'BALANCED', variant: 'neutral' };
  }
}

function escapeCsvCell(value: string | number | boolean | null | undefined): string {
  const str = value == null ? '' : String(value);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export interface BalanceVersionComparePanelProps {
  snapshots: BalanceSnapshotSummary[];
  snapshotsLoading: boolean;
  activeVersion?: string;
  canManageBalance: boolean;
  onRefreshSnapshots: () => Promise<void>;
  onOpenSaveSnapshot: () => void;
}

export const BalanceVersionComparePanel: React.FC<BalanceVersionComparePanelProps> = ({
  snapshots,
  snapshotsLoading,
  activeVersion,
  canManageBalance,
  onRefreshSnapshots,
  onOpenSaveSnapshot,
}) => {
  const [baseSnapshotId, setBaseSnapshotId] = useState<string>('');
  const [targetSelection, setTargetSelection] = useState<string>(LIVE_TARGET_KEY);
  const [compareMode, setCompareMode] = useState<BalanceModeFilter>('ALL');
  const [categoryTab, setCategoryTab] = useState<BalanceEntityType>('unit');
  const [comparison, setComparison] = useState<BalanceComparisonResponse | null>(null);
  const [comparing, setComparing] = useState<boolean>(false);
  const [compareError, setCompareError] = useState<string | null>(null);
  const [actionNotice, setActionNotice] = useState<{ status: 'success' | 'error'; text: string } | null>(null);
  const [pendingDelete, setPendingDelete] = useState<BalanceSnapshotSummary | null>(null);
  const [deleting, setDeleting] = useState<boolean>(false);
  const [backfilling, setBackfilling] = useState<boolean>(false);

  const handleBackfillOfficialSnapshots = async () => {
    if (!canManageBalance) return;
    setBackfilling(true);
    setActionNotice(null);
    const res = await backfillBalanceSnapshots();
    if (res.backendConnected && res.data) {
      setActionNotice({
        status: 'success',
        text: `Synchronized official version release history (${res.data.length} archived snapshots available for comparison).`,
      });
      await onRefreshSnapshots();
    } else {
      setActionNotice({
        status: 'error',
        text: res.error || 'Could not backfill official version snapshots.',
      });
    }
    setBackfilling(false);
  };

  // Pick a sensible default base snapshot when snapshots arrive
  const effectiveBaseId = useMemo(() => {
    if (baseSnapshotId && snapshots.some((s) => s.id === baseSnapshotId)) {
      return baseSnapshotId;
    }
    return snapshots[0]?.id ?? '';
  }, [baseSnapshotId, snapshots]);

  const effectiveTarget = useMemo(() => {
    if (targetSelection === LIVE_TARGET_KEY) return LIVE_TARGET_KEY;
    if (snapshots.some((s) => s.id === targetSelection)) return targetSelection;
    return LIVE_TARGET_KEY;
  }, [targetSelection, snapshots]);

  const runComparison = useCallback(
    async (baseId: string, targetSel: string, mode: BalanceModeFilter) => {
      if (!baseId) {
        setComparison(null);
        setCompareError(null);
        return;
      }

      setComparing(true);
      setCompareError(null);

      const res = await compareBalanceVersions({
        baseSnapshotId: baseId,
        targetSnapshotId: targetSel === LIVE_TARGET_KEY ? undefined : targetSel,
        targetLive: targetSel === LIVE_TARGET_KEY,
        mode,
      });

      if (res.backendConnected && res.data) {
        setComparison(res.data);
      } else {
        setComparison(null);
        setCompareError(res.error || 'Could not compute version comparison.');
      }
      setComparing(false);
    },
    []
  );

  useEffect(() => {
    let active = true;
    if (!effectiveBaseId) {
      return () => {
        active = false;
      };
    }

    const timer = window.setTimeout(() => {
      if (active) {
        void runComparison(effectiveBaseId, effectiveTarget, compareMode);
      }
    }, 0);

    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [effectiveBaseId, effectiveTarget, compareMode, runComparison]);

  const baseOptions = useMemo<SelectorOptionData[]>(
    () =>
      snapshots.map((s) => ({
        value: s.id,
        label: `v${s.patchVersion} · ${s.label} (${s.totalMatches}m)`,
      })),
    [snapshots]
  );

  const targetOptions = useMemo<SelectorOptionData[]>(
    () => [
      {
        value: LIVE_TARGET_KEY,
        label: activeVersion
          ? `Live v${activeVersion} (Since Last Update)`
          : 'Live Current Version (Since Last Update)',
      },
      ...snapshots.map((s) => ({
        value: s.id,
        label: `v${s.patchVersion} · ${s.label} (${s.totalMatches}m)`,
      })),
    ],
    [snapshots, activeVersion]
  );

  const itemsByCategory = useMemo(
    () => ({
      unit: comparison?.units ?? [],
      weapon: comparison?.weapons ?? [],
      trinket: comparison?.trinkets ?? [],
      skill: comparison?.skills ?? [],
    }),
    [comparison]
  );

  const compareRows = useMemo<CompareRow[]>(
    () =>
      (itemsByCategory[categoryTab] ?? []).map((item) => ({
        ...item,
        _rowKey: `${item.category}-${item.id}`,
      })),
    [itemsByCategory, categoryTab]
  );

  const chartData = useMemo(
    () =>
      compareRows.slice(0, 12).map((row) => ({
        name: row.name.length > 14 ? `${row.name.slice(0, 13)}…` : row.name,
        fullName: row.name,
        baseWinRate: Number(row.baseWinRate.toFixed(1)),
        targetWinRate: Number(row.targetWinRate.toFixed(1)),
      })),
    [compareRows]
  );

  const handleExportSnapshotCsv = useCallback(async (snap: BalanceSnapshotSummary) => {
    const detailRes = await fetchBalanceSnapshotById(snap.id);
    if (!detailRes.backendConnected || !detailRes.data) {
      setActionNotice({
        status: 'error',
        text: detailRes.error || 'Could not load snapshot metrics for CSV export.',
      });
      return;
    }

    const detail = detailRes.data;
    const allRows = [
      ...detail.units,
      ...detail.weapons,
      ...detail.trinkets,
      ...detail.skills,
    ];
    const headers = [
      'PatchVersion',
      'SnapshotLabel',
      'Category',
      'EntityId',
      'Name',
      'PickCount',
      'PickRatePct',
      'WinCount',
      'WinRatePct',
      'AvgDamage',
      'SurvivalRatePct',
      'IsOutlier',
    ];
    const lines = allRows.map((m) =>
      [
        detail.patchVersion,
        detail.label,
        m.entityType,
        m.entityId,
        m.name,
        m.pickCount,
        m.pickRate,
        m.winCount,
        m.winRate,
        m.avgDamage,
        m.survivalRate ?? '',
        m.isOutlier ?? false,
      ]
        .map(escapeCsvCell)
        .join(',')
    );
    const csv = `\uFEFF${[headers.join(','), ...lines].join('\r\n')}`;
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `pactkeeper-balance-v${detail.patchVersion}-${snap.id.slice(-6)}.csv`;
    anchor.click();
    URL.revokeObjectURL(url);

    setActionNotice({
      status: 'success',
      text: `Exported ${allRows.length} metrics from snapshot "${snap.label}" to CSV.`,
    });
  }, []);

  const handleConfirmDeleteSnapshot = async (rationale: string) => {
    if (!pendingDelete) return;
    setDeleting(true);
    const target = pendingDelete;
    const res = await deleteBalanceSnapshot(target.id);
    if (res.backendConnected && res.data) {
      recordAuditEvent({
        action: 'BALANCE_SNAPSHOT_DELETED',
        category: 'CONTENT',
        severity: 'HIGH',
        targetType: 'BalanceVersionSnapshot',
        targetId: target.id,
        targetLabel: `${target.label} (v${target.patchVersion})`,
        rationale,
        status: 'SUCCESS',
      });
      setActionNotice({
        status: 'success',
        text: `Deleted snapshot "${target.label}" (v${target.patchVersion}).`,
      });
      setPendingDelete(null);
      await onRefreshSnapshots();
    } else {
      setActionNotice({
        status: 'error',
        text: res.error || 'Failed to delete balance snapshot.',
      });
    }
    setDeleting(false);
  };

  const compareColumns = useMemo<TableColumn<CompareRow>[]>(
    () => [
      {
        key: 'name',
        header: 'Entity',
        width: proportional(1.4, { minWidth: 180 }),
        renderCell: (row) => (
          <div className="flex items-center gap-2 whitespace-nowrap">
            <Text size="sm" weight="semibold">
              {row.name}
            </Text>
            <Text type="code" size="sm" color="secondary">
              #{row.id}
            </Text>
          </div>
        ),
      },
      {
        key: 'winRate',
        header: 'Winrate (Base → Target)',
        width: proportional(1.6, { minWidth: 230 }),
        renderCell: (row) => {
          const delta = row.winRateDelta;
          const deltaText = `${delta > 0 ? '+' : ''}${delta.toFixed(1)}%`;
          const deltaClass =
            delta > 0.5 ? 'text-emerald-500' : delta < -0.5 ? 'text-amber-500' : 'text-[var(--color-text-secondary)]';
          return (
            <div className="flex items-center gap-2 whitespace-nowrap">
              <Text size="sm" color="secondary" hasTabularNumbers>
                {row.baseWinRate.toFixed(1)}%
              </Text>
              <Icon icon={ArrowRight} size="sm" color="secondary" />
              <Text size="sm" weight="semibold" hasTabularNumbers>
                {row.targetWinRate.toFixed(1)}%
              </Text>
              <span className={`text-xs font-mono font-semibold ${deltaClass}`}>({deltaText})</span>
            </div>
          );
        },
      },
      {
        key: 'pickRate',
        header: 'Pickrate Δ',
        width: proportional(1.1, { minWidth: 165 }),
        renderCell: (row) => {
          const d = row.pickRateDelta;
          return (
            <div className="flex flex-col leading-tight whitespace-nowrap">
              <Text size="sm" weight="medium" hasTabularNumbers>
                {row.basePickRate.toFixed(1)}% → {row.targetPickRate.toFixed(1)}%
              </Text>
              <Text type="code" size="sm" color="secondary" hasTabularNumbers>
                {d > 0 ? '+' : ''}
                {d.toFixed(1)}% · {row.basePickCount}→{row.targetPickCount} picks
              </Text>
            </div>
          );
        },
      },
      {
        key: 'avgDamage',
        header: 'Avg Damage Δ',
        width: proportional(1.0, { minWidth: 155 }),
        renderCell: (row) => {
          const d = row.avgDamageDelta;
          return (
            <div className="flex flex-col leading-tight whitespace-nowrap">
              <Text size="sm" hasTabularNumbers>
                {row.baseAvgDamage.toFixed(1)} → {row.targetAvgDamage.toFixed(1)}
              </Text>
              <Text type="code" size="sm" color="secondary" hasTabularNumbers>
                {d > 0 ? '+' : ''}
                {d.toFixed(1)} dmg
              </Text>
            </div>
          );
        },
      },
      {
        key: 'status',
        header: 'Balance Impact',
        width: pixel(175),
        renderCell: (row) => {
          const badge = getOutlierTransitionBadge(row.outlierStatus);
          const icon =
            row.outlierStatus === 'RESOLVED' ? (
              <Icon icon={CheckCircle2} />
            ) : row.outlierStatus === 'NEW_OUTLIER' ? (
              <Icon icon={TrendingUp} />
            ) : row.outlierStatus === 'PERSISTING' ? (
              <Icon icon={TrendingDown} />
            ) : undefined;
          return <Badge label={badge.label} variant={badge.variant} icon={icon} />;
        },
      },
    ],
    []
  );

  const snapshotRows = useMemo<SnapshotRow[]>(
    () => snapshots.map((s) => ({ ...s, _rowKey: s.id })),
    [snapshots]
  );

  const snapshotColumns = useMemo<TableColumn<SnapshotRow>[]>(
    () => [
      {
        key: 'version',
        header: 'Version & Label',
        width: proportional(1.65, { minWidth: 260 }),
        renderCell: (row) => {
          const trig = getTriggerBadge(row.triggerType);
          return (
            <div className="flex flex-col items-start gap-1 text-left">
              <div className="flex items-center gap-1.5 flex-wrap">
                <Badge label={`v${row.patchVersion}`} variant="yellow" />
                <Badge label={trig.label} variant={trig.variant} />
              </div>
              <Text size="sm" weight="semibold">
                {row.label}
              </Text>
            </div>
          );
        },
      },
      {
        key: 'window',
        header: 'Captured Window',
        width: proportional(1.25, { minWidth: 215 }),
        renderCell: (row) => (
          <div className="flex flex-col items-start gap-0.5 text-left leading-snug">
            <Text type="code" size="sm" weight="medium" hasTabularNumbers>
              {formatShortWindow(row.windowStartUtc, row.windowEndUtc)}
            </Text>
            <Text size="sm" color="secondary" hasTabularNumbers>
              Mode: {row.mode} · Saved {formatDateTime(row.createdAt)}
            </Text>
          </div>
        ),
      },
      {
        key: 'stats',
        header: 'Sample / Outliers',
        width: pixel(155),
        renderCell: (row) => (
          <div className="flex flex-col items-start gap-1 whitespace-nowrap">
            <Text size="sm" weight="semibold" hasTabularNumbers>
              {row.totalMatches} {row.totalMatches === 1 ? 'match' : 'matches'}
            </Text>
            <Badge
              label={`${row.outlierCount} ${row.outlierCount === 1 ? 'outlier' : 'outliers'}`}
              variant={row.outlierCount > 0 ? 'error' : 'success'}
            />
          </div>
        ),
      },
      {
        key: 'actions',
        header: 'Compare & Actions',
        width: pixel(290),
        align: 'end',
        renderCell: (row) => {
          const isBase = effectiveBaseId === row.id;
          const isTarget = effectiveTarget === row.id;
          const menuItems: React.ComponentProps<typeof MoreMenu>['items'] = [
            {
              id: 'export-csv',
              label: 'Export CSV',
              icon: Download,
              onClick: () => void handleExportSnapshotCsv(row),
            },
          ];
          if (canManageBalance) {
            menuItems.push(
              { type: 'divider' },
              {
                id: 'delete',
                label: 'Delete Snapshot',
                icon: Trash2,
                variant: 'destructive',
                onClick: () => setPendingDelete(row),
              }
            );
          }
          return (
            <div className="flex items-center justify-end gap-2 whitespace-nowrap">
              <div className="shrink-0">
                <Button
                  variant={isBase ? 'primary' : 'secondary'}
                  size="sm"
                  label={isBase ? 'Base ✓' : 'Set Base'}
                  onClick={() => setBaseSnapshotId(row.id)}
                />
              </div>
              <div className="shrink-0">
                <Button
                  variant={isTarget ? 'primary' : 'secondary'}
                  size="sm"
                  label={isTarget ? 'Target ✓' : 'Set Target'}
                  onClick={() => setTargetSelection(row.id)}
                />
              </div>
              <div className="shrink-0">
                <MoreMenu
                  size="sm"
                  variant="ghost"
                  label={`More actions for v${row.patchVersion}`}
                  items={menuItems}
                />
              </div>
            </div>
          );
        },
      },
    ],
    [effectiveBaseId, effectiveTarget, canManageBalance, handleExportSnapshotCsv]
  );

  return (
    <VStack gap={5}>
      {actionNotice && (
        <Banner
          status={actionNotice.status}
          title={actionNotice.status === 'success' ? 'Snapshot Action Completed' : 'Snapshot Error'}
          description={actionNotice.text}
        />
      )}

      {/* VERSION COMPARISON STUDIO */}
      <Card padding={5}>
        <VStack gap={4}>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <VStack gap={1}>
              <HStack gap={2} vAlign="center">
                <Icon icon={GitCompare} size="sm" />
                <Heading level={4}>Version Balance Comparison</Heading>
                <Badge label="DIFF STUDIO" variant="cyan" />
              </HStack>
              <Text size="xsm" color="secondary">
                Compare a saved historical version snapshot against another snapshot or the live post-update window of the current version.
              </Text>
            </VStack>

            <HStack gap={2} vAlign="center" wrap="wrap">
              {canManageBalance && (
                <Button
                  variant="secondary"
                  size="sm"
                  label="Sync Official Snapshots"
                  icon={<Icon icon={History} />}
                  isLoading={backfilling}
                  onClick={() => void handleBackfillOfficialSnapshots()}
                />
              )}
              {canManageBalance && (
                <Button
                  variant="secondary"
                  size="sm"
                  label="Save New Snapshot"
                  icon={<Icon icon={Bookmark} />}
                  onClick={onOpenSaveSnapshot}
                />
              )}
              <Button
                variant="primary"
                size="sm"
                label="Refresh Compare"
                icon={<Icon icon={RefreshCw} />}
                isLoading={comparing || snapshotsLoading}
                onClick={() => {
                  void onRefreshSnapshots().then(() => {
                    if (effectiveBaseId) {
                      return runComparison(effectiveBaseId, effectiveTarget, compareMode);
                    }
                    return undefined;
                  });
                }}
              />
            </HStack>
          </div>

          {snapshots.length === 0 ? (
            <EmptyState
              icon={<Icon icon={History} size="lg" color="secondary" />}
              title="No Version Snapshots Saved Yet"
              description="Save a snapshot from Match Telemetry or publish a new Game Version to archive the current version's balance metrics for side-by-side comparison."
              actions={
                canManageBalance ? (
                  <Button
                    variant="primary"
                    size="sm"
                    label="Save First Snapshot"
                    icon={<Icon icon={Bookmark} />}
                    onClick={onOpenSaveSnapshot}
                  />
                ) : undefined
              }
            />
          ) : (
            <VStack gap={4}>
              {/* Comparison selectors */}
              <div className="flex flex-wrap items-center gap-3 rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-surface-subtle)] p-3">
                <Selector
                  label="Base Version (Before)"
                  options={baseOptions}
                  value={effectiveBaseId}
                  onChange={(val) => setBaseSnapshotId(String(val))}
                  variant="secondary"
                  size="sm"
                  width={290}
                />
                <Icon icon={ArrowRight} size="sm" color="secondary" />
                <Selector
                  label="Target Version (After)"
                  options={targetOptions}
                  value={effectiveTarget}
                  onChange={(val) => setTargetSelection(String(val))}
                  variant="secondary"
                  size="sm"
                  width={290}
                />
                {effectiveTarget === LIVE_TARGET_KEY && (
                  <Selector
                    label="Live Target Mode"
                    options={MODE_OPTIONS}
                    value={compareMode}
                    onChange={(val) => setCompareMode(val as BalanceModeFilter)}
                    variant="secondary"
                    size="sm"
                    width={150}
                  />
                )}
              </div>

              {compareError && (
                <Banner
                  status="warning"
                  title="Comparison Unavailable"
                  description={compareError}
                />
              )}

              {comparison && (
                <VStack gap={4}>
                  {/* Delta KPI cards */}
                  <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                    <Card padding={3} variant="muted">
                      <VStack gap={1}>
                        <Text size="xsm" color="secondary" weight="medium">
                          OUTLIERS RESOLVED
                        </Text>
                        <Heading level={3}>{comparison.summary.outliersResolved}</Heading>
                        <Text size="sm" color="secondary">
                          Moved back into 40–60% WR
                        </Text>
                      </VStack>
                    </Card>
                    <Card padding={3} variant="muted">
                      <VStack gap={1}>
                        <Text size="xsm" color="secondary" weight="medium">
                          PERSISTING OUTLIERS
                        </Text>
                        <Heading level={3}>{comparison.summary.outliersPersisting}</Heading>
                        <Text size="sm" color="secondary">
                          Still outside target range
                        </Text>
                      </VStack>
                    </Card>
                    <Card padding={3} variant="muted">
                      <VStack gap={1}>
                        <Text size="xsm" color="secondary" weight="medium">
                          NEW OUTLIERS
                        </Text>
                        <Heading level={3}>{comparison.summary.newOutliers}</Heading>
                        <Text size="sm" color="secondary">
                          Newly crossed ≥60% or ≤40%
                        </Text>
                      </VStack>
                    </Card>
                    <Card padding={3} variant="muted">
                      <VStack gap={1}>
                        <Text size="xsm" color="secondary" weight="medium">
                          MATCHES SAMPLED
                        </Text>
                        <Heading level={3}>
                          {comparison.base.totalMatches} → {comparison.target.totalMatches}
                        </Heading>
                        <Text size="sm" color="secondary">
                          v{comparison.base.patchVersion} vs v{comparison.target.patchVersion}
                        </Text>
                      </VStack>
                    </Card>
                  </div>

                  {/* Category selector */}
                  <TabList
                    aria-label="Comparison entity category"
                    value={categoryTab}
                    onChange={(val) => setCategoryTab(val as BalanceEntityType)}
                  >
                    <Tab
                      value="unit"
                      label={`Units (${itemsByCategory.unit.length})`}
                      icon={<Icon icon={Shield} />}
                      panelId="cmp-panel-unit"
                    />
                    <Tab
                      value="weapon"
                      label={`Weapons (${itemsByCategory.weapon.length})`}
                      icon={<Icon icon={Swords} />}
                      panelId="cmp-panel-weapon"
                    />
                    <Tab
                      value="trinket"
                      label={`Trinkets (${itemsByCategory.trinket.length})`}
                      icon={<Icon icon={Sparkles} />}
                      panelId="cmp-panel-trinket"
                    />
                    <Tab
                      value="skill"
                      label={`Skills (${itemsByCategory.skill.length})`}
                      icon={<Icon icon={Flame} />}
                      panelId="cmp-panel-skill"
                    />
                  </TabList>

                  {/* Winrate Comparison Bar Chart */}
                  {chartData.length > 0 && (
                    <div className="rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-surface-subtle)] p-4">
                      <Text size="sm" weight="semibold" color="secondary">
                        Winrate Comparison (%) — Base (v{comparison.base.patchVersion}) vs Target (v
                        {comparison.target.patchVersion})
                      </Text>
                      <div className="mt-3 h-[260px] w-full">
                        <ResponsiveContainer width="100%" height="100%">
                          <BarChart data={chartData} margin={{ top: 10, right: 16, left: 0, bottom: 8 }}>
                            <CartesianGrid strokeDasharray="3 3" opacity={0.2} />
                            <XAxis dataKey="name" tick={{ fontSize: 12 }} />
                            <YAxis domain={[0, 100]} unit="%" tick={{ fontSize: 12 }} />
                            <Tooltip
                              formatter={(value) => [`${value}%`, '']}
                              labelFormatter={(_label, payload) =>
                                payload?.[0]?.payload?.fullName || String(_label)
                              }
                            />
                            <Legend />
                            <ReferenceLine y={60} stroke="#ef4444" strokeDasharray="4 4" />
                            <ReferenceLine y={40} stroke="#f59e0b" strokeDasharray="4 4" />
                            <Bar
                              dataKey="baseWinRate"
                              name={`Base v${comparison.base.patchVersion}`}
                              fill="#64748b"
                              radius={[4, 4, 0, 0]}
                            />
                            <Bar
                              dataKey="targetWinRate"
                              name={`Target v${comparison.target.patchVersion}`}
                              fill="#eab308"
                              radius={[4, 4, 0, 0]}
                            />
                          </BarChart>
                        </ResponsiveContainer>
                      </div>
                    </div>
                  )}

                  {/* Detailed Delta Table */}
                  {compareRows.length === 0 ? (
                    <EmptyState
                      icon={<Icon icon={GitCompare} size="lg" color="secondary" />}
                      title="No entities to compare in this category"
                      description="Neither version has recorded match telemetry for this entity type yet."
                    />
                  ) : (
                    <div className="pk-scrollable-panel pk-sticky-table rounded-lg border border-[var(--color-border-subtle)]">
                      <div className="min-w-[940px]">
                        <Table
                          data={compareRows}
                          columns={compareColumns}
                          idKey="_rowKey"
                          density="balanced"
                          dividers="rows"
                          hasHover
                        />
                      </div>
                    </div>
                  )}
                </VStack>
              )}
            </VStack>
          )}
        </VStack>
      </Card>

      <Divider />

      {/* SAVED VERSION SNAPSHOTS ARCHIVE */}
      <Card padding={5}>
        <VStack gap={4}>
          <HStack gap={2} vAlign="center" hAlign="between" wrap="wrap">
            <VStack gap={1}>
              <HStack gap={2} vAlign="center">
                <Icon icon={History} size="sm" />
                <Heading level={4}>Saved Version Snapshots ({snapshots.length})</Heading>
              </HStack>
              <Text size="xsm" color="secondary">
                Snapshots are auto-archived whenever a new Game Version is published, or saved manually to mark DB balance hotfixes.
              </Text>
            </VStack>
          </HStack>

          {snapshotRows.length === 0 ? (
            <EmptyState
              icon={<Icon icon={Bookmark} size="lg" color="secondary" />}
              title="Snapshot Archive Empty"
              description="Archived snapshots will appear here with their exact capture window, match volume, and outlier counts."
            />
          ) : (
            <div className="pk-scrollable-panel pk-sticky-table rounded-lg border border-[var(--color-border-subtle)]">
              <div className="min-w-[940px]">
                <Table
                  data={snapshotRows}
                  columns={snapshotColumns}
                  idKey="_rowKey"
                  density="balanced"
                  dividers="rows"
                  hasHover
                />
              </div>
            </div>
          )}
        </VStack>
      </Card>

      <SensitiveActionModal
        isOpen={pendingDelete !== null}
        title={`Delete Snapshot — ${pendingDelete?.label ?? ''}`}
        description="Permanently removes this archived balance snapshot from version comparison history. Underlying match history records are unaffected."
        targetLabel="Snapshot"
        targetValue={
          pendingDelete ? `v${pendingDelete.patchVersion} · ${pendingDelete.label}` : undefined
        }
        severity="HIGH"
        actionLabel="Delete Snapshot"
        loading={deleting}
        onCancel={() => {
          if (!deleting) setPendingDelete(null);
        }}
        onConfirm={handleConfirmDeleteSnapshot}
      />
    </VStack>
  );
};
