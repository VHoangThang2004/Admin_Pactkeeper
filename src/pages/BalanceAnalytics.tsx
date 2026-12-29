import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Bookmark,
  CheckCircle2,
  Database,
  ExternalLink,
  FileEdit,
  Flame,
  GitCompare,
  History,
  RefreshCw,
  Rocket,
  Scale,
  Search,
  Shield,
  Sparkles,
  Swords,
  Trash2,
  Wrench,
} from 'lucide-react';
import { Badge, type BadgeVariant } from '@astryxdesign/core/Badge';
import { Banner } from '@astryxdesign/core/Banner';
import { Button } from '@astryxdesign/core/Button';
import { Card } from '@astryxdesign/core/Card';
import { Dialog, DialogHeader } from '@astryxdesign/core/Dialog';
import { EmptyState } from '@astryxdesign/core/EmptyState';
import { HStack } from '@astryxdesign/core/HStack';
import { Icon } from '@astryxdesign/core/Icon';
import { SegmentedControl, SegmentedControlItem } from '@astryxdesign/core/SegmentedControl';
import { Selector, type SelectorOptionData } from '@astryxdesign/core/Selector';
import { StatusDot } from '@astryxdesign/core/StatusDot';
import { Tab, TabList } from '@astryxdesign/core/TabList';
import { Text } from '@astryxdesign/core/Text';
import { TextArea } from '@astryxdesign/core/TextArea';
import { TextInput } from '@astryxdesign/core/TextInput';
import { VStack } from '@astryxdesign/core/VStack';
import { BalanceVersionComparePanel } from '../components/BalanceVersionComparePanel';
import { ConsolePage } from '../components/ConsolePage';
import { MaintenanceReleasePanel } from '../components/MaintenanceReleasePanel';
import { StageBalanceDraftModal } from '../components/StageBalanceDraftModal';
import { recordAuditEvent } from '../services/adminSecurityService';
import {
  createBalanceSnapshot,
  discardBalanceDraft,
  fetchActiveBalanceDraft,
  fetchBalanceSnapshots,
  fetchBalanceTelemetry,
  fetchGameVersion,
  fetchMaintenanceStatus,
  removeBalanceDraftItem,
} from '../services/balanceService';
import type {
  AdminPermissionKey,
  BalanceDraftItem,
  BalanceEntityType,
  BalanceModeFilter,
  BalancePatchDraft,
  BalanceSnapshotSummary,
  BalanceTelemetryMetric,
  BalanceTelemetryResponse,
  BalanceTimeWindowPreset,
  CounselRole,
  GameVersionConfig,
  MaintenanceStatusResponse,
} from '../types';
import { hasPermission } from '../utils/permissions';
import { TableLoadingSkeleton } from '../components/ui/LoadingState';

const WINRATE_HIGH_THRESHOLD = 60;
const WINRATE_LOW_THRESHOLD = 40;

type BalanceSectionTab = 'stats' | 'compare' | 'release' | 'history';
type TelemetryRow = BalanceTelemetryMetric & { _rowKey: string } & Record<string, unknown>;
type BalanceThresholdFilter = 'ALL' | 'IMBALANCED';

const MODE_OPTIONS: SelectorOptionData[] = [
  { value: 'ALL', label: 'All Modes' },
  { value: 'PVP', label: 'PVP' },
  { value: 'RANKED', label: 'Ranked' },
  { value: 'FRIENDLY', label: 'Friendly' },
];

const WINDOW_PRESET_OPTIONS: SelectorOptionData[] = [
  { value: 'SINCE_LAST_UPDATE', label: 'Since Update' },
  { value: '7D', label: 'Last 7 Days' },
  { value: '14D', label: 'Last 14 Days' },
  { value: '30D', label: 'Last 30 Days' },
  { value: 'CUSTOM', label: 'Custom Dates' },
  { value: 'ALL_TIME', label: 'All Time' },
];

function isOutOfBalance(metric: BalanceTelemetryMetric): boolean {
  if (typeof metric.isOutlier === 'boolean') return metric.isOutlier;
  if (metric.pickCount <= 0) return false;
  return metric.winRate >= WINRATE_HIGH_THRESHOLD || metric.winRate <= WINRATE_LOW_THRESHOLD;
}

function getWinrateBadge(metric: BalanceTelemetryMetric): {
  label: string;
  variant: BadgeVariant;
} {
  if (metric.pickCount <= 0) return { label: 'No Data', variant: 'neutral' };
  if (metric.winRate >= WINRATE_HIGH_THRESHOLD) return { label: 'Too Strong', variant: 'error' };
  if (metric.winRate <= WINRATE_LOW_THRESHOLD) return { label: 'Too Weak', variant: 'yellow' };
  return { label: 'Balanced', variant: 'success' };
}

function describeDraftDiff(item: BalanceDraftItem): string {
  const c = item.currentStats;
  const p = item.proposedStats;
  const parts: string[] = [];
  if (c.speed !== p.speed) parts.push(`Speed ${c.speed} → ${p.speed}`);
  if (c.maxSkillPoint !== p.maxSkillPoint) parts.push(`SP ${c.maxSkillPoint} → ${p.maxSkillPoint}`);
  if (c.damageMultiplier !== p.damageMultiplier) parts.push(`DMG ${c.damageMultiplier}% → ${p.damageMultiplier}%`);
  if (c.damageReduction !== p.damageReduction) parts.push(`DEF ${c.damageReduction}% → ${p.damageReduction}%`);
  if (c.maxHP !== p.maxHP) parts.push(`HP ${c.maxHP} → ${p.maxHP}`);
  return parts.join(', ') || 'No change';
}

function getDraftPriorityBadge(tier: BalanceDraftItem['strategyTier']): {
  label: string;
  variant: BadgeVariant;
} {
  if (tier === 'HIGH_RISK_HP') return { label: 'HP Warning', variant: 'error' };
  if (tier === 'SCALING_DMG') return { label: 'Damage', variant: 'info' };
  return { label: 'Speed / SP', variant: 'success' };
}

function formatShortDate(iso?: string): string {
  if (!iso) return '—';
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return iso;
  return parsed.toLocaleDateString('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
}

function resolveWindowQueryParams(
  preset: BalanceTimeWindowPreset,
  customFrom: string,
  customTo: string
): { fromDate?: string; toDate?: string; sinceLastUpdate?: boolean } {
  const now = new Date();
  if (preset === 'SINCE_LAST_UPDATE') return { sinceLastUpdate: true };
  if (preset === '7D' || preset === '14D' || preset === '30D') {
    const days = preset === '7D' ? 7 : preset === '14D' ? 14 : 30;
    const from = new Date(now.getTime() - days * 24 * 60 * 60 * 1000);
    return { fromDate: from.toISOString(), toDate: now.toISOString() };
  }
  if (preset === 'CUSTOM') {
    return {
      fromDate: customFrom ? `${customFrom}T00:00:00.000Z` : undefined,
      toDate: customTo ? `${customTo}T23:59:59.999Z` : undefined,
    };
  }
  return {};
}

export interface BalanceAnalyticsProps {
  role: CounselRole;
  permissions?: AdminPermissionKey[];
}

export const BalanceAnalytics: React.FC<BalanceAnalyticsProps> = ({
  role,
  permissions,
}) => {
  const navigate = useNavigate();

  const canManageBalance = hasPermission(role, 'balance.manage', permissions);
  const canManageContent = hasPermission(role, 'content.manage', permissions);

  const [activeSection, setActiveSection] = useState<BalanceSectionTab>('stats');

  // Balance Stats filters & data
  const userChangedPatchRef = useRef<boolean>(false);
  const [patchFilter, setPatchFilter] = useState<string>('ALL');
  const [timeWindowPreset, setTimeWindowPreset] = useState<BalanceTimeWindowPreset>('SINCE_LAST_UPDATE');
  const [customFromDate, setCustomFromDate] = useState<string>('');
  const [customToDate, setCustomToDate] = useState<string>('');
  const [modeFilter, setModeFilter] = useState<BalanceModeFilter>('ALL');
  const [entityTab, setEntityTab] = useState<BalanceEntityType>('unit');
  const [thresholdFilter, setThresholdFilter] = useState<BalanceThresholdFilter>('ALL');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [telemetry, setTelemetry] = useState<BalanceTelemetryResponse | null>(null);
  const [telemetryLoading, setTelemetryLoading] = useState<boolean>(true);
  const [telemetryNotice, setTelemetryNotice] = useState<string | null>(null);
  const [infoBanner, setInfoBanner] = useState<string | null>(null);

  // Saved Reports (Snapshots)
  const [snapshots, setSnapshots] = useState<BalanceSnapshotSummary[]>([]);
  const [snapshotsLoading, setSnapshotsLoading] = useState<boolean>(true);
  const [isSnapshotModalOpen, setIsSnapshotModalOpen] = useState<boolean>(false);
  const [snapshotLabelInput, setSnapshotLabelInput] = useState<string>('');
  const [snapshotNotesInput, setSnapshotNotesInput] = useState<string>('');
  const [savingSnapshot, setSavingSnapshot] = useState<boolean>(false);
  const [snapshotModalError, setSnapshotModalError] = useState<string | null>(null);

  // Pending Draft & Maintenance Workflow
  const [activeDraft, setActiveDraft] = useState<BalancePatchDraft | null>(null);
  const [maintenanceStatus, setMaintenanceStatus] = useState<MaintenanceStatusResponse | null>(null);
  const [stagingMetric, setStagingMetric] = useState<BalanceTelemetryMetric | null>(null);
  const [pendingDialogOpen, setPendingDialogOpen] = useState<boolean>(false);
  const [draftActionLoading, setDraftActionLoading] = useState<boolean>(false);
  const [pendingDraftConfirm, setPendingDraftConfirm] = useState<
    | { kind: 'item'; itemId: string; label: string }
    | { kind: 'all'; count: number }
    | null
  >(null);

  // Current Game Version
  const [currentVersion, setCurrentVersion] = useState<GameVersionConfig | null>(null);
  const [versionLoading, setVersionLoading] = useState<boolean>(true);

  const applyTelemetryResult = useCallback(
    (result: Awaited<ReturnType<typeof fetchBalanceTelemetry>>) => {
      if (result.backendConnected && result.data) {
        setTelemetry(result.data);
        setTelemetryNotice(null);
      } else {
        setTelemetry(null);
        setTelemetryNotice(result.error || 'Could not load balance stats from server.');
      }
      setTelemetryLoading(false);
    },
    []
  );

  const applyGameVersionResult = useCallback(
    (result: Awaited<ReturnType<typeof fetchGameVersion>>) => {
      if (result.backendConnected && result.data) {
        setCurrentVersion(result.data);
        if (!userChangedPatchRef.current && result.data.latestVersion) {
          setPatchFilter(result.data.latestVersion);
        }
      } else {
        setCurrentVersion(null);
      }
      setVersionLoading(false);
    },
    []
  );

  const loadSnapshots = useCallback(async () => {
    setSnapshotsLoading(true);
    const res = await fetchBalanceSnapshots();
    if (res.backendConnected && res.data) {
      setSnapshots(res.data);
    }
    setSnapshotsLoading(false);
  }, []);

  const loadDraftAndMaintenance = useCallback(async () => {
    const [draftRes, maintRes] = await Promise.all([
      fetchActiveBalanceDraft(),
      fetchMaintenanceStatus(),
    ]);
    if (draftRes.backendConnected) {
      setActiveDraft(draftRes.data);
    }
    if (maintRes.backendConnected && maintRes.data) {
      setMaintenanceStatus(maintRes.data);
      if (maintRes.data.activeDraft) {
        setActiveDraft(maintRes.data.activeDraft);
      }
    }
  }, []);

  const currentWindowQuery = useMemo(
    () => resolveWindowQueryParams(timeWindowPreset, customFromDate, customToDate),
    [timeWindowPreset, customFromDate, customToDate]
  );

  useEffect(() => {
    let cancelled = false;
    fetchBalanceTelemetry({
      patchVersion: patchFilter,
      mode: modeFilter,
      ...currentWindowQuery,
    }).then((result) => {
      if (!cancelled) applyTelemetryResult(result);
    });
    return () => {
      cancelled = true;
    };
  }, [patchFilter, modeFilter, currentWindowQuery, applyTelemetryResult]);

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      fetchGameVersion(),
      fetchBalanceSnapshots(),
      fetchActiveBalanceDraft(),
      fetchMaintenanceStatus(),
    ]).then(([verRes, snapRes, draftRes, maintRes]) => {
      if (cancelled) return;
      applyGameVersionResult(verRes);
      if (snapRes.backendConnected && snapRes.data) {
        setSnapshots(snapRes.data);
      }
      setSnapshotsLoading(false);
      if (draftRes.backendConnected) {
        setActiveDraft(draftRes.data);
      }
      if (maintRes.backendConnected && maintRes.data) {
        setMaintenanceStatus(maintRes.data);
        if (maintRes.data.activeDraft) {
          setActiveDraft(maintRes.data.activeDraft);
        }
      }
    });
    return () => {
      cancelled = true;
    };
  }, [applyGameVersionResult]);

  const handleRefreshAll = useCallback(async () => {
    setTelemetryLoading(true);
    setVersionLoading(true);
    const [telemetryRes, versionRes] = await Promise.all([
      fetchBalanceTelemetry({
        patchVersion: patchFilter,
        mode: modeFilter,
        ...currentWindowQuery,
      }),
      fetchGameVersion(),
      loadSnapshots(),
      loadDraftAndMaintenance(),
    ]);
    applyTelemetryResult(telemetryRes);
    applyGameVersionResult(versionRes);
  }, [
    patchFilter,
    modeFilter,
    currentWindowQuery,
    loadSnapshots,
    loadDraftAndMaintenance,
    applyTelemetryResult,
    applyGameVersionResult,
  ]);

  const handleRemovePendingItem = async (itemId: string) => {
    if (!activeDraft) return;
    setDraftActionLoading(true);
    const res = await removeBalanceDraftItem(activeDraft.id, itemId);
    setDraftActionLoading(false);
    if (res.backendConnected) {
      setActiveDraft(res.data);
    }
  };

  const handleClearAllPending = async () => {
    if (!activeDraft) return;
    setDraftActionLoading(true);
    const res = await discardBalanceDraft(activeDraft.id);
    setDraftActionLoading(false);
    if (res.backendConnected) {
      setActiveDraft(null);
      setPendingDialogOpen(false);
      setInfoBanner('Cleared all pending balance changes.');
    }
  };

  const handleNoChangeNeeded = () => {
    const activePatch = currentVersion?.latestVersion || patchFilter;
    recordAuditEvent({
      action: 'BALANCE_PATCH_KEPT',
      category: 'CONTENT',
      severity: 'LOW',
      targetType: 'BalancePatch',
      targetId: activePatch,
      targetLabel: `v${activePatch} (${modeFilter})`,
      rationale: 'Reviewed balance stats — no changes needed for current version.',
      status: 'SUCCESS',
    });
    setInfoBanner(`Recorded: No balance changes needed for v${activePatch}.`);
  };

  const openSaveSnapshotDialog = () => {
    const targetPatch =
      patchFilter !== 'ALL' ? patchFilter : currentVersion?.latestVersion || '1.0.0';
    const stamp = new Date().toISOString().slice(0, 10);
    setSnapshotLabelInput(`v${targetPatch} Report (${stamp})`);
    setSnapshotNotesInput('');
    setSnapshotModalError(null);
    setIsSnapshotModalOpen(true);
  };

  const handleSaveSnapshot = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManageBalance) return;
    const label = snapshotLabelInput.trim();
    if (!label) {
      setSnapshotModalError('Report name is required.');
      return;
    }

    const targetPatch =
      patchFilter !== 'ALL' ? patchFilter : currentVersion?.latestVersion || '1.0.0';

    setSavingSnapshot(true);
    setSnapshotModalError(null);

    const res = await createBalanceSnapshot({
      patchVersion: targetPatch,
      label,
      mode: modeFilter,
      fromDate: currentWindowQuery.fromDate,
      toDate: currentWindowQuery.toDate,
      sinceLastUpdate: Boolean(currentWindowQuery.sinceLastUpdate),
      resetBalanceBaseline: false,
      patchNotes: snapshotNotesInput.trim() || undefined,
    });

    if (res.backendConnected && res.data) {
      setIsSnapshotModalOpen(false);
      setInfoBanner(`Saved report "${res.data.label}" (${res.data.totalMatches} matches).`);
      await handleRefreshAll();
    } else {
      setSnapshotModalError(res.error || 'Could not save report.');
    }
    setSavingSnapshot(false);
  };

  const patchOptions = useMemo<SelectorOptionData[]>(() => {
    const set = new Set<string>();
    if (currentVersion?.latestVersion) set.add(currentVersion.latestVersion);
    for (const rel of currentVersion?.releaseHistory ?? []) {
      if (rel.version) set.add(rel.version);
    }
    if (telemetry?.availablePatchVersions) {
      telemetry.availablePatchVersions.forEach((v) => set.add(v));
    }
    if (patchFilter !== 'ALL') set.add(patchFilter);

    return [
      { value: 'ALL', label: 'All Versions' },
      ...Array.from(set).map((v) => ({
        value: v,
        label: v === currentVersion?.latestVersion ? `v${v} (Live)` : `v${v}`,
      })),
    ];
  }, [telemetry, currentVersion, patchFilter]);

  const metricsByTab = useMemo(
    () => ({
      unit: telemetry?.units ?? [],
      weapon: telemetry?.weapons ?? [],
      trinket: telemetry?.trinkets ?? [],
      skill: telemetry?.skills ?? [],
    }),
    [telemetry]
  );

  const imbalancedCounts = useMemo(
    () => ({
      unit: metricsByTab.unit.filter(isOutOfBalance).length,
      weapon: metricsByTab.weapon.filter(isOutOfBalance).length,
      trinket: metricsByTab.trinket.filter(isOutOfBalance).length,
      skill: metricsByTab.skill.filter(isOutOfBalance).length,
    }),
    [metricsByTab]
  );

  const totalImbalanced =
    imbalancedCounts.unit +
    imbalancedCounts.weapon +
    imbalancedCounts.trinket +
    imbalancedCounts.skill;

  const filteredMetrics = useMemo<TelemetryRow[]>(() => {
    const source = metricsByTab[entityTab] ?? [];
    const q = searchQuery.trim().toLowerCase();
    return source
      .filter((item) => {
        if (thresholdFilter === 'IMBALANCED' && !isOutOfBalance(item)) return false;
        if (q) {
          return item.name.toLowerCase().includes(q) || item.entityId.toLowerCase().includes(q);
        }
        return true;
      })
      .sort((a, b) => b.winRate - a.winRate)
      .map((item) => ({
        ...item,
        _rowKey: `${item.entityType}-${item.entityId}`,
      }));
  }, [metricsByTab, entityTab, thresholdFilter, searchQuery]);

  const cycleStatus = maintenanceStatus?.activeCycle?.status ?? 'IDLE';
  const isMaintenanceActive = cycleStatus === 'MAINTENANCE_ACTIVE';
  const serverBadge: { label: string; variant: BadgeVariant } =
    cycleStatus === 'MAINTENANCE_ACTIVE'
      ? { label: 'In Maintenance', variant: 'error' }
      : cycleStatus === 'DRAINING'
        ? { label: 'Waiting for Matches', variant: 'yellow' }
        : cycleStatus === 'SCHEDULED'
          ? { label: 'Maintenance Scheduled', variant: 'cyan' }
          : { label: 'Server Online', variant: 'success' };

  const draftCount = activeDraft?.items?.length ?? 0;

  return (
    <ConsolePage
      badge="BALANCE & VERSIONS"
      badgeVariant="yellow"
      icon={<Icon icon={Scale} size="md" color="accent" />}
      title="Balance & Versions"
      actions={
        <HStack gap={2} vAlign="center" wrap="wrap">
          {canManageContent && (
            <Button
              variant="secondary"
              size="sm"
              label="Game Content"
              icon={<Icon icon={Database} />}
              onClick={() => navigate('/content')}
            />
          )}
          <Button
            variant="primary"
            size="sm"
            label="Refresh"
            icon={<Icon icon={RefreshCw} />}
            isLoading={telemetryLoading || versionLoading}
            onClick={() => void handleRefreshAll()}
          />
        </HStack>
      }
      toolbar={
        <div className="flex items-center justify-between gap-4 border-b border-[var(--color-border-subtle)]">
          <TabList
            value={activeSection}
            onChange={(val) => setActiveSection(val as BalanceSectionTab)}
          >
            <Tab
              value="stats"
              label="Balance Stats"
              icon={<Icon icon={Scale} />}
              endContent={
                totalImbalanced > 0 ? (
                  <Badge label={String(totalImbalanced)} variant="error" />
                ) : undefined
              }
              panelId="balance-tab-stats"
            />
            <Tab
              value="compare"
              label="Version Compare"
              icon={<Icon icon={GitCompare} />}
              panelId="balance-tab-compare"
            />
            <Tab
              value="release"
              label="Patch Release"
              icon={<Icon icon={Rocket} />}
              endContent={
                draftCount > 0 ? (
                  <Badge label={`${draftCount} pending`} variant="yellow" />
                ) : undefined
              }
              panelId="balance-tab-release"
            />
            <Tab
              value="history"
              label="Version History"
              icon={<Icon icon={History} />}
              endContent={
                currentVersion?.releaseHistory?.length ? (
                  <Badge label={String(currentVersion.releaseHistory.length)} variant="neutral" />
                ) : undefined
              }
              panelId="balance-tab-history"
            />
          </TabList>
        </div>
      }
    >
      <VStack gap={3}>
        {/* COMPACT 1-LINE STATUS BAR */}
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-background-card)] px-3.5 py-2">
          <HStack gap={3} vAlign="center" wrap="wrap">
            <HStack gap={1.5} vAlign="center">
              <StatusDot
                variant={cycleStatus === 'IDLE' ? 'success' : 'warning'}
                label={serverBadge.label}
              />
              <Text size="sm" weight="semibold">
                v{currentVersion?.latestVersion || '—'}
              </Text>
              <Badge label={serverBadge.label} variant={serverBadge.variant} />
            </HStack>
            <Text type="code" size="sm" color="secondary" hasTabularNumbers>
              Since {formatShortDate(currentVersion?.balanceWindowStartUtc || currentVersion?.updatedAt)} ·{' '}
              {telemetry?.totalMatches ?? 0} matches
            </Text>
            {totalImbalanced > 0 && (
              <Badge label={`${totalImbalanced} Needs Balance`} variant="error" />
            )}
            {draftCount > 0 && (
              <Button
                variant="secondary"
                size="sm"
                label={`Pending Changes (${draftCount})`}
                icon={<Icon icon={FileEdit} />}
                onClick={() => setPendingDialogOpen(true)}
              />
            )}
          </HStack>

          <HStack gap={1.5} vAlign="center">
            <Button
              variant="ghost"
              size="sm"
              label="No Change"
              icon={<Icon icon={CheckCircle2} />}
              onClick={handleNoChangeNeeded}
            />
            {canManageBalance && (
              <Button
                variant="secondary"
                size="sm"
                label="Save Report"
                icon={<Icon icon={Bookmark} />}
                onClick={openSaveSnapshotDialog}
              />
            )}
          </HStack>
        </div>

        {infoBanner && (
          <Banner status="success" title="Updated" description={infoBanner} />
        )}

        {/* TAB 1: BALANCE STATS */}
        {activeSection === 'stats' && (
          <div id="balance-tab-stats">
            <Card padding={4}>
              <VStack gap={3}>
                {telemetryNotice && (
                  <Banner status="warning" title="Data Unavailable" description={telemetryNotice} />
                )}

                {/* ROW 1: CATEGORY TABS + FILTER */}
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--color-border-subtle)] pb-2">
                  <TabList
                    value={entityTab}
                    onChange={(val) => setEntityTab(val as BalanceEntityType)}
                  >
                    <Tab
                      value="unit"
                      label={`Units (${metricsByTab.unit.length})`}
                      icon={<Icon icon={Shield} />}
                      endContent={
                        imbalancedCounts.unit > 0 ? (
                          <Badge label={String(imbalancedCounts.unit)} variant="error" />
                        ) : undefined
                      }
                    />
                    <Tab
                      value="weapon"
                      label={`Weapons (${metricsByTab.weapon.length})`}
                      icon={<Icon icon={Swords} />}
                      endContent={
                        imbalancedCounts.weapon > 0 ? (
                          <Badge label={String(imbalancedCounts.weapon)} variant="error" />
                        ) : undefined
                      }
                    />
                    <Tab
                      value="trinket"
                      label={`Trinkets (${metricsByTab.trinket.length})`}
                      icon={<Icon icon={Sparkles} />}
                      endContent={
                        imbalancedCounts.trinket > 0 ? (
                          <Badge label={String(imbalancedCounts.trinket)} variant="error" />
                        ) : undefined
                      }
                    />
                    <Tab
                      value="skill"
                      label={`Skills (${metricsByTab.skill.length})`}
                      icon={<Icon icon={Flame} />}
                      endContent={
                        imbalancedCounts.skill > 0 ? (
                          <Badge label={String(imbalancedCounts.skill)} variant="error" />
                        ) : undefined
                      }
                    />
                  </TabList>

                  <SegmentedControl
                    label="Filter"
                    size="sm"
                    value={thresholdFilter}
                    onChange={(val) => setThresholdFilter(val as BalanceThresholdFilter)}
                  >
                    <SegmentedControlItem value="ALL" label="All" />
                    <SegmentedControlItem
                      value="IMBALANCED"
                      label={`Needs Balance (${imbalancedCounts[entityTab]})`}
                    />
                  </SegmentedControl>
                </div>

                {/* ROW 2: FILTERS (AUTO-FIT, NO TRUNCATION) */}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <HStack gap={2} vAlign="center" wrap="wrap">
                    <Selector
                      label="Version"
                      isLabelHidden
                      options={patchOptions}
                      value={patchFilter}
                      onChange={(val) => {
                        userChangedPatchRef.current = true;
                        setTelemetryLoading(true);
                        setPatchFilter(val);
                        const isLatest = val === currentVersion?.latestVersion;
                        setTimeWindowPreset(
                          val === 'ALL' ? 'ALL_TIME' : isLatest ? 'SINCE_LAST_UPDATE' : 'ALL_TIME'
                        );
                      }}
                      variant="secondary"
                      size="sm"
                      width={165}
                    />
                    <Selector
                      label="Time Range"
                      isLabelHidden
                      options={WINDOW_PRESET_OPTIONS}
                      value={timeWindowPreset}
                      onChange={(val) => {
                        setTelemetryLoading(true);
                        setTimeWindowPreset(val as BalanceTimeWindowPreset);
                      }}
                      variant="secondary"
                      size="sm"
                      width={165}
                    />
                    <Selector
                      label="Mode"
                      isLabelHidden
                      options={MODE_OPTIONS}
                      value={modeFilter}
                      onChange={(val) => {
                        setTelemetryLoading(true);
                        setModeFilter(val as BalanceModeFilter);
                      }}
                      variant="secondary"
                      size="sm"
                      width={135}
                    />
                  </HStack>

                  <div className="w-full sm:w-[220px]">
                    <TextInput
                      label="Search"
                      isLabelHidden
                      size="sm"
                      value={searchQuery}
                      onChange={setSearchQuery}
                      startIcon={Search}
                      placeholder="Search name or ID..."
                      hasClear
                      width="100%"
                    />
                  </div>
                </div>

                {timeWindowPreset === 'CUSTOM' && (
                  <div className="flex flex-wrap items-center gap-3">
                    <label className="flex items-center gap-2 text-xs text-[var(--color-text-secondary)]">
                      <span>From:</span>
                      <input
                        type="date"
                        value={customFromDate}
                        onChange={(e) => {
                          setTelemetryLoading(true);
                          setCustomFromDate(e.target.value);
                        }}
                        className="rounded-md border border-[var(--color-border-subtle)] bg-[var(--color-background-card)] px-2 py-1 text-xs"
                      />
                    </label>
                    <label className="flex items-center gap-2 text-xs text-[var(--color-text-secondary)]">
                      <span>To:</span>
                      <input
                        type="date"
                        value={customToDate}
                        onChange={(e) => {
                          setTelemetryLoading(true);
                          setCustomToDate(e.target.value);
                        }}
                        className="rounded-md border border-[var(--color-border-subtle)] bg-[var(--color-background-card)] px-2 py-1 text-xs"
                      />
                    </label>
                  </div>
                )}

                {telemetryLoading && filteredMetrics.length === 0 ? (
                  <TableLoadingSkeleton rows={6} label="Loading combat balance telemetry..." />
                ) : filteredMetrics.length === 0 ? (
                  <EmptyState
                    icon={<Icon icon={Scale} size="lg" color="secondary" />}
                    title={telemetryLoading ? 'Loading stats...' : 'No match data found'}
                    description="Try selecting another version, time range, or match mode."
                  />
                ) : (
                  <div className="rounded-lg border border-[var(--color-border-subtle)] overflow-x-auto">
                    <table className="w-full border-collapse text-left text-sm">
                      <thead className="border-b border-[var(--color-border-subtle)] bg-[var(--color-surface-subtle)] text-xs uppercase text-[var(--color-text-secondary)]">
                        <tr>
                          <th className="px-3.5 py-2.5">Name</th>
                          <th className="px-3.5 py-2.5">Winrate</th>
                          <th className="px-3.5 py-2.5">Pickrate</th>
                          <th className="px-3.5 py-2.5">Avg DMG</th>
                          {isMaintenanceActive && (
                            <th className="px-3.5 py-2.5 text-right">Action</th>
                          )}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--color-border-subtle)]">
                        {filteredMetrics.map((row) => {
                          const badge = getWinrateBadge(row);
                          const winRateClass =
                            row.pickCount > 0 && row.winRate >= WINRATE_HIGH_THRESHOLD
                              ? 'text-red-500'
                              : row.pickCount > 0 && row.winRate <= WINRATE_LOW_THRESHOLD
                                ? 'text-amber-500'
                                : undefined;
                          return (
                            <tr key={row._rowKey} className="hover:bg-[var(--color-surface-subtle)]">
                              <td className="px-3.5 py-2.5 whitespace-nowrap">
                                <div className="flex items-center gap-1.5">
                                  <Text size="sm" weight="semibold">
                                    {row.name}
                                  </Text>
                                  <Text type="code" size="sm" color="secondary">
                                    #{row.entityId}
                                  </Text>
                                </div>
                              </td>
                              <td className="px-3.5 py-2.5 whitespace-nowrap">
                                <div className="flex items-center gap-2">
                                  <span className={winRateClass}>
                                    <Text size="sm" weight="semibold" hasTabularNumbers>
                                      {row.winRate.toFixed(1)}%
                                    </Text>
                                  </span>
                                  <Badge label={badge.label} variant={badge.variant} />
                                </div>
                              </td>
                              <td className="px-3.5 py-2.5 whitespace-nowrap">
                                <div className="flex flex-col leading-tight">
                                  <Text size="sm" weight="medium" hasTabularNumbers>
                                    {row.pickRate.toFixed(1)}%
                                  </Text>
                                  <Text type="code" size="xsm" color="secondary" hasTabularNumbers>
                                    {row.pickCount} picks · {row.winCount}W
                                  </Text>
                                </div>
                              </td>
                              <td className="px-3.5 py-2.5 whitespace-nowrap">
                                <Text size="sm" weight="medium" hasTabularNumbers>
                                  {row.avgDamage.toLocaleString(undefined, { maximumFractionDigits: 1 })}
                                </Text>
                              </td>
                              {isMaintenanceActive && (
                                <td className="px-3.5 py-2.5 whitespace-nowrap text-right">
                                  {row.entityType === 'skill' ? (
                                    <Button
                                      variant="ghost"
                                      size="sm"
                                      label="Needs Build"
                                      icon={<Icon icon={Wrench} />}
                                      onClick={() => setActiveSection('release')}
                                    />
                                  ) : canManageBalance ? (
                                    <Button
                                      variant="secondary"
                                      size="sm"
                                      label="Config"
                                      icon={<Icon icon={FileEdit} />}
                                      onClick={() => setStagingMetric(row)}
                                    />
                                  ) : (
                                    <Text size="sm" color="secondary">
                                      View only
                                    </Text>
                                  )}
                                </td>
                              )}
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </VStack>
            </Card>
          </div>
        )}

        {/* TAB 2: VERSION COMPARE */}
        {activeSection === 'compare' && (
          <div id="balance-tab-compare">
            <BalanceVersionComparePanel
              snapshots={snapshots}
              snapshotsLoading={snapshotsLoading}
              activeVersion={currentVersion?.latestVersion}
              canManageBalance={canManageBalance}
              onRefreshSnapshots={loadSnapshots}
              onOpenSaveSnapshot={openSaveSnapshotDialog}
            />
          </div>
        )}

        {/* TAB 3: PATCH RELEASE (3-STEP WIZARD) */}
        {activeSection === 'release' && (
          <div id="balance-tab-release">
            <MaintenanceReleasePanel
              currentVersion={currentVersion}
              activeDraft={activeDraft}
              maintenanceStatus={maintenanceStatus}
              canManageBalance={canManageBalance}
              onRefreshAll={handleRefreshAll}
              onConfigBalanceStats={() => setActiveSection('stats')}
              onOpenGameContent={() => navigate('/content')}
              onOpenPendingChanges={() => setPendingDialogOpen(true)}
            />
          </div>
        )}

        {/* TAB 4: VERSION HISTORY */}
        {activeSection === 'history' && (
          <div id="balance-tab-history">
            <Card padding={4}>
              <VStack gap={3}>
                <HStack gap={2} vAlign="center" hAlign="between" wrap="wrap">
                  <HStack gap={2} vAlign="center">
                    <Icon icon={History} size="sm" color="accent" />
                    <Text size="sm" weight="semibold">
                      Released Versions ({currentVersion?.releaseHistory?.length ?? 0})
                    </Text>
                  </HStack>
                  <Text type="code" size="sm" color="secondary">
                    Current: v{currentVersion?.latestVersion || '—'} · Required Update
                  </Text>
                </HStack>

                {!currentVersion?.releaseHistory?.length ? (
                  <EmptyState
                    icon={<Icon icon={History} size="lg" color="secondary" />}
                    title="No release history"
                    description="Published versions will appear here."
                  />
                ) : (
                  <div className="rounded-lg border border-[var(--color-border-subtle)] overflow-x-auto">
                    <table className="w-full text-left text-sm">
                      <thead className="border-b border-[var(--color-border-subtle)] bg-[var(--color-surface-subtle)] text-xs uppercase text-[var(--color-text-secondary)]">
                        <tr>
                          <th className="px-3.5 py-2.5">Version</th>
                          <th className="px-3.5 py-2.5">Active Period</th>
                          <th className="px-3.5 py-2.5">Build File</th>
                          <th className="px-3.5 py-2.5 text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--color-border-subtle)]">
                        {currentVersion.releaseHistory.map((rel) => {
                          const isCurrent = rel.version === currentVersion.latestVersion;
                          return (
                            <tr key={rel.version} className="hover:bg-[var(--color-surface-subtle)]">
                              <td className="px-3.5 py-2.5 whitespace-nowrap">
                                <HStack gap={1.5} vAlign="center">
                                  <Badge label={`v${rel.version}`} variant={isCurrent ? 'yellow' : 'neutral'} />
                                  {isCurrent && <Badge label="Current" variant="success" />}
                                </HStack>
                              </td>
                              <td className="px-3.5 py-2.5 whitespace-nowrap font-mono text-xs">
                                {formatShortDate(rel.releasedAtUtc)} →{' '}
                                {rel.endedAtUtc ? formatShortDate(rel.endedAtUtc) : 'Now'}
                              </td>
                              <td className="px-3.5 py-2.5 whitespace-nowrap">
                                <Text size="sm" weight="medium">
                                  {rel.fileName || `Demo ${rel.version}.zip`}
                                </Text>
                                {rel.fileSizeLabel && (
                                  <Text type="code" size="sm" color="secondary">
                                    {' '}· {rel.fileSizeLabel}
                                  </Text>
                                )}
                              </td>
                              <td className="px-3.5 py-2.5 whitespace-nowrap text-right">
                                <HStack gap={1.5} vAlign="center" hAlign="end">
                                  <Button
                                    variant="secondary"
                                    size="sm"
                                    label="View Stats"
                                    onClick={() => {
                                      userChangedPatchRef.current = true;
                                      setTelemetryLoading(true);
                                      setPatchFilter(rel.version);
                                      setTimeWindowPreset(isCurrent ? 'SINCE_LAST_UPDATE' : 'ALL_TIME');
                                      setActiveSection('stats');
                                    }}
                                  />
                                  {rel.downloadUrl && (
                                    <a
                                      href={rel.downloadUrl}
                                      target="_blank"
                                      rel="noreferrer"
                                      className="inline-flex items-center gap-1 rounded-md border border-[var(--color-border-subtle)] px-2.5 py-1 text-xs font-medium hover:opacity-85"
                                    >
                                      <span>Download</span>
                                      <ExternalLink className="h-3 w-3" />
                                    </a>
                                  )}
                                </HStack>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </VStack>
            </Card>
          </div>
        )}
      </VStack>

      {/* SAVE REPORT DIALOG */}
      <Dialog
        isOpen={isSnapshotModalOpen}
        onOpenChange={(open) => {
          if (!open && !savingSnapshot) {
            setIsSnapshotModalOpen(false);
            setSnapshotModalError(null);
          }
        }}
        purpose="form"
      >
        <form onSubmit={(e) => void handleSaveSnapshot(e)}>
          <VStack gap={3}>
            <DialogHeader
              title="Save Version Report"
              subtitle="Save current balance stats for later comparison."
              startContent={<Icon icon={Bookmark} size="md" color="accent" />}
              onOpenChange={(open) => {
                if (!open && !savingSnapshot) {
                  setIsSnapshotModalOpen(false);
                  setSnapshotModalError(null);
                }
              }}
            />

            {snapshotModalError && (
              <Banner status="error" title="Error" description={snapshotModalError} />
            )}

            <TextInput
              label="Report Name"
              value={snapshotLabelInput}
              onChange={setSnapshotLabelInput}
              placeholder="e.g. v0.913 Weekly Report"
              isDisabled={savingSnapshot}
              width="100%"
            />

            <TextArea
              label="Notes (Optional)"
              value={snapshotNotesInput}
              onChange={setSnapshotNotesInput}
              placeholder="Optional summary..."
              rows={2}
              isDisabled={savingSnapshot}
              width="100%"
            />

            <HStack gap={2} hAlign="end">
              <Button
                variant="secondary"
                size="sm"
                label="Cancel"
                isDisabled={savingSnapshot}
                onClick={() => setIsSnapshotModalOpen(false)}
              />
              <Button
                type="submit"
                variant="primary"
                size="sm"
                label={savingSnapshot ? 'Saving...' : 'Save Report'}
                icon={<Icon icon={Bookmark} />}
                isLoading={savingSnapshot}
              />
            </HStack>
          </VStack>
        </form>
      </Dialog>

      {/* ADJUST STATS (DRAFT) MODAL */}
      <StageBalanceDraftModal
        isOpen={Boolean(stagingMetric)}
        metric={stagingMetric}
        activeDraft={activeDraft}
        onClose={() => setStagingMetric(null)}
        onStaged={(updatedDraft) => {
          setActiveDraft(updatedDraft);
          setInfoBanner(
            `Saved to Pending Changes (${updatedDraft.items.length} item${updatedDraft.items.length === 1 ? '' : 's'}). Click "Pending Changes" anytime to inspect or edit.`
          );
        }}
      />

      {/* VIEW / MANAGE PENDING CHANGES DIALOG */}
      <Dialog
        isOpen={pendingDialogOpen}
        onOpenChange={setPendingDialogOpen}
        purpose="form"
        width={680}
        maxHeight="85dvh"
      >
        <VStack gap={3}>
          <DialogHeader
            title={`Pending Changes (${draftCount})`}
            subtitle="Queued stat adjustments (not live yet). Applied automatically when you publish during Maintenance."
            startContent={<Icon icon={FileEdit} size="md" color="accent" />}
            onOpenChange={setPendingDialogOpen}
          />

          {!activeDraft?.items?.length ? (
            <EmptyState
              icon={<Icon icon={FileEdit} size="lg" color="secondary" />}
              title="No pending changes"
              description="Click Adjust on any Unit, Weapon, or Trinket in Balance Stats to queue a balance change."
            />
          ) : (
            <>
              <div className="max-h-[50dvh] overflow-y-auto rounded-lg border border-[var(--color-border-subtle)]">
                <table className="w-full border-collapse text-left text-sm">
                  <thead className="border-b border-[var(--color-border-subtle)] bg-[var(--color-surface-subtle)] text-xs uppercase text-[var(--color-text-secondary)]">
                    <tr>
                      <th className="px-3.5 py-2">Name</th>
                      <th className="px-3.5 py-2">Priority</th>
                      <th className="px-3.5 py-2">Changes</th>
                      <th className="px-3.5 py-2 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--color-border-subtle)]">
                    {activeDraft.items.map((item) => {
                      const badge = getDraftPriorityBadge(item.strategyTier);
                      return (
                        <tr key={item.itemId} className="hover:bg-[var(--color-surface-subtle)]">
                          <td className="px-3.5 py-2.5 whitespace-nowrap">
                            <div className="flex flex-col gap-0.5">
                              <HStack gap={1.5} vAlign="center">
                                <Badge label={item.entityType} variant="cyan" />
                                <Text size="sm" weight="semibold">
                                  {item.entityName}
                                  {item.grade ? ` (G${item.grade})` : ''}
                                </Text>
                              </HStack>
                              {item.rationale && (
                                <Text size="xsm" color="secondary">
                                  {item.rationale}
                                </Text>
                              )}
                            </div>
                          </td>
                          <td className="px-3.5 py-2.5 whitespace-nowrap">
                            <Badge label={badge.label} variant={badge.variant} />
                          </td>
                          <td className="px-3.5 py-2.5 font-mono text-xs whitespace-nowrap">
                            {describeDraftDiff(item)}
                          </td>
                          <td className="px-3.5 py-2.5 whitespace-nowrap text-right">
                            {canManageBalance && (
                              <Button
                                variant="ghost"
                                size="sm"
                                label="Remove"
                                icon={<Icon icon={Trash2} />}
                                isDisabled={draftActionLoading}
                                onClick={() =>
                                  setPendingDraftConfirm({
                                    kind: 'item',
                                    itemId: item.itemId,
                                    label: item.entityName || `#${item.entityId}`,
                                  })
                                }
                              />
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <HStack gap={2} hAlign="between" vAlign="center" wrap="wrap">
                {canManageBalance ? (
                  <Button
                    variant="ghost"
                    size="sm"
                    label="Clear All"
                    icon={<Icon icon={Trash2} />}
                    isDisabled={draftActionLoading}
                    onClick={() =>
                      setPendingDraftConfirm({
                        kind: 'all',
                        count: draftCount,
                      })
                    }
                  />
                ) : (
                  <span />
                )}
                <Button
                  variant="primary"
                  size="sm"
                  label="Close"
                  onClick={() => setPendingDialogOpen(false)}
                />
              </HStack>
            </>
          )}
        </VStack>
      </Dialog>

      {/* Yes/No Confirmation for Removing Pending Balance Drafts */}
      <Dialog
        isOpen={pendingDraftConfirm !== null}
        onOpenChange={(open) => {
          if (!open && !draftActionLoading) setPendingDraftConfirm(null);
        }}
        purpose="info"
        width={420}
      >
        {pendingDraftConfirm && (
          <VStack gap={3}>
            <DialogHeader
              title={
                pendingDraftConfirm.kind === 'all'
                  ? `Clear All Pending Changes (${pendingDraftConfirm.count})?`
                  : `Remove "${pendingDraftConfirm.label}"?`
              }
              startContent={<Icon icon={Trash2} size="md" color="error" />}
              onOpenChange={(open) => {
                if (!open && !draftActionLoading) setPendingDraftConfirm(null);
              }}
            />
            <Text size="sm" color="secondary">
              {pendingDraftConfirm.kind === 'all'
                ? `Are you sure you want to discard all ${pendingDraftConfirm.count} staged balance changes? This action cannot be undone.`
                : `Are you sure you want to remove "${pendingDraftConfirm.label}" from the pending balance draft?`}
            </Text>
            <HStack justify="end" gap={2} className="pt-2 border-t border-[var(--color-border-subtle)]">
              <Button
                variant="secondary"
                label="No"
                isDisabled={draftActionLoading}
                onClick={() => setPendingDraftConfirm(null)}
              />
              <Button
                variant="destructive"
                label={pendingDraftConfirm.kind === 'all' ? 'Yes, Clear All' : 'Yes, Remove'}
                isLoading={draftActionLoading}
                onClick={() => {
                  const target = pendingDraftConfirm;
                  setPendingDraftConfirm(null);
                  if (target.kind === 'all') {
                    void handleClearAllPending();
                  } else {
                    void handleRemovePendingItem(target.itemId);
                  }
                }}
              />
            </HStack>
          </VStack>
        )}
      </Dialog>
    </ConsolePage>
  );
};
