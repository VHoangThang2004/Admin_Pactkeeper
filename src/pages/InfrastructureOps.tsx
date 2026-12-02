import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Activity,
  AlertOctagon,
  Cpu,
  Database,
  Lock,
  MemoryStick,
  Power,
  RotateCcw,
  Server,
  ShieldAlert,
  ShieldX,
  Terminal,
  Unlock,
} from 'lucide-react';
import { Badge } from '@astryxdesign/core/Badge';
import { Banner } from '@astryxdesign/core/Banner';
import { Button } from '@astryxdesign/core/Button';
import { Card } from '@astryxdesign/core/Card';
import { Divider } from '@astryxdesign/core/Divider';
import { Grid } from '@astryxdesign/core/Grid';
import { Heading } from '@astryxdesign/core/Heading';
import { HStack } from '@astryxdesign/core/HStack';
import { Icon } from '@astryxdesign/core/Icon';
import { ProgressBar } from '@astryxdesign/core/ProgressBar';
import { StatusDot } from '@astryxdesign/core/StatusDot';
import { Tab, TabList } from '@astryxdesign/core/TabList';
import { Text } from '@astryxdesign/core/Text';
import { VStack } from '@astryxdesign/core/VStack';
import { adminClient } from '../api/adminClient';
import { ConsolePage } from '../components/ConsolePage';
import { GamePortsPanel } from '../components/GamePortsPanel';
import { SensitiveActionModal } from '../components/SensitiveActionModal';
import { SystemConfigPanel } from '../components/SystemConfigPanel';
import { TechnicalDiagnosticsPanel } from '../components/TechnicalDiagnosticsPanel';
import { recordAuditEvent } from '../services/adminSecurityService';
import {
  fetchGamePorts,
  fetchSystemConfig,
  formatPortRangeLabel,
} from '../services/systemConfigService';
import type {
  AdminPermissionKey,
  CounselRole,
  GamePortInfo,
  ServerHealthResponse,
  ServerState,
  SystemConfig,
} from '../types';
import { hasPermission } from '../utils/permissions';

interface InfrastructureOpsProps {
  role?: CounselRole;
  permissions?: AdminPermissionKey[];
}

const INFRA_TAB_ORDER = ['health', 'controls', 'diagnostics'] as const;
type InfraTab = (typeof INFRA_TAB_ORDER)[number];

const formatHealthMb = (mb: number | null | undefined): string => {
  if (mb == null || Number.isNaN(mb)) return 'N/A';
  if (mb >= 1024) return `${(mb / 1024).toFixed(2)} GB`;
  return `${mb.toFixed(mb < 100 ? 1 : 0)} MB`;
};

const formatHealthUptime = (seconds: number | null | undefined): string => {
  if (seconds == null || Number.isNaN(seconds) || seconds < 0) return 'Unavailable';
  const days = Math.floor(seconds / 86400);
  const hours = Math.floor((seconds % 86400) / 3600);
  const mins = Math.floor((seconds % 3600) / 60);
  if (days > 0) return `${days}d ${hours}h ${mins}m`;
  if (hours > 0) return `${hours}h ${mins}m`;
  return `${mins}m`;
};

export const InfrastructureOps: React.FC<InfrastructureOpsProps> = ({
  role = 'Admin',
  permissions,
}) => {
  const [searchParams, setSearchParams] = useSearchParams();

  const canViewHealth = hasPermission(role, 'dashboard.view', permissions);
  const canManageSystemConfig = hasPermission(role, 'system.config', permissions);
  const canOverride = hasPermission(role, 'server.killswitch', permissions);
  const canViewLogs =
    hasPermission(role, 'matches.logs', permissions) ||
    hasPermission(role, 'matches.view', permissions);
  const canViewPorts = canViewHealth || canManageSystemConfig;

  const activeTab: InfraTab = useMemo(() => {
    const requested = searchParams.get('tab');
    if (requested === 'diagnostics' && canViewHealth) return 'diagnostics';
    if (requested === 'controls') return 'controls';
    if (requested === 'health' && canViewPorts) return 'health';
    return canViewPorts ? 'health' : 'controls';
  }, [searchParams, canViewHealth, canViewPorts]);

  const [tabDirection, setTabDirection] = useState<'right' | 'left'>('right');

  const [loading, setLoading] = useState<boolean>(true);
  const [gatewayLive, setGatewayLive] = useState<boolean>(true);
  const [serverState, setServerState] = useState<ServerState>({
    loginBlocked: false,
    matchmakingBlocked: false,
  });
  const [systemConfig, setSystemConfig] = useState<SystemConfig | null>(null);
  const [serverHealth, setServerHealth] = useState<ServerHealthResponse | null>(null);
  const [healthError, setHealthError] = useState<string | null>(null);
  const [gamePorts, setGamePorts] = useState<GamePortInfo[]>([]);
  const [portsError, setPortsError] = useState<string | null>(null);

  const [pendingOverride, setPendingOverride] = useState<'login' | 'queue' | 'forceStop' | null>(
    null,
  );
  const [loadingAction, setLoadingAction] = useState<string | null>(null);
  const [overrideError, setOverrideError] = useState<string | null>(null);
  const [bannerMsg, setBannerMsg] = useState<{ text: string; type: 'success' | 'error' } | null>(
    null,
  );

  const handleTabChange = (nextVal: string) => {
    const next = nextVal as InfraTab;
    const prevIdx = INFRA_TAB_ORDER.indexOf(activeTab);
    const nextIdx = INFRA_TAB_ORDER.indexOf(next);
    setTabDirection(nextIdx >= prevIdx ? 'right' : 'left');
    setSearchParams(next === 'health' ? {} : { tab: next }, { replace: true });
  };

  const loadSnapshot = useCallback(async () => {
    const [stateRes, healthRes, portsRes, cfgRes] = await Promise.allSettled([
      adminClient.get('/admin/system-state'),
      canViewHealth ? adminClient.get('/admin/server-health') : Promise.resolve(null),
      canViewPorts ? fetchGamePorts() : Promise.resolve(null),
      canViewPorts ? fetchSystemConfig() : Promise.resolve(null),
    ]);

    const nextState: ServerState | null =
      stateRes.status === 'fulfilled' && stateRes.value?.data
        ? {
            loginBlocked: Boolean(stateRes.value.data.loginBlocked),
            matchmakingBlocked: Boolean(stateRes.value.data.matchmakingBlocked),
          }
        : null;

    const nextHealth: ServerHealthResponse | null =
      healthRes.status === 'fulfilled' && healthRes.value?.data
        ? (healthRes.value.data as ServerHealthResponse)
        : null;

    const nextHealthErr =
      canViewHealth && healthRes.status === 'rejected'
        ? healthRes.reason?.response?.status === 404
          ? 'Server health monitoring is currently unavailable.'
          : healthRes.reason?.response?.data?.message || 'Unable to load server health metrics.'
        : null;

    const nextPorts: GamePortInfo[] =
      portsRes.status === 'fulfilled' && Array.isArray(portsRes.value) ? portsRes.value : [];

    const nextPortsErr =
      canViewPorts && portsRes.status === 'rejected'
        ? portsRes.reason?.response?.status === 404
          ? 'Game port status is currently unavailable.'
          : portsRes.reason?.response?.data?.message || 'Unable to load Game Ports status.'
        : null;

    const nextCfg: SystemConfig | null =
      cfgRes.status === 'fulfilled' && cfgRes.value ? cfgRes.value : null;

    return {
      gatewayLive:
        stateRes.status === 'fulfilled' ||
        Boolean(nextHealth) ||
        portsRes.status === 'fulfilled' ||
        Boolean(nextCfg),
      serverState: nextState,
      serverHealth: nextHealth,
      healthError: nextHealthErr,
      gamePorts: nextPorts,
      portsError: nextPortsErr,
      systemConfig: nextCfg,
    };
  }, [canViewHealth, canViewPorts]);

  const applySnapshot = useCallback((snap: Awaited<ReturnType<typeof loadSnapshot>>) => {
    setGatewayLive(snap.gatewayLive);
    if (snap.serverState) setServerState(snap.serverState);
    setServerHealth(snap.serverHealth);
    setHealthError(snap.healthError);
    setGamePorts(snap.gamePorts);
    setPortsError(snap.portsError);
    if (snap.systemConfig) setSystemConfig(snap.systemConfig);
  }, []);

  const refreshAll = useCallback(async () => {
    setLoading(true);
    try {
      const snap = await loadSnapshot();
      applySnapshot(snap);
    } catch {
      setGatewayLive(false);
    } finally {
      setLoading(false);
    }
  }, [applySnapshot, loadSnapshot]);

  const silentRefreshAll = useCallback(async () => {
    try {
      const snap = await loadSnapshot();
      applySnapshot(snap);
    } catch {
      setGatewayLive(false);
    }
  }, [applySnapshot, loadSnapshot]);

  useEffect(() => {
    let active = true;
    loadSnapshot()
      .then((snap) => {
        if (active) applySnapshot(snap);
      })
      .catch(() => {
        if (active) setGatewayLive(false);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [applySnapshot, loadSnapshot]);

  const executePendingOverride = async (rationale: string) => {
    if (!pendingOverride) return;
    setOverrideError(null);
    setLoadingAction(pendingOverride);

    try {
      if (pendingOverride === 'login') {
        const prev = serverState.loginBlocked;
        const newStatus = !prev;
        await adminClient.post('/admin/update-login-status', newStatus);
        setServerState((state) => ({ ...state, loginBlocked: newStatus }));
        await recordAuditEvent({
          action: newStatus ? 'SERVER_LOGIN_BLOCKED' : 'SERVER_LOGIN_RESTORED',
          category: 'SERVER',
          severity: 'HIGH',
          targetType: 'RealmGateway',
          targetLabel: 'Player Authentication Gate',
          rationale,
          beforeState: { loginBlocked: prev },
          afterState: { loginBlocked: newStatus },
        });
        setBannerMsg({
          text: `Player Login Gate updated: ${newStatus ? 'BLOCKED' : 'OPEN'}.`,
          type: 'success',
        });
      } else if (pendingOverride === 'queue') {
        const prev = serverState.matchmakingBlocked;
        const newStatus = !prev;
        await adminClient.post('/admin/update-queue-status', newStatus);
        setServerState((state) => ({ ...state, matchmakingBlocked: newStatus }));
        await recordAuditEvent({
          action: newStatus ? 'MATCHMAKING_PAUSED' : 'MATCHMAKING_RESUMED',
          category: 'SERVER',
          severity: 'HIGH',
          targetType: 'MatchmakingQueue',
          targetLabel: 'PvP Queue Override',
          rationale,
          beforeState: { matchmakingBlocked: prev },
          afterState: { matchmakingBlocked: newStatus },
        });
        setBannerMsg({
          text: `Matchmaking Queue Gate updated: ${newStatus ? 'PAUSED' : 'OPEN'}.`,
          type: 'success',
        });
      } else {
        const res = await adminClient.post('/admin/force-stop-all');
        await recordAuditEvent({
          action: 'FORCE_STOP_ALL_MATCHES',
          category: 'SERVER',
          severity: 'CRITICAL',
          targetType: 'NGOServerCluster',
          targetLabel: 'All Active PvP Match Instances',
          rationale,
          beforeState: { activeMatchesCount: inUsePortsCount },
          afterState: { terminated: true },
        });
        setBannerMsg({
          text: res.data?.message || 'All active matches terminated & matchmaking queue cleared.',
          type: 'success',
        });
      }
      setPendingOverride(null);
      await refreshAll();
    } catch (err: any) {
      const errMsg = err?.response?.data?.message || 'Failed to execute emergency server override.';
      setOverrideError(errMsg);
      setBannerMsg({ text: errMsg, type: 'error' });
    } finally {
      setLoadingAction(null);
    }
  };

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

  const inUsePortsCount =
    portSummary.inUse > 0
      ? portSummary.inUse
      : (serverHealth?.matchServers?.filter((m) => m.alive).length ?? 0);

  const hostRamPct =
    serverHealth?.host?.ramUsedMb != null &&
    serverHealth?.host?.ramTotalMb != null &&
    serverHealth.host.ramTotalMb > 0
      ? Math.min(100, Math.round((serverHealth.host.ramUsedMb / serverHealth.host.ramTotalMb) * 100))
      : null;

  const hostCpuPct =
    serverHealth?.host?.cpuPercent != null
      ? Math.min(100, Math.max(0, Math.round(serverHealth.host.cpuPercent)))
      : null;

  const dbHealth = serverHealth?.database ?? null;
  const apiHealth = serverHealth?.api ?? null;
  const maintenanceOn = Boolean(systemConfig?.maintenanceMode);

  return (
    <ConsolePage
      badge="OPERATIONS"
      badgeVariant="info"
      icon={<Icon icon={Server} size="md" color="info" />}
      title="Infrastructure"
      subtitle="Monitor server health, manage game ports, control access gates, and review error logs."
      meta={
        <HStack gap={2} vAlign="center" wrap="wrap">
          <HStack gap={1} vAlign="center">
            <StatusDot
              variant={gatewayLive ? 'success' : 'error'}
              isPulsing={gatewayLive}
              label={gatewayLive ? 'Server Online' : 'Server Unreachable'}
            />
            <Text type="code" size="xsm" color="secondary">
              {gatewayLive ? 'Server Online' : 'Server Offline'}
            </Text>
          </HStack>
          {dbHealth && (
            <Badge
              label={
                dbHealth.connected
                  ? `Database ${dbHealth.pingMs != null ? `${dbHealth.pingMs} ms` : 'OK'}`
                  : 'Database Offline'
              }
              variant={dbHealth.connected ? 'success' : 'error'}
            />
          )}
          {portSummary.total > 0 && (
            <Badge
              label={`Ports: ${portSummary.free} Free / ${portSummary.unlocked} Unlocked`}
              variant={portSummary.free > 0 ? 'info' : 'warning'}
            />
          )}
          {maintenanceOn && <Badge label="MAINTENANCE ON" variant="error" />}
          {serverState.loginBlocked && <Badge label="LOGIN BLOCKED" variant="error" />}
          {serverState.matchmakingBlocked && <Badge label="QUEUE PAUSED" variant="warning" />}
        </HStack>
      }
      actions={
        <HStack gap={2} vAlign="center">
          {canViewLogs && (
            <Button
              href="/matches"
              variant="secondary"
              size="md"
              icon={<Icon icon={Terminal} />}
              label="Match Logs"
            />
          )}
          <Button
            variant="primary"
            size="md"
            isLoading={loading}
            icon={<Icon icon={RotateCcw} />}
            label="Refresh"
            onClick={refreshAll}
          />
        </HStack>
      }
      toolbar={
        <TabList value={activeTab} onChange={handleTabChange} role="tablist">
          {canViewPorts && (
            <Tab
              value="health"
              label="Health & Game Ports"
              icon={<Icon icon={Server} />}
              endContent={
                portSummary.orphan > 0 ? (
                  <Badge label={`${portSummary.orphan} BUSY`} variant="warning" />
                ) : portSummary.total > 0 ? (
                  <Badge label={`${portSummary.free}/${portSummary.unlocked}`} variant="neutral" />
                ) : undefined
              }
            />
          )}
          <Tab
            value="controls"
            label="Controls & System Config"
            icon={<Icon icon={ShieldAlert} />}
            endContent={
              maintenanceOn || serverState.loginBlocked || serverState.matchmakingBlocked ? (
                <Badge label="OVERRIDE" variant="warning" />
              ) : undefined
            }
          />
          {canViewHealth && (
            <Tab
              value="diagnostics"
              label="Technical Diagnostics"
              icon={<Icon icon={AlertOctagon} />}
              endContent={
                apiHealth && apiHealth.errorsLast5Min > 0 ? (
                  <Badge label={`${apiHealth.errorsLast5Min} ERR`} variant="error" />
                ) : undefined
              }
            />
          )}
        </TabList>
      }
      banner={
        bannerMsg ? (
          <Banner
            status={bannerMsg.type === 'success' ? 'success' : 'error'}
            title={bannerMsg.type === 'success' ? 'Infrastructure Action Complete' : 'Operation Failed'}
            description={bannerMsg.text}
            isDismissable
            onDismiss={() => setBannerMsg(null)}
          />
        ) : undefined
      }
    >
      <VStack gap={4}>
        {/* TAB 1: HEALTH & GAME PORTS */}
        {activeTab === 'health' && canViewPorts && (
          <div
            key="infra-tab-health"
            className={`${tabDirection === 'right' ? 'pk-tab-slide-right' : 'pk-tab-slide-left'} flex flex-col gap-4`}
          >
            {canViewHealth && (
              <Card padding={4}>
                <VStack gap={3}>
                  <HStack justify="between" vAlign="center" wrap="wrap" gap={2}>
                    <HStack gap={2} vAlign="center">
                      <Icon icon={Server} size="md" color="info" />
                      <VStack gap={0.5}>
                        <Heading level={3} className="font-cinzel">
                          SERVER &amp; DATABASE HEALTH
                        </Heading>
                        <Text type="supporting" size="xsm" color="secondary">
                          Live server status
                          {serverHealth?.sampledAtUtc
                            ? ` • Updated ${new Date(serverHealth.sampledAtUtc).toLocaleTimeString()}`
                            : ''}
                          {portSummary.total > 0 ? ` • ${formatPortRangeLabel(gamePorts)}` : ''}
                        </Text>
                      </VStack>
                    </HStack>

                    {apiHealth && (
                      <HStack gap={2} vAlign="center" wrap="wrap">
                        <Badge
                          label={
                            apiHealth.status5xxCount > 0
                              ? `Server Errors: ${apiHealth.status5xxCount}`
                              : 'No Server Errors'
                          }
                          variant={apiHealth.status5xxCount > 0 ? 'error' : 'success'}
                        />
                        <Text type="code" size="xsm" color="secondary" hasTabularNumbers>
                          Avg {apiHealth.avgLatencyMs.toFixed(1)} ms • Peak{' '}
                          {apiHealth.p95LatencyMs.toFixed(1)} ms
                        </Text>
                        <Button
                          variant="ghost"
                          size="sm"
                          label="Open Diagnostics →"
                          onClick={() => handleTabChange('diagnostics')}
                        />
                      </HStack>
                    )}
                  </HStack>

                  {healthError && !serverHealth ? (
                    <Banner
                      status="warning"
                      title="Server Health Unavailable"
                      description={healthError}
                    />
                  ) : !serverHealth ? (
                    <Text type="supporting" size="sm" color="secondary">
                      Loading server CPU/RAM, database latency, and service metrics...
                    </Text>
                  ) : (
                    <Grid columns={{ minWidth: 195, max: 4 }} gap={3}>
                      <Card variant="muted" padding={3}>
                        <VStack gap={1.5}>
                          <HStack justify="between" vAlign="center">
                            <Text type="label" size="xsm" color="secondary">
                              Server Host CPU
                            </Text>
                            <Icon icon={Cpu} size="sm" color="info" />
                          </HStack>
                          <Text size="lg" weight="bold" type="code" hasTabularNumbers>
                            {serverHealth.host.cpuPercent != null
                              ? `${serverHealth.host.cpuPercent.toFixed(1)}%`
                              : 'Unavailable'}
                          </Text>
                          {hostCpuPct != null && (
                            <ProgressBar
                              label="Server Host CPU utilization"
                              isLabelHidden
                              value={hostCpuPct}
                              max={100}
                              variant={
                                hostCpuPct >= 85
                                  ? 'error'
                                  : hostCpuPct >= 65
                                    ? 'warning'
                                    : 'accent'
                              }
                            />
                          )}
                          <Text type="code" size="xsm" color="secondary" hasTabularNumbers>
                            {serverHealth.host.cpuCores} vCPU • Load{' '}
                            {serverHealth.host.loadAverage1m != null
                              ? serverHealth.host.loadAverage1m.toFixed(2)
                              : '—'}
                          </Text>
                        </VStack>
                      </Card>

                      <Card variant="muted" padding={3}>
                        <VStack gap={1.5}>
                          <HStack justify="between" vAlign="center">
                            <Text type="label" size="xsm" color="secondary">
                              Server Host RAM
                            </Text>
                            <Icon icon={MemoryStick} size="sm" color="accent" />
                          </HStack>
                          <Text size="lg" weight="bold" type="code" hasTabularNumbers>
                            {serverHealth.host.ramUsedMb != null &&
                            serverHealth.host.ramTotalMb != null
                              ? `${formatHealthMb(serverHealth.host.ramUsedMb)} / ${formatHealthMb(serverHealth.host.ramTotalMb)}`
                              : 'Unavailable'}
                          </Text>
                          {hostRamPct != null && (
                            <ProgressBar
                              label="Server Host RAM utilization"
                              isLabelHidden
                              value={hostRamPct}
                              max={100}
                              variant={
                                hostRamPct >= 85
                                  ? 'error'
                                  : hostRamPct >= 70
                                    ? 'warning'
                                    : 'success'
                              }
                            />
                          )}
                          <Text type="code" size="xsm" color="secondary" hasTabularNumbers>
                            Uptime: {formatHealthUptime(serverHealth.host.uptimeSeconds)}
                          </Text>
                        </VStack>
                      </Card>

                      <Card variant="muted" padding={3}>
                        <VStack gap={1.5}>
                          <HStack justify="between" vAlign="center">
                            <Text type="label" size="xsm" color="secondary">
                              Core Game Service
                            </Text>
                            <Icon icon={Activity} size="sm" color="success" />
                          </HStack>
                          <Text size="lg" weight="bold" type="code" hasTabularNumbers>
                            {serverHealth.backend.cpuPercent.toFixed(1)}% CPU
                          </Text>
                          <Text type="code" size="xsm" color="secondary" hasTabularNumbers>
                            RAM {formatHealthMb(serverHealth.backend.ramMb)} • Main Server
                          </Text>
                        </VStack>
                      </Card>

                      <Card variant="muted" padding={3}>
                        <VStack gap={1.5}>
                          <HStack justify="between" vAlign="center">
                            <Text type="label" size="xsm" color="secondary">
                              Database Service
                            </Text>
                            <Icon
                              icon={Database}
                              size="sm"
                              color={
                                dbHealth
                                  ? dbHealth.connected
                                    ? 'success'
                                    : 'error'
                                  : 'secondary'
                              }
                            />
                          </HStack>
                          {dbHealth ? (
                            <>
                              <HStack gap={1.5} vAlign="center">
                                <StatusDot
                                  variant={dbHealth.connected ? 'success' : 'error'}
                                  isPulsing={dbHealth.connected}
                                  label={
                                    dbHealth.connected
                                      ? 'Database Connected'
                                      : 'Database Unreachable'
                                  }
                                />
                                <Text size="lg" weight="bold" type="code" hasTabularNumbers>
                                  {dbHealth.connected
                                    ? dbHealth.pingMs != null
                                      ? `${dbHealth.pingMs} ms`
                                      : 'ONLINE'
                                    : 'OFFLINE'}
                                </Text>
                              </HStack>
                              <Text type="code" size="xsm" color="secondary" className="truncate">
                                {dbHealth.connected
                                  ? dbHealth.databaseName || 'Database Connected'
                                  : dbHealth.error || 'Connection failed'}
                              </Text>
                            </>
                          ) : (
                            <Text type="code" size="sm" color="secondary">
                              Unavailable
                            </Text>
                          )}
                        </VStack>
                      </Card>
                    </Grid>
                  )}
                </VStack>
              </Card>
            )}

            <GamePortsPanel
              ports={gamePorts}
              matchServers={serverHealth?.matchServers ?? []}
              loading={loading}
              error={portsError}
              canManagePorts={canManageSystemConfig}
              canForceStop={canOverride}
              canViewLogs={canViewLogs}
              onRefresh={refreshAll}
              onSilentRefresh={silentRefreshAll}
              onPortMutated={refreshAll}
            />
          </div>
        )}

        {/* TAB 2: CONTROLS & SYSTEM CONFIG */}
        {activeTab === 'controls' && (
          <div
            key="infra-tab-controls"
            className={`${tabDirection === 'right' ? 'pk-tab-slide-right' : 'pk-tab-slide-left'} flex flex-col gap-4`}
          >
            {/* Tier 1: Instant Runtime Emergency Killswitches */}
            <Card padding={4}>
              <VStack gap={3}>
                <HStack justify="between" vAlign="center" wrap="wrap" gap={2}>
                  <HStack gap={2} vAlign="center">
                    <Icon icon={ShieldAlert} size="md" color="error" />
                    <VStack gap={0.5}>
                      <Heading level={3} className="font-cinzel">
                        EMERGENCY ACCESS CONTROLS
                      </Heading>
                      <Text type="supporting" size="xsm" color="secondary">
                        Immediate server switches — take effect right away without restarting.
                        Scheduled maintenance &amp; feature settings are below.
                      </Text>
                    </VStack>
                  </HStack>

                  <HStack gap={2} vAlign="center">
                    <Badge label="INSTANT" variant="warning" />
                    {!canOverride && (
                      <Badge label="RESTRICTED" variant="error" icon={<Icon icon={ShieldX} />} />
                    )}
                  </HStack>
                </HStack>

                {maintenanceOn && (
                  <Banner
                    status="info"
                    title="Global Maintenance Mode is Currently ON"
                    description="Enabling Maintenance Mode below automatically blocks Player Login and pauses Matchmaking Queue. Turning Maintenance Mode off re-opens both."
                  />
                )}

                {!canOverride && (
                  <Banner
                    status="warning"
                    title="Restricted Operations"
                    description="Emergency controls require Server Killswitch permission (Technical Support & Administrators)."
                  />
                )}

                <Grid columns={{ minWidth: 260, max: 3 }} gap={3}>
                  <Card variant="muted" padding={3}>
                    <VStack gap={2} justify="between" className="h-full">
                      <HStack justify="between" vAlign="start" gap={2}>
                        <VStack gap={0.5}>
                          <Text weight="semibold" size="xsm" className="font-cinzel">
                            PLAYER LOGIN GATE
                          </Text>
                          <Text type="supporting" size="xsm" color="secondary">
                            Blocks new Steam &amp; Google player sign-ins
                          </Text>
                        </VStack>
                        <Badge
                          label={serverState.loginBlocked ? 'BLOCKED' : 'OPEN'}
                          variant={serverState.loginBlocked ? 'error' : 'success'}
                        />
                      </HStack>
                      <Divider />
                      <HStack justify="end">
                        <Button
                          variant={serverState.loginBlocked ? 'secondary' : 'destructive'}
                          size="sm"
                          isDisabled={!canOverride}
                          isLoading={loadingAction === 'login'}
                          icon={<Icon icon={serverState.loginBlocked ? Unlock : Lock} />}
                          label={serverState.loginBlocked ? 'Re-Open Logins' : 'Block Logins'}
                          onClick={() => {
                            setOverrideError(null);
                            setPendingOverride('login');
                          }}
                        />
                      </HStack>
                    </VStack>
                  </Card>

                  <Card variant="muted" padding={3}>
                    <VStack gap={2} justify="between" className="h-full">
                      <HStack justify="between" vAlign="start" gap={2}>
                        <VStack gap={0.5}>
                          <Text weight="semibold" size="xsm" className="font-cinzel">
                            MATCHMAKING QUEUE GATE
                          </Text>
                          <Text type="supporting" size="xsm" color="secondary">
                            Pauses PvP matchmaking while active battles finish
                          </Text>
                        </VStack>
                        <Badge
                          label={serverState.matchmakingBlocked ? 'PAUSED' : 'OPEN'}
                          variant={serverState.matchmakingBlocked ? 'warning' : 'success'}
                        />
                      </HStack>
                      <Divider />
                      <HStack justify="end">
                        <Button
                          variant="secondary"
                          size="sm"
                          isDisabled={!canOverride}
                          isLoading={loadingAction === 'queue'}
                          icon={<Icon icon={serverState.matchmakingBlocked ? Unlock : Lock} />}
                          label={serverState.matchmakingBlocked ? 'Resume Queue' : 'Pause Queue'}
                          onClick={() => {
                            setOverrideError(null);
                            setPendingOverride('queue');
                          }}
                        />
                      </HStack>
                    </VStack>
                  </Card>

                  <Card variant="red" padding={3}>
                    <VStack gap={2} justify="between" className="h-full">
                      <HStack justify="between" vAlign="start" gap={2}>
                        <VStack gap={0.5}>
                          <Text weight="semibold" size="xsm" className="font-cinzel">
                            FORCE STOP ALL MATCHES
                          </Text>
                          <Text type="supporting" size="xsm" color="secondary">
                            Terminates {inUsePortsCount} active match{' '}
                            {inUsePortsCount === 1 ? 'session' : 'sessions'} &amp; clears queue
                          </Text>
                        </VStack>
                        <Badge label="CRITICAL" variant="error" />
                      </HStack>
                      <Divider />
                      <HStack justify="end">
                        <Button
                          variant="destructive"
                          size="sm"
                          isDisabled={!canOverride}
                          isLoading={loadingAction === 'forceStop'}
                          icon={<Icon icon={Power} />}
                          label="Force Stop All"
                          onClick={() => {
                            setOverrideError(null);
                            setPendingOverride('forceStop');
                          }}
                        />
                      </HStack>
                    </VStack>
                  </Card>
                </Grid>
              </VStack>
            </Card>

            {/* Tier 2: Persisted MongoDB System Config */}
            <SystemConfigPanel
              canEdit={canManageSystemConfig}
              onConfigSaved={(updatedCfg) => {
                setSystemConfig(updatedCfg);
                void refreshAll();
              }}
              onOpenGamePorts={canViewPorts ? () => handleTabChange('health') : undefined}
            />
          </div>
        )}

        {/* TAB 3: TECHNICAL DIAGNOSTICS */}
        {activeTab === 'diagnostics' && canViewHealth && (
          <div
            key="infra-tab-diagnostics"
            className={tabDirection === 'right' ? 'pk-tab-slide-right' : 'pk-tab-slide-left'}
          >
            <TechnicalDiagnosticsPanel />
          </div>
        )}
      </VStack>

      <SensitiveActionModal
        isOpen={Boolean(pendingOverride)}
        title={
          pendingOverride === 'login'
            ? serverState.loginBlocked
              ? 'Re-Open Player Login Gate'
              : 'Block Player Logins Globally'
            : pendingOverride === 'queue'
              ? serverState.matchmakingBlocked
                ? 'Resume Matchmaking Queue'
                : 'Pause Matchmaking Queue'
              : 'Force Stop All Active Matches & Clear Queue'
        }
        description={
          pendingOverride === 'login'
            ? serverState.loginBlocked
              ? 'Restores incoming player sign-ins immediately.'
              : 'Prevents all new player sign-ins while currently connected players remain online.'
            : pendingOverride === 'queue'
              ? serverState.matchmakingBlocked
                ? 'Resumes PvP matchmaking queue intake for all players.'
                : 'Pauses matchmaking queue intake; active battles finish normally.'
              : `Immediately terminates all ${inUsePortsCount} live match server processes and clears the matchmaking queue.`
        }
        severity={pendingOverride === 'forceStop' ? 'CRITICAL' : 'HIGH'}
        requireKeyword={pendingOverride === 'forceStop' ? 'STOP ALL' : undefined}
        actionLabel={
          pendingOverride === 'login'
            ? serverState.loginBlocked
              ? 'Re-Open Logins'
              : 'Block Logins'
            : pendingOverride === 'queue'
              ? serverState.matchmakingBlocked
                ? 'Resume Queue'
                : 'Pause Queue'
              : 'Force Stop All'
        }
        loading={Boolean(loadingAction)}
        error={overrideError}
        onCancel={() => {
          setPendingOverride(null);
          setOverrideError(null);
        }}
        onConfirm={executePendingOverride}
      />
    </ConsolePage>
  );
};

export default InfrastructureOps;
