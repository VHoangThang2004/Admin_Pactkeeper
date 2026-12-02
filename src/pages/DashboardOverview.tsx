import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertOctagon,
  BookOpen,
  Clock,
  Coins,
  Copy,
  Crown,
  Flame,
  Gem,
  Network,
  Radio,
  RotateCcw,
  Search,
  Server,
  ShieldAlert,
  Swords,
  Terminal,
  TrendingUp,
  Users,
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
import { IconButton } from '@astryxdesign/core/IconButton';
import { Link } from '@astryxdesign/core/Link';
import { SegmentedControl, SegmentedControlItem } from '@astryxdesign/core/SegmentedControl';
import { StatusDot } from '@astryxdesign/core/StatusDot';
import { Tab, TabList } from '@astryxdesign/core/TabList';
import { Table, pixel, proportional, type TableColumn } from '@astryxdesign/core/Table';
import { Text } from '@astryxdesign/core/Text';
import { TextInput } from '@astryxdesign/core/TextInput';
import { VStack } from '@astryxdesign/core/VStack';
import { adminClient } from '../api/adminClient';
import { ConsolePage } from '../components/ConsolePage';
import { ScrollReveal } from '../components/ui/ScrollReveal';
import {
  fetchUnifiedPlayerData,
  subscribeToUnifiedPresence,
  type HubConnectionState,
  type TrackedPlayerPresence,
} from '../services/playerPresenceService';
import { fetchGamePorts, formatPortRangeLabel } from '../services/systemConfigService';
import type {
  AdminPermissionKey,
  CounselRole,
  GamePortInfo,
  ServerHealthResponse,
  ServerState,
} from '../types';
import { hasPermission } from '../utils/permissions';
import {
  getPresenceBadgeVariant,
  getPresenceDisplayLabel,
  getPresenceStatusDotVariant,
} from '../utils/presenceAstryx';
import {
  formatTelemetryTimestamp,
  isAiOrVirtualPlayerId,
  isAiOrVirtualUsername,
} from '../utils/presence';

interface DashboardOverviewProps {
  role?: CounselRole;
  permissions?: AdminPermissionKey[];
}

type PresenceFilter = 'ALL' | 'ONLINE' | 'BATTLE' | 'OFFLINE';

type PresenceTableRow = TrackedPlayerPresence & Record<string, unknown>;

const DASHBOARD_TAB_ORDER = ['overview', 'roster'] as const;
type DashboardTab = (typeof DASHBOARD_TAB_ORDER)[number];

const formatCompactMb = (mb: number | null | undefined): string => {
  if (mb == null || Number.isNaN(mb)) return 'N/A';
  if (mb >= 1024) return `${(mb / 1024).toFixed(1)} GB`;
  return `${mb.toFixed(0)} MB`;
};

export const DashboardOverview: React.FC<DashboardOverviewProps> = ({
  role = 'Admin',
  permissions,
}) => {
  const isTechSupport = role === 'Technical Support' || role === 'Support';
  const canViewServerHealth = hasPermission(role, 'dashboard.view', permissions);
  const canManageSystemConfig = hasPermission(role, 'system.config', permissions);
  const canOverride = hasPermission(role, 'server.killswitch', permissions);
  const canOpenInfra = canViewServerHealth || canManageSystemConfig || canOverride;
  const canViewPayments = hasPermission(role, 'payments.view', permissions);
  const canManageGacha = hasPermission(role, 'gacha.manage', permissions);
  const canManageContent = hasPermission(role, 'content.manage', permissions);
  const canViewPlayers = hasPermission(role, 'players.view', permissions);
  const canViewMatches = hasPermission(role, 'matches.view', permissions);
  const canViewLogs = hasPermission(role, 'matches.logs', permissions);
  const canViewSupport = hasPermission(role, 'support.chat', permissions);

  // Live backend source of truth (no stale localStorage/sessionStorage override cache)
  const [serverState, setServerState] = useState<ServerState>({
    loginBlocked: false,
    matchmakingBlocked: false,
  });

  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState<{ text: string; type: 'success' | 'error' } | null>(null);

  const [totalRevenue, setTotalRevenue] = useState<number>(0);
  const [paidOrdersCount, setPaidOrdersCount] = useState<number>(0);
  const [totalOrdersCount, setTotalOrdersCount] = useState<number>(0);
  const [packsCount, setPacksCount] = useState<number>(0);

  const [onlinePlayersCount, setOnlinePlayersCount] = useState<number>(0);
  const [inMatchPlayersCount, setInMatchPlayersCount] = useState<number>(0);
  const [activeMatchesCount, setActiveMatchesCount] = useState<number>(0);
  const [totalMatchesCount, setTotalMatchesCount] = useState<number>(0);
  const [trackedPlayers, setTrackedPlayers] = useState<TrackedPlayerPresence[]>([]);
  const [hubState, setHubState] = useState<HubConnectionState>('disconnected');
  const [presenceFilter, setPresenceFilter] = useState<PresenceFilter>('ALL');
  const [searchQuery, setSearchQuery] = useState<string>('');

  const [activeUnitsCount, setActiveUnitsCount] = useState<number>(0);
  const [bannersCount, setBannersCount] = useState<number>(0);
  const [chaptersCount, setChaptersCount] = useState<number>(0);
  const [gatewayLive, setGatewayLive] = useState<boolean>(true);
  const [serverHealth, setServerHealth] = useState<ServerHealthResponse | null>(null);
  const [gamePorts, setGamePorts] = useState<GamePortInfo[]>([]);

  const [activeView, setActiveView] = useState<DashboardTab>('overview');
  const [tabDirection, setTabDirection] = useState<'right' | 'left'>('right');
  const [rosterCollapsed, setRosterCollapsed] = useState<boolean>(false);

  const handleTabChange = (nextVal: string) => {
    const next = nextVal as DashboardTab;
    const prevIdx = DASHBOARD_TAB_ORDER.indexOf(activeView);
    const nextIdx = DASHBOARD_TAB_ORDER.indexOf(next);
    setTabDirection(nextIdx >= prevIdx ? 'right' : 'left');
    setActiveView(next);
  };

  const loadTelemetrySnapshot = useCallback(async () => {
    const canViewPorts = canViewServerHealth || canManageSystemConfig;
    const [uRes, bRes, pRes, hRes, cRes, stateRes, healthRes, portsRes, unifiedData] =
      await Promise.allSettled([
        adminClient.get('/UnitDefinition'),
        canManageGacha ? adminClient.get('/gachabanner') : Promise.resolve(null),
        canViewPayments ? adminClient.get('/topuppack/all') : Promise.resolve(null),
        canViewPayments ? adminClient.get('/payment/history') : Promise.resolve(null),
        adminClient.get('/ChapterConfig'),
        adminClient.get('/admin/system-state'),
        canViewServerHealth ? adminClient.get('/admin/server-health') : Promise.resolve(null),
        canViewPorts ? fetchGamePorts() : Promise.resolve(null),
        fetchUnifiedPlayerData(),
      ]);

    const orders =
      hRes.status === 'fulfilled' && hRes.value && Array.isArray(hRes.value.data)
        ? hRes.value.data
        : [];
    const paidOrders = orders.filter((o: any) => o.status === 'PAID');

    const healthPayload =
      healthRes.status === 'fulfilled' && healthRes.value?.data
        ? (healthRes.value.data as ServerHealthResponse)
        : null;

    const portsPayload =
      portsRes.status === 'fulfilled' && Array.isArray(portsRes.value)
        ? (portsRes.value as GamePortInfo[])
        : [];

    return {
      activeUnitsCount:
        uRes.status === 'fulfilled' && Array.isArray(uRes.value.data) ? uRes.value.data.length : 0,
      bannersCount:
        bRes.status === 'fulfilled' && bRes.value && Array.isArray(bRes.value.data)
          ? bRes.value.data.length
          : 0,
      packsCount:
        pRes.status === 'fulfilled' && pRes.value && Array.isArray(pRes.value.data)
          ? pRes.value.data.length
          : 0,
      chaptersCount:
        cRes.status === 'fulfilled' && Array.isArray(cRes.value.data) ? cRes.value.data.length : 0,
      totalOrdersCount: orders.length,
      paidOrdersCount: paidOrders.length,
      totalRevenue: paidOrders.reduce((sum: number, o: any) => sum + (o.amount || 0), 0),
      unified: unifiedData.status === 'fulfilled' ? unifiedData.value : null,
      systemState: stateRes.status === 'fulfilled' ? stateRes.value.data : null,
      serverHealth: healthPayload,
      gamePorts: portsPayload,
      gatewayLive:
        stateRes.status === 'fulfilled' ||
        unifiedData.status === 'fulfilled' ||
        Boolean(healthPayload),
    };
  }, [canManageGacha, canManageSystemConfig, canViewPayments, canViewServerHealth]);

  const applyTelemetrySnapshot = (snapshot: Awaited<ReturnType<typeof loadTelemetrySnapshot>>) => {
    setActiveUnitsCount(snapshot.activeUnitsCount);
    setBannersCount(snapshot.bannersCount);
    setPacksCount(snapshot.packsCount);
    setChaptersCount(snapshot.chaptersCount);
    setTotalOrdersCount(snapshot.totalOrdersCount);
    setPaidOrdersCount(snapshot.paidOrdersCount);
    setTotalRevenue(snapshot.totalRevenue);
    setGatewayLive(snapshot.gatewayLive);
    setServerHealth(snapshot.serverHealth);
    setGamePorts(snapshot.gamePorts);

    if (snapshot.unified) {
      setTrackedPlayers(snapshot.unified.trackedPlayers);
      setOnlinePlayersCount(snapshot.unified.counts.online);
      setInMatchPlayersCount(snapshot.unified.counts.inBattle);
      setActiveMatchesCount(snapshot.unified.activeMatchesCount);
      setTotalMatchesCount(snapshot.unified.totalMatchesCount);
      setHubState(snapshot.unified.hubState);
    }

    if (snapshot.systemState) {
      setServerState({
        loginBlocked: Boolean(snapshot.systemState.loginBlocked),
        matchmakingBlocked: Boolean(snapshot.systemState.matchmakingBlocked),
      });
    }
  };

  const resetTelemetryMetrics = () => {
    setActiveUnitsCount(0);
    setBannersCount(0);
    setPacksCount(0);
    setChaptersCount(0);
    setTotalRevenue(0);
    setPaidOrdersCount(0);
    setTotalOrdersCount(0);
    setOnlinePlayersCount(0);
    setInMatchPlayersCount(0);
    setActiveMatchesCount(0);
    setTotalMatchesCount(0);
    setTrackedPlayers([]);
    setServerHealth(null);
    setGamePorts([]);
    setGatewayLive(false);
  };

  const fetchRealTelemetry = async () => {
    setLoading(true);
    try {
      const snapshot = await loadTelemetrySnapshot();
      applyTelemetrySnapshot(snapshot);
    } catch {
      resetTelemetryMetrics();
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    let active = true;
    loadTelemetrySnapshot()
      .then((snapshot) => {
        if (active) applyTelemetrySnapshot(snapshot);
      })
      .catch(() => {
        if (active) resetTelemetryMetrics();
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    const unsubscribe = subscribeToUnifiedPresence((data) => {
      if (!active) return;
      setTrackedPlayers(data.trackedPlayers);
      setOnlinePlayersCount(data.counts.online);
      setInMatchPlayersCount(data.counts.inBattle);
      setActiveMatchesCount(data.activeMatchesCount);
      setTotalMatchesCount(data.totalMatchesCount);
      setHubState(data.hubState);
    });

    return () => {
      active = false;
      unsubscribe();
    };
  }, [loadTelemetrySnapshot]);

  const validTrackedPlayers = useMemo(() => {
    return trackedPlayers.filter(
      (p) => !isAiOrVirtualPlayerId(p.playerId) && !isAiOrVirtualUsername(p.username),
    );
  }, [trackedPlayers]);

  const presenceCounts = useMemo(() => {
    let online = 0;
    let battle = 0;
    let offline = 0;
    for (const p of validTrackedPlayers) {
      if (p.presence.state === 'Online') online += 1;
      else if (p.presence.state === 'InBattle') battle += 1;
      else offline += 1;
    }
    return { online, battle, offline };
  }, [validTrackedPlayers]);

  const filteredPlayers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return validTrackedPlayers.filter((p) => {
      if (presenceFilter === 'ONLINE' && p.presence.state !== 'Online') return false;
      if (presenceFilter === 'BATTLE' && p.presence.state !== 'InBattle') return false;
      if (presenceFilter === 'OFFLINE' && p.presence.state !== 'Offline') return false;
      if (q) {
        return p.username.toLowerCase().includes(q) || p.playerId.toLowerCase().includes(q);
      }
      return true;
    });
  }, [validTrackedPlayers, presenceFilter, searchQuery]);

  const portSummary = useMemo(() => {
    let unlocked = 0;
    let free = 0;
    let inUse = 0;
    let orphan = 0;
    for (const p of gamePorts) {
      if (!p.locked) unlocked += 1;
      if (p.status === 'in-use') inUse += 1;
      else if (p.status === 'bound-by-other-process') orphan += 1;
      else if (!p.locked) free += 1;
    }
    return { total: gamePorts.length, unlocked, free, inUse, orphan };
  }, [gamePorts]);

  const presenceColumns: TableColumn<PresenceTableRow>[] = [
    {
      key: 'hero',
      header: 'Hero & Account',
      width: proportional(2, { minWidth: 230 }),
      renderCell: (player) => (
        <VStack gap={0.5}>
          <HStack gap={2} vAlign="center">
            <Text weight="semibold" size="sm">
              {player.username}
            </Text>
            <StatusDot
              variant={getPresenceStatusDotVariant(player.presence.state)}
              isPulsing={player.presence.state !== 'Offline'}
              label={player.presence.label}
            />
          </HStack>
          <HStack gap={1} vAlign="center">
            <Text type="code" size="xsm" color="secondary" hasTabularNumbers>
              Ref: #{player.playerId.slice(-6).toUpperCase()}
            </Text>
            <IconButton
              label={`Copy full Player ID for ${player.username}`}
              tooltip={`Copy ID: ${player.playerId}`}
              variant="ghost"
              size="sm"
              icon={<Icon icon={Copy} />}
              onClick={() => {
                navigator.clipboard.writeText(player.playerId);
                setMessage({
                  text: `Copied Player ID for ${player.username} to clipboard.`,
                  type: 'success',
                });
              }}
            />
          </HStack>
        </VStack>
      ),
    },
    {
      key: 'status',
      header: 'Presence Status',
      width: pixel(175),
      renderCell: (player) => (
        <HStack gap={2} vAlign="center" wrap="wrap">
          <Badge
            label={getPresenceDisplayLabel(player.presence.state)}
            variant={getPresenceBadgeVariant(player.presence.state)}
            icon={player.presence.state === 'InBattle' ? <Icon icon={Swords} /> : undefined}
          />
          {player.presence.state === 'InBattle' && (canViewLogs || canViewMatches) && (
            <Button
              href="/matches"
              variant="ghost"
              size="sm"
              icon={<Icon icon={Terminal} />}
              label="LOGS"
              tooltip="Inspect Dedicated Server Log for this Battle"
            />
          )}
        </HStack>
      ),
    },
    {
      key: 'location',
      header: 'Active Realm Location',
      width: proportional(2, { minWidth: 220 }),
      renderCell: (player) => (
        <Text type="code" size="xsm" color="secondary">
          {player.presence.activityDescription}
        </Text>
      ),
    },
    {
      key: 'telemetry',
      header: 'Last Telemetry',
      width: pixel(155),
      align: 'end',
      renderCell: (player) => {
        const formatted = formatTelemetryTimestamp(player.lastSeen);
        return (
          <div
            className="inline-flex flex-col items-center gap-0.5 whitespace-nowrap"
            title={player.presence.relativeTime || player.lastSeen || undefined}
          >
            <Text type="code" size="sm" weight="semibold" hasTabularNumbers>
              {formatted.isValid ? formatted.time : player.presence.relativeTime || '—'}
            </Text>
            <Text type="code" size="xsm" color="secondary" hasTabularNumbers>
              {formatted.isValid ? formatted.date : '—'}
            </Text>
          </div>
        );
      },
    },
  ];

  const settlementConversionPct =
    totalOrdersCount > 0 ? ((paidOrdersCount / totalOrdersCount) * 100).toFixed(1) : '0.0';

  const dbHealth = serverHealth?.database ?? null;
  const apiHealth = serverHealth?.api ?? null;

  const heroRosterCard = (
    <Card padding={4}>
      <VStack gap={3}>
        <HStack justify="between" vAlign="center" wrap="wrap" gap={3}>
          <HStack gap={2} vAlign="center">
            <Icon icon={Radio} size="md" color="success" />
            <VStack gap={0.5}>
              <Heading level={3}>Real-Time Hero Presence Roster</Heading>
              <Text type="supporting" size="sm" color="secondary">
                Live player status synced from the game lobby
              </Text>
            </VStack>
          </HStack>

          <HStack gap={2} vAlign="center" wrap="wrap">
            {!rosterCollapsed && (
              <>
                <TextInput
                  label="Search Hero or Reference"
                  isLabelHidden
                  value={searchQuery}
                  onChange={setSearchQuery}
                  startIcon={Search}
                  placeholder="Search Hero or Ref..."
                  hasClear
                  size="sm"
                  width={200}
                />
                <SegmentedControl
                  label="Filter hero presence"
                  value={presenceFilter}
                  onChange={(val) => setPresenceFilter(val as PresenceFilter)}
                  size="sm"
                >
                  <SegmentedControlItem value="ALL" label={`All (${validTrackedPlayers.length})`} />
                  <SegmentedControlItem value="ONLINE" label={`Online (${presenceCounts.online})`} />
                  <SegmentedControlItem
                    value="BATTLE"
                    label={`In Battle (${presenceCounts.battle})`}
                  />
                  <SegmentedControlItem
                    value="OFFLINE"
                    label={`Offline (${presenceCounts.offline})`}
                  />
                </SegmentedControl>
              </>
            )}
            <Button
              variant="secondary"
              size="sm"
              label={rosterCollapsed ? 'Expand' : 'Collapse'}
              onClick={() => setRosterCollapsed((prev) => !prev)}
            />
          </HStack>
        </HStack>

        {!rosterCollapsed && (
          <>
            {validTrackedPlayers.length === 0 ? (
              <EmptyState
                icon={<Icon icon={Users} size="lg" color="accent" />}
                title="No active player sessions currently detected"
                description="Gateway telemetry is listening for hero logins in real-time."
              />
            ) : filteredPlayers.length === 0 ? (
              <EmptyState
                icon={<Icon icon={Search} size="lg" color="secondary" />}
                title="No heroes match the active filter"
                description="Adjust the search query or switch presence state filter."
                actions={
                  <Button
                    label="Reset Filter"
                    variant="secondary"
                    size="sm"
                    onClick={() => {
                      setPresenceFilter('ALL');
                      setSearchQuery('');
                    }}
                  />
                }
              />
            ) : (
              <div
                className={`rounded-lg border border-[var(--color-border)] ${
                  activeView === 'roster'
                    ? 'pk-table-scroll'
                    : 'pk-scrollable-panel pk-sticky-table max-h-[480px]'
                }`}
              >
                <Table
                  data={filteredPlayers as PresenceTableRow[]}
                  columns={presenceColumns}
                  idKey="playerId"
                  density="balanced"
                  dividers="rows"
                  hasHover
                />
              </div>
            )}

            <Divider />

            <HStack justify="between" vAlign="center" wrap="wrap" gap={2}>
              <Text type="code" size="sm" color="secondary" hasTabularNumbers>
                Showing {filteredPlayers.length} of {validTrackedPlayers.length} Heroes across Realm
              </Text>
              {canViewPlayers && (
                <Link href="/players">
                  <HStack gap={1} vAlign="center">
                    <Text weight="semibold" size="sm" color="accent">
                      Manage in Accounts
                    </Text>
                    <Text size="sm" color="accent">
                      →
                    </Text>
                  </HStack>
                </Link>
              )}
            </HStack>
          </>
        )}
      </VStack>
    </Card>
  );

  const infrastructureSummaryCard = canOpenInfra ? (
    <Card padding={4}>
      <VStack gap={3}>
        <HStack justify="between" vAlign="center" wrap="wrap" gap={2}>
          <HStack gap={2} vAlign="center">
            <Icon icon={Server} size="md" color="info" />
            <VStack gap={0.5}>
              <Heading level={3} className="font-cinzel">
                INFRASTRUCTURE &amp; OPS PULSE
              </Heading>
              <Text type="supporting" size="xsm" color="secondary">
                Server health, Game Ports &amp; emergency gates
              </Text>
            </VStack>
          </HStack>
          <Badge
            label={gatewayLive ? 'LIVE' : 'OFFLINE'}
            variant={gatewayLive ? 'success' : 'error'}
          />
        </HStack>

        <VStack gap={2}>
          <HStack
            justify="between"
            vAlign="center"
            className="rounded-md border border-[var(--color-border-subtle)] px-3 py-2"
          >
            <Text size="xsm" color="secondary">
              Database
            </Text>
            {dbHealth ? (
              <Badge
                label={
                  dbHealth.connected
                    ? `OK · ${dbHealth.pingMs != null ? `${dbHealth.pingMs} ms` : 'Live'}`
                    : 'Offline'
                }
                variant={dbHealth.connected ? 'success' : 'error'}
              />
            ) : (
              <Text type="code" size="xsm" color="secondary">
                —
              </Text>
            )}
          </HStack>

          <HStack
            justify="between"
            vAlign="center"
            className="rounded-md border border-[var(--color-border-subtle)] px-3 py-2"
          >
            <Text size="xsm" color="secondary">
              Server Compute
            </Text>
            <Text type="code" size="xsm" weight="semibold" hasTabularNumbers>
              {serverHealth
                ? `${serverHealth.host.cpuPercent != null ? `${serverHealth.host.cpuPercent.toFixed(0)}% CPU` : `${serverHealth.backend.cpuPercent.toFixed(1)}% CPU`} • ${
                    serverHealth.host.ramUsedMb != null
                      ? formatCompactMb(serverHealth.host.ramUsedMb)
                      : formatCompactMb(serverHealth.backend.ramMb)
                  }`
                : 'Sampling...'}
            </Text>
          </HStack>

          <HStack
            justify="between"
            vAlign="center"
            className="rounded-md border border-[var(--color-border-subtle)] px-3 py-2"
          >
            <Text size="xsm" color="secondary">
              Game Ports Pool
            </Text>
            {portSummary.total > 0 ? (
              <HStack gap={1} vAlign="center">
                <Badge
                  label={`${portSummary.free} Free / ${portSummary.unlocked} Open`}
                  variant={portSummary.free > 0 ? 'success' : 'warning'}
                />
                {portSummary.orphan > 0 && (
                  <Badge label={`${portSummary.orphan} Occupied`} variant="warning" />
                )}
              </HStack>
            ) : (
              <Text type="code" size="xsm" color="secondary">
                —
              </Text>
            )}
          </HStack>

          {apiHealth && (
            <HStack
              justify="between"
              vAlign="center"
              className="rounded-md border border-[var(--color-border-subtle)] px-3 py-2"
            >
              <Text size="xsm" color="secondary">
                Service Health (5m)
              </Text>
              <Badge
                label={
                  apiHealth.errorsLast5Min > 0
                    ? `${apiHealth.errorsLast5Min} Errors`
                    : `${apiHealth.avgLatencyMs.toFixed(0)} ms avg`
                }
                variant={apiHealth.errorsLast5Min > 0 ? 'warning' : 'success'}
              />
            </HStack>
          )}
        </VStack>

        <Divider />

        <VStack gap={1.5}>
          <Button
            href="/infrastructure"
            variant="primary"
            size="sm"
            width="100%"
            icon={<Icon icon={Network} />}
            label="Manage Health & Game Ports"
          />
          <HStack gap={2}>
            <Button
              href="/infrastructure?tab=controls"
              variant="secondary"
              size="sm"
              width="100%"
              icon={<Icon icon={ShieldAlert} />}
              label="Controls"
            />
            {canViewServerHealth && (
              <Button
                href="/infrastructure?tab=diagnostics"
                variant="secondary"
                size="sm"
                width="100%"
                icon={<Icon icon={AlertOctagon} />}
                label="Diagnostics"
              />
            )}
          </HStack>
        </VStack>
      </VStack>
    </Card>
  ) : null;

  const archivesSummaryPanel = (
    <Card padding={4}>
      <VStack gap={3}>
        <HStack justify="between" vAlign="center">
          <Heading level={3} className="font-cinzel">
            REALM ARCHIVES &amp; HUB
          </Heading>
          <Badge label="Live Services" variant="info" />
        </HStack>

        <Grid columns={{ minWidth: 135, max: 2 }} gap={2}>
          <Card variant="muted" padding={3}>
            <VStack gap={0.5}>
              <HStack justify="between" vAlign="center">
                <Text type="label" size="xsm" color="secondary">
                  Heroes
                </Text>
                <Icon icon={Swords} size="sm" color="info" />
              </HStack>
              <Text size="xl" weight="bold" type="code" hasTabularNumbers>
                {activeUnitsCount}
              </Text>
              {canManageContent ? (
                <Link href="/content">
                  <Text size="xsm" color="accent">
                    Open Codex →
                  </Text>
                </Link>
              ) : (
                <Text type="code" size="xsm" color="secondary">
                  Unit Codex
                </Text>
              )}
            </VStack>
          </Card>

          <Card variant="muted" padding={3}>
            <VStack gap={0.5}>
              <HStack justify="between" vAlign="center">
                <Text type="label" size="xsm" color="secondary">
                  Gacha Pools
                </Text>
                <Icon icon={Gem} size="sm" color="accent" />
              </HStack>
              <Text size="xl" weight="bold" type="code" hasTabularNumbers>
                {canManageGacha ? bannersCount : '—'}
              </Text>
              {canManageGacha ? (
                <Link href="/gacha">
                  <Text size="xsm" color="accent">
                    View Banners →
                  </Text>
                </Link>
              ) : (
                <Text type="code" size="xsm" color="secondary">
                  Restricted
                </Text>
              )}
            </VStack>
          </Card>

          <Card variant="muted" padding={3}>
            <VStack gap={0.5}>
              <HStack justify="between" vAlign="center">
                <Text type="label" size="xsm" color="secondary">
                  Chapters
                </Text>
                <Icon icon={BookOpen} size="sm" color="success" />
              </HStack>
              <Text size="xl" weight="bold" type="code" hasTabularNumbers>
                {chaptersCount}
              </Text>
              <Text type="code" size="xsm" color="secondary">
                PvE Story
              </Text>
            </VStack>
          </Card>

          <Card variant="muted" padding={3}>
            <VStack gap={0.5}>
              <HStack justify="between" vAlign="center">
                <Text type="label" size="xsm" color="secondary">
                  Lobby Hub
                </Text>
                <Icon icon={Server} size="sm" color="info" />
              </HStack>
              <HStack gap={1} vAlign="center">
                <StatusDot
                  variant={hubState === 'connected' ? 'success' : 'warning'}
                  isPulsing={hubState === 'connected'}
                  label={hubState === 'connected' ? 'Hub Connected' : 'Polling Fallback'}
                />
                <Text size="sm" weight="bold" type="code">
                  {hubState === 'connected' ? 'LIVE' : 'POLL'}
                </Text>
              </HStack>
              {canViewSupport ? (
                <Link href="/support">
                  <Text type="code" size="xsm" color="accent">
                    Support Desk →
                  </Text>
                </Link>
              ) : (
                <Text type="code" size="xsm" color="secondary">
                  Lobby Service
                </Text>
              )}
            </VStack>
          </Card>
        </Grid>
      </VStack>
    </Card>
  );

  return (
    <ConsolePage
      badge="TACTICAL COMMAND HQ"
      badgeVariant="yellow"
      icon={<Icon icon={Crown} size="md" color="accent" />}
      title={isTechSupport ? 'REALM OPERATIONS OVERVIEW' : 'TREASURY & REALM COMMAND'}
      subtitle={
        isTechSupport
          ? 'Live player concurrency, match activity, and quick pulse into Infrastructure & Ops.'
          : 'Executive telemetry across player concurrency, PayOS settlements, live roster, and game archives.'
      }
      meta={
        <HStack gap={2} vAlign="center" wrap="wrap">
          <HStack gap={1} vAlign="center">
            <StatusDot
              variant={gatewayLive ? 'success' : 'error'}
              isPulsing={gatewayLive}
              label={gatewayLive ? 'Gateway Reachable' : 'Gateway Unreachable'}
            />
            <Text type="code" size="xsm" color="secondary">
              {gatewayLive ? 'Gateway Live' : 'Gateway Offline'}
            </Text>
          </HStack>
          {serverState.loginBlocked && <Badge label="LOGIN BLOCKED" variant="error" />}
          {serverState.matchmakingBlocked && <Badge label="QUEUE PAUSED" variant="warning" />}
        </HStack>
      }
      actions={
        <HStack gap={2} vAlign="center">
          {canOpenInfra && (
            <Button
              href="/infrastructure"
              variant="secondary"
              size="md"
              icon={<Icon icon={Server} />}
              label="Infrastructure & Ops"
            />
          )}
          <Button
            variant="primary"
            size="md"
            isLoading={loading}
            icon={<Icon icon={RotateCcw} />}
            label="Sync Data"
            onClick={fetchRealTelemetry}
          />
        </HStack>
      }
      toolbar={
        <TabList value={activeView} onChange={handleTabChange} role="tablist">
          <Tab value="overview" label="Command Overview" icon={<Icon icon={Activity} />} />
          <Tab
            value="roster"
            label="Live Hero Roster"
            icon={<Icon icon={Users} />}
            endContent={<Badge label={validTrackedPlayers.length} variant="neutral" />}
          />
        </TabList>
      }
      banner={
        message ? (
          <Banner
            status={message.type === 'success' ? 'success' : 'error'}
            title={message.type === 'success' ? 'Action Complete' : 'Operation Failed'}
            description={message.text}
            isDismissable
            onDismiss={() => setMessage(null)}
          />
        ) : undefined
      }
    >
      <VStack gap={4}>
        {activeView === 'overview' && (
          <div
            key="dash-tab-overview"
            className={`${tabDirection === 'right' ? 'pk-tab-slide-right' : 'pk-tab-slide-left'} flex flex-col gap-4`}
          >
            {/* Clean Executive Treasury / Cluster Summary Bar */}
            <Card
              variant="default"
              padding={5}
              className="pk-gold-frame"
              style={{ borderLeftWidth: 3, borderLeftColor: 'var(--color-accent)' }}
            >
              {canViewPayments ? (
                <HStack justify="between" vAlign="center" wrap="wrap" gap={4}>
                  <VStack gap={1}>
                    <Text type="label" size="sm" color="secondary" weight="semibold">
                      Realm Treasury Revenue (PayOS Ledger)
                    </Text>
                    <HStack gap={3} vAlign="center" wrap="wrap">
                      <span className="text-3xl font-bold tracking-tight pk-tabular text-[var(--color-text-primary)]">
                        {totalRevenue.toLocaleString()}{' '}
                        <span className="text-lg font-semibold text-[var(--color-text-secondary)]">
                          VND
                        </span>
                      </span>
                      <Badge label={`${settlementConversionPct}% Settled`} variant="success" />
                    </HStack>
                  </VStack>
                  <HStack gap={3} vAlign="center" wrap="wrap">
                    <VStack gap={0.5} hAlign="end">
                      <Text size="sm" weight="semibold" className="pk-tabular">
                        {paidOrdersCount} / {totalOrdersCount} Completed Receipts
                      </Text>
                      <Text type="supporting" size="sm" color="secondary">
                        {packsCount} Store Packs • PayOS Gateway Live
                      </Text>
                    </VStack>
                    <Button
                      href="/payments"
                      variant="primary"
                      size="sm"
                      icon={<Icon icon={TrendingUp} />}
                      label="Open Treasury"
                    />
                  </HStack>
                </HStack>
              ) : (
                <HStack justify="between" vAlign="center" wrap="wrap" gap={4}>
                  <VStack gap={1}>
                    <Text type="label" size="sm" color="secondary" weight="semibold">
                      Dedicated Server Cluster &amp; Game Ports
                    </Text>
                    <HStack gap={2} vAlign="center">
                      <Icon icon={Server} size="lg" color="accent" />
                      <span className="text-2xl font-bold tracking-tight pk-tabular">
                        {activeMatchesCount} Live{' '}
                        {activeMatchesCount === 1 ? 'Match Instance' : 'Match Instances'}
                      </span>
                    </HStack>
                  </VStack>
                  <HStack gap={3} vAlign="center" wrap="wrap">
                    <VStack gap={0.5} hAlign="end">
                      <Text type="code" size="sm" weight="semibold">
                        {gamePorts.length > 0
                          ? `${formatPortRangeLabel(gamePorts)} • ${portSummary.free} Free`
                          : 'Dedicated Match Server Cluster'}
                      </Text>
                      <Text type="supporting" size="sm" color="secondary">
                        {totalMatchesCount} Matches Recorded
                      </Text>
                    </VStack>
                    {canOpenInfra && (
                      <Button
                        href="/infrastructure"
                        variant="primary"
                        size="sm"
                        icon={<Icon icon={Network} />}
                        label="Inspect Ports"
                      />
                    )}
                  </HStack>
                </HStack>
              )}
            </Card>

            {/* Primary Live KPI Grid */}
            <Grid columns={{ minWidth: 210, max: 4 }} gap={3} className="pk-kpi-strip">
              <Card variant="default" padding={4} className="pk-interactive-card">
                <VStack gap={2}>
                  <HStack justify="between" vAlign="start">
                    <VStack gap={0.5}>
                      <Text type="label" size="sm" color="secondary" weight="medium">
                        Online Players (CCU)
                      </Text>
                      <span className="text-2xl font-bold tracking-tight pk-tabular">
                        {onlinePlayersCount}{' '}
                        <span className="text-sm font-medium text-[var(--color-text-secondary)]">
                          Online
                        </span>
                      </span>
                    </VStack>
                    <Icon icon={Users} size="md" color="success" />
                  </HStack>
                  <HStack justify="between" vAlign="center">
                    <Text type="supporting" size="sm" color="secondary">
                      Live Lobby Sync
                    </Text>
                    <Badge
                      label={
                        hubState === 'connected'
                          ? 'Connected'
                          : hubState === 'reconnecting'
                            ? 'Reconnecting'
                            : hubState === 'connecting'
                              ? 'Connecting'
                              : 'Polling Sync'
                      }
                      variant={
                        hubState === 'connected'
                          ? 'success'
                          : hubState === 'reconnecting' || hubState === 'connecting'
                            ? 'warning'
                            : 'info'
                      }
                    />
                  </HStack>
                </VStack>
              </Card>

              <Card variant="default" padding={4} className="pk-interactive-card">
                <VStack gap={2}>
                  <HStack justify="between" vAlign="start">
                    <VStack gap={0.5}>
                      <Text type="label" size="sm" color="secondary" weight="medium">
                        In-Match Players
                      </Text>
                      <span className="text-2xl font-bold tracking-tight pk-tabular">
                        {inMatchPlayersCount}{' '}
                        <span className="text-sm font-medium text-[var(--color-text-secondary)]">
                          {inMatchPlayersCount === 1 ? 'Hero' : 'Heroes'}
                        </span>
                      </span>
                    </VStack>
                    <Icon icon={Swords} size="md" color="info" />
                  </HStack>
                  <HStack justify="between" vAlign="center">
                    <HStack gap={1} vAlign="center">
                      <Icon icon={Flame} size="sm" color="info" />
                      <Text type="supporting" size="sm" color="secondary" className="pk-tabular">
                        {activeMatchesCount} Live / {totalMatchesCount} Total
                      </Text>
                    </HStack>
                    {canViewMatches && (
                      <Button href="/matches" variant="ghost" size="sm" label="Inspect" />
                    )}
                  </HStack>
                </VStack>
              </Card>

              <Card variant="default" padding={4} className="pk-interactive-card">
                <VStack gap={2}>
                  <HStack justify="between" vAlign="start">
                    <VStack gap={1}>
                      <Text type="label" size="sm" color="secondary" weight="medium">
                        Matchmaking Queue
                      </Text>
                      <Badge
                        label={serverState.matchmakingBlocked ? 'PAUSED' : 'ACTIVE (OPEN)'}
                        variant={serverState.matchmakingBlocked ? 'error' : 'success'}
                      />
                    </VStack>
                    <Icon icon={Clock} size="md" color="accent" />
                  </HStack>
                  <HStack justify="between" vAlign="center">
                    <Badge
                      label={serverState.loginBlocked ? 'Login Blocked' : 'Auth Open'}
                      variant={serverState.loginBlocked ? 'error' : 'neutral'}
                    />
                    {canOpenInfra && (
                      <Button
                        href="/infrastructure?tab=controls"
                        variant="ghost"
                        size="sm"
                        label="Gates"
                      />
                    )}
                  </HStack>
                </VStack>
              </Card>

              {canViewPayments ? (
                <Card variant="default" padding={4} className="pk-interactive-card">
                  <VStack gap={2}>
                    <HStack justify="between" vAlign="start">
                      <VStack gap={0.5}>
                        <Text type="label" size="sm" color="secondary" weight="medium">
                          Treasury Receipts
                        </Text>
                        <span className="text-2xl font-bold tracking-tight pk-tabular">
                          {paidOrdersCount}{' '}
                          <span className="text-sm font-medium text-[var(--color-text-secondary)]">
                            Paid
                          </span>
                        </span>
                      </VStack>
                      <Icon icon={Coins} size="md" color="accent" />
                    </HStack>
                    <HStack justify="between" vAlign="center">
                      <Text type="supporting" size="sm" color="secondary" className="pk-tabular">
                        {totalOrdersCount} Orders
                      </Text>
                      <Button href="/payments" variant="ghost" size="sm" label="Ledger" />
                    </HStack>
                  </VStack>
                </Card>
              ) : (
                <Card variant="default" padding={4} className="pk-interactive-card">
                  <VStack gap={2}>
                    <HStack justify="between" vAlign="start">
                      <VStack gap={0.5}>
                        <Text type="label" size="sm" color="secondary" weight="medium">
                          Available Game Ports
                        </Text>
                        <span className="text-2xl font-bold tracking-tight pk-tabular">
                          {portSummary.free}{' '}
                          <span className="text-sm font-medium text-[var(--color-text-secondary)]">
                            / {portSummary.unlocked || activeMatchesCount} Open
                          </span>
                        </span>
                      </VStack>
                      <Icon icon={Network} size="md" color="info" />
                    </HStack>
                    <HStack justify="between" vAlign="center">
                      <Text type="code" size="sm" color="secondary">
                        {gamePorts.length > 0
                          ? formatPortRangeLabel(gamePorts)
                          : 'Dedicated Match Servers'}
                      </Text>
                      {canOpenInfra && (
                        <Button href="/infrastructure" variant="ghost" size="sm" label="Ports" />
                      )}
                    </HStack>
                  </VStack>
                </Card>
              )}
            </Grid>

            {/* Operational 2-Column Cockpit: Live Roster + Side Summary Stack */}
            <ScrollReveal delayMs={60}>
              <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
                <div className="xl:col-span-8 flex flex-col gap-4">{heroRosterCard}</div>
                <div className="xl:col-span-4 flex flex-col gap-4">
                  {infrastructureSummaryCard}
                  {archivesSummaryPanel}
                </div>
              </div>
            </ScrollReveal>
          </div>
        )}

        {activeView === 'roster' && (
          <div
            key="dash-tab-roster"
            className={tabDirection === 'right' ? 'pk-tab-slide-right' : 'pk-tab-slide-left'}
          >
            {heroRosterCard}
          </div>
        )}
      </VStack>
    </ConsolePage>
  );
};
