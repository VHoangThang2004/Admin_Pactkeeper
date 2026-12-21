import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  CalendarClock,
  CheckCircle2,
  Clock,
  FileEdit,
  Gift,
  Lock,
  Play,
  Power,
  RefreshCw,
  Rocket,
  Sparkles,
  Trash2,
  UserX,
  Wrench,
} from 'lucide-react';
import { Badge, type BadgeVariant } from '@astryxdesign/core/Badge';
import { Banner } from '@astryxdesign/core/Banner';
import { Button } from '@astryxdesign/core/Button';
import { Card } from '@astryxdesign/core/Card';
import { CheckboxInput } from '@astryxdesign/core/CheckboxInput';
import { Divider } from '@astryxdesign/core/Divider';
import { EmptyState } from '@astryxdesign/core/EmptyState';
import { Grid } from '@astryxdesign/core/Grid';
import { HStack } from '@astryxdesign/core/HStack';
import { Heading } from '@astryxdesign/core/Heading';
import { Icon } from '@astryxdesign/core/Icon';
import { NumberInput } from '@astryxdesign/core/NumberInput';
import { Text } from '@astryxdesign/core/Text';
import { TextArea } from '@astryxdesign/core/TextArea';
import { TextInput } from '@astryxdesign/core/TextInput';
import { VStack } from '@astryxdesign/core/VStack';
import {
  cancelMaintenanceSchedule,
  discardBalanceDraft,
  forceKickMaintenance,
  launchServerAfterMaintenance,
  publishMaintenancePatch,
  removeBalanceDraftItem,
  scheduleMaintenance,
  startMaintenanceDrain,
} from '../services/balanceService';
import type {
  BalanceDraftItem,
  BalancePatchDraft,
  GameVersionConfig,
  MaintenanceStatusResponse,
} from '../types';

type ReleaseStep = 1 | 2 | 3;

export interface MaintenanceReleasePanelProps {
  currentVersion: GameVersionConfig | null;
  activeDraft: BalancePatchDraft | null;
  maintenanceStatus: MaintenanceStatusResponse | null;
  canManageBalance: boolean;
  onRefreshAll: () => Promise<void>;
  onGoToBalanceStats: () => void;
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

function describeDiff(item: BalanceDraftItem): string {
  const c = item.currentStats;
  const p = item.proposedStats;
  const changes: string[] = [];
  if (c.speed !== p.speed) changes.push(`Speed ${c.speed} → ${p.speed}`);
  if (c.maxSkillPoint !== p.maxSkillPoint) changes.push(`SP ${c.maxSkillPoint} → ${p.maxSkillPoint}`);
  if (c.damageMultiplier !== p.damageMultiplier) changes.push(`DMG ${c.damageMultiplier}% → ${p.damageMultiplier}%`);
  if (c.damageReduction !== p.damageReduction) changes.push(`DEF ${c.damageReduction}% → ${p.damageReduction}%`);
  if (c.maxHP !== p.maxHP) changes.push(`HP ${c.maxHP} → ${p.maxHP}`);
  return changes.join(', ') || 'No change';
}

function getPriorityBadge(tier: BalanceDraftItem['strategyTier']): { label: string; variant: BadgeVariant } {
  if (tier === 'HIGH_RISK_HP') return { label: 'HP Warning', variant: 'error' };
  if (tier === 'SCALING_DMG') return { label: 'Damage', variant: 'info' };
  return { label: 'Speed / SP', variant: 'success' };
}

function getReadableCycleStatus(status: string): { label: string; variant: BadgeVariant } {
  if (status === 'MAINTENANCE_ACTIVE') return { label: 'In Maintenance', variant: 'error' };
  if (status === 'DRAINING') return { label: 'Waiting for Matches', variant: 'yellow' };
  if (status === 'SCHEDULED') return { label: 'Scheduled', variant: 'cyan' };
  return { label: 'Online', variant: 'success' };
}

export const MaintenanceReleasePanel: React.FC<MaintenanceReleasePanelProps> = ({
  currentVersion,
  activeDraft,
  maintenanceStatus,
  canManageBalance,
  onRefreshAll,
  onGoToBalanceStats,
}) => {
  const activeCycle = maintenanceStatus?.activeCycle ?? null;
  const cycleStatus = activeCycle?.status ?? 'IDLE';

  const [manualStep, setManualStep] = useState<ReleaseStep | null>(null);
  const [actionLoading, setActionLoading] = useState(false);
  const [feedback, setFeedback] = useState<{
    status: 'success' | 'error' | 'info' | 'warning';
    title: string;
    detail: string;
  } | null>(null);

  // Step 2: Schedule form
  const [scheduleTitle, setScheduleTitle] = useState('Scheduled Maintenance');
  const [scheduleTimeLocal, setScheduleTimeLocal] = useState(() =>
    toLocalDatetimeInputValue(new Date(Date.now() + 15 * 60 * 1000))
  );
  const [maxDrainMinutes, setMaxDrainMinutes] = useState(60);
  const [scheduleNotice, setScheduleNotice] = useState(
    'Server maintenance is scheduled. Login and matchmaking will pause while active matches finish (up to 60 minutes).'
  );
  const [broadcastAdvanceNotice, setBroadcastAdvanceNotice] = useState(true);

  // Step 3: Publish & Reopen form
  const [checkedBackend, setCheckedBackend] = useState(false);
  const [checkedBuild, setCheckedBuild] = useState(false);
  const [targetVersionInput, setTargetVersionInput] = useState('');
  const [downloadUrlInput, setDownloadUrlInput] = useState('');
  const [announcementTitle, setAnnouncementTitle] = useState('');
  const [patchNotes, setPatchNotes] = useState('');
  const [applyActiveDraft, setApplyActiveDraft] = useState(true);
  const [compensationGems, setCompensationGems] = useState(0);
  const [compensationGold, setCompensationGold] = useState(0);

  const targetVersion =
    targetVersionInput || activeCycle?.targetVersion || suggestNextVersion(currentVersion?.latestVersion);
  const downloadUrl = downloadUrlInput || currentVersion?.downloadUrl || '';
  const draftItems = useMemo(() => activeDraft?.items ?? [], [activeDraft?.items]);

  // Default step follows live maintenance state unless user manually clicked another step
  const suggestedStep: ReleaseStep =
    cycleStatus === 'MAINTENANCE_ACTIVE'
      ? 3
      : cycleStatus === 'SCHEDULED' || cycleStatus === 'DRAINING'
        ? 2
        : 1;
  const activeStep: ReleaseStep = manualStep ?? suggestedStep;

  // Poll every 5s while Scheduled or Waiting for Matches
  useEffect(() => {
    if (cycleStatus !== 'SCHEDULED' && cycleStatus !== 'DRAINING') return;
    const id = window.setInterval(() => {
      void onRefreshAll();
    }, 5000);
    return () => window.clearInterval(id);
  }, [cycleStatus, onRefreshAll]);

  const handleAutoFillNotes = useCallback(() => {
    if (draftItems.length === 0) {
      setPatchNotes(`Version ${targetVersion} update.\n- Maintenance and required client update.`);
      return;
    }
    const lines = draftItems.map((item) => {
      const gradeTag = item.grade ? ` (Grade ${item.grade})` : '';
      return `- ${item.entityName}${gradeTag}: ${describeDiff(item)}`;
    });
    setPatchNotes(`Patch v${targetVersion} Changes:\n${lines.join('\n')}`);
  }, [draftItems, targetVersion]);

  const handleRemoveItem = async (itemId: string) => {
    if (!activeDraft) return;
    setActionLoading(true);
    const res = await removeBalanceDraftItem(activeDraft.id, itemId);
    setActionLoading(false);
    if (!res.data) {
      setFeedback({ status: 'error', title: 'Error', detail: res.error || 'Could not remove item.' });
      return;
    }
    await onRefreshAll();
  };

  const handleClearDraft = async () => {
    if (!activeDraft) return;
    setActionLoading(true);
    const res = await discardBalanceDraft(activeDraft.id);
    setActionLoading(false);
    if (!res.data) {
      setFeedback({ status: 'error', title: 'Error', detail: res.error || 'Could not clear changes.' });
      return;
    }
    setFeedback({ status: 'info', title: 'Cleared', detail: 'Pending changes discarded.' });
    await onRefreshAll();
  };

  const handleSchedule = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsedDate = new Date(scheduleTimeLocal);
    if (Number.isNaN(parsedDate.getTime())) {
      setFeedback({ status: 'error', title: 'Invalid Time', detail: 'Pick a valid start time.' });
      return;
    }

    setActionLoading(true);
    setFeedback(null);
    const res = await scheduleMaintenance({
      title: scheduleTitle.trim() || 'Scheduled Maintenance',
      noticeMessage: scheduleNotice.trim(),
      scheduledStartUtc: parsedDate.toISOString(),
      maxDrainMinutes: Math.max(1, Math.min(180, Number(maxDrainMinutes) || 60)),
      broadcastAdvanceNotice,
      linkedDraftId: activeDraft?.id,
      targetVersion: targetVersion.trim() || undefined,
    });
    setActionLoading(false);

    if (!res.data) {
      setFeedback({ status: 'error', title: 'Schedule Failed', detail: res.error || 'Could not schedule.' });
      return;
    }
    setFeedback({
      status: 'success',
      title: 'Maintenance Scheduled',
      detail: `Starts at ${formatDateTime(res.data.scheduledStartUtc)} (Max wait: ${res.data.maxDrainMinutes}m).`,
    });
    setManualStep(2);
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
      setManualStep(3);
      setFeedback({
        status: 'success',
        title: 'Server In Maintenance',
        detail: `0 active matches. Logged out ${res.data.kickedPlayerCount} player(s). Ready to publish version.`,
      });
    } else {
      setFeedback({
        status: 'warning',
        title: 'Waiting for Active Matches',
        detail: `Login & matchmaking paused. Waiting up to ${res.data.maxDrainMinutes}m for ongoing matches.`,
      });
    }
    await onRefreshAll();
  };

  const handleLogOutPlayersNow = async () => {
    if (!activeCycle) return;
    setActionLoading(true);
    setFeedback(null);
    const res = await forceKickMaintenance(activeCycle.id);
    setActionLoading(false);
    if (!res.data) {
      setFeedback({ status: 'error', title: 'Error', detail: res.error || 'Action failed.' });
      return;
    }
    setManualStep(3);
    setFeedback({
      status: 'success',
      title: 'Server In Maintenance',
      detail: `Ended ${res.data.forceStoppedMatchCount} match(es) and logged out ${res.data.kickedPlayerCount} player(s).`,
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
    setFeedback({ status: 'info', title: 'Cancelled', detail: 'Scheduled maintenance was cancelled.' });
    await onRefreshAll();
  };

  const handlePublish = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeCycle) return;
    if (!targetVersion.trim()) {
      setFeedback({ status: 'error', title: 'Version Required', detail: 'Enter the new version number.' });
      return;
    }

    setActionLoading(true);
    setFeedback(null);
    const res = await publishMaintenancePatch(activeCycle.id, {
      targetVersion: targetVersion.trim(),
      downloadUrl: downloadUrl.trim(),
      patchNotes: patchNotes.trim(),
      announcementTitle: announcementTitle.trim() || undefined,
      applyActiveDraft,
      compensationGems: Math.max(0, Number(compensationGems) || 0),
      compensationGold: Math.max(0, Number(compensationGold) || 0),
    });
    setActionLoading(false);

    if (!res.data) {
      setFeedback({ status: 'error', title: 'Publish Failed', detail: res.error || 'Could not publish version.' });
      return;
    }
    setFeedback({
      status: 'success',
      title: `Version v${res.data.gameVersion.latestVersion} Published`,
      detail: `Previous report archived, ${res.data.appliedDraftItems} change(s) applied, required update enabled. Click "2. Reopen Server" when ready.`,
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
    setManualStep(1);
    setFeedback({
      status: 'success',
      title: 'Server Reopened',
      detail: 'Login and matchmaking are open again. Players will be prompted to update to the latest version.',
    });
    await onRefreshAll();
  };

  const statusBadge = getReadableCycleStatus(cycleStatus);

  return (
    <VStack gap={3}>
      {feedback && (
        <Banner status={feedback.status} title={feedback.title} description={feedback.detail} />
      )}

      {/* GUIDED 3-STEP WIZARD HEADER */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
        {[
          {
            step: 1 as ReleaseStep,
            title: '1. Pending Changes',
            meta: `${draftItems.length} item${draftItems.length === 1 ? '' : 's'}`,
            done: cycleStatus === 'MAINTENANCE_ACTIVE',
          },
          {
            step: 2 as ReleaseStep,
            title: '2. Maintenance',
            meta: statusBadge.label,
            done: cycleStatus === 'MAINTENANCE_ACTIVE',
          },
          {
            step: 3 as ReleaseStep,
            title: '3. Publish & Reopen',
            meta: activeCycle?.patchPublished ? `v${activeCycle.targetVersion} ready` : 'Requires Maintenance',
            done: Boolean(activeCycle?.patchPublished),
          },
        ].map((item) => {
          const isActive = activeStep === item.step;
          return (
            <button
              key={item.step}
              type="button"
              onClick={() => setManualStep(item.step)}
              className={`flex items-center justify-between rounded-lg border px-3.5 py-2.5 text-left transition-colors ${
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
                <Badge label={`Step ${item.step}`} variant={isActive ? 'yellow' : 'neutral'} />
              )}
            </button>
          );
        })}
      </div>

      {/* STEP 1: PENDING CHANGES */}
      {activeStep === 1 && (
        <Card padding={4}>
          <VStack gap={3}>
            <HStack gap={2} vAlign="center" hAlign="between" wrap="wrap">
              <HStack gap={2} vAlign="center">
                <Icon icon={FileEdit} size="sm" color="accent" />
                <Heading level={4}>Pending Balance Changes</Heading>
                <Badge label={`${draftItems.length} pending`} variant={draftItems.length > 0 ? 'yellow' : 'neutral'} />
              </HStack>
              <HStack gap={2} vAlign="center">
                {activeDraft && draftItems.length > 0 && canManageBalance && (
                  <Button
                    variant="ghost"
                    size="sm"
                    label="Clear All"
                    icon={<Icon icon={Trash2} />}
                    isDisabled={actionLoading}
                    onClick={() => void handleClearDraft()}
                  />
                )}
                <Button
                  variant="primary"
                  size="sm"
                  label="Next: Maintenance"
                  icon={<Icon icon={ArrowRight} />}
                  onClick={() => setManualStep(2)}
                />
              </HStack>
            </HStack>

            {draftItems.length === 0 ? (
              <EmptyState
                icon={<Icon icon={FileEdit} size="lg" color="secondary" />}
                title="No pending balance changes"
                description="Go to Balance Stats and click Adjust on any Unit, Weapon, or Trinket — or continue to Step 2 for a build-only release."
                actions={
                  <Button
                    variant="secondary"
                    size="sm"
                    label="Select from Balance Stats"
                    onClick={onGoToBalanceStats}
                  />
                }
              />
            ) : (
              <div className="rounded-lg border border-[var(--color-border-subtle)] overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-[var(--color-border-subtle)] bg-[var(--color-surface-subtle)] text-xs uppercase text-[var(--color-text-secondary)]">
                    <tr>
                      <th className="px-3.5 py-2">Name</th>
                      <th className="px-3.5 py-2">Priority</th>
                      <th className="px-3.5 py-2">Changes</th>
                      <th className="px-3.5 py-2 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--color-border-subtle)]">
                    {draftItems.map((item) => {
                      const badge = getPriorityBadge(item.strategyTier);
                      return (
                        <tr key={item.itemId} className="hover:bg-[var(--color-surface-subtle)]">
                          <td className="px-3.5 py-2 whitespace-nowrap">
                            <HStack gap={1.5} vAlign="center">
                              <Badge label={item.entityType} variant="cyan" />
                              <Text size="sm" weight="semibold">
                                {item.entityName}
                                {item.grade ? ` (G${item.grade})` : ''}
                              </Text>
                            </HStack>
                          </td>
                          <td className="px-3.5 py-2 whitespace-nowrap">
                            <Badge label={badge.label} variant={badge.variant} />
                          </td>
                          <td className="px-3.5 py-2 font-mono text-xs whitespace-nowrap">
                            {describeDiff(item)}
                          </td>
                          <td className="px-3.5 py-2 text-right whitespace-nowrap">
                            {canManageBalance && (
                              <Button
                                variant="ghost"
                                size="sm"
                                label="Remove"
                                icon={<Icon icon={Trash2} />}
                                isDisabled={actionLoading}
                                onClick={() => void handleRemoveItem(item.itemId)}
                              />
                            )}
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
      )}

      {/* STEP 2: MAINTENANCE */}
      {activeStep === 2 && (
        <Card padding={4}>
          <VStack gap={3}>
            <HStack gap={2} vAlign="center" hAlign="between" wrap="wrap">
              <HStack gap={2} vAlign="center">
                <Icon icon={Clock} size="sm" color="accent" />
                <Heading level={4}>Server Maintenance</Heading>
                <Badge label={statusBadge.label} variant={statusBadge.variant} />
              </HStack>
              <Button
                variant="secondary"
                size="sm"
                label="Refresh Status"
                icon={<Icon icon={RefreshCw} />}
                isDisabled={actionLoading}
                onClick={() => void onRefreshAll()}
              />
            </HStack>

            {/* COMPACT 1-ROW SERVER GATES */}
            <div className="flex flex-wrap items-center gap-3 rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-surface-subtle)] px-3.5 py-2">
              <HStack gap={1.5} vAlign="center">
                <Text size="xsm" color="secondary">Login:</Text>
                <Badge
                  label={maintenanceStatus?.loginBlocked ? 'Blocked' : 'Open'}
                  variant={maintenanceStatus?.loginBlocked ? 'error' : 'success'}
                />
              </HStack>
              <HStack gap={1.5} vAlign="center">
                <Text size="xsm" color="secondary">Matchmaking:</Text>
                <Badge
                  label={maintenanceStatus?.matchmakingBlocked ? 'Paused' : 'Open'}
                  variant={maintenanceStatus?.matchmakingBlocked ? 'error' : 'success'}
                />
              </HStack>
              <HStack gap={1.5} vAlign="center">
                <Text size="xsm" color="secondary">Active Matches:</Text>
                <Text size="sm" weight="semibold" hasTabularNumbers>
                  {maintenanceStatus?.activeMatchesCount ?? 0}
                </Text>
              </HStack>
              {cycleStatus === 'DRAINING' && (
                <HStack gap={1.5} vAlign="center">
                  <Text size="xsm" color="secondary">Max Wait Left:</Text>
                  <Text type="code" size="sm" weight="semibold">
                    {formatCountdown(maintenanceStatus?.remainingDrainSeconds ?? null)}
                  </Text>
                </HStack>
              )}
            </div>

            {!activeCycle ? (
              <form onSubmit={(e) => void handleSchedule(e)}>
                <VStack gap={3}>
                  <Grid columns={{ minWidth: 200 }} gap={3}>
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
                    <NumberInput
                      label="Max Wait (Minutes)"
                      value={maxDrainMinutes}
                      min={1}
                      max={180}
                      onChange={(val) => setMaxDrainMinutes(Number(val ?? 60))}
                      isDisabled={!canManageBalance || actionLoading}
                      width="100%"
                    />
                  </Grid>

                  <TextArea
                    label="Player Notice"
                    value={scheduleNotice}
                    onChange={setScheduleNotice}
                    rows={2}
                    isDisabled={!canManageBalance || actionLoading}
                    width="100%"
                  />

                  <HStack gap={2} vAlign="center" hAlign="between" wrap="wrap">
                    <CheckboxInput
                      label="Notify all players now"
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
            ) : (
              <VStack gap={3}>
                <Card variant="muted" padding={3}>
                  <VStack gap={1.5}>
                    <Text size="sm" weight="semibold">
                      {activeCycle.title} · Scheduled {formatDateTime(activeCycle.scheduledStartUtc)}
                    </Text>
                    {cycleStatus === 'SCHEDULED' && (
                      <Text size="sm" color="secondary">
                        Waiting for scheduled time. Login &amp; matchmaking will stop automatically, or start now.
                      </Text>
                    )}
                    {cycleStatus === 'DRAINING' && (
                      <Text size="sm" color="secondary">
                        Waiting for {maintenanceStatus?.activeMatchesCount ?? 0} match(es) to finish (max {activeCycle.maxDrainMinutes}m). Once 0, all players will be logged out automatically.
                      </Text>
                    )}
                    {cycleStatus === 'MAINTENANCE_ACTIVE' && (
                      <Text size="sm" weight="medium">
                        0 active matches · {activeCycle.kickedPlayerCount} player(s) logged out. Ready for Step 3.
                      </Text>
                    )}
                  </VStack>
                </Card>

                <HStack gap={2} hAlign="end" wrap="wrap">
                  {cycleStatus === 'SCHEDULED' && canManageBalance && (
                    <>
                      <Button
                        variant="secondary"
                        size="sm"
                        label="Cancel"
                        isDisabled={actionLoading}
                        onClick={() => void handleCancel()}
                      />
                      <Button
                        variant="primary"
                        size="sm"
                        label="Start Maintenance Now"
                        icon={<Icon icon={Lock} />}
                        isLoading={actionLoading}
                        onClick={() => void handleStartNow()}
                      />
                    </>
                  )}
                  {cycleStatus === 'DRAINING' && canManageBalance && (
                    <Button
                      variant="primary"
                      size="sm"
                      label="Log Out Players Now"
                      icon={<Icon icon={UserX} />}
                      isLoading={actionLoading}
                      onClick={() => void handleLogOutPlayersNow()}
                    />
                  )}
                  {cycleStatus === 'MAINTENANCE_ACTIVE' && (
                    <Button
                      variant="primary"
                      size="sm"
                      label="Next: Publish & Reopen"
                      icon={<Icon icon={ArrowRight} />}
                      onClick={() => setManualStep(3)}
                    />
                  )}
                </HStack>
              </VStack>
            )}
          </VStack>
        </Card>
      )}

      {/* STEP 3: PUBLISH & REOPEN */}
      {activeStep === 3 && (
        <Card padding={4}>
          {cycleStatus !== 'MAINTENANCE_ACTIVE' ? (
            <EmptyState
              icon={<Icon icon={Lock} size="lg" color="secondary" />}
              title="Complete Step 2 (Maintenance) first"
              description="Schedule maintenance and wait until 0 active matches & all players are logged out before publishing a new version."
              actions={
                <Button
                  variant="primary"
                  size="sm"
                  label="Go to Step 2 · Maintenance"
                  onClick={() => setManualStep(2)}
                />
              }
            />
          ) : (
            <form onSubmit={(e) => void handlePublish(e)}>
              <VStack gap={3}>
                <HStack gap={2} vAlign="center" hAlign="between" wrap="wrap">
                  <HStack gap={2} vAlign="center">
                    <Icon icon={Rocket} size="sm" color="accent" />
                    <Heading level={4}>Publish Version &amp; Reopen Server</Heading>
                    <Badge label="Required Update" variant="yellow" />
                  </HStack>
                  {activeCycle?.patchPublished && (
                    <Badge label={`v${activeCycle.targetVersion} Published`} variant="success" />
                  )}
                </HStack>

                <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
                  {/* LEFT 2 COLS: VERSION & NOTES */}
                  <div className="lg:col-span-2 flex flex-col gap-3">
                    <Grid columns={{ minWidth: 200 }} gap={3}>
                      <TextInput
                        label="New Version"
                        value={targetVersion}
                        onChange={setTargetVersionInput}
                        placeholder="e.g. 0.914"
                        isDisabled={!canManageBalance || activeCycle?.patchPublished || actionLoading}
                        width="100%"
                      />
                      <TextInput
                        label="Download URL"
                        value={downloadUrl}
                        onChange={setDownloadUrlInput}
                        placeholder="https://drive.google.com/..."
                        isDisabled={!canManageBalance || activeCycle?.patchPublished || actionLoading}
                        width="100%"
                      />
                    </Grid>

                    <TextInput
                      label="Announcement Title (Optional)"
                      value={announcementTitle}
                      onChange={setAnnouncementTitle}
                      placeholder={`Version ${targetVersion} Update`}
                      isDisabled={!canManageBalance || activeCycle?.patchPublished || actionLoading}
                      width="100%"
                    />

                    <VStack gap={1.5}>
                      <HStack gap={2} vAlign="center" hAlign="between">
                        <Text size="sm" weight="medium">Release Notes</Text>
                        <Button
                          variant="ghost"
                          size="sm"
                          label="Fill from Pending Changes"
                          icon={<Icon icon={Sparkles} />}
                          isDisabled={activeCycle?.patchPublished}
                          onClick={handleAutoFillNotes}
                        />
                      </HStack>
                      <TextArea
                        label="Release Notes"
                        isLabelHidden
                        value={patchNotes}
                        onChange={setPatchNotes}
                        placeholder="List balance changes and fixes for players..."
                        rows={4}
                        isDisabled={!canManageBalance || activeCycle?.patchPublished || actionLoading}
                        width="100%"
                      />
                    </VStack>
                  </div>

                  {/* RIGHT COL: REWARD & CHECKLIST */}
                  <div className="flex flex-col gap-3">
                    <Card variant="muted" padding={3}>
                      <VStack gap={2}>
                        <HStack gap={1.5} vAlign="center">
                          <Icon icon={Gift} size="sm" color="accent" />
                          <Text size="sm" weight="semibold">Optional Player Reward</Text>
                        </HStack>
                        <NumberInput
                          label="Gems (0 = None)"
                          value={compensationGems}
                          min={0}
                          onChange={(val) => setCompensationGems(Number(val ?? 0))}
                          isDisabled={!canManageBalance || activeCycle?.patchPublished || actionLoading}
                          width="100%"
                        />
                        <NumberInput
                          label="Gold (0 = None)"
                          value={compensationGold}
                          min={0}
                          onChange={(val) => setCompensationGold(Number(val ?? 0))}
                          isDisabled={!canManageBalance || activeCycle?.patchPublished || actionLoading}
                          width="100%"
                        />
                      </VStack>
                    </Card>

                    <Card variant="muted" padding={3}>
                      <VStack gap={2}>
                        <HStack gap={1.5} vAlign="center">
                          <Icon icon={Wrench} size="sm" />
                          <Text size="sm" weight="semibold">Pre-Release Check</Text>
                        </HStack>
                        <CheckboxInput
                          label={`Apply ${draftItems.length} pending change(s)`}
                          value={applyActiveDraft}
                          onChange={setApplyActiveDraft}
                          isDisabled={!canManageBalance || activeCycle?.patchPublished || actionLoading}
                        />
                        <CheckboxInput
                          label="Backend updated (if needed)"
                          value={checkedBackend}
                          onChange={setCheckedBackend}
                        />
                        <CheckboxInput
                          label="Game build uploaded (if needed)"
                          value={checkedBuild}
                          onChange={setCheckedBuild}
                        />
                      </VStack>
                    </Card>
                  </div>
                </div>

                <Divider />

                <HStack gap={2} vAlign="center" hAlign="between" wrap="wrap">
                  <Text size="xsm" color="secondary">
                    Old client versions will require updating to v{targetVersion}.
                  </Text>
                  <HStack gap={2}>
                    <Button
                      type="submit"
                      variant={activeCycle?.patchPublished ? 'secondary' : 'primary'}
                      size="sm"
                      label={activeCycle?.patchPublished ? '1. Published ✓' : '1. Publish Version'}
                      icon={<Icon icon={Rocket} />}
                      isLoading={actionLoading}
                      isDisabled={!canManageBalance || Boolean(activeCycle?.patchPublished)}
                    />
                    <Button
                      variant={activeCycle?.patchPublished ? 'primary' : 'secondary'}
                      size="sm"
                      label="2. Reopen Server"
                      icon={<Icon icon={activeCycle?.patchPublished ? Play : Power} />}
                      isLoading={actionLoading}
                      isDisabled={!canManageBalance}
                      onClick={() => void handleReopenServer()}
                    />
                  </HStack>
                </HStack>
              </VStack>
            </form>
          )}
        </Card>
      )}
    </VStack>
  );
};
