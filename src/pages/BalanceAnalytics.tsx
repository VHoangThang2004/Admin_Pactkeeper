import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowUpRight,
  Bookmark,
  CalendarClock,
  CheckCircle2,
  ChevronRight,
  Database,
  ExternalLink,
  Filter,
  Flame,
  GitCompare,
  PackageCheck,
  RefreshCw,
  Rocket,
  Scale,
  Search,
  Shield,
  Sparkles,
  Swords,
  TrendingDown,
  TrendingUp,
  Wrench,
} from 'lucide-react';
import { Badge, type BadgeVariant } from '@astryxdesign/core/Badge';
import { Banner } from '@astryxdesign/core/Banner';
import { Button } from '@astryxdesign/core/Button';
import { Card } from '@astryxdesign/core/Card';
import { CheckboxInput } from '@astryxdesign/core/CheckboxInput';
import { Dialog, DialogHeader } from '@astryxdesign/core/Dialog';
import { Divider } from '@astryxdesign/core/Divider';
import { EmptyState } from '@astryxdesign/core/EmptyState';
import { Grid } from '@astryxdesign/core/Grid';
import { HStack } from '@astryxdesign/core/HStack';
import { Heading } from '@astryxdesign/core/Heading';
import { Icon } from '@astryxdesign/core/Icon';
import { SegmentedControl, SegmentedControlItem } from '@astryxdesign/core/SegmentedControl';
import { Selector, type SelectorOptionData } from '@astryxdesign/core/Selector';
import { StatusDot } from '@astryxdesign/core/StatusDot';
import { Tab, TabList } from '@astryxdesign/core/TabList';
import { Table, pixel, proportional, type TableColumn } from '@astryxdesign/core/Table';
import { Text } from '@astryxdesign/core/Text';
import { TextArea } from '@astryxdesign/core/TextArea';
import { TextInput } from '@astryxdesign/core/TextInput';
import { VStack } from '@astryxdesign/core/VStack';
import { BalanceVersionComparePanel } from '../components/BalanceVersionComparePanel';
import { ConsolePage } from '../components/ConsolePage';
import { recordAuditEvent } from '../services/adminSecurityService';
import {
  createBalanceSnapshot,
  fetchBalanceSnapshots,
  fetchBalanceTelemetry,
  fetchGameVersion,
  updateGameVersion,
} from '../services/balanceService';
import type {
  AdminPermissionKey,
  BalanceEntityType,
  BalanceModeFilter,
  BalanceSnapshotSummary,
  BalanceTelemetryMetric,
  BalanceTelemetryResponse,
  BalanceTimeWindowPreset,
  CounselRole,
  GameVersionConfig,
  GameVersionReleaseEntry,
} from '../types';
import { hasPermission } from '../utils/permissions';

const WINRATE_HIGH_THRESHOLD = 60;
const WINRATE_LOW_THRESHOLD = 40;

type BalanceSectionTab = 'telemetry' | 'compare' | 'version';
type TelemetryRow = BalanceTelemetryMetric & { _rowKey: string } & Record<string, unknown>;
type BalanceThresholdFilter = 'ALL' | 'IMBALANCED';

const MODE_OPTIONS: SelectorOptionData[] = [
  { value: 'ALL', label: 'All Modes' },
  { value: 'PVP', label: 'PVP' },
  { value: 'RANKED', label: 'Ranked' },
  { value: 'FRIENDLY', label: 'Friendly' },
];

const WINDOW_PRESET_OPTIONS: SelectorOptionData[] = [
  { value: 'SINCE_LAST_UPDATE', label: 'Since Last Update (Flow 5)' },
  { value: '7D', label: 'Last 7 Days' },
  { value: '14D', label: 'Last 14 Days' },
  { value: '30D', label: 'Last 30 Days' },
  { value: 'CUSTOM', label: 'Custom Date Range' },
  { value: 'ALL_TIME', label: 'All Time (Selected Patch)' },
];

function entityTypeToCmsTab(entityType: BalanceEntityType): 'units' | 'weapons' | 'trinkets' | 'skills' {
  switch (entityType) {
    case 'unit':
      return 'units';
    case 'weapon':
      return 'weapons';
    case 'trinket':
      return 'trinkets';
    case 'skill':
      return 'skills';
  }
}

function isOutOfBalance(metric: BalanceTelemetryMetric): boolean {
  if (typeof metric.isOutlier === 'boolean') return metric.isOutlier;
  if (metric.pickCount <= 0) return false;
  return metric.winRate >= WINRATE_HIGH_THRESHOLD || metric.winRate <= WINRATE_LOW_THRESHOLD;
}

function getWinrateBadge(metric: BalanceTelemetryMetric): {
  label: string;
  variant: BadgeVariant;
} {
  if (metric.pickCount <= 0) {
    return { label: 'NO DATA', variant: 'neutral' };
  }
  if (metric.winRate >= WINRATE_HIGH_THRESHOLD) {
    return { label: 'OVERPOWERED', variant: 'error' };
  }
  if (metric.winRate <= WINRATE_LOW_THRESHOLD) {
    return { label: 'UNDERPERFORMING', variant: 'yellow' };
  }
  return { label: 'BALANCED', variant: 'success' };
}

function formatTimestamp(iso?: string): string {
  if (!iso) return '—';
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return iso;
  return parsed.toLocaleString();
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

function isValidHttpUrl(value: string): boolean {
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

function resolveWindowQueryParams(
  preset: BalanceTimeWindowPreset,
  customFrom: string,
  customTo: string
): { fromDate?: string; toDate?: string; sinceLastUpdate?: boolean } {
  const now = new Date();
  if (preset === 'SINCE_LAST_UPDATE') {
    return { sinceLastUpdate: true };
  }
  if (preset === '7D' || preset === '14D' || preset === '30D') {
    const days = preset === '7D' ? 7 : preset === '14D' ? 14 : 30;
    const from = new Date(now.getTime() - days * 86_400_000);
    return { fromDate: from.toISOString(), toDate: now.toISOString() };
  }
  if (preset === 'CUSTOM') {
    const fromDate = customFrom ? new Date(`${customFrom}T00:00:00Z`).toISOString() : undefined;
    const toDate = customTo ? new Date(`${customTo}T23:59:59Z`).toISOString() : undefined;
    return { fromDate, toDate };
  }
  return {};
}

export interface BalanceAnalyticsProps {
  role?: CounselRole;
  permissions?: AdminPermissionKey[];
}

export const BalanceAnalytics: React.FC<BalanceAnalyticsProps> = ({
  role = 'Admin',
  permissions,
}) => {
  const navigate = useNavigate();
  const canManageBalance = hasPermission(role, 'balance.manage', permissions);
  const canManageContent = hasPermission(role, 'content.manage', permissions);

  // Top-level workspace section tab
  const [activeSection, setActiveSection] = useState<BalanceSectionTab>('telemetry');

  // Telemetry state (defaults to active version + Since Last Update window)
  const [patchFilter, setPatchFilter] = useState<string>('ALL');
  const userChangedPatchRef = useRef<boolean>(false);
  const [timeWindowPreset, setTimeWindowPreset] =
    useState<BalanceTimeWindowPreset>('SINCE_LAST_UPDATE');
  const [customFromDate, setCustomFromDate] = useState<string>('');
  const [customToDate, setCustomToDate] = useState<string>('');
  const [modeFilter, setModeFilter] = useState<BalanceModeFilter>('ALL');
  const [entityTab, setEntityTab] = useState<BalanceEntityType>('unit');
  const [thresholdFilter, setThresholdFilter] = useState<BalanceThresholdFilter>('ALL');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [telemetry, setTelemetry] = useState<BalanceTelemetryResponse | null>(null);
  const [telemetryLoading, setTelemetryLoading] = useState<boolean>(true);
  const [telemetryNotice, setTelemetryNotice] = useState<string | null>(null);
  const [patchKeptNotice, setPatchKeptNotice] = useState<string | null>(null);

  // Saved Version Snapshots state
  const [snapshots, setSnapshots] = useState<BalanceSnapshotSummary[]>([]);
  const [snapshotsLoading, setSnapshotsLoading] = useState<boolean>(true);
  const [isSnapshotModalOpen, setIsSnapshotModalOpen] = useState<boolean>(false);
  const [snapshotLabelInput, setSnapshotLabelInput] = useState<string>('');
  const [snapshotNotesInput, setSnapshotNotesInput] = useState<string>('');
  const [resetBaselineChecked, setResetBaselineChecked] = useState<boolean>(false);
  const [savingSnapshot, setSavingSnapshot] = useState<boolean>(false);
  const [snapshotModalError, setSnapshotModalError] = useState<string | null>(null);
  const [snapshotSuccessBanner, setSnapshotSuccessBanner] = useState<string | null>(null);

  // Game Version & Release Panel state
  const [currentVersion, setCurrentVersion] = useState<GameVersionConfig | null>(null);
  const [versionLoading, setVersionLoading] = useState<boolean>(true);
  const [versionNotice, setVersionNotice] = useState<string | null>(null);
  const [latestVersionInput, setLatestVersionInput] = useState<string>('');
  const [minSupportedInput, setMinSupportedInput] = useState<string>('');
  const [downloadUrlInput, setDownloadUrlInput] = useState<string>('');
  const [patchNotesInput, setPatchNotesInput] = useState<string>('');
  const [autoArchivePrevious, setAutoArchivePrevious] = useState<boolean>(true);
  const [publishingVersion, setPublishingVersion] = useState<boolean>(false);
  const [publishFeedback, setPublishFeedback] = useState<{
    status: 'success' | 'error' | 'warning';
    title: string;
    detail: string;
  } | null>(null);

  const applyTelemetryResult = useCallback(
    (result: Awaited<ReturnType<typeof fetchBalanceTelemetry>>) => {
      if (result.backendConnected && result.data) {
        setTelemetry(result.data);
        setTelemetryNotice(null);
      } else {
        setTelemetry(null);
        setTelemetryNotice(
          result.statusCode === 404
            ? 'Match balance statistics are not yet available on the server.'
            : result.error || 'Could not load balance statistics from the server.'
        );
      }
      setTelemetryLoading(false);
    },
    []
  );

  const applyGameVersionResult = useCallback(
    (result: Awaited<ReturnType<typeof fetchGameVersion>>) => {
      if (result.backendConnected && result.data) {
        setCurrentVersion(result.data);
        setVersionNotice(null);
        setLatestVersionInput(result.data.latestVersion || '');
        setMinSupportedInput(result.data.minSupportedVersion || '');
        setDownloadUrlInput(result.data.downloadUrl || '');
        setPatchNotesInput(result.data.patchNotes || '');
        if (!userChangedPatchRef.current && result.data.latestVersion) {
          setPatchFilter(result.data.latestVersion);
        }
      } else {
        setCurrentVersion(null);
        setVersionNotice(
          result.statusCode === 404
            ? 'Game version configuration is not yet available on the server.'
            : result.error || 'Could not load current game version information.'
        );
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
      if (!cancelled) {
        applyTelemetryResult(result);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [patchFilter, modeFilter, currentWindowQuery, applyTelemetryResult]);

  useEffect(() => {
    let cancelled = false;
    fetchGameVersion().then((result) => {
      if (!cancelled) {
        applyGameVersionResult(result);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [applyGameVersionResult]);

  useEffect(() => {
    let cancelled = false;
    fetchBalanceSnapshots().then((res) => {
      if (!cancelled) {
        if (res.backendConnected && res.data) {
          setSnapshots(res.data);
        }
        setSnapshotsLoading(false);
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const handleRefreshAll = async () => {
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
    ]);
    applyTelemetryResult(telemetryRes);
    applyGameVersionResult(versionRes);
  };

  const handleJumpToCms = useCallback(
    (entityType: BalanceEntityType, searchName: string) => {
      const tab = entityTypeToCmsTab(entityType);
      const params = new URLSearchParams();
      params.set('tab', tab);
      if (searchName.trim()) {
        params.set('search', searchName.trim());
      }
      navigate(`/content?${params.toString()}`);
    },
    [navigate]
  );

  const handleKeepCurrentPatch = () => {
    const activePatch = currentVersion?.latestVersion || patchFilter;
    recordAuditEvent({
      action: 'BALANCE_PATCH_KEPT',
      category: 'CONTENT',
      severity: 'LOW',
      targetType: 'BalancePatch',
      targetId: activePatch,
      targetLabel: `Patch ${activePatch} (${modeFilter} · ${timeWindowPreset})`,
      rationale: 'Admin reviewed windowed Match Telemetry and chose No (Keep Current Patch).',
      afterState: {
        decision: 'KEEP_CURRENT_PATCH',
        patchVersion: activePatch,
        mode: modeFilter,
        windowPreset: timeWindowPreset,
      },
      status: 'SUCCESS',
    });
    setPatchKeptNotice(
      `Decision recorded for Patch ${activePatch} (${timeWindowPreset}): Keep Current Patch. Logged in Security Audit.`
    );
  };

  const openSaveSnapshotDialog = () => {
    const targetPatch =
      patchFilter !== 'ALL' ? patchFilter : currentVersion?.latestVersion || '1.0.0';
    const stamp = new Date().toISOString().slice(0, 10);
    setSnapshotLabelInput(`v${targetPatch} Checkpoint (${stamp})`);
    setSnapshotNotesInput(currentVersion?.patchNotes || '');
    setResetBaselineChecked(false);
    setSnapshotModalError(null);
    setIsSnapshotModalOpen(true);
  };

  const handleSaveSnapshot = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManageBalance) return;

    const label = snapshotLabelInput.trim();
    if (!label) {
      setSnapshotModalError('Snapshot label is required.');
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
      resetBalanceBaseline: resetBaselineChecked,
      patchNotes: snapshotNotesInput.trim() || undefined,
    });

    if (res.backendConnected && res.data) {
      recordAuditEvent({
        action: 'BALANCE_SNAPSHOT_CREATED',
        category: 'CONTENT',
        severity: resetBaselineChecked ? 'HIGH' : 'MEDIUM',
        targetType: 'BalanceVersionSnapshot',
        targetId: res.data.id,
        targetLabel: `${res.data.label} (v${res.data.patchVersion})`,
        rationale: resetBaselineChecked
          ? 'Saved balance snapshot and reset post-update balance baseline.'
          : 'Saved manual balance snapshot for version comparison.',
        afterState: {
          patchVersion: res.data.patchVersion,
          totalMatches: res.data.totalMatches,
          outlierCount: res.data.outlierCount,
          resetBalanceBaseline: resetBaselineChecked,
        },
        status: 'SUCCESS',
      });

      setIsSnapshotModalOpen(false);
      setSnapshotSuccessBanner(
        resetBaselineChecked
          ? `Saved snapshot "${res.data.label}" (${res.data.totalMatches} matches) and reset Flow 5 baseline to Now.`
          : `Saved snapshot "${res.data.label}" (${res.data.totalMatches} matches) for version comparison.`
      );
      await handleRefreshAll();
    } else {
      setSnapshotModalError(res.error || 'Failed to save balance snapshot.');
    }

    setSavingSnapshot(false);
  };

  const handlePublishVersion = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManageBalance) return;

    const latestVersion = latestVersionInput.trim();
    const minSupportedVersion = minSupportedInput.trim();
    const downloadUrl = downloadUrlInput.trim();
    const patchNotes = patchNotesInput.trim();

    if (!latestVersion || !minSupportedVersion) {
      setPublishFeedback({
        status: 'warning',
        title: 'Missing required version fields',
        detail: 'Both Latest Version and Minimum Supported Version are required before publishing.',
      });
      return;
    }

    if (downloadUrl && !isValidHttpUrl(downloadUrl)) {
      setPublishFeedback({
        status: 'warning',
        title: 'Invalid Download URL',
        detail: 'Download URL must be a valid web address starting with http:// or https://.',
      });
      return;
    }

    setPublishingVersion(true);
    setPublishFeedback(null);

    const payload = {
      latestVersion,
      minSupportedVersion,
      downloadUrl,
      patchNotes,
      snapshotPreviousVersion: autoArchivePrevious,
    };

    const beforeState = currentVersion
      ? {
          latestVersion: currentVersion.latestVersion,
          minSupportedVersion: currentVersion.minSupportedVersion,
          downloadUrl: currentVersion.downloadUrl,
          patchNotes: currentVersion.patchNotes,
        }
      : undefined;

    const result = await updateGameVersion(payload);

    if (result.backendConnected && result.data) {
      setCurrentVersion(result.data);
      setVersionNotice(null);
      const archivedNote = result.data.archivedPatchVersion
        ? ` Auto-archived v${result.data.archivedPatchVersion} snapshot and opened a fresh Flow 5 telemetry window.`
        : ' Started a fresh Flow 5 post-update telemetry window.';
      setPublishFeedback({
        status: 'success',
        title: `Published Game Version ${latestVersion}`,
        detail: `Minimum supported version set to ${minSupportedVersion}.${archivedNote}`,
      });
      recordAuditEvent({
        action: 'GAME_VERSION_PUBLISHED',
        category: 'SERVER',
        severity: 'CRITICAL',
        targetType: 'GameVersion',
        targetId: latestVersion,
        targetLabel: `v${latestVersion} (min v${minSupportedVersion})`,
        rationale: patchNotes || 'Game version release published via Balance Analytics & Releases.',
        beforeState,
        afterState: payload,
        status: 'SUCCESS',
      });

      // Switch telemetry filter automatically to the new post-update window
      userChangedPatchRef.current = true;
      setPatchFilter(latestVersion);
      setTimeWindowPreset('SINCE_LAST_UPDATE');
      await loadSnapshots();
    } else {
      const errorMsg =
        result.statusCode === 404
          ? 'Version publishing is currently unavailable on the server.'
          : result.error || 'Failed to publish game version.';
      setPublishFeedback({
        status: 'error',
        title: 'Version publish failed',
        detail: errorMsg,
      });
      recordAuditEvent({
        action: 'GAME_VERSION_PUBLISHED',
        category: 'SERVER',
        severity: 'CRITICAL',
        targetType: 'GameVersion',
        targetId: latestVersion,
        targetLabel: `v${latestVersion} (min v${minSupportedVersion})`,
        rationale: patchNotes || 'Attempted game version release.',
        beforeState,
        afterState: payload,
        status: 'FAILED',
        errorMessage: errorMsg,
      });
    }

    setPublishingVersion(false);
  };

  const releaseMap = useMemo(() => {
    const map = new Map<string, GameVersionReleaseEntry>();
    for (const rel of currentVersion?.releaseHistory ?? []) {
      if (rel.version) {
        map.set(rel.version.trim(), rel);
      }
    }
    return map;
  }, [currentVersion]);

  const patchOptions = useMemo<SelectorOptionData[]>(() => {
    const set = new Set<string>();
    if (currentVersion?.latestVersion) {
      set.add(currentVersion.latestVersion);
    }
    for (const rel of currentVersion?.releaseHistory ?? []) {
      if (rel.version) set.add(rel.version);
    }
    if (telemetry?.availablePatchVersions) {
      telemetry.availablePatchVersions.forEach((v) => set.add(v));
    }
    snapshots.forEach((s) => {
      if (s.patchVersion) set.add(s.patchVersion);
    });
    if (patchFilter !== 'ALL') {
      set.add(patchFilter);
    }
    return [
      { value: 'ALL', label: 'All Patches' },
      ...Array.from(set).map((v) => {
        const rel = releaseMap.get(v);
        const dateTag = rel?.releasedAtUtc ? ` · ${formatShortDate(rel.releasedAtUtc)}` : '';
        return {
          value: v,
          label:
            v === currentVersion?.latestVersion
              ? `v${v} (Active${dateTag})`
              : `v${v}${dateTag}`,
        };
      }),
    ];
  }, [telemetry, currentVersion, snapshots, patchFilter, releaseMap]);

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

  const activeBaselineTimestamp =
    telemetry?.appliedFromDate ||
    telemetry?.balanceWindowStartUtc ||
    currentVersion?.balanceWindowStartUtc ||
    currentVersion?.updatedAt;

  const activeWindowLabel = useMemo(() => {
    if (telemetry?.windowScope === 'VERSION_WINDOW' && telemetry.appliedFromDate) {
      return `Official Release Window (v${patchFilter}): ${formatShortDate(telemetry.appliedFromDate)} → ${
        telemetry.appliedToDate ? formatShortDate(telemetry.appliedToDate) : 'Now'
      }`;
    }
    if (timeWindowPreset === 'SINCE_LAST_UPDATE') {
      return activeBaselineTimestamp
        ? `Post-Update Window: ${formatTimestamp(activeBaselineTimestamp)} → Now`
        : 'Since Last Game Update → Now';
    }
    if (timeWindowPreset === '7D') return 'Rolling Window: Last 7 Days';
    if (timeWindowPreset === '14D') return 'Rolling Window: Last 14 Days';
    if (timeWindowPreset === '30D') return 'Rolling Window: Last 30 Days';
    if (timeWindowPreset === 'CUSTOM') {
      return `Custom Window: ${customFromDate || 'Start'} → ${customToDate || 'Now'}`;
    }
    const rel = patchFilter !== 'ALL' ? releaseMap.get(patchFilter) : undefined;
    if (rel) {
      return `Official Release Window (v${rel.version}): ${formatShortDate(rel.releasedAtUtc)} → ${
        rel.endedAtUtc ? formatShortDate(rel.endedAtUtc) : 'Now'
      }`;
    }
    return 'Unbounded Window: All Time';
  }, [
    telemetry,
    patchFilter,
    timeWindowPreset,
    activeBaselineTimestamp,
    customFromDate,
    customToDate,
    releaseMap,
  ]);

  const filteredMetrics = useMemo<TelemetryRow[]>(() => {
    const source = metricsByTab[entityTab] ?? [];
    const q = searchQuery.trim().toLowerCase();
    return source
      .filter((item) => {
        if (thresholdFilter === 'IMBALANCED' && !isOutOfBalance(item)) {
          return false;
        }
        if (q) {
          return (
            item.name.toLowerCase().includes(q) ||
            item.entityId.toLowerCase().includes(q)
          );
        }
        return true;
      })
      .sort((a, b) => b.winRate - a.winRate)
      .map((item) => ({
        ...item,
        _rowKey: `${item.entityType}-${item.entityId}`,
      }));
  }, [metricsByTab, entityTab, thresholdFilter, searchQuery]);

  const telemetryColumns = useMemo<TableColumn<TelemetryRow>[]>(
    () => [
      {
        key: 'name',
        header: 'Entity',
        width: proportional(1.5, { minWidth: 190 }),
        renderCell: (row) => (
          <div className="flex items-center gap-2 min-w-0 whitespace-nowrap">
            <Text size="sm" weight="semibold">
              {row.name}
            </Text>
            <Text type="code" size="sm" color="secondary">
              #{row.entityId}
            </Text>
          </div>
        ),
      },
      {
        key: 'winRate',
        header: 'Winrate',
        width: proportional(1.6, { minWidth: 215 }),
        renderCell: (row) => {
          const badge = getWinrateBadge(row);
          const highlighted = isOutOfBalance(row);
          const winRateClass =
            row.pickCount > 0 && row.winRate >= WINRATE_HIGH_THRESHOLD
              ? 'text-red-500'
              : row.pickCount > 0 && row.winRate <= WINRATE_LOW_THRESHOLD
                ? 'text-amber-500'
                : undefined;
          return (
            <div className="flex items-center gap-2 whitespace-nowrap">
              <span className={winRateClass}>
                <Text size="sm" weight="semibold" hasTabularNumbers>
                  {row.winRate.toFixed(1)}%
                </Text>
              </span>
              <Badge
                label={badge.label}
                variant={badge.variant}
                icon={
                  highlighted ? (
                    <Icon
                      icon={
                        row.winRate >= WINRATE_HIGH_THRESHOLD ? TrendingUp : TrendingDown
                      }
                    />
                  ) : undefined
                }
              />
            </div>
          );
        },
      },
      {
        key: 'pickRate',
        header: 'Pickrate / Picks',
        width: proportional(1.15, { minWidth: 175 }),
        renderCell: (row) => (
          <div className="flex flex-col items-start leading-tight whitespace-nowrap">
            <Text size="sm" weight="medium" hasTabularNumbers>
              {row.pickRate.toFixed(1)}%
            </Text>
            <Text type="code" size="sm" color="secondary" hasTabularNumbers>
              {row.pickCount} picks · {row.winCount}W
            </Text>
          </div>
        ),
      },
      {
        key: 'avgDamage',
        header: 'Avg Damage',
        width: proportional(0.9, { minWidth: 145 }),
        renderCell: (row) => (
          <div className="flex flex-col items-start leading-tight whitespace-nowrap">
            <Text size="sm" weight="medium" hasTabularNumbers>
              {row.avgDamage.toLocaleString(undefined, { maximumFractionDigits: 1 })}
            </Text>
            {typeof row.avgHealing === 'number' && row.avgHealing > 0 && (
              <Text type="code" size="sm" color="secondary" hasTabularNumbers>
                Heal: {row.avgHealing.toFixed(1)}
              </Text>
            )}
          </div>
        ),
      },
      {
        key: 'impact',
        header: 'Survival / Kills',
        width: proportional(1.0, { minWidth: 165 }),
        renderCell: (row) => (
          <div className="flex flex-col items-start leading-tight whitespace-nowrap">
            <Text size="sm" color="secondary" hasTabularNumbers>
              {typeof row.survivalRate === 'number'
                ? `${row.survivalRate.toFixed(1)}% alive`
                : '—'}
            </Text>
            {typeof row.avgKills === 'number' && (
              <Text type="code" size="sm" color="secondary" hasTabularNumbers>
                {row.avgKills.toFixed(2)} kills
              </Text>
            )}
          </div>
        ),
      },
      {
        key: 'actions',
        header: 'Action',
        width: pixel(168),
        align: 'end',
        renderCell: (row) => {
          const isSkill = row.entityType === 'skill';
          if (isSkill) {
            return (
              <div className="flex justify-end">
                <Button
                  variant="ghost"
                  size="sm"
                  label="Rebuild"
                  icon={<Icon icon={Wrench} />}
                  onClick={() => setActiveSection('version')}
                />
              </div>
            );
          }
          return (
            <div className="flex justify-end">
              {canManageContent ? (
                <Button
                  variant="secondary"
                  size="sm"
                  label="Edit Stats"
                  icon={<Icon icon={ArrowUpRight} />}
                  onClick={() => handleJumpToCms(row.entityType, row.name)}
                />
              ) : (
                <Text size="sm" color="secondary">
                  Read-only
                </Text>
              )}
            </div>
          );
        },
      },
    ],
    [canManageContent, handleJumpToCms]
  );

  return (
    <ConsolePage
      badge="BALANCE & VERSIONS"
      badgeVariant="purple"
      meta={
        <HStack gap={2} vAlign="center">
          <StatusDot
            variant={telemetry ? 'success' : 'warning'}
            label={telemetry ? 'Statistics synced' : 'Awaiting match statistics'}
          />
          <Text type="code" size="sm" color="secondary">
            {telemetry
              ? `Updated ${formatTimestamp(telemetry.generatedAt)}`
              : 'Post-Update Balance & Version Snapshots'}
          </Text>
        </HStack>
      }
      title="Balance & Versions"
      subtitle="Monitor post-update match telemetry within bounded version windows, archive per-version snapshots for comparison, and publish new releases."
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
            label="Refresh Data"
            icon={<Icon icon={RefreshCw} />}
            isLoading={telemetryLoading || versionLoading || snapshotsLoading}
            onClick={() => void handleRefreshAll()}
          />
        </HStack>
      }
      toolbar={
        <div className="flex flex-wrap items-center justify-between gap-3">
          <TabList
            aria-label="Balance analytics sections"
            value={activeSection}
            onChange={(val) => setActiveSection(val as BalanceSectionTab)}
          >
            <Tab
              value="telemetry"
              label="1. Match Telemetry"
              icon={<Icon icon={Scale} />}
              endContent={
                totalImbalanced > 0 ? (
                  <Badge label={String(totalImbalanced)} variant="error" />
                ) : undefined
              }
              panelId="balance-section-telemetry"
            />
            <Tab
              value="compare"
              label="2. Snapshots & Compare"
              icon={<Icon icon={GitCompare} />}
              endContent={
                snapshots.length > 0 ? (
                  <Badge label={String(snapshots.length)} variant="cyan" />
                ) : undefined
              }
              panelId="balance-section-compare"
            />
            <Tab
              value="version"
              label="3. Game Version & Release"
              icon={<Icon icon={Rocket} />}
              endContent={
                currentVersion?.latestVersion ? (
                  <Badge label={`v${currentVersion.latestVersion}`} variant="yellow" />
                ) : undefined
              }
              panelId="balance-section-version"
            />
          </TabList>
        </div>
      }
    >
      <VStack gap={5}>
        {/* Top KPI Summary Strip */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-stretch">
          <div
            role="button"
            tabIndex={0}
            className="flex cursor-pointer transition-transform hover:-translate-y-0.5"
            onClick={() => {
              setActiveSection('telemetry');
              setThresholdFilter('ALL');
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                setActiveSection('telemetry');
                setThresholdFilter('ALL');
              }
            }}
          >
            <Card padding={4} className="w-full h-full">
              <div className="flex h-full flex-col justify-between gap-2">
                <div className="flex items-center justify-between gap-2">
                  <Text size="xsm" color="secondary" weight="medium">
                    MATCHES SAMPLED
                  </Text>
                  <Icon icon={Swords} size="sm" />
                </div>
                <Heading level={3}>
                  {telemetry ? telemetry.totalMatches.toLocaleString() : '—'}
                </Heading>
                <Text size="sm" color="secondary">
                  Patch: {patchFilter === 'ALL' ? 'All' : `v${patchFilter}`} · {modeFilter}
                </Text>
              </div>
            </Card>
          </div>

          <div
            role="button"
            tabIndex={0}
            className="flex cursor-pointer transition-transform hover:-translate-y-0.5"
            onClick={() => {
              setActiveSection('telemetry');
              if (totalImbalanced > 0) setThresholdFilter('IMBALANCED');
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                setActiveSection('telemetry');
                if (totalImbalanced > 0) setThresholdFilter('IMBALANCED');
              }
            }}
          >
            <Card padding={4} className="w-full h-full">
              <div className="flex h-full flex-col justify-between gap-2">
                <div className="flex items-center justify-between gap-2">
                  <Text size="xsm" color="secondary" weight="medium">
                    IMBALANCE ALERTS
                  </Text>
                  <Icon icon={AlertTriangle} size="sm" />
                </div>
                <div className="flex items-center gap-2 flex-wrap">
                  <Heading level={3}>{telemetry ? totalImbalanced : '—'}</Heading>
                  {telemetry && totalImbalanced > 0 && (
                    <Badge label="ACTION NEEDED" variant="error" />
                  )}
                </div>
                <Text size="sm" color="secondary">
                  Winrate ≥ {WINRATE_HIGH_THRESHOLD}% or ≤ {WINRATE_LOW_THRESHOLD}%
                </Text>
              </div>
            </Card>
          </div>

          <div
            role="button"
            tabIndex={0}
            className="flex cursor-pointer transition-transform hover:-translate-y-0.5"
            onClick={() => setActiveSection('version')}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') setActiveSection('version');
            }}
          >
            <Card padding={4} className="w-full h-full">
              <div className="flex h-full flex-col justify-between gap-2">
                <div className="flex items-center justify-between gap-2">
                  <Text size="xsm" color="secondary" weight="medium">
                    ACTIVE VERSION &amp; SNAPSHOTS
                  </Text>
                  <Icon icon={PackageCheck} size="sm" />
                </div>
                <div className="flex items-center gap-2 flex-wrap">
                  <Heading level={3}>
                    {currentVersion?.latestVersion ? `v${currentVersion.latestVersion}` : '—'}
                  </Heading>
                  <Badge label={`${snapshots.length} archived`} variant="cyan" />
                </div>
                <Text size="sm" color="secondary" hasTabularNumbers>
                  Baseline: {formatTimestamp(currentVersion?.balanceWindowStartUtc || currentVersion?.updatedAt)}
                </Text>
              </div>
            </Card>
          </div>
        </div>

        {/* TAB 1: MATCH TELEMETRY MATRIX */}
        {activeSection === 'telemetry' && (
          <div id="balance-section-telemetry">
            <Card padding={5}>
              <VStack gap={4}>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <VStack gap={1}>
                    <HStack gap={2} vAlign="center">
                      <Icon icon={Scale} size="sm" />
                      <Heading level={4}>Step 1 · Windowed Match Telemetry</Heading>
                      <Badge
                        label={
                          timeWindowPreset === 'SINCE_LAST_UPDATE'
                            ? 'POST-UPDATE WINDOW'
                            : timeWindowPreset === 'ALL_TIME'
                              ? 'ALL TIME'
                              : 'BOUNDED WINDOW'
                        }
                        variant={timeWindowPreset === 'SINCE_LAST_UPDATE' ? 'cyan' : 'neutral'}
                      />
                    </HStack>
                    <Text size="xsm" color="secondary">
                      Winrate, pickrate, and average damage across Units, Weapons, Trinkets &amp; Skills (outliers highlighted at ≥ {WINRATE_HIGH_THRESHOLD}% / ≤ {WINRATE_LOW_THRESHOLD}%).
                    </Text>
                  </VStack>

                  <HStack gap={2} vAlign="center" wrap="wrap">
                    {canManageBalance && (
                      <Button
                        variant="secondary"
                        size="sm"
                        label="Save Snapshot"
                        icon={<Icon icon={Bookmark} />}
                        onClick={openSaveSnapshotDialog}
                      />
                    )}
                    <Button
                      variant="secondary"
                      size="sm"
                      label="Keep Current Patch (No)"
                      icon={<Icon icon={CheckCircle2} />}
                      onClick={handleKeepCurrentPatch}
                    />
                    <Button
                      variant="primary"
                      size="sm"
                      label="Compare Versions"
                      icon={<Icon icon={ChevronRight} />}
                      onClick={() => setActiveSection('compare')}
                    />
                  </HStack>
                </div>

                {/* Active Window Context Strip */}
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-surface-subtle)] px-3.5 py-2.5">
                  <HStack gap={2} vAlign="center" wrap="wrap">
                    <Icon icon={CalendarClock} size="sm" color="accent" />
                    <Text size="sm" weight="medium" hasTabularNumbers>
                      {activeWindowLabel}
                    </Text>
                    {telemetry?.balanceBaselineNote && timeWindowPreset === 'SINCE_LAST_UPDATE' && (
                      <Badge label={telemetry.balanceBaselineNote} variant="neutral" />
                    )}
                  </HStack>
                  {telemetry && telemetry.totalMatches === 0 && timeWindowPreset === 'SINCE_LAST_UPDATE' && (
                    <HStack gap={2} vAlign="center">
                      <Button
                        variant="ghost"
                        size="sm"
                        label="Try Last 7 Days"
                        onClick={() => {
                          setTelemetryLoading(true);
                          setTimeWindowPreset('7D');
                        }}
                      />
                      <Button
                        variant="ghost"
                        size="sm"
                        label="View All Time"
                        onClick={() => {
                          setTelemetryLoading(true);
                          setTimeWindowPreset('ALL_TIME');
                        }}
                      />
                      {snapshots.length > 0 && (
                        <Button
                          variant="secondary"
                          size="sm"
                          label="Saved Snapshots"
                          onClick={() => setActiveSection('compare')}
                        />
                      )}
                    </HStack>
                  )}
                </div>

                {snapshotSuccessBanner && (
                  <Banner
                    status="success"
                    title="Version Snapshot Saved"
                    description={snapshotSuccessBanner}
                  />
                )}

                {patchKeptNotice && (
                  <Banner
                    status="success"
                    title="No Balance Adjustment — Patch Kept"
                    description={patchKeptNotice}
                  />
                )}

                {telemetryNotice && (
                  <Banner
                    status="info"
                    title="Balance Statistics Unavailable"
                    description={telemetryNotice}
                  />
                )}

                <div className="flex flex-col gap-3 rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-surface-subtle)] p-3">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <TabList
                      aria-label="Telemetry entity category"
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
                        panelId="telemetry-panel-unit"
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
                        panelId="telemetry-panel-weapon"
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
                        panelId="telemetry-panel-trinket"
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
                        panelId="telemetry-panel-skill"
                      />
                    </TabList>

                    <SegmentedControl
                      label="Balance threshold filter"
                      value={thresholdFilter}
                      onChange={(val) => setThresholdFilter(val as BalanceThresholdFilter)}
                      size="sm"
                    >
                      <SegmentedControlItem value="ALL" label="All" />
                      <SegmentedControlItem
                        value="IMBALANCED"
                        label={`Outliers (${imbalancedCounts[entityTab]})`}
                      />
                    </SegmentedControl>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--color-border-subtle)] pt-2.5">
                    <HStack gap={2} vAlign="center" wrap="wrap">
                      <Selector
                        label="Patch Version"
                        isLabelHidden
                        startIcon={Filter}
                        options={patchOptions}
                        value={patchFilter}
                        onChange={(val) => {
                          userChangedPatchRef.current = true;
                          const nextPatch = String(val);
                          setTelemetryLoading(true);
                          setPatchFilter(nextPatch);
                          // If inspecting an older historical patch while on Since Last Update, switch to All Time for that patch
                          if (
                            nextPatch !== 'ALL' &&
                            currentVersion?.latestVersion &&
                            nextPatch !== currentVersion.latestVersion &&
                            timeWindowPreset === 'SINCE_LAST_UPDATE'
                          ) {
                            setTimeWindowPreset('ALL_TIME');
                          }
                        }}
                        variant="secondary"
                        size="sm"
                        width={185}
                      />
                      <Selector
                        label="Time Window"
                        isLabelHidden
                        startIcon={CalendarClock}
                        options={WINDOW_PRESET_OPTIONS}
                        value={timeWindowPreset}
                        onChange={(val) => {
                          setTelemetryLoading(true);
                          setTimeWindowPreset(val as BalanceTimeWindowPreset);
                        }}
                        variant="secondary"
                        size="sm"
                        width={220}
                      />
                      <Selector
                        label="Match Mode"
                        isLabelHidden
                        startIcon={Swords}
                        options={MODE_OPTIONS}
                        value={modeFilter}
                        onChange={(val) => {
                          setTelemetryLoading(true);
                          setModeFilter(val as BalanceModeFilter);
                        }}
                        variant="secondary"
                        size="sm"
                        width={145}
                      />
                    </HStack>

                    <div className="w-full sm:w-[230px]">
                      <TextInput
                        label="Search entity"
                        isLabelHidden
                        size="sm"
                        value={searchQuery}
                        onChange={setSearchQuery}
                        startIcon={Search}
                        placeholder="Filter by name or ID..."
                        hasClear
                        width="100%"
                      />
                    </div>
                  </div>

                  {timeWindowPreset === 'CUSTOM' && (
                    <div className="flex flex-wrap items-center gap-3 border-t border-[var(--color-border-subtle)] pt-2.5">
                      <label className="flex items-center gap-2 text-xs text-[var(--color-text-secondary)]">
                        <span>From (UTC):</span>
                        <input
                          type="date"
                          value={customFromDate}
                          onChange={(e) => {
                            setTelemetryLoading(true);
                            setCustomFromDate(e.target.value);
                          }}
                          className="rounded-md border border-[var(--color-border-subtle)] bg-[var(--color-background-card)] px-2.5 py-1 text-xs text-[var(--color-text-primary)]"
                        />
                      </label>
                      <label className="flex items-center gap-2 text-xs text-[var(--color-text-secondary)]">
                        <span>To (UTC):</span>
                        <input
                          type="date"
                          value={customToDate}
                          onChange={(e) => {
                            setTelemetryLoading(true);
                            setCustomToDate(e.target.value);
                          }}
                          className="rounded-md border border-[var(--color-border-subtle)] bg-[var(--color-background-card)] px-2.5 py-1 text-xs text-[var(--color-text-primary)]"
                        />
                      </label>
                    </div>
                  )}
                </div>

                {filteredMetrics.length === 0 ? (
                  <EmptyState
                    icon={<Icon icon={Scale} size="lg" color="secondary" />}
                    title={
                      telemetryLoading
                        ? 'Loading match statistics...'
                        : telemetryNotice
                          ? 'Awaiting Match Statistics'
                          : thresholdFilter === 'IMBALANCED'
                            ? 'No out-of-balance outliers in this category'
                            : timeWindowPreset === 'SINCE_LAST_UPDATE'
                              ? 'No matches recorded since the latest update yet'
                              : 'No match statistics match current filters'
                    }
                    description={
                      telemetryLoading
                        ? 'Loading aggregated combat statistics from the server.'
                        : telemetryNotice
                          ? 'Live match statistics are currently unavailable from the server.'
                          : timeWindowPreset === 'SINCE_LAST_UPDATE'
                            ? 'New matches completed after the latest version publish or baseline reset will appear here automatically. Switch to Last 7 Days / All Time or inspect Saved Snapshots to view older data.'
                            : 'Try switching Patch Version, Time Window, Match Mode, or clearing your search filter.'
                    }
                  />
                ) : (
                  <div className="pk-scrollable-panel pk-sticky-table rounded-lg border border-[var(--color-border-subtle)]">
                    <div className="min-w-[1040px]">
                      <Table
                        data={filteredMetrics}
                        columns={telemetryColumns}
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
          </div>
        )}

        {/* TAB 2: VERSION SNAPSHOTS & COMPARISON */}
        {activeSection === 'compare' && (
          <div id="balance-section-compare">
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

        {/* TAB 3: GAME VERSION & RELEASE PANEL */}
        {activeSection === 'version' && (
          <div id="balance-section-version">
            <Card padding={5}>
              <form onSubmit={(e) => void handlePublishVersion(e)}>
                <VStack gap={4}>
                  <HStack gap={3} vAlign="center" hAlign="between" wrap="wrap">
                    <VStack gap={1}>
                      <HStack gap={2} vAlign="center">
                        <Icon icon={Rocket} size="sm" />
                        <Heading level={4}>Step 3 · Game Version &amp; Release Panel</Heading>
                        <Badge label="DEPLOY & ROLLOVER" variant="yellow" />
                      </HStack>
                      <Text size="xsm" color="secondary">
                        Publishing a new game build archives the closing version&apos;s balance snapshot and starts a fresh Flow 5 post-update telemetry window.
                      </Text>
                    </VStack>
                  </HStack>

                  {versionNotice && (
                    <Banner
                      status="info"
                      title="Game Version Unavailable"
                      description={versionNotice}
                    />
                  )}

                  {!canManageBalance && (
                    <Banner
                      status="warning"
                      title="Read-Only Access"
                      description="Your role has view-only access to balance statistics. Publishing a new game version requires Publish Game Versions permission."
                    />
                  )}

                  {publishFeedback && (
                    <Banner
                      status={publishFeedback.status}
                      title={publishFeedback.title}
                      description={publishFeedback.detail}
                    />
                  )}

                  {currentVersion && (
                    <div className="rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-surface-subtle)] p-3">
                      <HStack gap={3} vAlign="center" hAlign="between" wrap="wrap">
                        <HStack gap={2} vAlign="center">
                          <Icon icon={CheckCircle2} size="sm" />
                          <Text size="xsm" weight="semibold" hasTabularNumbers>
                            Live: v{currentVersion.latestVersion || '—'} · Min: v
                            {currentVersion.minSupportedVersion || '—'}
                          </Text>
                        </HStack>
                        <Text type="code" size="sm" color="secondary">
                          Flow 5 Baseline: {formatTimestamp(currentVersion.balanceWindowStartUtc || currentVersion.updatedAt)}
                        </Text>
                      </HStack>
                      {currentVersion.downloadUrl && (
                        <div className="mt-1.5">
                          <a
                            href={currentVersion.downloadUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 text-xs underline opacity-80 hover:opacity-100"
                          >
                            <span>{currentVersion.downloadUrl}</span>
                            <ExternalLink className="h-3 w-3" />
                          </a>
                        </div>
                      )}
                    </div>
                  )}

                  <Divider />

                  <Grid columns={{ minWidth: 240 }} gap={3}>
                    <TextInput
                      label="Latest Version"
                      value={latestVersionInput}
                      onChange={setLatestVersionInput}
                      placeholder="e.g. 0.908 or 1.1.0"
                      isDisabled={!canManageBalance || publishingVersion}
                      width="100%"
                    />
                    <TextInput
                      label="Min Supported Version"
                      value={minSupportedInput}
                      onChange={setMinSupportedInput}
                      placeholder="e.g. 0.907 or 1.0.0"
                      isDisabled={!canManageBalance || publishingVersion}
                      width="100%"
                    />
                  </Grid>

                  <TextInput
                    label="Download URL"
                    value={downloadUrlInput}
                    onChange={setDownloadUrlInput}
                    placeholder="https://downloads.pactkeeper.gg/builds/pactkeeper-0.908.zip"
                    isDisabled={!canManageBalance || publishingVersion}
                    width="100%"
                  />

                  <TextArea
                    label="Patch Notes"
                    value={patchNotesInput}
                    onChange={setPatchNotesInput}
                    placeholder="Summarize balance changes, bug fixes, and breaking client updates..."
                    rows={5}
                    isDisabled={!canManageBalance || publishingVersion}
                    width="100%"
                  />

                  <Card variant="muted" padding={3}>
                    <CheckboxInput
                      label={`Auto-archive current version (${currentVersion?.latestVersion ? `v${currentVersion.latestVersion}` : 'active'}) balance snapshot & start new telemetry window`}
                      description="Saves the current version's balance metrics into Version Snapshots before resetting the Flow 5 post-update timestamp to Now."
                      value={autoArchivePrevious}
                      onChange={setAutoArchivePrevious}
                      isDisabled={!canManageBalance || publishingVersion}
                    />
                  </Card>

                    <HStack gap={2} vAlign="center" hAlign="between" wrap="wrap">
                    <Text size="sm" color="secondary">
                      Recorded in Security Audit Log as GAME_VERSION_PUBLISHED (CRITICAL).
                    </Text>
                    <Button
                      type="submit"
                      variant="primary"
                      size="sm"
                      label={publishingVersion ? 'Publishing...' : 'Publish Game Version'}
                      icon={<Icon icon={Rocket} />}
                      isLoading={publishingVersion}
                      isDisabled={!canManageBalance}
                    />
                  </HStack>
                </VStack>
              </form>
            </Card>

            {/* OFFICIAL RELEASE HISTORY TIMELINE */}
            {currentVersion?.releaseHistory && currentVersion.releaseHistory.length > 0 && (
              <Card padding={5} className="mt-4">
                <VStack gap={3}>
                  <HStack gap={2} vAlign="center" hAlign="between" wrap="wrap">
                    <VStack gap={1}>
                      <HStack gap={2} vAlign="center">
                        <Icon icon={CalendarClock} size="sm" />
                        <Heading level={4}>
                          Official Build Release Timeline ({currentVersion.releaseHistory.length} Versions)
                        </Heading>
                      </HStack>
                      <Text size="xsm" color="secondary">
                        Synchronized build timeline used to partition Match Telemetry windows and historical version snapshots.
                      </Text>
                    </VStack>
                  </HStack>

                  <div className="pk-scrollable-panel rounded-lg border border-[var(--color-border-subtle)]">
                    <table className="w-full min-w-[780px] text-left text-sm">
                      <thead className="border-b border-[var(--color-border-subtle)] bg-[var(--color-surface-subtle)] text-xs uppercase text-[var(--color-text-secondary)]">
                        <tr>
                          <th className="px-4 py-2.5">Version</th>
                          <th className="px-4 py-2.5">Release Window</th>
                          <th className="px-4 py-2.5">Build Package</th>
                          <th className="px-4 py-2.5 text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--color-border-subtle)]">
                        {currentVersion.releaseHistory.map((rel) => {
                          const isCurrent = rel.version === currentVersion.latestVersion;
                          return (
                            <tr key={rel.version} className="hover:bg-[var(--color-surface-subtle)]">
                              <td className="px-4 py-2.5 whitespace-nowrap">
                                <HStack gap={2} vAlign="center">
                                  <Badge
                                    label={`v${rel.version}`}
                                    variant={isCurrent ? 'yellow' : 'neutral'}
                                  />
                                  {isCurrent && <Badge label="ACTIVE" variant="success" />}
                                </HStack>
                              </td>
                              <td className="px-4 py-2.5 whitespace-nowrap font-mono text-xs">
                                {formatShortDate(rel.releasedAtUtc)} →{' '}
                                {rel.endedAtUtc ? formatShortDate(rel.endedAtUtc) : 'Active'}
                              </td>
                              <td className="px-4 py-2.5 whitespace-nowrap">
                                <Text size="sm" weight="medium">
                                  {rel.fileName || `Demo ${rel.version}.zip`}
                                </Text>
                                {rel.fileSizeLabel && (
                                  <Text type="code" size="sm" color="secondary">
                                    {' '}
                                    · {rel.fileSizeLabel}
                                  </Text>
                                )}
                              </td>
                              <td className="px-4 py-2.5 whitespace-nowrap text-right">
                                <HStack gap={2} vAlign="center" hAlign="end">
                                  <Button
                                    variant="secondary"
                                    size="sm"
                                    label="Inspect Telemetry"
                                    onClick={() => {
                                      userChangedPatchRef.current = true;
                                      setTelemetryLoading(true);
                                      setPatchFilter(rel.version);
                                      setTimeWindowPreset(
                                        isCurrent ? 'SINCE_LAST_UPDATE' : 'ALL_TIME'
                                      );
                                      setActiveSection('telemetry');
                                    }}
                                  />
                                  {rel.downloadUrl && (
                                    <a
                                      href={rel.downloadUrl}
                                      target="_blank"
                                      rel="noreferrer"
                                      className="inline-flex items-center gap-1 rounded-md border border-[var(--color-border-subtle)] px-2.5 py-1 text-xs font-medium hover:opacity-85"
                                    >
                                      <span>Drive</span>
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
                </VStack>
              </Card>
            )}
          </div>
        )}
      </VStack>

      {/* SAVE VERSION SNAPSHOT DIALOG */}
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
          <VStack gap={4}>
            <DialogHeader
              title="Save Version Balance Snapshot"
              subtitle="Persist current windowed winrate, pickrate, and outlier metrics for historical comparison."
              startContent={<Icon icon={Bookmark} size="md" color="accent" />}
              onOpenChange={(open) => {
                if (!open && !savingSnapshot) {
                  setIsSnapshotModalOpen(false);
                  setSnapshotModalError(null);
                }
              }}
            />

            {snapshotModalError && (
              <Banner
                status="error"
                title="Could not save snapshot"
                description={snapshotModalError}
              />
            )}

            <Card variant="muted" padding={3}>
              <VStack gap={1}>
                <Text size="sm" weight="semibold">
                  Capture Scope: Patch{' '}
                  {patchFilter !== 'ALL' ? `v${patchFilter}` : `v${currentVersion?.latestVersion || '1.0.0'}`} · Mode: {modeFilter}
                </Text>
                <Text type="code" size="sm" color="secondary">
                  {activeWindowLabel} · {telemetry?.totalMatches ?? 0} matches sampled
                </Text>
              </VStack>
            </Card>

            <TextInput
              label="Snapshot Label"
              value={snapshotLabelInput}
              onChange={setSnapshotLabelInput}
              placeholder="e.g. v0.907 Pre-Hotfix Baseline"
              isDisabled={savingSnapshot}
              width="100%"
            />

            <TextArea
              label="Notes (Optional)"
              value={snapshotNotesInput}
              onChange={setSnapshotNotesInput}
              placeholder="Describe balance changes or reason for archiving this checkpoint..."
              rows={3}
              isDisabled={savingSnapshot}
              width="100%"
            />

            <CheckboxInput
              label="Reset Flow 5 balance baseline to Now (for DB-only hotfixes)"
              description="Use this after editing Unit, Weapon, or Trinket stats in Game Content without changing the client version number."
              value={resetBaselineChecked}
              onChange={setResetBaselineChecked}
              isDisabled={savingSnapshot}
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
                label={savingSnapshot ? 'Saving...' : 'Save Snapshot'}
                icon={<Icon icon={Bookmark} />}
                isLoading={savingSnapshot}
              />
            </HStack>
          </VStack>
        </form>
      </Dialog>
    </ConsolePage>
  );
};
