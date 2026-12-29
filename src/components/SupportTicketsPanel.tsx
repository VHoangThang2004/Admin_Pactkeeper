import React, { useCallback, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Bug,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  CreditCard,
  ExternalLink,
  Inbox,
  MessageSquare,
  Paperclip,
  RefreshCw,
  RotateCcw,
  Search,
  Send,
  ShieldAlert,
  ShieldCheck,
  Star,
  Ticket,
  User,
} from 'lucide-react';
import { Badge } from '@astryxdesign/core/Badge';
import { Banner } from '@astryxdesign/core/Banner';
import { Button } from '@astryxdesign/core/Button';
import { Card } from '@astryxdesign/core/Card';
import { EmptyState } from '@astryxdesign/core/EmptyState';
import { Icon } from '@astryxdesign/core/Icon';
import { IconButton } from '@astryxdesign/core/IconButton';
import { HStack, StackItem, VStack } from '@astryxdesign/core/Stack';
import { Heading, Text } from '@astryxdesign/core/Text';
import { TextArea } from '@astryxdesign/core/TextArea';
import { TextInput } from '@astryxdesign/core/TextInput';
import { adminClient } from '../api/adminClient';
import { SupportQueueSkeleton } from './ui/LoadingState';
import type { SupportTicketDto, SupportTicketStatus } from '../types';

interface SupportTicketsPanelProps {
  tickets: SupportTicketDto[];
  loading: boolean;
  error: string | null;
  onRefresh: () => void;
  onTicketUpdated: (updated: SupportTicketDto) => void;
  onOpenLiveChat: (playerId: string) => void;
  onZoomImage: (url: string) => void;
}

type StatusFilter = 'ALL' | 'NEEDS_ACTION' | 'WAITING_RATING' | 'RESOLVED';

const STATUS_BADGE_MAP: Record<
  string,
  { label: string; variant: 'warning' | 'info' | 'success' | 'neutral' }
> = {
  OPEN: { label: 'Open', variant: 'warning' },
  IN_PROGRESS: { label: 'In Progress', variant: 'info' },
  WAITING_RATING: { label: 'Waiting Rating', variant: 'info' },
  RESOLVED: { label: 'Resolved', variant: 'success' },
};

const CATEGORY_LABELS: Record<string, string> = {
  BUG: 'Bug Report',
  REPORT_PLAYER: 'Player Report',
  ACCOUNT_APPEAL: 'Account Appeal',
  PAYMENT: 'Payment / PayOS',
  FEEDBACK: 'Feedback',
};

const QUICK_TICKET_RESPONSES = [
  {
    label: 'Investigating',
    text: 'We have received your request and our Support team is checking the server logs now.',
  },
  {
    label: 'Fixed / Verified',
    text: 'We have verified and resolved your issue. Please restart the game client if needed and let us know if everything looks good!',
  },
  {
    label: 'Action Taken',
    text: 'Thank you for helping keep Pactkeeper fair. Our moderation team has reviewed the evidence and taken appropriate action.',
  },
];

function formatDateTime(value?: string | null): string {
  if (!value) return '—';
  try {
    return new Date(value).toLocaleString();
  } catch {
    return value;
  }
}

function getCategoryIcon(category: string) {
  switch (category.toUpperCase()) {
    case 'BUG':
      return Bug;
    case 'REPORT_PLAYER':
    case 'ACCOUNT_APPEAL':
      return ShieldAlert;
    case 'PAYMENT':
      return CreditCard;
    default:
      return Ticket;
  }
}

function isRedundantSubCategory(category: string, subCategory?: string | null): boolean {
  if (!subCategory || !subCategory.trim()) return true;
  const normCat = category.trim().toLowerCase().replace(/[_\s-]+/g, '');
  const normSub = subCategory.trim().toLowerCase().replace(/[_\s-]+/g, '');
  const catLabel = (CATEGORY_LABELS[category] || '').toLowerCase().replace(/[_\s-]+/g, '');
  return normSub === normCat || normSub === catLabel;
}

export const SupportTicketsPanel: React.FC<SupportTicketsPanelProps> = ({
  tickets,
  loading,
  error,
  onRefresh,
  onTicketUpdated,
  onOpenLiveChat,
  onZoomImage,
}) => {
  const navigate = useNavigate();
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedId, setSelectedId] = useState<string>('');
  const [draftState, setDraftState] = useState<{ ticketId: string; value: string } | null>(null);
  const [savingStatus, setSavingStatus] = useState<SupportTicketStatus | null>(null);
  const [copiedUid, setCopiedUid] = useState<string | null>(null);
  const [feedbackState, setFeedbackState] = useState<{
    ticketId: string;
    error: string | null;
    success: string | null;
  } | null>(null);

  const filteredTickets = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return tickets.filter((ticket) => {
      if (statusFilter === 'NEEDS_ACTION') {
        if (ticket.status !== 'OPEN' && ticket.status !== 'IN_PROGRESS') return false;
      } else if (statusFilter !== 'ALL' && ticket.status !== statusFilter) {
        return false;
      }
      if (!q) return true;
      return (
        ticket.ticketCode.toLowerCase().includes(q) ||
        ticket.playerName.toLowerCase().includes(q) ||
        ticket.playerId.toLowerCase().includes(q) ||
        ticket.subject.toLowerCase().includes(q) ||
        ticket.description.toLowerCase().includes(q) ||
        ticket.category.toLowerCase().includes(q)
      );
    });
  }, [tickets, statusFilter, searchQuery]);

  const selectedTicket = useMemo(
    () =>
      filteredTickets.find((t) => t.id === selectedId) ??
      tickets.find((t) => t.id === selectedId) ??
      filteredTickets[0] ??
      null,
    [filteredTickets, tickets, selectedId]
  );

  const activeTicketId = selectedTicket?.id ?? '';
  const responseDraft =
    selectedTicket == null
      ? ''
      : draftState?.ticketId === selectedTicket.id
        ? draftState.value
        : selectedTicket.adminResponse || '';
  const saveError = feedbackState?.ticketId === activeTicketId ? feedbackState.error : null;
  const saveSuccess = feedbackState?.ticketId === activeTicketId ? feedbackState.success : null;

  const handleSelectTicket = useCallback(
    (ticketId: string) => {
      if (ticketId !== activeTicketId) {
        setDraftState(null);
        setFeedbackState(null);
      }
      setSelectedId(ticketId);
    },
    [activeTicketId]
  );

  const setResponseDraft = useCallback(
    (value: string) => {
      if (!activeTicketId) return;
      setSelectedId((prev) => prev || activeTicketId);
      setDraftState({ ticketId: activeTicketId, value });
    },
    [activeTicketId]
  );

  const handleCopyUid = useCallback((uid: string) => {
    navigator.clipboard.writeText(uid);
    setCopiedUid(uid);
    window.setTimeout(() => setCopiedUid(null), 1500);
  }, []);

  const counts = useMemo(() => {
    let needsAction = 0;
    let waitingRating = 0;
    let resolved = 0;
    for (const t of tickets) {
      if (t.status === 'OPEN' || t.status === 'IN_PROGRESS') needsAction += 1;
      else if (t.status === 'WAITING_RATING') waitingRating += 1;
      else if (t.status === 'RESOLVED') resolved += 1;
    }
    return { all: tickets.length, needsAction, waitingRating, resolved };
  }, [tickets]);

  const filterPills: Array<{ id: StatusFilter; label: string; count: number }> = useMemo(
    () => [
      { id: 'ALL', label: 'All', count: counts.all },
      { id: 'NEEDS_ACTION', label: 'Needs Action', count: counts.needsAction },
      { id: 'WAITING_RATING', label: 'Waiting Rating', count: counts.waitingRating },
      { id: 'RESOLVED', label: 'Resolved', count: counts.resolved },
    ],
    [counts]
  );

  const handleTransition = useCallback(
    async (nextStatus: SupportTicketStatus) => {
      if (!selectedTicket || savingStatus) return;
      const ticketId = selectedTicket.id;
      setSelectedId((prev) => prev || ticketId);
      setSavingStatus(nextStatus);
      setFeedbackState(null);
      try {
        const res = await adminClient.patch<SupportTicketDto>(
          `/support/tickets/admin/${ticketId}`,
          {
            status: nextStatus,
            adminResponse: responseDraft.trim(),
          }
        );
        if (res.data) {
          onTicketUpdated(res.data);
          setDraftState({ ticketId, value: res.data.adminResponse || '' });
          setFeedbackState({
            ticketId,
            error: null,
            success: `Ticket ${res.data.ticketCode} updated to ${STATUS_BADGE_MAP[res.data.status]?.label ?? res.data.status}.`,
          });
        }
      } catch {
        setFeedbackState({
          ticketId,
          error: 'Failed to update ticket status. Please check connection and try again.',
          success: null,
        });
      } finally {
        setSavingStatus(null);
      }
    },
    [selectedTicket, savingStatus, responseDraft, onTicketUpdated]
  );

  const isResolved = selectedTicket?.status === 'RESOLVED';
  const showSubCategory =
    selectedTicket != null &&
    !isRedundantSubCategory(selectedTicket.category, selectedTicket.subCategory);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 flex-1 min-h-0">
      {/* Left Column: Ticket Queue */}
      <Card padding={0} elevation="low" className="flex flex-col h-[380px] lg:h-full min-h-0">
        <div className="shrink-0 p-3.5 sm:p-4 border-b border-[var(--color-border-subtle)]">
          <VStack gap={3}>
            <HStack justify="between" vAlign="center" gap={2}>
              <HStack gap={2} vAlign="center">
                <Icon icon={Ticket} size="sm" color="accent" />
                <Heading level={2} className="font-cinzel">
                  TICKETS ({filteredTickets.length})
                </Heading>
              </HStack>
              <IconButton
                icon={<RefreshCw size={15} className={loading ? 'animate-spin' : ''} />}
                label="Refresh tickets"
                size="sm"
                variant="ghost"
                isLoading={loading}
                onClick={onRefresh}
              />
            </HStack>

            {/* Clean wrapping filter pills (no truncated labels) */}
            <div className="flex items-center gap-1.5 flex-wrap">
              {filterPills.map((pill) => {
                const active = statusFilter === pill.id;
                return (
                  <button
                    key={pill.id}
                    type="button"
                    onClick={() => setStatusFilter(pill.id)}
                    className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer border ${
                      active
                        ? 'bg-[var(--color-accent-primary)] text-white border-[var(--color-accent-primary)]'
                        : 'bg-[var(--color-background-surface)] text-[var(--color-text-secondary)] border-[var(--color-border-subtle)] hover:text-[var(--color-text-primary)]'
                    }`}
                  >
                    <span>{pill.label}</span>
                    <span className="opacity-80">({pill.count})</span>
                  </button>
                );
              })}
            </div>

            <TextInput
              label="Search tickets"
              isLabelHidden
              placeholder="Search code, player, or subject..."
              value={searchQuery}
              onChange={setSearchQuery}
              startIcon={Search}
              size="sm"
              width="100%"
            />
          </VStack>
        </div>

        {error && (
          <div className="p-3">
            <Banner status="warning" title="Ticket Sync Error" description={error} />
          </div>
        )}

        {loading && tickets.length === 0 ? (
          <SupportQueueSkeleton items={6} label="Loading support tickets..." />
        ) : filteredTickets.length === 0 ? (
          <div className="flex-1 flex items-center justify-center p-6">
            <EmptyState
              icon={<Icon icon={Inbox} size="lg" color="secondary" />}
              title="No matching tickets"
              description="Submitted Help Center bug reports, player reports, and appeals will appear here."
            />
          </div>
        ) : (
          <div className="flex-1 min-h-0 overflow-y-auto divide-y divide-[var(--color-border-subtle)]">
            {filteredTickets.map((ticket) => {
              const isSelected = selectedTicket?.id === ticket.id;
              const statusMeta = STATUS_BADGE_MAP[ticket.status] ?? {
                label: ticket.status,
                variant: 'neutral' as const,
              };
              const CatIcon = getCategoryIcon(ticket.category);

              return (
                <button
                  key={ticket.id}
                  type="button"
                  onClick={() => handleSelectTicket(ticket.id)}
                  className="w-full text-left p-3.5 transition-colors cursor-pointer hover:bg-[var(--color-surface-hover)]"
                  style={{
                    borderLeftWidth: 3,
                    borderLeftStyle: 'solid',
                    borderLeftColor: isSelected
                      ? 'var(--color-accent-primary)'
                      : 'transparent',
                    backgroundColor: isSelected
                      ? 'color-mix(in srgb, var(--color-accent-primary) 9%, transparent)'
                      : 'transparent',
                  }}
                >
                  <VStack gap={1.5}>
                    <HStack justify="between" vAlign="center" gap={2}>
                      <HStack gap={1.5} vAlign="center">
                        <Icon icon={CatIcon} size="xsm" color="accent" />
                        <Text type="code" size="xsm" weight="semibold">
                          {ticket.ticketCode}
                        </Text>
                      </HStack>
                      <Badge label={statusMeta.label} variant={statusMeta.variant} />
                    </HStack>

                    <Text weight="semibold" size="sm" maxLines={1}>
                      {ticket.subject}
                    </Text>

                    <HStack justify="between" vAlign="center" gap={2}>
                      <Text type="supporting" size="xsm" maxLines={1}>
                        {ticket.playerName} · {CATEGORY_LABELS[ticket.category] ?? ticket.category}
                      </Text>
                      {typeof ticket.rating === 'number' && (
                        <StackItem size="static">
                          <HStack gap={0.5} vAlign="center">
                            <Star size={12} fill="currentColor" />
                            <Text type="code" size="xsm">
                              {ticket.rating}/5
                            </Text>
                          </HStack>
                        </StackItem>
                      )}
                    </HStack>
                  </VStack>
                </button>
              );
            })}
          </div>
        )}
      </Card>

      {/* Right Column: Ticket Detail & GM Resolution */}
      <Card
        padding={0}
        elevation="low"
        className="lg:col-span-2 flex flex-col min-h-[420px] lg:h-full min-h-0"
      >
        {!selectedTicket ? (
          <div className="flex-1 flex items-center justify-center p-8">
            <EmptyState
              icon={<Icon icon={Ticket} size="lg" color="secondary" />}
              title="Select a ticket to inspect"
              description="Choose any player submission from the left queue to review evidence, reply, and update its status."
            />
          </div>
        ) : (
          <div className="flex flex-col flex-1 min-h-0">
            {/* Ticket Header */}
            <div className="shrink-0 p-4 border-b border-[var(--color-border-subtle)]">
              <HStack justify="between" vAlign="start" gap={3} wrap="wrap">
                <VStack gap={1.5}>
                  <HStack gap={2} vAlign="center" wrap="wrap">
                    <Text type="code" size="sm" weight="bold">
                      {selectedTicket.ticketCode}
                    </Text>
                    <Badge
                      label={
                        STATUS_BADGE_MAP[selectedTicket.status]?.label ?? selectedTicket.status
                      }
                      variant={STATUS_BADGE_MAP[selectedTicket.status]?.variant ?? 'neutral'}
                    />
                    <Badge
                      label={
                        CATEGORY_LABELS[selectedTicket.category] ?? selectedTicket.category
                      }
                      variant="neutral"
                    />
                    {showSubCategory && selectedTicket.subCategory && (
                      <Badge label={selectedTicket.subCategory} variant="neutral" />
                    )}
                  </HStack>
                  <Heading level={3} weight="bold">
                    {selectedTicket.subject}
                  </Heading>
                  <HStack gap={3} vAlign="center" wrap="wrap">
                    <HStack gap={1} vAlign="center">
                      <Icon icon={User} size="xsm" color="secondary" />
                      <Text type="supporting" size="xsm">
                        {selectedTicket.playerName}
                      </Text>
                      <button
                        type="button"
                        onClick={() => handleCopyUid(selectedTicket.playerId)}
                        className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-mono text-[var(--color-text-secondary)] hover:bg-[var(--color-surface-hover)] hover:text-[var(--color-text-primary)] cursor-pointer"
                        title="Copy Player UID"
                      >
                        <span>UID: {selectedTicket.playerId.slice(0, 8)}…</span>
                        {copiedUid === selectedTicket.playerId ? (
                          <Check size={11} />
                        ) : (
                          <Copy size={11} />
                        )}
                      </button>
                    </HStack>
                    <HStack gap={1} vAlign="center">
                      <Icon icon={Clock} size="xsm" color="secondary" />
                      <Text type="supporting" size="xsm">
                        {formatDateTime(selectedTicket.createdAt)}
                      </Text>
                    </HStack>
                  </HStack>
                </VStack>

                <HStack gap={2} vAlign="center" wrap="wrap">
                  <Button
                    variant="secondary"
                    size="sm"
                    icon={<ExternalLink size={13} />}
                    label="Players"
                    onClick={() => navigate('/players')}
                  />
                  <Button
                    variant="secondary"
                    size="sm"
                    icon={<MessageSquare size={14} />}
                    label="Open Live Chat"
                    onClick={() => onOpenLiveChat(selectedTicket.playerId)}
                  />
                </HStack>
              </HStack>
            </div>

            {/* Ticket Body */}
            <div className="flex-1 min-h-0 overflow-y-auto p-4 space-y-4">
              {saveError && (
                <Banner
                  status="error"
                  title="Update Failed"
                  description={saveError}
                  isDismissable
                  onDismiss={() =>
                    setFeedbackState((prev) => (prev ? { ...prev, error: null } : null))
                  }
                />
              )}
              {saveSuccess && (
                <Banner
                  status="success"
                  title="Ticket Updated"
                  description={saveSuccess}
                  isDismissable
                  onDismiss={() =>
                    setFeedbackState((prev) => (prev ? { ...prev, success: null } : null))
                  }
                />
              )}

              {/* 1. Player Submission */}
              <Card variant="muted" padding={4}>
                <VStack gap={3}>
                  <HStack justify="between" vAlign="center" wrap="wrap" gap={2}>
                    <Text type="label" size="xsm" color="secondary">
                      PLAYER SUBMISSION
                    </Text>
                    {selectedTicket.clientVersion && (
                      <Text type="code" size="xsm" color="secondary">
                        Client v{selectedTicket.clientVersion}
                      </Text>
                    )}
                  </HStack>

                  {selectedTicket.targetReference && (
                    <Text type="code" size="sm">
                      Reference / Target: {selectedTicket.targetReference}
                    </Text>
                  )}

                  <Text type="body" size="base" display="block">
                    {selectedTicket.description}
                  </Text>

                  {selectedTicket.attachmentUrl && (
                    <div className="pt-2">
                      <HStack gap={1.5} vAlign="center" className="mb-1.5">
                        <Paperclip size={13} />
                        <Text type="supporting" size="xsm" weight="semibold">
                          Attached Evidence
                        </Text>
                      </HStack>
                      <button
                        type="button"
                        onClick={() => onZoomImage(selectedTicket.attachmentUrl!)}
                        className="block overflow-hidden rounded-lg border border-[var(--color-border-subtle)] bg-black/20 cursor-zoom-in"
                      >
                        <img
                          src={selectedTicket.attachmentUrl}
                          alt="Ticket evidence"
                          className="max-h-56 w-auto max-w-full object-contain"
                        />
                      </button>
                    </div>
                  )}
                </VStack>
              </Card>

              {/* 2. Sent Support Response (if already replied) */}
              {selectedTicket.adminResponse && (
                <Card variant="muted" padding={4}>
                  <VStack gap={1.5}>
                    <HStack justify="between" vAlign="center" wrap="wrap" gap={2}>
                      <HStack gap={1.5} vAlign="center">
                        <Icon icon={ShieldCheck} size="xsm" color="accent" />
                        <Text type="label" size="xsm" color="secondary">
                          SENT SUPPORT RESPONSE
                        </Text>
                      </HStack>
                      <Text type="supporting" size="xsm" color="secondary">
                        {selectedTicket.handledBy ? `${selectedTicket.handledBy} · ` : ''}
                        {formatDateTime(selectedTicket.updatedAt)}
                      </Text>
                    </HStack>
                    <Text type="body" size="sm" display="block">
                      {selectedTicket.adminResponse}
                    </Text>
                  </VStack>
                </Card>
              )}

              {/* 3. Player CSAT Rating Block (if rated) */}
              {typeof selectedTicket.rating === 'number' && (
                <Card variant="muted" padding={4}>
                  <VStack gap={1.5}>
                    <HStack gap={2} vAlign="center">
                      <Icon icon={Star} size="sm" color="accent" />
                      <Text weight="bold" size="sm">
                        Player Rating: {selectedTicket.rating} / 5
                      </Text>
                      {selectedTicket.ratedAt && (
                        <Text type="supporting" size="xsm">
                          · {formatDateTime(selectedTicket.ratedAt)}
                        </Text>
                      )}
                    </HStack>
                    {selectedTicket.ratingComment && (
                      <Text type="body" size="sm">
                        “{selectedTicket.ratingComment}”
                      </Text>
                    )}
                  </VStack>
                </Card>
              )}

              {/* 4. GM Response Composer (only shown while ticket is active / waiting rating) */}
              {!isResolved ? (
                <VStack gap={3}>
                  <HStack gap={1.5} wrap="wrap" vAlign="center">
                    <Text type="label" size="xsm" color="secondary">
                      Quick Fill:
                    </Text>
                    {QUICK_TICKET_RESPONSES.map((tpl) => (
                      <Button
                        key={tpl.label}
                        variant="secondary"
                        size="sm"
                        label={tpl.label}
                        onClick={() => setResponseDraft(tpl.text)}
                      />
                    ))}
                  </HStack>

                  <TextArea
                    label="Support Response (visible to player)"
                    placeholder="Write your investigation summary or resolution steps for the player..."
                    value={responseDraft}
                    onChange={setResponseDraft}
                    rows={4}
                    width="100%"
                  />

                  {!responseDraft.trim() && (
                    <Text type="supporting" size="xsm" color="secondary">
                      Enter a response above to enable “Send Reply & Ask Rating”.
                    </Text>
                  )}
                </VStack>
              ) : (
                <Banner
                  status="info"
                  title="Ticket Resolved"
                  description={
                    selectedTicket.handledBy
                      ? `Closed by ${selectedTicket.handledBy} on ${formatDateTime(selectedTicket.resolvedAt || selectedTicket.updatedAt)}. Click "Reopen Ticket" below if further action is needed.`
                      : 'This ticket is closed. Click "Reopen Ticket" below if further action is needed.'
                  }
                />
              )}
            </div>

            {/* Footer Action Bar — Context-aware by status */}
            <div className="shrink-0 p-3.5 sm:p-4 border-t border-[var(--color-border-subtle)]">
              {isResolved ? (
                <HStack justify="end" vAlign="center" gap={2}>
                  <Button
                    variant="secondary"
                    size="sm"
                    icon={<RotateCcw size={14} />}
                    label="Reopen Ticket"
                    isLoading={savingStatus === 'IN_PROGRESS'}
                    isDisabled={Boolean(savingStatus)}
                    onClick={() => void handleTransition('IN_PROGRESS')}
                  />
                </HStack>
              ) : (
                <HStack justify="between" vAlign="center" gap={2} wrap="wrap">
                  <div>
                    {selectedTicket.status === 'OPEN' && (
                      <Button
                        variant="secondary"
                        size="sm"
                        label="Start Working"
                        isLoading={savingStatus === 'IN_PROGRESS'}
                        isDisabled={Boolean(savingStatus)}
                        onClick={() => void handleTransition('IN_PROGRESS')}
                      />
                    )}
                  </div>
                  <HStack gap={2} wrap="wrap">
                    <Button
                      variant="primary"
                      size="sm"
                      icon={<Send size={14} />}
                      label={
                        selectedTicket.status === 'WAITING_RATING'
                          ? 'Update Reply'
                          : 'Send Reply & Ask Rating'
                      }
                      isLoading={savingStatus === 'WAITING_RATING'}
                      isDisabled={Boolean(savingStatus) || !responseDraft.trim()}
                      onClick={() => void handleTransition('WAITING_RATING')}
                    />
                    <Button
                      variant="secondary"
                      size="sm"
                      icon={<CheckCircle2 size={14} />}
                      label="Mark Resolved"
                      isLoading={savingStatus === 'RESOLVED'}
                      isDisabled={Boolean(savingStatus)}
                      onClick={() => void handleTransition('RESOLVED')}
                    />
                  </HStack>
                </HStack>
              )}
            </div>
          </div>
        )}
      </Card>
    </div>
  );
};
