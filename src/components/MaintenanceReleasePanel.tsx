import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  CalendarClock,
  CheckCircle2,
  Clock,
  Database,
  FileEdit,
  Gift,
  History,
  Lock,
  Play,
  Power,
  RefreshCw,
  Rocket,
  Sliders,
  UserX,
  Users,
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
import { NumberInput } from '@astryxdesign/core/NumberInput';
import { SegmentedControl, SegmentedControlItem } from '@astryxdesign/core/SegmentedControl';
import { Selector, type SelectorOptionData } from '@astryxdesign/core/Selector';
import { Text } from '@astryxdesign/core/Text';
import { TextArea } from '@astryxdesign/core/TextArea';
import { TextInput } from '@astryxdesign/core/TextInput';
import { VStack } from '@astryxdesign/core/VStack';
import {
  cancelMaintenanceSchedule,
  forceKickMaintenance,
  launchServerAfterMaintenance,
  publishMaintenancePatch,
  scheduleMaintenance,
  startMaintenanceDrain,
} from '../services/balanceService';
import type {
  BalancePatchDraft,
  GameVersionConfig,
  MaintenanceCycle,
  MaintenanceStatusResponse,
} from '../types';

type MaintenanceStage = 1 | 2 | 3 | 4;
type MaintenanceModeChoice = 'VERSION_UPDATE' | 'MAINTENANCE_ONLY';

const MAX_WAIT_OPTIONS: SelectorOptionData[] = [
  { value: '5', label: '5 minutes' },
  { value: '15', label: '15 minutes' },
  { value: '30', label: '30 minutes' },
  { value: '45', label: '45 minutes' },
  { value: '60', label: '60 minutes (1 hour)' },
];

export interface MaintenanceReleasePanelProps {
  currentVersion: GameVersionConfig | null;
  activeDraft: BalancePatchDraft | null;
  maintenanceStatus: MaintenanceStatusResponse | null;
  canManageBalance: boolean;
  onRefreshAll: () => Promise<void>;
  onConfigBalanceStats: () => void;
  onOpenGameContent: () => void;
  onOpenPendingChanges: () => void;
}

function formatDateTime(iso?: string | null): string {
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

function formatCountdown(seconds: number | null): string {
  if (seconds === null || seconds < 0) return '—';
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${mins}m ${String(secs).padStart(2, '0')}s`;
}

function toLocalDatetimeInputValue(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function suggestNextVersion(current?: string): string {
  if (!current) return '0.914';
  const parts = current.trim().split('.');
  const last = Number(parts[parts.length - 1]);
  if (parts.length >= 2 && Number.isFinite(last)) {
    parts[parts.length - 1] = String(last + 1);
    return parts.join('.');
  }
  return `${current}.1`;
}

function formatDuration(startIso?: string | null, endIso?: string | null): string {
  if (!startIso || !endIso) return '—';
  const start = new Date(startIso).getTime();
  const end = new Date(endIso).getTime();
  if (Number.isNaN(start) || Number.isNaN(end) || end < start) return '—';
  const mins = Math.max(1, Math.round((end - start) / 60000));
  if (mins < 60) return `${mins}m`;
  const hrs = Math.floor(mins / 60);
  const rem = mins % 60;
  return rem > 0 ? `${hrs}h ${rem}m` : `${hrs}h`;
}

function buildDefaultAdvanceNotice(maxWaitMins: number): string {
  return `Server maintenance is scheduled. Login and matchmaking will pause while active matches finish (up to ${maxWaitMins} minutes).`;
}

function getReadableCycleStatus(status: string): { label: string; variant: BadgeVariant } {
  if (status === 'MAINTENANCE_ACTIVE') return { label: 'In Maintenance', variant: 'error' };
  if (status === 'DRAINING') return { label: 'Waiting for Matches', variant: 'yellow' };
  if (status === 'SCHEDULED') return { label: 'Scheduled', variant: 'cyan' };
  if (status === 'COMPLETED') return { label: 'Completed', variant: 'success' };
  if (status === 'CANCELLED') return { label: 'Cancelled', variant: 'neutral' };
  return { label: 'Online', variant: 'success' };
}

export const MaintenanceReleasePanel: React.FC<MaintenanceReleasePanelProps> = ({
  currentVersion,
  activeDraft,
  maintenanceStatus,
  canManageBalance,
  onRefreshAll,
  onConfigBalanceStats,
  onOpenGameContent,
  onOpenPendingChanges,
}) => {
  const activeCycle = maintenanceStatus?.activeCycle ?? null;
  const cycleStatus = activeCycle?.status ?? 'IDLE';

  const [manualStage, setManualStage] = useState<MaintenanceStage | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [actionLoading, setActionLoading] = useState(false);
  const [feedback, setFeedback] = useState<{
    status: 'success' | 'error' | 'info' | 'warning';
    title: string;
    detail: string;
  } | null>(null);

  // Stage 1: Pre-maintenance schedule & advance notice
  const [scheduleTitle, setScheduleTitle] = useState('Scheduled Maintenance');
  const [scheduleTimeLocal, setScheduleTimeLocal] = useState(() =>
    toLocalDatetimeInputValue(new Date(Date.now() + 15 * 60 * 1000))
  );
  const [scheduleEndLocal, setScheduleEndLocal] = useState('');
  const [maxDrainMinutes, setMaxDrainMinutes] = useState(60);
  const [scheduleNotice, setScheduleNotice] = useState(() => buildDefaultAdvanceNotice(60));
  const [noticeEditedManually, setNoticeEditedManually] = useState(false);
  const [broadcastAdvanceNotice, setBroadcastAdvanceNotice] = useState(true);

  // Stage 3: Maintenance & Config (2 modes: Version Update vs Maintenance Only)
  const [modeChoice, setModeChoice] = useState<MaintenanceModeChoice>('VERSION_UPDATE');
  const [resetBalanceBaseline, setResetBalanceBaseline] = useState(false);
  const [targetVersionInput, setTargetVersionInput] = useState('');
  const [announcementTitle, setAnnouncementTitle] = useState('');
  const [patchNotes, setPatchNotes] = useState('');
  const [compensationGems, setCompensationGems] = useState(0);

  // Maintenance History Dialog
  const [historyDialogOpen, setHistoryDialogOpen] = useState(false);
  const [selectedHistoryCycle, setSelectedHistoryCycle] = useState<MaintenanceCycle | null>(null);

  const targetVersion =
    targetVersionInput || activeCycle?.targetVersion || suggestNextVersion(currentVersion?.latestVersion);
  const pendingDraftCount = activeDraft?.items?.length ?? 0;

  const suggestedStage: MaintenanceStage =
    cycleStatus === 'MAINTENANCE_ACTIVE'
      ? activeCycle?.patchPublished
        ? 4
        : 3
      : cycleStatus === 'SCHEDULED' || cycleStatus === 'DRAINING'
        ? 2
        : 1;
  const activeStage: MaintenanceStage = manualStage ?? suggestedStage;

  // Poll live player/queue/match counters every 4s while maintenance cycle is active
  useEffect(() => {
    if (cycleStatus === 'IDLE') return;
    const id = window.setInterval(() => {
      void onRefreshAll();
    }, 4000);
    return () => window.clearInterval(id);
  }, [cycleStatus, onRefreshAll]);

  // 1-second clock tick for live scheduled start / end countdown
  useEffect(() => {
    const needsTick =
      cycleStatus === 'SCHEDULED' ||
      ((cycleStatus === 'MAINTENANCE_ACTIVE' || cycleStatus === 'DRAINING') && Boolean(activeCycle?.scheduledEndUtc));
    if (!needsTick) return;
    const id = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => window.clearInterval(id);
  }, [cycleStatus, activeCycle?.scheduledEndUtc]);

  const secondsUntilStart =
    cycleStatus === 'SCHEDULED' && activeCycle?.scheduledStartUtc
      ? Math.max(0, Math.ceil((new Date(activeCycle.scheduledStartUtc).getTime() - nowMs) / 1000))
      : null;

  const secondsUntilEnd =
    (cycleStatus === 'MAINTENANCE_ACTIVE' || cycleStatus === 'DRAINING') && activeCycle?.scheduledEndUtc
      ? Math.max(0, Math.ceil((new Date(activeCycle.scheduledEndUtc).getTime() - nowMs) / 1000))
      : null;

  const handleSchedule = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsedDate = new Date(scheduleTimeLocal);
    if (Number.isNaN(parsedDate.getTime())) {
      setFeedback({ status: 'error', title: 'Invalid Time', detail: 'Pick a valid start time.' });
      return;
    }

    let scheduledEndIso: string | undefined;
    if (scheduleEndLocal.trim()) {
      const parsedEnd = new Date(scheduleEndLocal);
      if (Number.isNaN(parsedEnd.getTime())) {
        setFeedback({ status: 'error', title: 'Invalid End Time', detail: 'Pick a valid end time or leave it empty.' });
        return;
      }
      if (parsedEnd.getTime() <= parsedDate.getTime()) {
        setFeedback({ status: 'error', title: 'Invalid End Time', detail: 'End time must be later than start time.' });
        return;
      }
      scheduledEndIso = parsedEnd.toISOString();
    }

    setActionLoading(true);
    setFeedback(null);
    const res = await scheduleMaintenance({
      title: scheduleTitle.trim() || 'Scheduled Maintenance',
      noticeMessage: scheduleNotice.trim(),
      scheduledStartUtc: parsedDate.toISOString(),
      scheduledEndUtc: scheduledEndIso ?? null,
      maxDrainMinutes: Math.max(1, Math.min(180, Number(maxDrainMinutes) || 60)),
      broadcastAdvanceNotice,
    });
    setActionLoading(false);

    if (!res.data) {
      setFeedback({ status: 'error', title: 'Schedule Failed', detail: res.error || 'Could not schedule maintenance.' });
      return;
    }
    setFeedback({
      status: 'success',
      title: 'Maintenance Scheduled',
      detail: res.data.scheduledEndUtc
        ? `Starts at ${formatDateTime(res.data.scheduledStartUtc)} · Auto-ends at ${formatDateTime(res.data.scheduledEndUtc)} (Max wait: ${res.data.maxDrainMinutes}m).`
        : `Starts at ${formatDateTime(res.data.scheduledStartUtc)} (Max wait: ${res.data.maxDrainMinutes}m). Advance notice sent.`,
    });
    setManualStage(2);
    await onRefreshAll();
  };

  const handleStartNow = async () => {
    if (!activeCycle) return;
    setActionLoading(true);
    setFeedback(null);
    const res = await startMaintenanceDrain(activeCycle.id);
    setActionLoading(false);
    if (!res.data) {
      setFeedback({ status: 'error', title: 'Error', detail: res.error || 'Could not start maintenance.' });
      return;
    }
    if (res.data.status === 'MAINTENANCE_ACTIVE') {
      setManualStage(3);
      setFeedback({
        status: 'success',
        title: 'Entered Maintenance Mode',
        detail: `Queue cleared, 0 active matches, logged out ${res.data.kickedPlayerCount} player(s). Ready for Stage 3.`,
      });
    } else {
      setFeedback({
        status: 'warning',
        title: 'Waiting for Active Matches',
        detail: `Login & matchmaking locked, queue cleared. Waiting up to ${res.data.maxDrainMinutes}m for ongoing matches.`,
      });
    }
    await onRefreshAll();
  };

  const handleStopAndKickNow = async () => {
    if (!activeCycle) return;
    setActionLoading(true);
    setFeedback(null);
    const res = await forceKickMaintenance(activeCycle.id);
    setActionLoading(false);
    if (!res.data) {
      setFeedback({ status: 'error', title: 'Error', detail: res.error || 'Action failed.' });
      return;
    }
    setManualStage(3);
    setFeedback({
      status: 'success',
      title: 'Entered Maintenance Mode',
      detail: `Stopped ${res.data.forceStoppedMatchCount} match(es) and logged out ${res.data.kickedPlayerCount} player(s).`,
    });
    await onRefreshAll();
  };

  const handleCancel = async () => {
    if (!activeCycle) return;
    setActionLoading(true);
    setFeedback(null);
    const res = await cancelMaintenanceSchedule(activeCycle.id);
    setActionLoading(false);
    if (!res.data) {
      setFeedback({ status: 'error', title: 'Error', detail: res.error || 'Could not cancel.' });
      return;
    }
    setManualStage(1);
    setFeedback({ status: 'info', title: 'Cancelled', detail: 'Scheduled maintenance was cancelled.' });
    await onRefreshAll();
  };

  const handleCompleteMaintenance = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeCycle) return;
    const isVersionUpdate = modeChoice === 'VERSION_UPDATE';
    if (isVersionUpdate && !targetVersion.trim()) {
      setFeedback({ status: 'error', title: 'Version Required', detail: 'Enter the new version number.' });
      return;
    }

    setActionLoading(true);
    setFeedback(null);
    const res = await publishMaintenancePatch(activeCycle.id, {
      updateGameVersion: isVersionUpdate,
      resetBalanceBaseline: !isVersionUpdate && resetBalanceBaseline,
      targetVersion: isVersionUpdate ? targetVersion.trim() : currentVersion?.latestVersion || '',
      downloadUrl: '',
      patchNotes: patchNotes.trim(),
      announcementTitle: announcementTitle.trim() || undefined,
      applyActiveDraft: pendingDraftCount > 0,
      compensationGems: Math.max(0, Number(compensationGems) || 0),
    });
    setActionLoading(false);

    if (!res.data) {
      setFeedback({ status: 'error', title: 'Action Failed', detail: res.error || 'Could not complete maintenance config.' });
      return;
    }

    setManualStage(4);
    setFeedback({
      status: 'success',
      title: isVersionUpdate
        ? `Version v${res.data.gameVersion.latestVersion} Published`
        : 'Maintenance Notice & Reward Sent',
      detail: isVersionUpdate
        ? `Archived old report, enforced required update v${res.data.gameVersion.latestVersion}, gifted ${res.data.compensationRecipients} player(s). Ready to reopen server.`
        : `Kept current version v${res.data.gameVersion.latestVersion} (no client update required), sent notice & gifted ${res.data.compensationRecipients} player(s). Ready to reopen server.`,
    });
    await onRefreshAll();
  };

  const handleReopenServer = async () => {
    if (!activeCycle) return;
    setActionLoading(true);
    setFeedback(null);
    const res = await launchServerAfterMaintenance(activeCycle.id);
    setActionLoading(false);
    if (!res.data) {
      setFeedback({ status: 'error', title: 'Error', detail: res.error || 'Could not reopen server.' });
      return;
    }
    setManualStage(1);
    setFeedback({
      status: 'success',
      title: 'Server Restored',
      detail: 'All services are open again. Players can now log in normally.',
    });
    await onRefreshAll();
  };

  const statusBadge = getReadableCycleStatus(cycleStatus);
  const onlineCount = maintenanceStatus?.onlinePlayersCount ?? 0;
  const inLobbyCount = maintenanceStatus?.inLobbyPlayersCount ?? 0;
  const queuedCount = maintenanceStatus?.queuedPlayersCount ?? 0;
  const activeMatchCount = maintenanceStatus?.activeMatchesCount ?? 0;

  return (
    <VStack gap={3}>
      {feedback && (
        <Banner status={feedback.status} title={feedback.title} description={feedback.detail} />
      )}

      {/* LIVE SERVICE STATUS & PLAYER COUNTERS OVERVIEW */}
      <Card padding={3}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <HStack gap={2} vAlign="center" wrap="wrap">
            <Text size="xsm" weight="semibold" color="secondary">
              SERVICES:
            </Text>
            <Badge
              label={`Login: ${maintenanceStatus?.loginBlocked ? 'Blocked' : 'Open'}`}
              variant={maintenanceStatus?.loginBlocked ? 'error' : 'success'}
            />
            <Badge
              label={`Queue: ${maintenanceStatus?.matchmakingBlocked ? 'Paused' : 'Open'}`}
              variant={maintenanceStatus?.matchmakingBlocked ? 'error' : 'success'}
            />
            <Badge
              label={`Gacha: ${maintenanceStatus?.enableGachaSummons ?? true ? 'Open' : 'Paused'}`}
              variant={maintenanceStatus?.enableGachaSummons ?? true ? 'success' : 'neutral'}
            />
            <Badge
              label={`Store: ${maintenanceStatus?.enableTopUpStore ?? true ? 'Open' : 'Paused'}`}
              variant={maintenanceStatus?.enableTopUpStore ?? true ? 'success' : 'neutral'}
            />
          </HStack>

          <HStack gap={2} vAlign="center" wrap="wrap">
            <HStack gap={1} vAlign="center">
              <Icon icon={Users} size="xsm" color="secondary" />
              <Text type="code" size="xsm" hasTabularNumbers>
                Online: <strong>{onlineCount}</strong> (Lobby {inLobbyCount}) · Queue:{' '}
                <strong>{queuedCount}</strong> · Matches: <strong>{activeMatchCount}</strong>
              </Text>
            </HStack>
            <Button
              variant="secondary"
              size="sm"
              label={`History (${maintenanceStatus?.recentCycles?.length ?? 0})`}
              icon={<Icon icon={History} />}
              onClick={() => {
                setSelectedHistoryCycle(null);
                setHistoryDialogOpen(true);
              }}
            />
            <Button
              variant="ghost"
              size="sm"
              label="Sync"
              icon={<Icon icon={RefreshCw} />}
              isDisabled={actionLoading}
              onClick={() => void onRefreshAll()}
            />
          </HStack>
        </div>
      </Card>

      {/* 4-PHASE STEPPER */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
        {[
          {
            stage: 1 as MaintenanceStage,
            title: '1. Pre-maintenance',
            meta: activeCycle ? `Scheduled` : 'Schedule & Notify',
            done: Boolean(activeCycle),
          },
          {
            stage: 2 as MaintenanceStage,
            title: '2. Maintenance Mode',
            meta: statusBadge.label,
            done: cycleStatus === 'MAINTENANCE_ACTIVE',
          },
          {
            stage: 3 as MaintenanceStage,
            title: '3. Maintenance & Config',
            meta: activeCycle?.patchPublished ? 'Completed' : 'Config · Reward · Notice',
            done: Boolean(activeCycle?.patchPublished),
          },
          {
            stage: 4 as MaintenanceStage,
            title: '4. Service Restoration',
            meta: cycleStatus === 'IDLE' ? 'Server Online' : 'Reopen Server',
            done: false,
          },
        ].map((item) => {
          const isActive = activeStage === item.stage;
          return (
            <button
              key={item.stage}
              type="button"
              onClick={() => setManualStage(item.stage)}
              className={`flex items-center justify-between gap-2 rounded-lg border px-3 py-2.5 text-left transition-colors ${
                isActive
                  ? 'border-amber-500 bg-[var(--color-surface-subtle)] shadow-xs'
                  : 'border-[var(--color-border-subtle)] bg-[var(--color-background-card)] hover:bg-[var(--color-surface-subtle)]'
              }`}
            >
              <div className="flex flex-col gap-0.5 min-w-0">
                <Text size="sm" weight={isActive ? 'semibold' : 'medium'}>
                  {item.title}
                </Text>
                <Text size="xsm" color="secondary">
                  {item.meta}
                </Text>
              </div>
              {item.done ? (
                <Icon icon={CheckCircle2} size="sm" color="accent" />
              ) : (
                <Badge label={`#${item.stage}`} variant={isActive ? 'yellow' : 'neutral'} />
              )}
            </button>
          );
        })}
      </div>

      {/* STAGE 1: PRE-MAINTENANCE (SCHEDULE & ADVANCE NOTICE) */}
      {activeStage === 1 && (
        <Card padding={4}>
          {activeCycle ? (
            <VStack gap={3}>
              <HStack gap={2} vAlign="center" hAlign="between" wrap="wrap">
                <HStack gap={2} vAlign="center">
                  <Icon icon={CalendarClock} size="sm" color="accent" />
                  <Heading level={4}>Active Maintenance Cycle</Heading>
                  <Badge label={statusBadge.label} variant={statusBadge.variant} />
                </HStack>
                <Button
                  variant="primary"
                  size="sm"
                  label="Go to Stage 2 · Maintenance Mode"
                  icon={<Icon icon={ArrowRight} />}
                  onClick={() => setManualStage(2)}
                />
              </HStack>
              <Text size="sm" color="secondary">
                {activeCycle.title} · Scheduled {formatDateTime(activeCycle.scheduledStartUtc)}
                {activeCycle.scheduledEndUtc ? ` → ${formatDateTime(activeCycle.scheduledEndUtc)} (auto-reopen)` : ''} · Max wait {activeCycle.maxDrainMinutes}m.
              </Text>
            </VStack>
          ) : (
            <form onSubmit={(e) => void handleSchedule(e)}>
              <VStack gap={3}>
                <HStack gap={2} vAlign="center">
                  <Icon icon={CalendarClock} size="sm" color="accent" />
                  <Heading level={4}>1. Pre-maintenance · Schedule &amp; Notify Players</Heading>
                </HStack>

                <Grid columns={{ minWidth: 190 }} gap={3}>
                  <TextInput
                    label="Title"
                    value={scheduleTitle}
                    onChange={setScheduleTitle}
                    isDisabled={!canManageBalance || actionLoading}
                    width="100%"
                  />
                  <label className="flex flex-col gap-1 text-xs font-medium text-[var(--color-text-secondary)]">
                    <span>Start Time (Local)</span>
                    <input
                      type="datetime-local"
                      value={scheduleTimeLocal}
                      onChange={(e) => setScheduleTimeLocal(e.target.value)}
                      disabled={!canManageBalance || actionLoading}
                      className="h-9 rounded-md border border-[var(--color-border-subtle)] bg-[var(--color-background-card)] px-2.5 text-sm text-[var(--color-text-primary)]"
                    />
                  </label>
                  <div className="flex flex-col gap-1">
                    <label className="flex flex-col gap-1 text-xs font-medium text-[var(--color-text-secondary)]">
                      <span>End Time (Optional)</span>
                      <input
                        type="datetime-local"
                        value={scheduleEndLocal}
                        min={scheduleTimeLocal}
                        onChange={(e) => setScheduleEndLocal(e.target.value)}
                        disabled={!canManageBalance || actionLoading}
                        className="h-9 rounded-md border border-[var(--color-border-subtle)] bg-[var(--color-background-card)] px-2.5 text-sm text-[var(--color-text-primary)]"
                      />
                    </label>
                    <Text size="xsm" color="secondary">
                      Leave empty to reopen manually; if set, server auto-reopens at this time.
                    </Text>
                  </div>
                  <div className="flex flex-col gap-1">
                    <Selector
                      label="Max Match Wait (After Start)"
                      options={MAX_WAIT_OPTIONS}
                      value={String(maxDrainMinutes)}
                      onChange={(val) => {
                        const mins = Number(val) || 60;
                        setMaxDrainMinutes(mins);
                        if (!noticeEditedManually) {
                          setScheduleNotice(buildDefaultAdvanceNotice(mins));
                        }
                      }}
                      isDisabled={!canManageBalance || actionLoading}
                      width="100%"
                    />
                    <Text size="xsm" color="secondary">
                      Max time to wait for active matches to finish after maintenance starts.
                    </Text>
                  </div>
                </Grid>

                <TextArea
                  label="Advance Notice to Players (Sent Exactly as Written)"
                  value={scheduleNotice}
                  onChange={(val) => {
                    setNoticeEditedManually(true);
                    setScheduleNotice(val);
                  }}
                  rows={2}
                  isDisabled={!canManageBalance || actionLoading}
                  width="100%"
                />

                <HStack gap={2} vAlign="center" hAlign="between" wrap="wrap">
                  <CheckboxInput
                    label="Send advance maintenance notification to all players now"
                    value={broadcastAdvanceNotice}
                    onChange={setBroadcastAdvanceNotice}
                    isDisabled={!canManageBalance || actionLoading}
                  />
                  <Button
                    type="submit"
                    variant="primary"
                    size="sm"
                    label="Schedule Maintenance"
                    icon={<Icon icon={CalendarClock} />}
                    isLoading={actionLoading}
                    isDisabled={!canManageBalance}
                  />
                </HStack>
              </VStack>
            </form>
          )}
        </Card>
      )}

      {/* STAGE 2: MAINTENANCE MODE (LOCK, CLEAR QUEUE, WAIT/STOP MATCHES, FORCE LOGOUT) */}
      {activeStage === 2 && (
        <Card padding={4}>
          {!activeCycle ? (
            <EmptyState
              icon={<Icon icon={Clock} size="lg" color="secondary" />}
              title="No maintenance scheduled yet"
              description="Schedule maintenance in Stage 1 first before locking login and matchmaking."
              actions={
                <Button
                  variant="primary"
                  size="sm"
                  label="Go to Stage 1 · Pre-maintenance"
                  onClick={() => setManualStage(1)}
                />
              }
            />
          ) : (
            <VStack gap={3}>
              <HStack gap={2} vAlign="center" hAlign="between" wrap="wrap">
                <HStack gap={2} vAlign="center">
                  <Icon icon={Lock} size="sm" color="accent" />
                  <Heading level={4}>2. Maintenance Mode · Lock &amp; Clear Players</Heading>
                  <Badge label={statusBadge.label} variant={statusBadge.variant} />
                </HStack>
                {cycleStatus === 'SCHEDULED' && secondsUntilStart !== null && (
                  <Badge
                    label={
                      secondsUntilStart > 0
                        ? `Starts in ${formatCountdown(secondsUntilStart)}`
                        : 'Starting automatically...'
                    }
                    variant="cyan"
                  />
                )}
                {cycleStatus === 'DRAINING' && (
                  <Badge
                    label={`Wait left: ${formatCountdown(maintenanceStatus?.remainingDrainSeconds ?? null)}`}
                    variant="yellow"
                  />
                )}
              </HStack>

              {/* LIVE COUNTERS GRID */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <Card variant="muted" padding={3}>
                  <div className="flex flex-col gap-0.5">
                    <Text size="xsm" color="secondary">Online Players</Text>
                    <Text size="sm" weight="semibold" hasTabularNumbers>{onlineCount}</Text>
                  </div>
                </Card>
                <Card variant="muted" padding={3}>
                  <div className="flex flex-col gap-0.5">
                    <Text size="xsm" color="secondary">In Queue</Text>
                    <Text size="sm" weight="semibold" hasTabularNumbers>{queuedCount}</Text>
                  </div>
                </Card>
                <Card variant="muted" padding={3}>
                  <div className="flex flex-col gap-0.5">
                    <Text size="xsm" color="secondary">Active Matches</Text>
                    <Text size="sm" weight="semibold" hasTabularNumbers>{activeMatchCount}</Text>
                  </div>
                </Card>
                <Card variant="muted" padding={3}>
                  <div className="flex flex-col gap-0.5">
                    <Text size="xsm" color="secondary">Players Logged Out</Text>
                    <Text size="sm" weight="semibold" hasTabularNumbers>{activeCycle.kickedPlayerCount}</Text>
                  </div>
                </Card>
              </div>

              <Card variant="muted" padding={3}>
                <VStack gap={2}>
                  <Text size="sm" color="secondary">
                    {cycleStatus === 'SCHEDULED' &&
                      `Server is still ONLINE. Maintenance will start automatically at ${formatDateTime(activeCycle.scheduledStartUtc)} (Login, Queue, Gacha & Store will lock automatically).`}
                    {cycleStatus === 'DRAINING' &&
                      `Login, Matchmaking, Gacha & Store are locked and Entry Queue is cleared. Waiting for ${activeMatchCount} match(es) to finish (max ${activeCycle.maxDrainMinutes}m), or stop immediately below.`}
                    {cycleStatus === 'MAINTENANCE_ACTIVE' &&
                      `Server is empty and in Maintenance Mode (0 active matches · ${activeCycle.kickedPlayerCount} player(s) logged out). Proceed to Stage 3.`}
                  </Text>
                  {cycleStatus === 'SCHEDULED' && (
                    <HStack gap={2} vAlign="center" wrap="wrap">
                      <Text size="xsm" color="secondary">Auto Reminders:</Text>
                      <Badge
                        label={`24h Notice: ${activeCycle.notification24hSentAtUtc ? 'Sent' : 'Pending'}`}
                        variant={activeCycle.notification24hSentAtUtc ? 'success' : 'neutral'}
                      />
                      <Badge
                        label={`15m Notice: ${activeCycle.notification15mSentAtUtc ? 'Sent' : 'Pending'}`}
                        variant={activeCycle.notification15mSentAtUtc ? 'success' : 'neutral'}
                      />
                    </HStack>
                  )}
                </VStack>
              </Card>

              <HStack gap={2} hAlign="end" wrap="wrap">
                {cycleStatus === 'SCHEDULED' && canManageBalance && (
                  <>
                    <Button
                      variant="ghost"
                      size="sm"
                      label="Start Early (Emergency)"
                      icon={<Icon icon={Lock} />}
                      isLoading={actionLoading}
                      onClick={() => void handleStartNow()}
                    />
                    <Button
                      variant="secondary"
                      size="sm"
                      label="Cancel Schedule"
                      isDisabled={actionLoading}
                      onClick={() => void handleCancel()}
                    />
                  </>
                )}
                {cycleStatus === 'DRAINING' && canManageBalance && (
                  <Button
                    variant="primary"
                    size="sm"
                    label="Stop Matches & Kick All Now"
                    icon={<Icon icon={UserX} />}
                    isLoading={actionLoading}
                    onClick={() => void handleStopAndKickNow()}
                  />
                )}
                {cycleStatus === 'MAINTENANCE_ACTIVE' && (
                  <Button
                    variant="primary"
                    size="sm"
                    label="Next: Maintenance & Config"
                    icon={<Icon icon={ArrowRight} />}
                    onClick={() => setManualStage(3)}
                  />
                )}
              </HStack>
            </VStack>
          )}
        </Card>
      )}

      {/* STAGE 3: MAINTENANCE & CONFIG (DIRECT CONFIG + VERSION UPDATE OR MAINTENANCE ONLY + REWARD & NOTICE) */}
      {activeStage === 3 && (
        <Card padding={4}>
          {cycleStatus !== 'MAINTENANCE_ACTIVE' || !activeCycle ? (
            <EmptyState
              icon={<Icon icon={Lock} size="lg" color="secondary" />}
              title="Enter Maintenance Mode first"
              description="Lock login, clear queue, and log out all players in Stage 2 before configuring or publishing."
              actions={
                <Button
                  variant="primary"
                  size="sm"
                  label="Go to Stage 2 · Maintenance Mode"
                  onClick={() => setManualStage(2)}
                />
              }
            />
          ) : (
            <form onSubmit={(e) => void handleCompleteMaintenance(e)}>
              <VStack gap={3}>
                <HStack gap={2} vAlign="center" hAlign="between" wrap="wrap">
                  <HStack gap={2} vAlign="center">
                    <Icon icon={Sliders} size="sm" color="accent" />
                    <Heading level={4}>3. Maintenance &amp; Config</Heading>
                    {activeCycle.patchPublished && <Badge label="Completed" variant="success" />}
                  </HStack>
                  <HStack gap={2} vAlign="center" wrap="wrap">
                    <Button
                      variant="primary"
                      size="sm"
                      label="Config in Balance Stats"
                      icon={<Icon icon={FileEdit} />}
                      onClick={onConfigBalanceStats}
                    />
                    {pendingDraftCount > 0 && (
                      <Button
                        variant="secondary"
                        size="sm"
                        label={`Pending Changes (${pendingDraftCount})`}
                        icon={<Icon icon={FileEdit} />}
                        onClick={onOpenPendingChanges}
                      />
                    )}
                    <Button
                      variant="secondary"
                      size="sm"
                      label="Game Content"
                      icon={<Icon icon={Database} />}
                      onClick={onOpenGameContent}
                    />
                  </HStack>
                </HStack>

                {/* MODE SELECTOR: WITH OR WITHOUT VERSION UPDATE */}
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-surface-subtle)] px-3 py-2">
                  <Text size="sm" weight="medium">
                    Maintenance Type:
                  </Text>
                  <SegmentedControl
                    label="Maintenance Type"
                    size="sm"
                    value={modeChoice}
                    onChange={(val) => setModeChoice(val as MaintenanceModeChoice)}
                  >
                    <SegmentedControlItem value="VERSION_UPDATE" label="Update Game Version" />
                    <SegmentedControlItem value="MAINTENANCE_ONLY" label="Maintenance Only (No Update)" />
                  </SegmentedControl>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
                  {/* LEFT 2 COLS: VERSION (IF APPLICABLE) & POST-MAINTENANCE NOTICE */}
                  <div className="lg:col-span-2 flex flex-col gap-3">
                    {modeChoice === 'VERSION_UPDATE' ? (
                      <VStack gap={1.5}>
                        <TextInput
                          label="New Version (Required Update · Min = Latest)"
                          value={targetVersion}
                          onChange={setTargetVersionInput}
                          placeholder="e.g. 0.914"
                          isDisabled={!canManageBalance || activeCycle.patchPublished || actionLoading}
                          width="100%"
                        />
                        <Text type="code" size="xsm" color="secondary">
                          Download URL: Fixed automatically to GitHub Latest (Pactkeeper-windows.zip)
                        </Text>
                      </VStack>
                    ) : (
                      <Card variant="muted" padding={3}>
                        <VStack gap={2}>
                          <Text size="sm" weight="medium">
                            Keep current version v{currentVersion?.latestVersion || '—'} — players will not need to download a new build, and all balance stats for this version remain intact.
                          </Text>
                          <CheckboxInput
                            label="Save a balance checkpoint report (preserves all current version stats)"
                            value={resetBalanceBaseline}
                            onChange={setResetBalanceBaseline}
                            isDisabled={!canManageBalance || activeCycle.patchPublished || actionLoading}
                          />
                        </VStack>
                      </Card>
                    )}

                    <TextInput
                      label="Post-Maintenance Letter Title (Optional)"
                      value={announcementTitle}
                      onChange={setAnnouncementTitle}
                      placeholder={
                        modeChoice === 'VERSION_UPDATE'
                          ? `Version ${targetVersion} Update Notes`
                          : 'Maintenance Completed'
                      }
                      isDisabled={!canManageBalance || activeCycle.patchPublished || actionLoading}
                      width="100%"
                    />

                    <TextArea
                      label="Post-Maintenance Details (Sent to All Players)"
                      value={patchNotes}
                      onChange={setPatchNotes}
                      placeholder={
                        modeChoice === 'VERSION_UPDATE'
                          ? 'Summarize balance adjustments, fixes, and update notes...'
                          : 'Summarize maintenance changes or fixes completed...'
                      }
                      rows={4}
                      isDisabled={!canManageBalance || activeCycle.patchPublished || actionLoading}
                      width="100%"
                    />
                  </div>

                  {/* RIGHT COL: OPTIONAL SERVER COMPENSATION */}
                  <div className="flex flex-col gap-3">
                    <Card variant="muted" padding={3}>
                      <VStack gap={2}>
                        <HStack gap={1.5} vAlign="center">
                          <Icon icon={Gift} size="sm" color="accent" />
                          <Text size="sm" weight="semibold">Claimable Mail Reward (Optional)</Text>
                        </HStack>
                        <Text size="xsm" color="secondary">
                          Attached as claimable Gems in the post-maintenance mail. Players can read the letter and choose when to claim.
                        </Text>
                        <NumberInput
                          label="Gems (0 = None)"
                          value={compensationGems}
                          min={0}
                          onChange={(val) => setCompensationGems(Number(val ?? 0))}
                          isDisabled={!canManageBalance || activeCycle.patchPublished || actionLoading}
                          width="100%"
                        />
                      </VStack>
                    </Card>
                  </div>
                </div>

                <Divider />

                <HStack gap={2} vAlign="center" hAlign="between" wrap="wrap">
                  <Text size="xsm" color="secondary">
                    {modeChoice === 'VERSION_UPDATE'
                      ? `Archives old stats report and enforces v${targetVersion} for all players.`
                      : `Keeps v${currentVersion?.latestVersion || '—'} active and sends post-maintenance letter + reward.`}
                  </Text>
                  <HStack gap={2}>
                    <Button
                      type="submit"
                      variant="primary"
                      size="sm"
                      label={
                        activeCycle.patchPublished
                          ? 'Completed ✓'
                          : modeChoice === 'VERSION_UPDATE'
                            ? 'Publish Version & Send Letter'
                            : 'Send Letter & Reward'
                      }
                      icon={<Icon icon={Rocket} />}
                      isLoading={actionLoading}
                      isDisabled={!canManageBalance || activeCycle.patchPublished}
                    />
                    <Button
                      variant="secondary"
                      size="sm"
                      label="Next: Restore Server"
                      icon={<Icon icon={ArrowRight} />}
                      onClick={() => setManualStage(4)}
                    />
                  </HStack>
                </HStack>
              </VStack>
            </form>
          )}
        </Card>
      )}

      {/* STAGE 4: SERVICE RESTORATION (REOPEN SERVER) */}
      {activeStage === 4 && (
        <Card padding={4}>
          {cycleStatus !== 'MAINTENANCE_ACTIVE' && cycleStatus !== 'DRAINING' ? (
            <EmptyState
              icon={<Icon icon={CheckCircle2} size="lg" color="accent" />}
              title="Server is already online"
              description="All services (Login, Matchmaking, Gacha, Store) are currently open for players."
              actions={
                <Button
                  variant="secondary"
                  size="sm"
                  label="Back to Stage 1"
                  onClick={() => setManualStage(1)}
                />
              }
            />
          ) : (
            <VStack gap={3}>
              <HStack gap={2} vAlign="center" hAlign="between" wrap="wrap">
                <HStack gap={2} vAlign="center">
                  <Icon icon={Power} size="sm" color="accent" />
                  <Heading level={4}>4. Service Restoration · Reopen Server</Heading>
                </HStack>
                {activeCycle?.scheduledEndUtc && (
                  <Badge
                    label={
                      secondsUntilEnd !== null && secondsUntilEnd > 0
                        ? `Auto-reopen in ${formatCountdown(secondsUntilEnd)}`
                        : 'Auto-reopening...'
                    }
                    variant="cyan"
                  />
                )}
              </HStack>
              <Text size="sm" color="secondary">
                Reopening the server unlocks Login, restores Matchmaking Queue, disables Maintenance Mode, and ends this maintenance cycle.
                {activeCycle?.scheduledEndUtc
                  ? ` Scheduled auto-reopen: ${formatDateTime(activeCycle.scheduledEndUtc)} (or click below to reopen immediately).`
                  : ''}
              </Text>
              <HStack gap={2} hAlign="end">
                <Button
                  variant="primary"
                  size="sm"
                  label="Reopen Server Now"
                  icon={<Icon icon={Play} />}
                  isLoading={actionLoading}
                  isDisabled={!canManageBalance}
                  onClick={() => void handleReopenServer()}
                />
              </HStack>
            </VStack>
          )}
        </Card>
      )}

      {/* MAINTENANCE HISTORY DIALOG */}
      <Dialog
        isOpen={historyDialogOpen}
        onOpenChange={setHistoryDialogOpen}
        purpose="form"
        width={760}
        maxHeight="86dvh"
      >
        <VStack gap={3}>
          <DialogHeader
            title={
              selectedHistoryCycle
                ? `Maintenance Details · ${selectedHistoryCycle.title}`
                : `Maintenance History (${maintenanceStatus?.recentCycles?.length ?? 0})`
            }
            subtitle={
              selectedHistoryCycle
                ? `${formatDateTime(selectedHistoryCycle.drainStartedAtUtc || selectedHistoryCycle.scheduledStartUtc)} → ${formatDateTime(selectedHistoryCycle.launchedAtUtc)} (${formatDuration(selectedHistoryCycle.drainStartedAtUtc || selectedHistoryCycle.scheduledStartUtc, selectedHistoryCycle.launchedAtUtc)})`
                : 'Audit log of past maintenance windows and exact actions performed during each window.'
            }
            startContent={<Icon icon={History} size="md" color="accent" />}
            onOpenChange={setHistoryDialogOpen}
          />

          {selectedHistoryCycle ? (
            <div className="max-h-[56dvh] overflow-y-auto pr-1 flex flex-col gap-3">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                <Card variant="muted" padding={2}>
                  <div className="flex flex-col gap-0.5">
                    <Text size="xsm" color="secondary">Type</Text>
                    <Text size="sm" weight="semibold">
                      {selectedHistoryCycle.updatedGameVersion
                        ? `v${selectedHistoryCycle.previousVersion} → v${selectedHistoryCycle.targetVersion}`
                        : `Maintenance Only (v${selectedHistoryCycle.targetVersion || selectedHistoryCycle.previousVersion})`}
                    </Text>
                  </div>
                </Card>
                <Card variant="muted" padding={2}>
                  <div className="flex flex-col gap-0.5">
                    <Text size="xsm" color="secondary">Players Logged Out</Text>
                    <Text size="sm" weight="semibold" hasTabularNumbers>
                      {selectedHistoryCycle.kickedPlayerCount}
                    </Text>
                  </div>
                </Card>
                <Card variant="muted" padding={2}>
                  <div className="flex flex-col gap-0.5">
                    <Text size="xsm" color="secondary">Claimable Reward</Text>
                    <Text size="sm" weight="semibold" hasTabularNumbers>
                      {selectedHistoryCycle.compensationGems > 0
                        ? `${selectedHistoryCycle.compensationGems} Gems`
                        : 'None'}
                    </Text>
                  </div>
                </Card>
                <Card variant="muted" padding={2}>
                  <div className="flex flex-col gap-0.5">
                    <Text size="xsm" color="secondary">Operators</Text>
                    <Text size="sm" weight="semibold">
                      {selectedHistoryCycle.launchedBy || selectedHistoryCycle.publishedBy || selectedHistoryCycle.scheduledBy}
                    </Text>
                  </div>
                </Card>
              </div>

              <VStack gap={1.5}>
                <Text size="sm" weight="semibold">
                  Actions Performed During Maintenance ({selectedHistoryCycle.performedActions.length})
                </Text>
                {selectedHistoryCycle.performedActions.length === 0 ? (
                  <Card variant="muted" padding={3}>
                    <Text size="sm" color="secondary">
                      No detailed config actions were recorded for this cycle.
                    </Text>
                  </Card>
                ) : (
                  <div className="rounded-lg border border-[var(--color-border-subtle)] overflow-x-auto">
                    <table className="w-full border-collapse text-left text-xs">
                      <thead className="border-b border-[var(--color-border-subtle)] bg-[var(--color-surface-subtle)] uppercase text-[var(--color-text-secondary)]">
                        <tr>
                          <th className="px-3 py-2">Time</th>
                          <th className="px-3 py-2">Category</th>
                          <th className="px-3 py-2">Target</th>
                          <th className="px-3 py-2">Details</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--color-border-subtle)]">
                        {selectedHistoryCycle.performedActions.map((act, idx) => (
                          <tr key={`${act.timestampUtc}-${idx}`}>
                            <td className="px-3 py-2 whitespace-nowrap font-mono">
                              {formatDateTime(act.timestampUtc)}
                            </td>
                            <td className="px-3 py-2 whitespace-nowrap">
                              <Badge label={act.category || 'Config'} variant="cyan" />
                            </td>
                            <td className="px-3 py-2 font-medium whitespace-nowrap">
                              {act.target || act.action}
                            </td>
                            <td className="px-3 py-2 text-[var(--color-text-secondary)]">
                              {act.summary || act.action}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </VStack>

              {selectedHistoryCycle.patchNotes && (
                <Card variant="muted" padding={3}>
                  <VStack gap={1}>
                    <Text size="xsm" weight="semibold" color="secondary">
                      Post-Maintenance Letter Sent:
                    </Text>
                    <Text size="sm">{selectedHistoryCycle.patchNotes}</Text>
                  </VStack>
                </Card>
              )}

              <HStack gap={2} hAlign="between">
                <Button
                  variant="secondary"
                  size="sm"
                  label="Back to List"
                  onClick={() => setSelectedHistoryCycle(null)}
                />
                <Button
                  variant="primary"
                  size="sm"
                  label="Close"
                  onClick={() => setHistoryDialogOpen(false)}
                />
              </HStack>
            </div>
          ) : (
            <div className="max-h-[56dvh] overflow-y-auto rounded-lg border border-[var(--color-border-subtle)]">
              {!maintenanceStatus?.recentCycles?.length ? (
                <EmptyState
                  icon={<Icon icon={History} size="lg" color="secondary" />}
                  title="No maintenance history yet"
                  description="Completed and cancelled maintenance cycles will appear here."
                />
              ) : (
                <table className="w-full border-collapse text-left text-sm">
                  <thead className="border-b border-[var(--color-border-subtle)] bg-[var(--color-surface-subtle)] text-xs uppercase text-[var(--color-text-secondary)]">
                    <tr>
                      <th className="px-3.5 py-2">Date &amp; Title</th>
                      <th className="px-3.5 py-2">Type</th>
                      <th className="px-3.5 py-2">Reward</th>
                      <th className="px-3.5 py-2">Status</th>
                      <th className="px-3.5 py-2 text-right">Details</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--color-border-subtle)]">
                    {maintenanceStatus.recentCycles.map((c) => {
                      const badge = getReadableCycleStatus(c.status);
                      return (
                        <tr key={c.id} className="hover:bg-[var(--color-surface-subtle)]">
                          <td className="px-3.5 py-2.5">
                            <div className="flex flex-col gap-0.5">
                              <Text size="sm" weight="semibold">{c.title}</Text>
                              <Text type="code" size="xsm" color="secondary">
                                {formatDateTime(c.scheduledStartUtc)} · {c.performedActions.length} action(s)
                              </Text>
                            </div>
                          </td>
                          <td className="px-3.5 py-2.5 whitespace-nowrap">
                            <Badge
                              label={
                                c.updatedGameVersion
                                  ? `Update v${c.targetVersion}`
                                  : 'Maintenance Only'
                              }
                              variant={c.updatedGameVersion ? 'yellow' : 'neutral'}
                            />
                          </td>
                          <td className="px-3.5 py-2.5 whitespace-nowrap font-mono text-xs">
                            {c.compensationGems > 0 ? `${c.compensationGems} Gems` : '—'}
                          </td>
                          <td className="px-3.5 py-2.5 whitespace-nowrap">
                            <Badge label={badge.label} variant={badge.variant} />
                          </td>
                          <td className="px-3.5 py-2.5 whitespace-nowrap text-right">
                            <Button
                              variant="secondary"
                              size="sm"
                              label="View"
                              onClick={() => setSelectedHistoryCycle(c)}
                            />
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
            </div>
          )}
        </VStack>
      </Dialog>
    </VStack>
  );
};
