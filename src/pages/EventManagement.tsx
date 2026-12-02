import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  CalendarClock,
  CheckCircle2,
  Clock,
  CreditCard,
  Gem,
  Globe,
  Layers,
  Power,
  RefreshCw,
  RotateCcw,
  Sparkles,
  Trophy,
  XCircle,
} from 'lucide-react';
import { Badge, type BadgeVariant } from '@astryxdesign/core/Badge';
import { Banner } from '@astryxdesign/core/Banner';
import { Button } from '@astryxdesign/core/Button';
import { Card } from '@astryxdesign/core/Card';
import { CheckboxInput } from '@astryxdesign/core/CheckboxInput';
import { Dialog, DialogHeader } from '@astryxdesign/core/Dialog';
import { EmptyState } from '@astryxdesign/core/EmptyState';
import { Icon } from '@astryxdesign/core/Icon';
import { NumberInput } from '@astryxdesign/core/NumberInput';
import { HStack, VStack } from '@astryxdesign/core/Stack';
import { StatusDot } from '@astryxdesign/core/StatusDot';
import { Heading, Text } from '@astryxdesign/core/Text';
import { ConsolePage } from '../components/ConsolePage';
import { SensitiveActionModal } from '../components/SensitiveActionModal';
import { KpiSummaryStrip, type KpiStatItem } from '../components/ui/KpiSummaryStrip';
import { recordAuditEvent } from '../services/adminSecurityService';
import {
  activateAdminEvent,
  deactivateAdminEvent,
  extractEventApiError,
  fetchAdminEvents,
  formatEventCountdown,
  getEventCatalogMeta,
} from '../services/gameEventService';
import type { AdminEventConfigDto, AdminPermissionKey, CounselRole } from '../types';
import { hasAnyPermission, hasPermission } from '../utils/permissions';

interface EventManagementProps {
  role: CounselRole | string;
  permissions: AdminPermissionKey[];
}

const TIMED_MANAGE_PERMS: AdminPermissionKey[] = [
  'rewards.manage',
  'content.manage',
  'system.config',
];

const DURATION_PRESETS: Record<string, number[]> = {
  login_7_days: [7, 14, 20, 30],
  x2_first_topup: [14, 30, 90, 200],
};

function getEventIcon(eventKey: string) {
  switch (eventKey) {
    case 'login_7_days':
      return CalendarClock;
    case 'x2_first_topup':
      return Gem;
    case 'ascension_rewards':
      return Trophy;
    case 'visit_website':
      return Globe;
    default:
      return Sparkles;
  }
}

function formatUtcDateTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return '—';
  return dt.toLocaleString('en-GB', {
    year: 'numeric',
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function getStatusBadge(
  ev: AdminEventConfigDto,
  liveRemainingSeconds: number,
): { label: string; variant: BadgeVariant; dot: 'success' | 'warning' | 'error' } {
  const isTimed = ev.eventType.toLowerCase() === 'timed';
  if (!ev.isEnabled) {
    return { label: 'DISABLED', variant: 'error', dot: 'error' };
  }
  if (isTimed && (liveRemainingSeconds <= 0 || !ev.isActiveNow)) {
    return { label: 'EXPIRED', variant: 'yellow', dot: 'warning' };
  }
  return { label: 'ACTIVE NOW', variant: 'success', dot: 'success' };
}

export const EventManagement: React.FC<EventManagementProps> = ({ role, permissions }) => {
  const navigate = useNavigate();
  const canManage = hasAnyPermission(role, TIMED_MANAGE_PERMS, permissions);
  const canViewPayments = hasPermission(role, 'payments.view', permissions);

  const [events, setEvents] = useState<AdminEventConfigDto[]>([]);
  const [fetchedAtMs, setFetchedAtMs] = useState<number>(() => Date.now());
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<{
    status: 'success' | 'error' | 'warning' | 'info';
    title: string;
    text: string;
  } | null>(null);

  // Activate / Re-activate dialog state for timed events
  const [activateTarget, setActivateTarget] = useState<AdminEventConfigDto | null>(null);
  const [durationDays, setDurationDays] = useState<number | null>(20);
  const [resetCycle, setResetCycle] = useState<boolean>(true);
  const [activating, setActivating] = useState(false);
  const [activateError, setActivateError] = useState<string | null>(null);

  // SensitiveActionModal state for Deactivate or One-Time Enable
  const [pendingToggle, setPendingToggle] = useState<{
    event: AdminEventConfigDto;
    action: 'deactivate' | 'enable_onetime';
  } | null>(null);

  const loadEvents = useCallback(async (isManualRefresh = false) => {
    if (isManualRefresh) {
      setRefreshing(true);
    } else {
      setLoading(true);
    }
    setError(null);
    try {
      const data = await fetchAdminEvents();
      const ts = Date.now();
      setEvents(data);
      setFetchedAtMs(ts);
      setNowMs(ts);
    } catch (err) {
      setError(extractEventApiError(err, 'Unable to load live events right now.'));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    fetchAdminEvents()
      .then((data) => {
        if (!active) return;
        const ts = Date.now();
        setEvents(data);
        setFetchedAtMs(ts);
        setNowMs(ts);
        setError(null);
      })
      .catch((err) => {
        if (!active) return;
        setError(extractEventApiError(err, 'Unable to load live events right now.'));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  // Live 1-second tick for countdown timers
  useEffect(() => {
    const timer = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  const elapsedSec = Math.max(0, Math.floor((nowMs - fetchedAtMs) / 1000));

  const getLiveRemaining = useCallback(
    (ev: AdminEventConfigDto): number => {
      if (ev.eventType.toLowerCase() !== 'timed' || !ev.isEnabled || !ev.isActiveNow) {
        return 0;
      }
      return Math.max(0, ev.remainingSeconds - elapsedSec);
    },
    [elapsedSec],
  );

  const timedEvents = useMemo(
    () => events.filter((e) => e.eventType.toLowerCase() === 'timed'),
    [events],
  );
  const oneTimeEvents = useMemo(
    () => events.filter((e) => e.eventType.toLowerCase() !== 'timed'),
    [events],
  );

  const kpiStats = useMemo<KpiStatItem[]>(() => {
    const activeCount = events.filter((ev) => {
      const isTimed = ev.eventType.toLowerCase() === 'timed';
      return isTimed ? ev.isEnabled && getLiveRemaining(ev) > 0 : ev.isEnabled;
    }).length;
    const x2Event = events.find((e) => e.eventKey === 'x2_first_topup');
    const x2Active = x2Event ? x2Event.isEnabled && getLiveRemaining(x2Event) > 0 : false;

    return [
      {
        id: 'total',
        label: 'Configured Events',
        value: events.length,
        helper: `${timedEvents.length} timed · ${oneTimeEvents.length} one-time`,
        icon: <Icon icon={Layers} size="sm" color="accent" />,
      },
      {
        id: 'active',
        label: 'Active Now',
        value: `${activeCount} / ${events.length}`,
        helper: activeCount === events.length ? 'All live events enabled' : 'Some events inactive',
        icon: <Icon icon={CheckCircle2} size="sm" color={activeCount > 0 ? 'success' : 'warning'} />,
        badge: {
          label: activeCount === events.length ? 'ALL LIVE' : 'PARTIAL',
          variant: activeCount === events.length ? 'success' : 'yellow',
        },
      },
      {
        id: 'timed',
        label: 'Timed Cycles',
        value: timedEvents.length,
        helper: 'Login 7 Days & X2 First Top-Up',
        icon: <Icon icon={CalendarClock} size="sm" color="accent" />,
        badge: { label: 'RE-ACTIVATABLE', variant: 'cyan' },
      },
      {
        id: 'x2-status',
        label: 'X2 First Top-Up',
        value: x2Active ? `Cycle #${x2Event?.cycleNumber ?? 1}` : 'INACTIVE',
        helper:
          x2Active && x2Event
            ? `${formatEventCountdown(getLiveRemaining(x2Event))} left · In-Game & Web`
            : 'In-Game & Web Top-Up Portal',
        icon: <Icon icon={Gem} size="sm" color="accent" />,
        badge: {
          label: x2Active ? 'LIVE' : 'OFF',
          variant: x2Active ? 'yellow' : 'error',
        },
        highlight: x2Active,
      },
    ];
  }, [events, timedEvents.length, oneTimeEvents.length, getLiveRemaining]);

  const openActivateDialog = (ev: AdminEventConfigDto) => {
    const fallbackDays = ev.eventKey === 'x2_first_topup' ? 200 : 20;
    setActivateTarget(ev);
    setDurationDays(ev.defaultDurationDays > 0 ? ev.defaultDurationDays : fallbackDays);
    setResetCycle(true);
    setActivateError(null);
  };

  const handleConfirmActivateTimed = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activateTarget) return;

    const days = durationDays !== null && durationDays > 0 ? Math.floor(durationDays) : null;
    if (!days || days < 1) {
      setActivateError('Duration must be at least 1 day.');
      return;
    }

    setActivating(true);
    setActivateError(null);
    const beforeState = {
      isEnabled: activateTarget.isEnabled,
      isActiveNow: activateTarget.isActiveNow,
      cycleNumber: activateTarget.cycleNumber,
      endAtUtc: activateTarget.endAtUtc,
    };

    try {
      const updated = await activateAdminEvent(activateTarget.eventKey, {
        durationDays: days,
        resetCycle,
      });

      await recordAuditEvent({
        action: resetCycle ? 'EVENT_REACTIVATE_NEW_CYCLE' : 'EVENT_ACTIVATE',
        category: 'REWARD',
        severity: resetCycle ? 'HIGH' : 'MEDIUM',
        targetType: 'GameEventConfig',
        targetId: activateTarget.eventKey,
        targetLabel: activateTarget.title,
        rationale: resetCycle
          ? `Re-activated ${activateTarget.title} for ${days} days with Cycle #${updated.cycleNumber} (player progress reset)`
          : `Activated ${activateTarget.title} for ${days} days keeping Cycle #${updated.cycleNumber}`,
        beforeState,
        afterState: {
          isEnabled: updated.isEnabled,
          isActiveNow: updated.isActiveNow,
          cycleNumber: updated.cycleNumber,
          endAtUtc: updated.endAtUtc,
        },
        status: 'SUCCESS',
      });

      setNotice({
        status: 'success',
        title: `${updated.title} Activated`,
        text: resetCycle
          ? `Event is now active on Cycle #${updated.cycleNumber} for ${days} day(s). All player progress for this event has been reset.`
          : `Event is now active on Cycle #${updated.cycleNumber} for ${days} day(s) without resetting existing player progress.`,
      });
      setActivateTarget(null);
      await loadEvents(true);
    } catch (err) {
      const message = extractEventApiError(err, 'Failed to activate event.');
      setActivateError(message);
      await recordAuditEvent({
        action: 'EVENT_ACTIVATE',
        category: 'REWARD',
        severity: 'HIGH',
        targetType: 'GameEventConfig',
        targetId: activateTarget.eventKey,
        targetLabel: activateTarget.title,
        status: 'FAILED',
        errorMessage: message,
      });
    } finally {
      setActivating(false);
    }
  };

  const handleConfirmSensitiveToggle = async (rationale: string) => {
    if (!pendingToggle) return;
    const { event, action } = pendingToggle;
    const beforeState = {
      isEnabled: event.isEnabled,
      isActiveNow: event.isActiveNow,
      cycleNumber: event.cycleNumber,
      endAtUtc: event.endAtUtc,
    };

    try {
      const updated =
        action === 'deactivate'
          ? await deactivateAdminEvent(event.eventKey)
          : await activateAdminEvent(event.eventKey, { resetCycle: false });

      await recordAuditEvent({
        action: action === 'deactivate' ? 'EVENT_DEACTIVATE' : 'EVENT_ENABLE',
        category: 'REWARD',
        severity: 'HIGH',
        targetType: 'GameEventConfig',
        targetId: event.eventKey,
        targetLabel: event.title,
        rationale,
        beforeState,
        afterState: {
          isEnabled: updated.isEnabled,
          isActiveNow: updated.isActiveNow,
          cycleNumber: updated.cycleNumber,
          endAtUtc: updated.endAtUtc,
        },
        status: 'SUCCESS',
      });

      setNotice({
        status: action === 'deactivate' ? 'warning' : 'success',
        title:
          action === 'deactivate'
            ? `${updated.title} Deactivated`
            : `${updated.title} Enabled`,
        text:
          action === 'deactivate'
            ? 'The event is now hidden and turned off in-game and on the Web Top-Up Portal.'
            : 'The event is now enabled and visible to eligible players.',
      });
      setPendingToggle(null);
      await loadEvents(true);
    } catch (err) {
      const message = extractEventApiError(err, 'Event status update failed.');
      await recordAuditEvent({
        action: action === 'deactivate' ? 'EVENT_DEACTIVATE' : 'EVENT_ENABLE',
        category: 'REWARD',
        severity: 'HIGH',
        targetType: 'GameEventConfig',
        targetId: event.eventKey,
        targetLabel: event.title,
        rationale,
        status: 'FAILED',
        errorMessage: message,
      });
      throw new Error(message);
    }
  };

  const renderEventCard = (ev: AdminEventConfigDto) => {
    const isTimed = ev.eventType.toLowerCase() === 'timed';
    const liveRemaining = getLiveRemaining(ev);
    const statusInfo = getStatusBadge(ev, liveRemaining);
    const meta = getEventCatalogMeta(ev.eventKey);
    const EventIcon = getEventIcon(ev.eventKey);

    return (
      <Card
        key={ev.eventKey}
        variant="default"
        padding={5}
        height="100%"
        className="border border-[var(--color-border)]"
      >
        <div className="flex h-full flex-col justify-between gap-4">
          <div className="flex flex-1 flex-col gap-3.5">
            {/* Header Block — Fixed 2-row structure so sibling cards align identically */}
            <div className="flex flex-col gap-2.5">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-10 h-10 rounded-lg pk-icon-emblem flex items-center justify-center shrink-0">
                    <Icon icon={EventIcon} size="md" color="accent" />
                  </div>
                  <div className="min-w-0">
                    <Heading level={3} className="truncate">
                      {ev.title}
                    </Heading>
                    <Text type="supporting" size="xsm" color="secondary" maxLines={1}>
                      {meta.syncScope}
                    </Text>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0 pt-0.5">
                  <StatusDot
                    variant={statusInfo.dot}
                    label={statusInfo.label}
                    isPulsing={statusInfo.dot === 'success'}
                  />
                  <Badge label={statusInfo.label} variant={statusInfo.variant} />
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <Badge label={meta.shortTag} variant={isTimed ? 'cyan' : 'purple'} />
                {isTimed && <Badge label={`CYCLE #${ev.cycleNumber}`} variant="yellow" />}
                {meta.rewardTotalBadge && (
                  <Badge label={meta.rewardTotalBadge} variant="neutral" />
                )}
              </div>
            </div>

            {/* Summary — consistent minimum height so lower boxes align */}
            <div className="min-h-[2.6rem]">
              <Text type="supporting" size="sm" color="secondary">
                {meta.summary}
              </Text>
            </div>

            {/* Timed Schedule Telemetry */}
            {isTimed && (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-background-muted)] px-3.5 py-3">
                <VStack gap={0.5}>
                  <Text type="supporting" size="xsm" color="secondary">
                    REMAINING TIME
                  </Text>
                  <HStack gap={1.5} vAlign="center">
                    <Icon
                      icon={Clock}
                      size="sm"
                      color={liveRemaining > 0 ? 'accent' : 'secondary'}
                    />
                    <Text size="sm" weight="bold" hasTabularNumbers>
                      {formatEventCountdown(liveRemaining)}
                    </Text>
                  </HStack>
                </VStack>

                <VStack gap={0.5}>
                  <Text type="supporting" size="xsm" color="secondary">
                    WINDOW START
                  </Text>
                  <Text size="sm" weight="medium" hasTabularNumbers>
                    {formatUtcDateTime(ev.startAtUtc)}
                  </Text>
                </VStack>

                <VStack gap={0.5}>
                  <Text type="supporting" size="xsm" color="secondary">
                    WINDOW END
                  </Text>
                  <Text size="sm" weight="medium" hasTabularNumbers>
                    {formatUtcDateTime(ev.endAtUtc)}
                  </Text>
                </VStack>
              </div>
            )}

            {/* Rewards & Mechanics Box — expands equally across sibling cards */}
            <div className="flex flex-1 flex-col justify-between gap-3 rounded-lg border border-[var(--color-border-subtle)] bg-[color-mix(in_srgb,var(--color-background-card)_75%,var(--color-background-muted))] p-3.5">
              <div className="flex flex-col gap-2">
                <Text type="supporting" size="xsm" weight="semibold" color="secondary">
                  DEFAULT REWARDS & MECHANICS
                </Text>

                {meta.highlightStyle === 'chips' ? (
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                    {meta.rewardHighlights.map((item) => (
                      <div
                        key={item}
                        className="rounded-md border border-[var(--color-border-subtle)] bg-[var(--color-background-card)] px-2.5 py-1.5 text-xs font-medium text-[var(--color-text-primary)] truncate"
                      >
                        {item}
                      </div>
                    ))}
                  </div>
                ) : (
                  <ul className="flex flex-col gap-1.5 m-0 p-0 list-none">
                    {meta.rewardHighlights.map((item) => (
                      <li
                        key={item}
                        className="flex items-start gap-2 text-xs leading-relaxed text-[var(--color-text-primary)]"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5 mt-0.5 shrink-0 text-[var(--color-accent)]" />
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div className="pt-2.5 border-t border-[var(--color-border-subtle)]">
                <Text type="supporting" size="xsm" color="secondary">
                  {meta.resetImpactNote}
                </Text>
              </div>
            </div>
          </div>

          {/* Footer — consistent 2-row rhythm so buttons never wrap unevenly */}
          <div className="pt-3 border-t border-[var(--color-border-subtle)] flex flex-col gap-2.5">
            <div className="flex items-center justify-between gap-2 min-h-[1.75rem]">
              <Text type="supporting" size="xsm" color="secondary">
                Updated: {formatUtcDateTime(ev.updatedAt)}
                {isTimed && ev.defaultDurationDays > 0
                  ? ` · Default ${ev.defaultDurationDays}d`
                  : ''}
              </Text>

              {ev.eventKey === 'x2_first_topup' && canViewPayments && (
                <Button
                  label="PayOS Vault"
                  variant="ghost"
                  size="sm"
                  icon={<Icon icon={CreditCard} size="sm" />}
                  onClick={() => navigate('/payments')}
                />
              )}
            </div>

            {canManage && (
              <div className="flex items-center justify-end gap-2">
                {isTimed && (
                  <Button
                    label={ev.isEnabled ? 'Re-activate / New Cycle' : 'Activate Event'}
                    variant="primary"
                    size="sm"
                    icon={<Icon icon={RotateCcw} size="sm" />}
                    onClick={() => openActivateDialog(ev)}
                  />
                )}

                {!isTimed && !ev.isEnabled && (
                  <Button
                    label="Enable Event"
                    variant="primary"
                    size="sm"
                    icon={<Icon icon={Power} size="sm" />}
                    onClick={() => setPendingToggle({ event: ev, action: 'enable_onetime' })}
                  />
                )}

                {ev.isEnabled && (
                  <Button
                    label="Deactivate"
                    variant="destructive"
                    size="sm"
                    icon={<Icon icon={XCircle} size="sm" />}
                    onClick={() => setPendingToggle({ event: ev, action: 'deactivate' })}
                  />
                )}
              </div>
            )}
          </div>
        </div>
      </Card>
    );
  };

  return (
    <ConsolePage
      icon={<Icon icon={CalendarClock} size="md" color="accent" />}
      title="Live Events Control"
      subtitle="Monitor all 4 in-game events, control availability, and re-activate Login 7 Days or X2 First Top-Up rounds across the game and Web Top-Up Portal."
      actions={
        <Button
          label={refreshing ? 'Refreshing...' : 'Refresh Events'}
          variant="primary"
          size="sm"
          icon={<RefreshCw size={14} className={refreshing ? 'animate-spin' : ''} />}
          isLoading={refreshing || loading}
          onClick={() => void loadEvents(true)}
        />
      }
      banner={
        <VStack gap={2}>
          {notice && (
            <Banner
              status={notice.status}
              title={notice.title}
              description={notice.text}
              collapsible={false}
            >
              <Button
                label="Dismiss"
                variant="ghost"
                size="sm"
                onClick={() => setNotice(null)}
              />
            </Banner>
          )}
          {!canManage && (
            <Banner
              status="info"
              title="Read-Only Access"
              description="Your role has view-only access to Live Events. Contact an Administrator if you need permission to activate or turn off events."
              collapsible={false}
            />
          )}
          {error && (
            <Banner
              status="error"
              title="Failed to Load Events"
              description={error}
              collapsible={false}
            />
          )}
        </VStack>
      }
    >
      <VStack gap={5}>
        <KpiSummaryStrip items={kpiStats} />

        {loading && events.length === 0 ? (
          <Card variant="default" padding={6}>
            <Text type="supporting" size="sm" color="secondary">
              Loading live events...
            </Text>
          </Card>
        ) : events.length === 0 ? (
          <Card variant="default" padding={6}>
            <EmptyState
              icon={<Icon icon={Sparkles} size="lg" color="accent" />}
              title="No Events Available"
              description="No live events could be loaded right now. Please try refreshing again."
              actions={
                <Button
                  label="Retry"
                  variant="primary"
                  onClick={() => void loadEvents(true)}
                />
              }
            />
          </Card>
        ) : (
          <>
            {/* Section 1: Timed / Re-activatable Events */}
            <VStack gap={3}>
              <HStack justify="between" vAlign="center" wrap="wrap" gap={2}>
                <VStack gap={0.5}>
                  <Heading level={2}>Timed & Re-activatable Events</Heading>
                  <Text type="supporting" size="sm" color="secondary">
                    Re-activating these events opens a fresh schedule and lets you reset player progress for a new cycle.
                  </Text>
                </VStack>
                <Badge label={`${timedEvents.length} TIMED EVENTS`} variant="cyan" />
              </HStack>

              <div className="grid grid-cols-1 xl:grid-cols-2 items-stretch gap-4">
                {timedEvents.map(renderEventCard)}
              </div>
            </VStack>

            {/* Section 2: One-Time Account Events */}
            <VStack gap={3}>
              <HStack justify="between" vAlign="center" wrap="wrap" gap={2}>
                <VStack gap={0.5}>
                  <Heading level={2}>One-Time Account Events</Heading>
                  <Text type="supporting" size="sm" color="secondary">
                    Permanent per-account milestone campaigns. Each hides automatically once a player claims all rewards.
                  </Text>
                </VStack>
                <Badge label={`${oneTimeEvents.length} ONE-TIME EVENTS`} variant="purple" />
              </HStack>

              <div className="grid grid-cols-1 xl:grid-cols-2 items-stretch gap-4">
                {oneTimeEvents.map(renderEventCard)}
              </div>
            </VStack>
          </>
        )}
      </VStack>

      {/* Activate / Re-activate Timed Event Dialog */}
      <Dialog
        isOpen={Boolean(activateTarget)}
        onOpenChange={(open) => {
          if (!open && !activating) {
            setActivateTarget(null);
            setActivateError(null);
          }
        }}
        purpose="form"
        width={540}
        maxHeight="90dvh"
      >
        {activateTarget && (
          <form onSubmit={handleConfirmActivateTimed} className="flex flex-col flex-1 min-h-0 gap-3">
            <div className="shrink-0">
              <DialogHeader
                title={`Activate ${activateTarget.title}`}
                subtitle={`TIMED EVENT · CURRENT CYCLE #${activateTarget.cycleNumber}`}
                startContent={<Icon icon={RotateCcw} size="md" color="accent" />}
                onOpenChange={(open) => {
                  if (!open && !activating) {
                    setActivateTarget(null);
                    setActivateError(null);
                  }
                }}
              />
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto pr-1">
              <VStack gap={3}>
                {activateError && (
                  <Banner
                    status="error"
                    title="Activation Failed"
                    description={activateError}
                    collapsible={false}
                  />
                )}

                <NumberInput
                  label="Event Duration (Days)"
                  value={durationDays}
                  onChange={(val) => {
                    setDurationDays(val);
                    if (activateError) setActivateError(null);
                  }}
                  min={1}
                  max={3650}
                  step={1}
                  isIntegerOnly
                  hasNumberSteppers
                  units="Days"
                />

                <HStack gap={1.5} wrap="wrap" vAlign="center">
                  <Text type="supporting" size="xsm" color="secondary">
                    Quick presets:
                  </Text>
                  {(DURATION_PRESETS[activateTarget.eventKey] ?? [7, 14, 30, 90]).map((days) => (
                    <Button
                      key={days}
                      type="button"
                      size="sm"
                      variant={durationDays === days ? 'primary' : 'secondary'}
                      label={`${days}d`}
                      onClick={() => setDurationDays(days)}
                    />
                  ))}
                </HStack>

                <Card variant="muted" padding={3}>
                  <CheckboxInput
                    label={`Reset Cycle for All Players (Cycle #${activateTarget.cycleNumber} → #${activateTarget.cycleNumber + 1})`}
                    description={getEventCatalogMeta(activateTarget.eventKey).resetImpactNote}
                    value={resetCycle}
                    onChange={setResetCycle}
                    size="sm"
                    width="100%"
                  />
                </Card>

                <Banner
                  status={resetCycle ? 'warning' : 'info'}
                  title={
                    resetCycle
                      ? `Cycle #${activateTarget.cycleNumber + 1} Will Reset Player Progress`
                      : `Continuing Cycle #${activateTarget.cycleNumber}`
                  }
                  description={
                    resetCycle
                      ? activateTarget.eventKey === 'x2_first_topup'
                        ? 'All players (including those who already claimed X2 previously) will immediately become eligible for X2 First Top-Up again in-game and on the Web Top-Up Portal.'
                        : 'All players will start fresh from Day 1 for the new Login 7 Days cycle.'
                      : 'Existing player progress in the current cycle will be preserved; only the active window and end date will be updated.'
                  }
                  collapsible={false}
                />
              </VStack>
            </div>

            <div className="shrink-0 pt-3 border-t border-[var(--color-border-subtle)]">
              <HStack gap={2} justify="end" wrap="wrap">
                <Button
                  type="button"
                  variant="secondary"
                  label="Cancel"
                  isDisabled={activating}
                  onClick={() => {
                    setActivateTarget(null);
                    setActivateError(null);
                  }}
                />
                <Button
                  type="submit"
                  variant="primary"
                  label={
                    activating
                      ? 'Activating...'
                      : resetCycle
                        ? `Activate Cycle #${activateTarget.cycleNumber + 1}`
                        : 'Save & Activate'
                  }
                  isLoading={activating}
                />
              </HStack>
            </div>
          </form>
        )}
      </Dialog>

      {/* Deactivate or One-Time Enable Confirmation */}
      <SensitiveActionModal
        isOpen={Boolean(pendingToggle)}
        onClose={() => setPendingToggle(null)}
        onConfirm={handleConfirmSensitiveToggle}
        title={
          pendingToggle?.action === 'deactivate'
            ? `Deactivate ${pendingToggle.event.title}`
            : `Enable ${pendingToggle?.event.title ?? 'Event'}`
        }
        description={
          pendingToggle?.action === 'deactivate'
            ? pendingToggle.event.eventKey === 'x2_first_topup'
              ? 'Turning off X2 First Top-Up immediately stops double-gem bonuses on new purchases and hides the X2 promotion in-game and on the Web Top-Up Portal.'
              : 'Turning off this event immediately ends its active window and hides it from players in-game.'
            : 'Re-enabling this one-time event makes it visible again to players who have not yet completed it.'
        }
        targetLabel="Event"
        targetValue={pendingToggle?.event.title}
        actionLabel={pendingToggle?.action === 'deactivate' ? 'Yes, Deactivate' : 'Yes, Enable'}
        severity="HIGH"
      />
    </ConsolePage>
  );
};

export default EventManagement;
