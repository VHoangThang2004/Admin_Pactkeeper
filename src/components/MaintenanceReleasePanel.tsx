import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CalendarClock,
  CheckCircle2,
  Clock,
  ExternalLink,
  FileEdit,
  Gift,
  Lock,
  Play,
  Power,
  RefreshCw,
  Rocket,
  ShieldAlert,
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
  GameVersionReleaseEntry,
  MaintenanceStatusResponse,
} from '../types';

export interface MaintenanceReleasePanelProps {
  currentVersion: GameVersionConfig | null;
  activeDraft: BalancePatchDraft | null;
  maintenanceStatus: MaintenanceStatusResponse | null;
  canManageBalance: boolean;
  onRefreshAll: () => Promise<void>;
  onInspectReleaseTelemetry: (rel: GameVersionReleaseEntry, isCurrent: boolean) => void;
}

function formatDateTime(iso?: string | null): string {
  if (!iso) return '—';
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return iso;
  return parsed.toLocaleString();
}

function formatShortDate(iso?: string | null): string {
  if (!iso) return '—';
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return iso;
  return parsed.toLocaleDateString('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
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
  if (!current) return '0.913';
  const parts = current.trim().split('.');
  const last = Number(parts[parts.length - 1]);
  if (parts.length >= 2 && Number.isFinite(last)) {
    parts[parts.length - 1] = String(last + 1);
    return parts.join('.');
  }
  return `${current}.1`;
}

function describeDraftItemDiff(item: BalanceDraftItem): string {
  const c = item.currentStats;
  const p = item.proposedStats;
  const changes: string[] = [];
  if (c.speed !== p.speed) changes.push(`Speed ${c.speed} → ${p.speed}`);
  if (c.maxSkillPoint !== p.maxSkillPoint) changes.push(`SP ${c.maxSkillPoint} → ${p.maxSkillPoint}`);
  if (c.damageMultiplier !== p.damageMultiplier) changes.push(`Dmg ${c.damageMultiplier}% → ${p.damageMultiplier}%`);
  if (c.damageReduction !== p.damageReduction) changes.push(`Def ${c.damageReduction}% → ${p.damageReduction}%`);
  if (c.maxHP !== p.maxHP) changes.push(`HP ${c.maxHP} → ${p.maxHP}`);
  return changes.join(', ') || 'No change';
}

function getTierBadge(tier: BalanceDraftItem['strategyTier']): { label: string; variant: BadgeVariant } {
  if (tier === 'HIGH_RISK_HP') return { label: 'HIGH-RISK HP', variant: 'error' };
  if (tier === 'SCALING_DMG') return { label: 'SCALING', variant: 'info' };
  return { label: 'TEMPO (SPEED/SP)', variant: 'success' };
}

export const MaintenanceReleasePanel: React.FC<MaintenanceReleasePanelProps> = ({
  currentVersion,
  activeDraft,
  maintenanceStatus,
  canManageBalance,
  onRefreshAll,
  onInspectReleaseTelemetry,
}) => {
  const activeCycle = maintenanceStatus?.activeCycle ?? null;
  const cycleStatus = activeCycle?.status ?? 'IDLE';

  const [actionLoading, setActionLoading] = useState(false);
  const [feedback, setFeedback] = useState<{
    status: 'success' | 'error' | 'info' | 'warning';
    title: string;
    detail: string;
  } | null>(null);

  // Schedule form state
  const [scheduleTitle, setScheduleTitle] = useState('Scheduled Patch Maintenance');
  const [scheduleTimeLocal, setScheduleTimeLocal] = useState(() =>
    toLocalDatetimeInputValue(new Date(Date.now() + 15 * 60 * 1000))
  );
  const [maxDrainMinutes, setMaxDrainMinutes] = useState(60);
  const [scheduleNotice, setScheduleNotice] = useState(
    'Scheduled balance & patch maintenance. Login and matchmaking will pause while ongoing matches conclude (up to 60 minutes).'
  );
  const [broadcastAdvanceNotice, setBroadcastAdvanceNotice] = useState(true);

  // Ops checklist (informational guardrails during maintenance)
  const [checkedBackend, setCheckedBackend] = useState(false);
  const [checkedBuild, setCheckedBuild] = useState(false);

  // Publish Patch form state (during MAINTENANCE_ACTIVE)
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

  // Auto-poll every 5s while SCHEDULED or DRAINING so live active matches & auto-transitions stay fresh
  useEffect(() => {
    if (cycleStatus !== 'SCHEDULED' && cycleStatus !== 'DRAINING') return;
    const id = window.setInterval(() => {
      void onRefreshAll();
    }, 5000);
    return () => window.clearInterval(id);
  }, [cycleStatus, onRefreshAll]);

  const draftItems = useMemo(() => activeDraft?.items ?? [], [activeDraft?.items]);
  const hpRiskCount = useMemo(
    () => draftItems.filter((i) => i.modifiesHp).length,
    [draftItems]
  );

  const handleAutoFillPatchNotes = useCallback(() => {
    if (draftItems.length === 0) {
      setPatchNotes(
        `PactKeeper v${targetVersion || suggestNextVersion(currentVersion?.latestVersion)} maintenance update.\n- Server stability & mandatory client update.`
      );
      return;
    }
    const lines = draftItems.map((item) => {
      const gradeTag = item.grade ? ` (Grade ${item.grade})` : '';
      return `- [${item.entityType}] ${item.entityName}${gradeTag}: ${describeDraftItemDiff(item)}${item.rationale ? ` — ${item.rationale}` : ''}`;
    });
    setPatchNotes(
      `Balance & Patch Update v${targetVersion || suggestNextVersion(currentVersion?.latestVersion)}:\n${lines.join('\n')}`
    );
  }, [draftItems, targetVersion, currentVersion?.latestVersion]);

  const handleRemoveDraftItem = async (itemId: string) => {
    if (!activeDraft) return;
    setActionLoading(true);
    const res = await removeBalanceDraftItem(activeDraft.id, itemId);
    setActionLoading(false);
    if (!res.data) {
      setFeedback({ status: 'error', title: 'Remove Failed', detail: res.error || 'Could not remove item.' });
      return;
    }
    await onRefreshAll();
  };

  const handleDiscardDraft = async () => {
    if (!activeDraft) return;
    setActionLoading(true);
    const res = await discardBalanceDraft(activeDraft.id);
    setActionLoading(false);
    if (!res.data) {
      setFeedback({ status: 'error', title: 'Discard Failed', detail: res.error || 'Could not discard draft.' });
      return;
    }
    setFeedback({
      status: 'info',
      title: 'Balance Draft Discarded',
      detail: 'Staged changes were cleared. Live production definitions were never modified.',
    });
    await onRefreshAll();
  };

  const handleSchedule = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsedDate = new Date(scheduleTimeLocal);
    if (Number.isNaN(parsedDate.getTime())) {
      setFeedback({ status: 'error', title: 'Invalid Schedule Time', detail: 'Select a valid date and time.' });
      return;
    }

    setActionLoading(true);
    setFeedback(null);
    const res = await scheduleMaintenance({
      title: scheduleTitle.trim() || 'Scheduled Patch Maintenance',
      noticeMessage: scheduleNotice.trim(),
      scheduledStartUtc: parsedDate.toISOString(),
      maxDrainMinutes: Math.max(1, Math.min(180, Number(maxDrainMinutes) || 60)),
      broadcastAdvanceNotice,
      linkedDraftId: activeDraft?.id,
      targetVersion: targetVersion.trim() || undefined,
    });
    setActionLoading(false);

    if (!res.data) {
      setFeedback({ status: 'error', title: 'Schedule Failed', detail: res.error || 'Could not schedule maintenance.' });
      return;
    }
    setFeedback({
      status: 'success',
      title: 'Maintenance Scheduled',
      detail: `Scheduled for ${formatDateTime(res.data.scheduledStartUtc)} (Max drain: ${res.data.maxDrainMinutes}m).`,
    });
    await onRefreshAll();
  };

  const handleStartDrainNow = async () => {
    if (!activeCycle) return;
    setActionLoading(true);
    setFeedback(null);
    const res = await startMaintenanceDrain(activeCycle.id);
    setActionLoading(false);
    if (!res.data) {
      setFeedback({ status: 'error', title: 'Start Drain Failed', detail: res.error || 'Could not start drain.' });
      return;
    }
    setFeedback({
      status: 'warning',
      title:
        res.data.status === 'MAINTENANCE_ACTIVE'
          ? '0 Active Matches — Entered Maintenance & Force Logged Out Players'
          : 'Maintenance Drain Started',
      detail:
        res.data.status === 'MAINTENANCE_ACTIVE'
          ? `Login & matchmaking blocked. Force-logged-out ${res.data.kickedPlayerCount} player account(s). Ready to verify & publish patch.`
          : `Login & matchmaking queue are now blocked. Waiting up to ${res.data.maxDrainMinutes}m for active matches to finish.`,
    });
    await onRefreshAll();
  };

  const handleForceKickNow = async () => {
    if (!activeCycle) return;
    setActionLoading(true);
    setFeedback(null);
    const res = await forceKickMaintenance(activeCycle.id);
    setActionLoading(false);
    if (!res.data) {
      setFeedback({ status: 'error', title: 'Force Kick Failed', detail: res.error || 'Could not force kick.' });
      return;
    }
    setFeedback({
      status: 'warning',
      title: 'Entered Maintenance Active',
      detail: `Force-stopped ${res.data.forceStoppedMatchCount} match(es) and logged out ${res.data.kickedPlayerCount} player account(s).`,
    });
    await onRefreshAll();
  };

  const handleCancelSchedule = async () => {
    if (!activeCycle) return;
    setActionLoading(true);
    setFeedback(null);
    const res = await cancelMaintenanceSchedule(activeCycle.id);
    setActionLoading(false);
    if (!res.data) {
      setFeedback({ status: 'error', title: 'Cancel Failed', detail: res.error || 'Could not cancel schedule.' });
      return;
    }
    setFeedback({
      status: 'info',
      title: 'Scheduled Maintenance Cancelled',
      detail: 'The maintenance window was cancelled before drain started.',
    });
    await onRefreshAll();
  };

  const handlePublishPatch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeCycle) return;
    if (!targetVersion.trim()) {
      setFeedback({ status: 'error', title: 'Target Version Required', detail: 'Enter the new version (e.g. 0.913).' });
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
      setFeedback({ status: 'error', title: 'Publish Patch Failed', detail: res.error || 'Could not publish patch.' });
      return;
    }

    setFeedback({
      status: 'success',
      title: `Patch v${res.data.gameVersion.latestVersion} Published (Mandatory Update)`,
      detail: `Archived closing snapshot, applied ${res.data.appliedDraftItems} draft item(s), enforced Min = Latest (v${res.data.gameVersion.minSupportedVersion}), and delivered compensation to ${res.data.compensationRecipients} player(s). Click "Launch Server" when ready to reopen.`,
    });
    await onRefreshAll();
  };

  const handleLaunchServer = async () => {
    if (!activeCycle) return;
    setActionLoading(true);
    setFeedback(null);
    const res = await launchServerAfterMaintenance(activeCycle.id);
    setActionLoading(false);
    if (!res.data) {
      setFeedback({ status: 'error', title: 'Launch Failed', detail: res.error || 'Could not launch server.' });
      return;
    }
    setFeedback({
      status: 'success',
      title: 'Server Launched & Reopened',
      detail: 'Login and matchmaking queue are now open. Players must update to the latest build to play. You can schedule a new maintenance cycle anytime.',
    });
    await onRefreshAll();
  };

  return (
    <VStack gap={4}>
      {feedback && (
        <Banner status={feedback.status} title={feedback.title} description={feedback.detail} />
      )}

      {!canManageBalance && (
        <Banner
          status="warning"
          title="Read-Only Access"
          description="Your role can view staged balance drafts and maintenance status, but scheduling maintenance or publishing patches requires Balance / Maintenance permissions."
        />
      )}

      {/* SECTION A: STAGED BALANCE DRAFT QUEUE (FLOW 5 STAGE 3) */}
      <Card padding={5}>
        <VStack gap={3}>
          <HStack gap={2} vAlign="center" hAlign="between" wrap="wrap">
            <VStack gap={1}>
              <HStack gap={2} vAlign="center">
                <Icon icon={FileEdit} size="sm" color="accent" />
                <Heading level={4}>A. Staged Balance Draft (Not Live Yet)</Heading>
                <Badge
                  label={`${draftItems.length} STAGED`}
                  variant={draftItems.length > 0 ? 'yellow' : 'neutral'}
                />
                {hpRiskCount > 0 && (
                  <Badge label={`${hpRiskCount} HP WARNING`} variant="error" />
                )}
              </HStack>
              <Text size="xsm" color="secondary">
                Stage stat adjustments from Tab 1 (&ldquo;Stage Balance&rdquo;). Prioritise Speed / SP before HP; draft items are applied atomically only during Maintenance Active.
              </Text>
            </VStack>
            {activeDraft && draftItems.length > 0 && canManageBalance && (
              <Button
                variant="ghost"
                size="sm"
                label="Discard Draft"
                icon={<Icon icon={Trash2} />}
                isDisabled={actionLoading}
                onClick={() => void handleDiscardDraft()}
              />
            )}
          </HStack>

          {draftItems.length === 0 ? (
            <EmptyState
              icon={<Icon icon={FileEdit} size="lg" color="secondary" />}
              title="No staged balance changes"
              description="Open Tab 1 (Match Telemetry) and click 'Stage Balance' on any Unit, Weapon, or Trinket to queue changes for the next maintenance patch."
            />
          ) : (
            <div className="pk-scrollable-panel rounded-lg border border-[var(--color-border-subtle)]">
              <table className="w-full min-w-[760px] text-left text-sm">
                <thead className="border-b border-[var(--color-border-subtle)] bg-[var(--color-surface-subtle)] text-xs uppercase text-[var(--color-text-secondary)]">
                  <tr>
                    <th className="px-4 py-2.5">Entity</th>
                    <th className="px-4 py-2.5">Strategy Tier</th>
                    <th className="px-4 py-2.5">Stat Diff (Current → Proposed)</th>
                    <th className="px-4 py-2.5">Rationale</th>
                    <th className="px-4 py-2.5 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--color-border-subtle)]">
                  {draftItems.map((item) => {
                    const tierBadge = getTierBadge(item.strategyTier);
                    return (
                      <tr key={item.itemId} className="hover:bg-[var(--color-surface-subtle)]">
                        <td className="px-4 py-2.5 whitespace-nowrap">
                          <HStack gap={2} vAlign="center">
                            <Badge label={item.entityType} variant="cyan" />
                            <Text size="sm" weight="semibold">
                              {item.entityName}
                              {item.grade ? ` (G${item.grade})` : ''}
                            </Text>
                          </HStack>
                        </td>
                        <td className="px-4 py-2.5 whitespace-nowrap">
                          <Badge label={tierBadge.label} variant={tierBadge.variant} />
                        </td>
                        <td className="px-4 py-2.5 font-mono text-xs whitespace-nowrap">
                          {describeDraftItemDiff(item)}
                        </td>
                        <td className="px-4 py-2.5 text-xs text-[var(--color-text-secondary)] max-w-[260px] truncate">
                          {item.rationale || '—'}
                        </td>
                        <td className="px-4 py-2.5 text-right whitespace-nowrap">
                          {canManageBalance && (
                            <Button
                              variant="ghost"
                              size="sm"
                              label="Remove"
                              icon={<Icon icon={Trash2} />}
                              isDisabled={actionLoading}
                              onClick={() => void handleRemoveDraftItem(item.itemId)}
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

      {/* SECTION B: SCHEDULED MAINTENANCE & GRACEFUL DRAIN (FLOW 5 STAGE 5) */}
      <Card padding={5}>
        <VStack gap={4}>
          <HStack gap={2} vAlign="center" hAlign="between" wrap="wrap">
            <VStack gap={1}>
              <HStack gap={2} vAlign="center">
                <Icon icon={Clock} size="sm" color="accent" />
                <Heading level={4}>B. Scheduled Maintenance &amp; Graceful Drain (≤ 60m)</Heading>
                <Badge
                  label={cycleStatus}
                  variant={
                    cycleStatus === 'MAINTENANCE_ACTIVE'
                      ? 'error'
                      : cycleStatus === 'DRAINING'
                        ? 'yellow'
                        : cycleStatus === 'SCHEDULED'
                          ? 'cyan'
                          : 'success'
                  }
                />
              </HStack>
              <Text size="xsm" color="secondary">
                At the scheduled time: stop logins &amp; matchmaking queue → wait up to 60 minutes until 0 active matches → force logout all player sessions.
              </Text>
            </VStack>
            <Button
              variant="secondary"
              size="sm"
              label="Sync Status"
              icon={<Icon icon={RefreshCw} />}
              isDisabled={actionLoading}
              onClick={() => void onRefreshAll()}
            />
          </HStack>

          {/* LIVE SERVER GATES STRIP */}
          <Grid columns={{ minWidth: 180 }} gap={3}>
            <Card variant="muted" padding={3}>
              <VStack gap={1}>
                <Text size="xsm" color="secondary">Login Gate</Text>
                <Badge
                  label={maintenanceStatus?.loginBlocked ? 'BLOCKED' : 'OPEN'}
                  variant={maintenanceStatus?.loginBlocked ? 'error' : 'success'}
                />
              </VStack>
            </Card>
            <Card variant="muted" padding={3}>
              <VStack gap={1}>
                <Text size="xsm" color="secondary">Matchmaking Queue</Text>
                <Badge
                  label={maintenanceStatus?.matchmakingBlocked ? 'PAUSED' : 'OPEN'}
                  variant={maintenanceStatus?.matchmakingBlocked ? 'error' : 'success'}
                />
              </VStack>
            </Card>
            <Card variant="muted" padding={3}>
              <VStack gap={1}>
                <Text size="xsm" color="secondary">Active Matches</Text>
                <Text size="sm" weight="semibold" hasTabularNumbers>
                  {maintenanceStatus?.activeMatchesCount ?? 0} running
                </Text>
              </VStack>
            </Card>
            <Card variant="muted" padding={3}>
              <VStack gap={1}>
                <Text size="xsm" color="secondary">Live Mandatory Version</Text>
                <Text size="sm" weight="semibold" hasTabularNumbers>
                  v{currentVersion?.latestVersion || '—'} (Min v{currentVersion?.minSupportedVersion || '—'})
                </Text>
              </VStack>
            </Card>
          </Grid>

          <Divider />

          {!activeCycle ? (
            <form onSubmit={(e) => void handleSchedule(e)}>
              <VStack gap={3}>
                <Heading level={5}>Schedule Next Maintenance Window</Heading>
                <Grid columns={{ minWidth: 220 }} gap={3}>
                  <TextInput
                    label="Maintenance Title"
                    value={scheduleTitle}
                    onChange={setScheduleTitle}
                    isDisabled={!canManageBalance || actionLoading}
                    width="100%"
                  />
                  <label className="flex flex-col gap-1 text-xs font-medium text-[var(--color-text-secondary)]">
                    <span>Scheduled Start (Local Time)</span>
                    <input
                      type="datetime-local"
                      value={scheduleTimeLocal}
                      onChange={(e) => setScheduleTimeLocal(e.target.value)}
                      disabled={!canManageBalance || actionLoading}
                      className="h-9 rounded-md border border-[var(--color-border-subtle)] bg-[var(--color-background-card)] px-2.5 text-sm text-[var(--color-text-primary)]"
                    />
                  </label>
                  <NumberInput
                    label="Max Drain Wait (Minutes)"
                    value={maxDrainMinutes}
                    min={1}
                    max={180}
                    onChange={(val) => setMaxDrainMinutes(Number(val ?? 60))}
                    isDisabled={!canManageBalance || actionLoading}
                    width="100%"
                  />
                </Grid>

                <TextArea
                  label="Advance Player Maintenance Notice"
                  value={scheduleNotice}
                  onChange={setScheduleNotice}
                  rows={2}
                  isDisabled={!canManageBalance || actionLoading}
                  width="100%"
                />

                <CheckboxInput
                  label="Broadcast advance maintenance notification to all players immediately"
                  value={broadcastAdvanceNotice}
                  onChange={setBroadcastAdvanceNotice}
                  isDisabled={!canManageBalance || actionLoading}
                />

                <HStack gap={2} hAlign="end">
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
              <Card variant="muted" padding={4}>
                <VStack gap={2}>
                  <HStack gap={2} vAlign="center" hAlign="between" wrap="wrap">
                    <Text size="sm" weight="semibold">
                      Active Cycle: {activeCycle.title}
                    </Text>
                    <Text type="code" size="sm" color="secondary">
                      Scheduled: {formatDateTime(activeCycle.scheduledStartUtc)} · Max Drain: {activeCycle.maxDrainMinutes}m
                    </Text>
                  </HStack>

                  {cycleStatus === 'DRAINING' && (
                    <HStack gap={3} vAlign="center" wrap="wrap">
                      <Badge label="DRAINING MATCHES" variant="yellow" />
                      <Text size="sm" hasTabularNumbers>
                        Active Matches: <strong>{maintenanceStatus?.activeMatchesCount ?? 0}</strong> · Max Wait Remaining:{' '}
                        <strong>{formatCountdown(maintenanceStatus?.remainingDrainSeconds ?? null)}</strong>
                      </Text>
                    </HStack>
                  )}

                  {cycleStatus === 'MAINTENANCE_ACTIVE' && (
                    <HStack gap={3} vAlign="center" wrap="wrap">
                      <Badge label="SERVER IN MAINTENANCE" variant="error" />
                      <Text size="sm" hasTabularNumbers>
                        Force-logged-out <strong>{activeCycle.kickedPlayerCount}</strong> player(s) · Force-stopped{' '}
                        <strong>{activeCycle.forceStoppedMatchCount}</strong> match(es)
                      </Text>
                    </HStack>
                  )}
                </VStack>
              </Card>

              <HStack gap={2} wrap="wrap">
                {cycleStatus === 'SCHEDULED' && canManageBalance && (
                  <>
                    <Button
                      variant="primary"
                      size="sm"
                      label="Start Drain Now"
                      icon={<Icon icon={Lock} />}
                      isLoading={actionLoading}
                      onClick={() => void handleStartDrainNow()}
                    />
                    <Button
                      variant="secondary"
                      size="sm"
                      label="Cancel Schedule"
                      isDisabled={actionLoading}
                      onClick={() => void handleCancelSchedule()}
                    />
                  </>
                )}

                {cycleStatus === 'DRAINING' && canManageBalance && (
                  <Button
                    variant="primary"
                    size="sm"
                    label="Force Kick & Enter Maintenance Now"
                    icon={<Icon icon={UserX} />}
                    isLoading={actionLoading}
                    onClick={() => void handleForceKickNow()}
                  />
                )}
              </HStack>
            </VStack>
          )}
        </VStack>
      </Card>

      {/* SECTION C: MAINTENANCE OPS, PATCH NOTES, COMPENSATION & ATOMIC PUBLISH + LAUNCH (FLOW 5 STAGE 5 & 6) */}
      <Card padding={5}>
        <form onSubmit={(e) => void handlePublishPatch(e)}>
          <VStack gap={4}>
            <HStack gap={2} vAlign="center" hAlign="between" wrap="wrap">
              <VStack gap={1}>
                <HStack gap={2} vAlign="center">
                  <Icon icon={Rocket} size="sm" color="accent" />
                  <Heading level={4}>C. Patch Publish, Compensation &amp; Launch Server</Heading>
                  <Badge label="MANDATORY UPDATE (MIN = LATEST)" variant="yellow" />
                </HStack>
                <Text size="xsm" color="secondary">
                  During Maintenance Active: verify stats/backend/build → publish patch (archives old snapshot, applies draft, enforces latest build, sends patch notes + optional gift) → Launch Server.
                </Text>
              </VStack>
            </HStack>

            {cycleStatus !== 'MAINTENANCE_ACTIVE' && (
              <Banner
                status="info"
                title="Waiting for Maintenance Active"
                description="Schedule maintenance and complete match drain + player force-logout above before publishing the patch atomically."
              />
            )}

            {cycleStatus === 'MAINTENANCE_ACTIVE' && (
              <Card variant="muted" padding={3}>
                <VStack gap={2}>
                  <HStack gap={2} vAlign="center">
                    <Icon icon={Wrench} size="sm" />
                    <Text size="sm" weight="semibold">
                      Maintenance Deployment Checklist
                    </Text>
                  </HStack>
                  <CheckboxInput
                    label="Backend updated & verified (if API / DB schema changes were required)"
                    value={checkedBackend}
                    onChange={setCheckedBackend}
                  />
                  <CheckboxInput
                    label="Game Client & Headless Server rebuilt and uploaded (if skill / logic changes were required)"
                    value={checkedBuild}
                    onChange={setCheckedBuild}
                  />
                </VStack>
              </Card>
            )}

            <Grid columns={{ minWidth: 240 }} gap={3}>
              <TextInput
                label="New Mandatory Version (Latest = Min Supported)"
                value={targetVersion}
                onChange={setTargetVersionInput}
                placeholder="e.g. 0.913"
                isDisabled={!canManageBalance || cycleStatus !== 'MAINTENANCE_ACTIVE' || activeCycle?.patchPublished || actionLoading}
                width="100%"
              />
              <TextInput
                label="New Build Download URL"
                value={downloadUrl}
                onChange={setDownloadUrlInput}
                placeholder="https://drive.google.com/file/d/.../view"
                isDisabled={!canManageBalance || cycleStatus !== 'MAINTENANCE_ACTIVE' || activeCycle?.patchPublished || actionLoading}
                width="100%"
              />
            </Grid>

            <TextInput
              label="Patch Update Announcement Title (Optional)"
              value={announcementTitle}
              onChange={setAnnouncementTitle}
              placeholder={`Patch v${targetVersion || '0.913'} Update Notes`}
              isDisabled={!canManageBalance || cycleStatus !== 'MAINTENANCE_ACTIVE' || activeCycle?.patchPublished || actionLoading}
              width="100%"
            />

            <VStack gap={2}>
              <HStack gap={2} vAlign="center" hAlign="between" wrap="wrap">
                <Text size="sm" weight="medium">Detailed Patch Notes (Sent to All Players)</Text>
                <Button
                  variant="ghost"
                  size="sm"
                  label="Auto-fill from Staged Draft"
                  icon={<Icon icon={Sparkles} />}
                  isDisabled={cycleStatus !== 'MAINTENANCE_ACTIVE' || activeCycle?.patchPublished}
                  onClick={handleAutoFillPatchNotes}
                />
              </HStack>
              <TextArea
                label="Patch Notes"
                isLabelHidden
                value={patchNotes}
                onChange={setPatchNotes}
                placeholder="Detail balance adjustments, bug fixes, and mandatory client update instructions..."
                rows={4}
                isDisabled={!canManageBalance || cycleStatus !== 'MAINTENANCE_ACTIVE' || activeCycle?.patchPublished || actionLoading}
                width="100%"
              />
            </VStack>

            <Card variant="muted" padding={3}>
              <VStack gap={2}>
                <HStack gap={2} vAlign="center">
                  <Icon icon={Gift} size="sm" color="accent" />
                  <Text size="sm" weight="semibold">
                    Optional Global Server Compensation (Delivered Once per Cycle)
                  </Text>
                </HStack>
                <Grid columns={{ minWidth: 180 }} gap={3}>
                  <NumberInput
                    label="Compensation Gems (0 = None)"
                    value={compensationGems}
                    min={0}
                    onChange={(val) => setCompensationGems(Number(val ?? 0))}
                    isDisabled={!canManageBalance || cycleStatus !== 'MAINTENANCE_ACTIVE' || activeCycle?.patchPublished || actionLoading}
                    width="100%"
                  />
                  <NumberInput
                    label="Compensation Gold (0 = None)"
                    value={compensationGold}
                    min={0}
                    onChange={(val) => setCompensationGold(Number(val ?? 0))}
                    isDisabled={!canManageBalance || cycleStatus !== 'MAINTENANCE_ACTIVE' || activeCycle?.patchPublished || actionLoading}
                    width="100%"
                  />
                </Grid>
              </VStack>
            </Card>

            <CheckboxInput
              label={`Apply active staged balance draft (${draftItems.length} item${draftItems.length === 1 ? '' : 's'}) atomically on publish`}
              description="Archives the previous version's telemetry snapshot first, then applies staged stats and starts a fresh Flow 5 telemetry window."
              value={applyActiveDraft}
              onChange={setApplyActiveDraft}
              isDisabled={!canManageBalance || cycleStatus !== 'MAINTENANCE_ACTIVE' || activeCycle?.patchPublished || actionLoading}
            />

            <HStack gap={3} vAlign="center" hAlign="between" wrap="wrap">
              <HStack gap={2} vAlign="center">
                {activeCycle?.patchPublished ? (
                  <>
                    <Icon icon={CheckCircle2} size="sm" />
                    <Text size="sm" weight="semibold">
                      Patch v{activeCycle.targetVersion} published ({activeCycle.appliedDraftItemCount} draft item(s) applied). Ready to launch server!
                    </Text>
                  </>
                ) : (
                  <>
                    <Icon icon={ShieldAlert} size="sm" />
                    <Text size="sm" color="secondary">
                      Old client versions will be blocked immediately upon publish (Min = Latest).
                    </Text>
                  </>
                )}
              </HStack>

              <HStack gap={2} wrap="wrap">
                <Button
                  type="submit"
                  variant="primary"
                  size="sm"
                  label={activeCycle?.patchPublished ? 'Patch Published' : 'Publish Patch & Save Snapshot'}
                  icon={<Icon icon={Rocket} />}
                  isLoading={actionLoading}
                  isDisabled={
                    !canManageBalance ||
                    cycleStatus !== 'MAINTENANCE_ACTIVE' ||
                    Boolean(activeCycle?.patchPublished)
                  }
                />
                <Button
                  variant={activeCycle?.patchPublished ? 'primary' : 'secondary'}
                  size="sm"
                  label="Launch Server"
                  icon={<Icon icon={activeCycle?.patchPublished ? Play : Power} />}
                  isLoading={actionLoading}
                  isDisabled={
                    !canManageBalance ||
                    (cycleStatus !== 'MAINTENANCE_ACTIVE' && cycleStatus !== 'DRAINING')
                  }
                  onClick={() => void handleLaunchServer()}
                />
              </HStack>
            </HStack>
          </VStack>
        </form>
      </Card>

      {/* SECTION D: OFFICIAL BUILD RELEASE TIMELINE */}
      {currentVersion?.releaseHistory && currentVersion.releaseHistory.length > 0 && (
        <Card padding={5}>
          <VStack gap={3}>
            <HStack gap={2} vAlign="center">
              <Icon icon={CalendarClock} size="sm" />
              <Heading level={4}>
                D. Official Build Release Timeline ({currentVersion.releaseHistory.length} Versions)
              </Heading>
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
                            <Badge label={`v${rel.version}`} variant={isCurrent ? 'yellow' : 'neutral'} />
                            {isCurrent && <Badge label="MANDATORY LIVE" variant="success" />}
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
                              onClick={() => onInspectReleaseTelemetry(rel, isCurrent)}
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
    </VStack>
  );
};
