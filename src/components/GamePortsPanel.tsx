import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Clock,
  Lock,
  Network,
  Power,
  RefreshCw,
  Search,
  Terminal,
  Unlock,
} from 'lucide-react';
import { Badge } from '@astryxdesign/core/Badge';
import { Banner } from '@astryxdesign/core/Banner';
import { Button } from '@astryxdesign/core/Button';
import { Card } from '@astryxdesign/core/Card';
import { Divider } from '@astryxdesign/core/Divider';
import { EmptyState } from '@astryxdesign/core/EmptyState';
import { Grid } from '@astryxdesign/core/Grid';
import { Heading } from '@astryxdesign/core/Heading';
import { HStack } from '@astryxdesign/core/HStack';
import { Icon } from '@astryxdesign/core/Icon';
import { SegmentedControl, SegmentedControlItem } from '@astryxdesign/core/SegmentedControl';
import { Selector } from '@astryxdesign/core/Selector';
import { StatusDot } from '@astryxdesign/core/StatusDot';
import { Table, pixel, proportional, type TableColumn } from '@astryxdesign/core/Table';
import { Text } from '@astryxdesign/core/Text';
import { TextInput } from '@astryxdesign/core/TextInput';
import { VStack } from '@astryxdesign/core/VStack';
import { SensitiveActionModal } from './SensitiveActionModal';
import { recordAuditEvent } from '../services/adminSecurityService';
import { formatPortRangeLabel, setGamePortLock } from '../services/systemConfigService';
import { forceStopSingleMatch } from '../services/technicalDiagnosticsService';
import type { GamePortInfo, ServerHealthMatchServer } from '../types';

type PortFilter = 'ALL' | 'FREE' | 'IN_USE' | 'LOCKED' | 'ORPHAN';

const AUTO_REFRESH_OPTIONS = [
  { value: '0', label: 'Auto: Off' },
  { value: '5', label: 'Auto: 5s' },
  { value: '10', label: 'Auto: 10s' },
  { value: '15', label: 'Auto: 15s' },
  { value: '30', label: 'Auto: 30s' },
];

interface MergedPortRow extends GamePortInfo, Record<string, unknown> {
  process?: ServerHealthMatchServer;
}

interface GamePortsPanelProps {
  ports: GamePortInfo[];
  matchServers: ServerHealthMatchServer[];
  loading: boolean;
  error: string | null;
  canManagePorts: boolean;
  canForceStop: boolean;
  canViewLogs: boolean;
  onRefresh: () => void;
  onSilentRefresh?: () => Promise<void> | void;
  onPortMutated?: () => Promise<void> | void;
}

const formatHealthMb = (mb: number | null | undefined): string => {
  if (mb == null || Number.isNaN(mb)) return '—';
  if (mb >= 1024) return `${(mb / 1024).toFixed(2)} GB`;
  return `${mb.toFixed(mb < 100 ? 1 : 0)} MB`;
};

export const GamePortsPanel: React.FC<GamePortsPanelProps> = ({
  ports,
  matchServers,
  loading,
  error,
  canManagePorts,
  canForceStop,
  canViewLogs,
  onRefresh,
  onSilentRefresh,
  onPortMutated,
}) => {
  const [filter, setFilter] = useState<PortFilter>('ALL');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [autoRefreshSec, setAutoRefreshSec] = useState<number>(10);
  const [notice, setNotice] = useState<{ status: 'success' | 'error'; text: string } | null>(null);

  const [pendingPortToggle, setPendingPortToggle] = useState<{
    port: number;
    nextLocked: boolean;
    isInUse: boolean;
    matchId?: string | null;
  } | null>(null);
  const [pendingForceStop, setPendingForceStop] = useState<{
    port: number;
    matchId: string;
    mode?: string | null;
  } | null>(null);
  const [actionLoading, setActionLoading] = useState<boolean>(false);
  const [actionError, setActionError] = useState<string | null>(null);

  useEffect(() => {
    if (autoRefreshSec <= 0) return;
    if (pendingPortToggle || pendingForceStop) return;

    const timer = window.setInterval(() => {
      if (document.hidden) return;
      if (onSilentRefresh) {
        void onSilentRefresh();
      } else {
        onRefresh();
      }
    }, autoRefreshSec * 1000);

    return () => window.clearInterval(timer);
  }, [autoRefreshSec, pendingPortToggle, pendingForceStop, onSilentRefresh, onRefresh]);

  const mergedRows = useMemo<MergedPortRow[]>(() => {
    const procByPort = new Map<number, ServerHealthMatchServer>();
    for (const proc of matchServers) {
      procByPort.set(proc.port, proc);
    }
    return [...ports]
      .sort((a, b) => a.port - b.port)
      .map((entry) => ({
        ...entry,
        process: procByPort.get(entry.port),
      }));
  }, [ports, matchServers]);

  const counts = useMemo(() => {
    let unlockedFree = 0;
    let inUse = 0;
    let locked = 0;
    let orphan = 0;
    for (const p of mergedRows) {
      if (p.locked) locked += 1;
      if (p.status === 'in-use') inUse += 1;
      else if (p.status === 'bound-by-other-process') orphan += 1;
      else if (!p.locked) unlockedFree += 1;
    }
    return {
      total: mergedRows.length,
      unlockedFree,
      inUse,
      locked,
      orphan,
    };
  }, [mergedRows]);

  const filteredRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return mergedRows.filter((row) => {
      if (filter === 'FREE' && (row.status !== 'free' || row.locked)) return false;
      if (filter === 'IN_USE' && row.status !== 'in-use') return false;
      if (filter === 'LOCKED' && !row.locked) return false;
      if (filter === 'ORPHAN' && row.status !== 'bound-by-other-process') return false;
      if (q) {
        return (
          String(row.port).includes(q) ||
          (row.matchId?.toLowerCase().includes(q) ?? false) ||
          (row.mode?.toLowerCase().includes(q) ?? false)
        );
      }
      return true;
    });
  }, [mergedRows, filter, searchQuery]);

  const handleConfirmPortToggle = async (rationale: string) => {
    if (!pendingPortToggle) return;
    setActionLoading(true);
    setActionError(null);
    try {
      const res = await setGamePortLock(
        pendingPortToggle.port,
        pendingPortToggle.nextLocked,
        rationale,
      );
      setPendingPortToggle(null);
      setNotice({
        status: 'success',
        text: `Port ${res.port} is now ${res.locked ? 'LOCKED' : 'UNLOCKED'} (${res.unlockedGamePorts.length} unlocked ports available).`,
      });
      await onPortMutated?.();
    } catch (err: any) {
      setActionError(
        err?.response?.data?.message || 'Failed to update game port lock state.',
      );
    } finally {
      setActionLoading(false);
    }
  };

  const handleConfirmForceStop = async (rationale: string) => {
    if (!pendingForceStop) return;
    setActionLoading(true);
    setActionError(null);
    try {
      const res = await forceStopSingleMatch(pendingForceStop.matchId, rationale);
      await recordAuditEvent({
        action: 'FORCE_STOP_MATCH',
        category: 'SERVER',
        severity: 'CRITICAL',
        targetType: 'MatchSession',
        targetId: pendingForceStop.matchId,
        targetLabel: `Match #${pendingForceStop.matchId.slice(0, 8)} on Port ${pendingForceStop.port}`,
        rationale,
        beforeState: {
          port: pendingForceStop.port,
          matchId: pendingForceStop.matchId,
          mode: pendingForceStop.mode ?? null,
        },
        afterState: { status: res.status || 'terminated' },
      });
      setPendingForceStop(null);
      setNotice({
        status: 'success',
        text: res.message || `Force-stopped match #${pendingForceStop.matchId.slice(0, 8)} on port ${pendingForceStop.port}.`,
      });
      await onPortMutated?.();
    } catch (err: any) {
      setActionError(
        err?.response?.data?.message || 'Failed to force-stop active match session.',
      );
    } finally {
      setActionLoading(false);
    }
  };

  const columns = useMemo<TableColumn<MergedPortRow>[]>(
    () => [
      {
        key: 'port',
        header: 'Game Port',
        width: pixel(125),
        renderCell: (row) => (
          <HStack gap={1.5} vAlign="center">
            <Text type="code" size="sm" weight="bold" hasTabularNumbers className="whitespace-nowrap">
              :{row.port}
            </Text>
          </HStack>
        ),
      },
      {
        key: 'lock',
        header: 'Allocation Gate',
        width: pixel(160),
        renderCell: (row) => (
          <Badge
            label={row.locked ? 'LOCKED' : 'UNLOCKED'}
            variant={row.locked ? 'error' : 'success'}
            icon={<Icon icon={row.locked ? Lock : Unlock} />}
          />
        ),
      },
      {
        key: 'status',
        header: 'Runtime Status & Match',
        width: proportional(2.2, { minWidth: 250 }),
        renderCell: (row) => {
          if (row.status === 'in-use') {
            return (
              <HStack gap={1.5} vAlign="center" wrap="wrap">
                <Badge label="IN USE" variant="info" />
                {row.mode && (
                  <Badge label={row.mode.toUpperCase()} variant="yellow" />
                )}
                {row.matchId && (
                  <Text type="code" size="xsm" weight="semibold">
                    #{row.matchId.slice(0, 8)}
                  </Text>
                )}
              </HStack>
            );
          }
          if (row.status === 'bound-by-other-process') {
            return (
              <VStack gap={0.5}>
                <Badge
                  label="OCCUPIED (EXTERNAL)"
                  variant="warning"
                  icon={<Icon icon={AlertTriangle} />}
                />
                <Text type="supporting" size="xsm" color="secondary">
                  Occupied by another server task — matchmaking skips this port
                </Text>
              </VStack>
            );
          }
          return (
            <HStack gap={1.5} vAlign="center">
              <Badge
                label={row.locked ? 'IDLE (LOCKED)' : 'FREE · READY'}
                variant={row.locked ? 'neutral' : 'success'}
              />
            </HStack>
          );
        },
      },
      {
        key: 'process',
        header: 'Match Server Health',
        width: proportional(1.6, { minWidth: 190 }),
        renderCell: (row) => {
          if (!row.process) {
            return (
              <Text type="code" size="xsm" color="secondary">
                {row.status === 'in-use' ? 'Running' : '—'}
              </Text>
            );
          }
          return (
            <HStack gap={1.5} vAlign="center" wrap="wrap">
              <Badge
                label={row.process.alive ? 'ALIVE' : 'EXITED'}
                variant={row.process.alive ? 'success' : 'neutral'}
              />
              <Text type="code" size="xsm" color="secondary" hasTabularNumbers>
                CPU {row.process.cpuPercent != null ? `${row.process.cpuPercent.toFixed(1)}%` : '—'} • RAM{' '}
                {formatHealthMb(row.process.ramMb)}
              </Text>
            </HStack>
          );
        },
      },
      {
        key: 'actions',
        header: 'Operations',
        width: pixel(240),
        align: 'end',
        renderCell: (row) => (
          <HStack gap={1.5} hAlign="end" vAlign="center" wrap="wrap">
            {row.matchId && canViewLogs && (
              <Button
                href={`/matches?matchId=${encodeURIComponent(row.matchId)}`}
                variant="ghost"
                size="sm"
                icon={<Icon icon={Terminal} />}
                label="Logs"
              />
            )}
            {row.status === 'in-use' && row.matchId && canForceStop && (
              <Button
                variant="destructive"
                size="sm"
                icon={<Icon icon={Power} />}
                label="Stop"
                tooltip={`Force-stop active match #${row.matchId.slice(0, 8)}`}
                onClick={() => {
                  setActionError(null);
                  setPendingForceStop({
                    port: row.port,
                    matchId: row.matchId!,
                    mode: row.mode,
                  });
                }}
              />
            )}
            <Button
              variant={row.locked ? 'secondary' : 'ghost'}
              size="sm"
              isDisabled={!canManagePorts}
              icon={<Icon icon={row.locked ? Unlock : Lock} />}
              label={row.locked ? 'Unlock' : 'Lock'}
              tooltip={
                !canManagePorts
                  ? 'Requires System Configuration permission'
                  : row.locked
                    ? `Unlock port ${row.port} for new matches`
                    : `Lock port ${row.port} to prevent new matches`
              }
              onClick={() => {
                setActionError(null);
                setPendingPortToggle({
                  port: row.port,
                  nextLocked: !row.locked,
                  isInUse: row.status === 'in-use',
                  matchId: row.matchId,
                });
              }}
            />
          </HStack>
        ),
      },
    ],
    [canForceStop, canManagePorts, canViewLogs],
  );

  const rangeLabel = formatPortRangeLabel(ports);

  return (
    <Card padding={4}>
      <VStack gap={3}>
        <HStack justify="between" vAlign="center" wrap="wrap" gap={2}>
          <HStack gap={2} vAlign="center">
            <Icon icon={Network} size="md" color="accent" />
            <VStack gap={0.5}>
              <Heading level={3} className="font-cinzel">
                GAME PORTS &amp; ACTIVE MATCH SERVERS
              </Heading>
              <Text type="supporting" size="xsm" color="secondary">
                {rangeLabel} • Live port availability and active match server status
              </Text>
            </VStack>
          </HStack>

          <HStack gap={2} vAlign="center" wrap="wrap">
            {autoRefreshSec > 0 && (
              <HStack gap={1} vAlign="center">
                <StatusDot
                  variant="success"
                  isPulsing
                  label={`Auto-refreshing every ${autoRefreshSec}s`}
                />
                <Text type="code" size="xsm" color="secondary">
                  Live {autoRefreshSec}s
                </Text>
              </HStack>
            )}
            <Badge
              label={`${counts.unlockedFree} Free / ${counts.total - counts.locked} Unlocked`}
              variant={counts.unlockedFree > 0 ? 'success' : 'warning'}
            />
            {counts.orphan > 0 && (
              <Badge
                label={`${counts.orphan} Occupied`}
                variant="warning"
                icon={<Icon icon={AlertTriangle} />}
              />
            )}
            {!canManagePorts && <Badge label="READ ONLY" variant="neutral" />}
            <Selector
              label="Auto-refresh interval"
              isLabelHidden
              startIcon={Clock}
              options={AUTO_REFRESH_OPTIONS}
              value={String(autoRefreshSec)}
              onChange={(val) => setAutoRefreshSec(Number(val))}
              variant="secondary"
              size="sm"
              width={148}
            />
            <Button
              variant="secondary"
              size="sm"
              isLoading={loading}
              icon={<Icon icon={RefreshCw} />}
              label="Refresh Ports"
              onClick={onRefresh}
            />
          </HStack>
        </HStack>

        {notice && (
          <Banner
            status={notice.status}
            title={notice.status === 'success' ? 'Game Port Updated' : 'Action Failed'}
            description={notice.text}
            isDismissable
            onDismiss={() => setNotice(null)}
          />
        )}

        {error && (
          <Banner status="warning" title="Game Ports Unavailable" description={error} />
        )}

        <Grid columns={{ minWidth: 150, max: 5 }} gap={2}>
          <Card variant="muted" padding={3}>
            <VStack gap={0.5}>
              <Text type="label" size="xsm" color="secondary">
                Configured Ports
              </Text>
              <Text size="lg" weight="bold" type="code" hasTabularNumbers>
                {counts.total}
              </Text>
            </VStack>
          </Card>

          <Card variant="muted" padding={3}>
            <VStack gap={0.5}>
              <Text type="label" size="xsm" color="secondary">
                Unlocked &amp; Free
              </Text>
              <Text
                size="lg"
                weight="bold"
                type="code"
                className="text-emerald-400"
                hasTabularNumbers
              >
                {counts.unlockedFree}
              </Text>
            </VStack>
          </Card>

          <Card variant="muted" padding={3}>
            <VStack gap={0.5}>
              <Text type="label" size="xsm" color="secondary">
                In-Use Matches
              </Text>
              <Text size="lg" weight="bold" type="code" className="text-sky-400" hasTabularNumbers>
                {counts.inUse}
              </Text>
            </VStack>
          </Card>

          <Card variant="muted" padding={3}>
            <VStack gap={0.5}>
              <Text type="label" size="xsm" color="secondary">
                Locked by Admin
              </Text>
              <Text size="lg" weight="bold" type="code" hasTabularNumbers>
                {counts.locked}
              </Text>
            </VStack>
          </Card>

          <Card variant="muted" padding={3}>
            <VStack gap={0.5}>
              <Text type="label" size="xsm" color="secondary">
                Occupied (External)
              </Text>
              <Text
                size="lg"
                weight="bold"
                type="code"
                color={counts.orphan > 0 ? 'accent' : 'secondary'}
                hasTabularNumbers
              >
                {counts.orphan}
              </Text>
            </VStack>
          </Card>
        </Grid>

        <Banner
          status="info"
          title="How Game Port Locks Work"
          description="Locking a port prevents new matches from starting on it. Any match already running continues until finished (use Stop to end it immediately). Ports marked Occupied (External) are skipped automatically."
        />

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex-1 min-w-[200px] max-w-[300px]">
            <TextInput
              label="Filter ports or match ID"
              isLabelHidden
              size="sm"
              value={searchQuery}
              onChange={setSearchQuery}
              startIcon={Search}
              placeholder="Search port, match ID, mode..."
              hasClear
              width="100%"
            />
          </div>

          <SegmentedControl
            label="Filter game ports"
            value={filter}
            onChange={(val) => setFilter(val as PortFilter)}
            size="sm"
          >
            <SegmentedControlItem value="ALL" label={`All (${counts.total})`} />
            <SegmentedControlItem value="FREE" label={`Free (${counts.unlockedFree})`} />
            <SegmentedControlItem value="IN_USE" label={`In Use (${counts.inUse})`} />
            <SegmentedControlItem value="LOCKED" label={`Locked (${counts.locked})`} />
            <SegmentedControlItem value="ORPHAN" label={`Occupied (${counts.orphan})`} />
          </SegmentedControl>
        </div>

        <Divider />

        {mergedRows.length === 0 ? (
          <EmptyState
            isCompact
            icon={<Icon icon={Network} size="lg" color="secondary" />}
            title={loading ? 'Loading game ports...' : 'No game ports available'}
            description={
              loading
                ? 'Fetching live game port status from server...'
                : 'No game ports are currently configured on the server.'
            }
          />
        ) : filteredRows.length === 0 ? (
          <EmptyState
            isCompact
            icon={<Icon icon={Search} size="lg" color="secondary" />}
            title="No ports match your current filter"
            description="Adjust the status filter or clear the search query."
            actions={
              <Button
                variant="secondary"
                size="sm"
                label="Reset Filter"
                onClick={() => {
                  setFilter('ALL');
                  setSearchQuery('');
                }}
              />
            }
          />
        ) : (
          <div className="rounded-lg border border-[var(--color-border)] pk-scrollable-panel max-h-[460px]">
            <div className="min-w-[960px]">
              <Table
                data={filteredRows}
                columns={columns}
                idKey="port"
                density="compact"
                dividers="rows"
                hasHover
              />
            </div>
          </div>
        )}
      </VStack>

      <SensitiveActionModal
        isOpen={Boolean(pendingPortToggle)}
        title={
          pendingPortToggle?.nextLocked
            ? `Lock Game Port :${pendingPortToggle.port}`
            : `Unlock Game Port :${pendingPortToggle?.port ?? ''}`
        }
        description={
          pendingPortToggle?.nextLocked
            ? pendingPortToggle.isInUse
              ? `Port :${pendingPortToggle.port} currently hosts match #${pendingPortToggle.matchId?.slice(0, 8) ?? ''}. Locking it will NOT kill the active match — it only prevents new matches from being allocated here.`
              : `Prevents Matchmaking from allocating new matches to port :${pendingPortToggle.port}. Recorded in Security Audit Log.`
            : `Re-enables port :${pendingPortToggle?.port ?? ''} for new matches (as long as the port is open and not occupied by another task).`
        }
        severity={pendingPortToggle?.nextLocked ? 'HIGH' : 'HIGH'}
        actionLabel={pendingPortToggle?.nextLocked ? 'Lock Port' : 'Unlock Port'}
        targetSummary={
          pendingPortToggle
            ? `Port :${pendingPortToggle.port} → ${pendingPortToggle.nextLocked ? 'LOCKED' : 'UNLOCKED'}`
            : undefined
        }
        loading={actionLoading}
        error={actionError}
        onCancel={() => {
          setPendingPortToggle(null);
          setActionError(null);
        }}
        onConfirm={handleConfirmPortToggle}
      />

      <SensitiveActionModal
        isOpen={Boolean(pendingForceStop)}
        title={`Force Stop Match on Port :${pendingForceStop?.port ?? ''}`}
        description={`Immediately terminates match #${pendingForceStop?.matchId.slice(0, 8) ?? ''} (${pendingForceStop?.mode || 'Match'}) and releases port :${pendingForceStop?.port ?? ''}. Connected players will be disconnected.`}
        severity="CRITICAL"
        requireKeyword="STOP"
        actionLabel="Force Stop Match"
        targetSummary={
          pendingForceStop
            ? `Port :${pendingForceStop.port} • Match #${pendingForceStop.matchId.slice(0, 8)}`
            : undefined
        }
        loading={actionLoading}
        error={actionError}
        onCancel={() => {
          setPendingForceStop(null);
          setActionError(null);
        }}
        onConfirm={handleConfirmForceStop}
      />
    </Card>
  );
};
