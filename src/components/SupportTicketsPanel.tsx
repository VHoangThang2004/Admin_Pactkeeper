import React, { useCallback, useMemo, useState } from 'react';
import {
  Bug,
  CheckCircle2,
  Clock,
  CreditCard,
  Inbox,
  MessageSquare,
  Paperclip,
  RefreshCw,
  Search,
  Send,
  ShieldAlert,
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
import { SegmentedControl, SegmentedControlItem } from '@astryxdesign/core/SegmentedControl';
import { HStack, StackItem, VStack } from '@astryxdesign/core/Stack';
import { Heading, Text } from '@astryxdesign/core/Text';
import { TextArea } from '@astryxdesign/core/TextArea';
import { TextInput } from '@astryxdesign/core/TextInput';
import { adminClient } from '../api/adminClient';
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

type StatusFilter = 'ALL' | SupportTicketStatus;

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
    text: 'We have received your ticket and our Game Master team is investigating the logs now.',
  },
  {
    label: 'Fixed / Verified',
    text: 'We have verified and resolved your report. Please restart your game client if needed and let us know how we did!',
  },
  {
    label: 'Action Taken',
    text: 'Thank you for helping keep Pactkeeper fair. Our moderation team has reviewed the match evidence and applied appropriate action.',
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

export const SupportTicketsPanel: React.FC<SupportTicketsPanelProps> = ({
  tickets,
  loading,
  error,
  onRefresh,
  onTicketUpdated,
  onOpenLiveChat,
  onZoomImage,
}) => {
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedId, setSelectedId] = useState<string>('');
  const [draftState, setDraftState] = useState<{ ticketId: string; value: string } | null>(null);
  const [savingStatus, setSavingStatus] = useState<SupportTicketStatus | null>(null);
  const [feedbackState, setFeedbackState] = useState<{
    ticketId: string;
    error: string | null;
    success: string | null;
  } | null>(null);

  const filteredTickets = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return tickets.filter((ticket) => {
      if (statusFilter !== 'ALL' && ticket.status !== statusFilter) return false;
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

  const counts = useMemo(() => {
    let open = 0;
    let inProgress = 0;
    let waitingRating = 0;
    let resolved = 0;
    for (const t of tickets) {
      if (t.status === 'OPEN') open += 1;
      else if (t.status === 'IN_PROGRESS') inProgress += 1;
      else if (t.status === 'WAITING_RATING') waitingRating += 1;
      else if (t.status === 'RESOLVED') resolved += 1;
    }
    return { open, inProgress, waitingRating, resolved };
  }, [tickets]);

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

            <SegmentedControl
              label="Filter tickets by status"
              value={statusFilter}
              onChange={(val) => setStatusFilter(val as StatusFilter)}
              size="sm"
            >
              <SegmentedControlItem value="ALL" label={`All (${tickets.length})`} />
              <SegmentedControlItem value="OPEN" label={`Open (${counts.open})`} />
              <SegmentedControlItem value="IN_PROGRESS" label={`Active (${counts.inProgress})`} />
              <SegmentedControlItem
                value="WAITING_RATING"
                label={`Rating (${counts.waitingRating})`}
              />
              <SegmentedControlItem value="RESOLVED" label={`Done (${counts.resolved})`} />
            </SegmentedControl>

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

        {filteredTickets.length === 0 ? (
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
                <VStack gap={1}>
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
                    {selectedTicket.subCategory && (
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
                        {selectedTicket.playerName} (UID: {selectedTicket.playerId})
                      </Text>
                    </HStack>
                    <HStack gap={1} vAlign="center">
                      <Icon icon={Clock} size="xsm" color="secondary" />
                      <Text type="supporting" size="xsm">
                        {formatDateTime(selectedTicket.createdAt)}
                      </Text>
                    </HStack>
                  </HStack>
                </VStack>

                <Button
                  variant="secondary"
                  size="sm"
                  icon={<MessageSquare size={14} />}
                  label="Open Live Chat"
                  onClick={() => onOpenLiveChat(selectedTicket.playerId)}
                />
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
                  onDismiss={() => setFeedbackState((prev) => (prev ? { ...prev, error: null } : null))}
                />
              )}
              {saveSuccess && (
                <Banner
                  status="success"
                  title="Ticket Updated"
                  description={saveSuccess}
                  isDismissable
                  onDismiss={() => setFeedbackState((prev) => (prev ? { ...prev, success: null } : null))}
                />
              )}

              {/* Metadata & Description */}
              <Card variant="muted" padding={4}>
                <VStack gap={3}>
                  {selectedTicket.targetReference && (
                    <Text type="code" size="sm">
                      Reference / Target: {selectedTicket.targetReference}
                    </Text>
                  )}
                  {selectedTicket.clientVersion && (
                    <Text type="supporting" size="xsm">
                      Client Build: v{selectedTicket.clientVersion}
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

              {/* Player CSAT Rating Block (if rated) */}
              {typeof selectedTicket.rating === 'number' && (
                <Card variant="muted" padding={4}>
                  <VStack gap={1.5}>
                    <HStack gap={2} vAlign="center">
                      <Icon icon={Star} size="sm" color="accent" />
                      <Text weight="bold" size="sm">
                        Player CSAT Rating: {selectedTicket.rating} / 5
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

              {/* GM Response Composer */}
              <VStack gap={3}>
                <HStack gap={1.5} wrap="wrap">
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
                  label="Official Support Response (visible to player)"
                  placeholder="Write your investigation summary or resolution steps for the player..."
                  value={responseDraft}
                  onChange={setResponseDraft}
                  rows={4}
                  width="100%"
                />

                {selectedTicket.handledBy && (
                  <Text type="supporting" size="xsm">
                    Last handled by {selectedTicket.handledBy} · Updated{' '}
                    {formatDateTime(selectedTicket.updatedAt)}
                  </Text>
                )}
              </VStack>
            </div>

            {/* Footer Action Bar */}
            <div className="shrink-0 p-3.5 sm:p-4 border-t border-[var(--color-border-subtle)]">
              <HStack justify="between" vAlign="center" gap={2} wrap="wrap">
                <Button
                  variant="secondary"
                  size="sm"
                  label="Mark In Progress"
                  isLoading={savingStatus === 'IN_PROGRESS'}
                  isDisabled={Boolean(savingStatus)}
                  onClick={() => void handleTransition('IN_PROGRESS')}
                />
                <HStack gap={2} wrap="wrap">
                  <Button
                    variant="primary"
                    size="sm"
                    icon={<Send size={14} />}
                    label="Send Reply & Request Rating"
                    isLoading={savingStatus === 'WAITING_RATING'}
                    isDisabled={Boolean(savingStatus) || !responseDraft.trim()}
                    onClick={() => void handleTransition('WAITING_RATING')}
                  />
                  <Button
                    variant="secondary"
                    size="sm"
                    icon={<CheckCircle2 size={14} />}
                    label="Resolve Directly"
                    isLoading={savingStatus === 'RESOLVED'}
                    isDisabled={Boolean(savingStatus)}
                    onClick={() => void handleTransition('RESOLVED')}
                  />
                </HStack>
              </HStack>
            </div>
          </div>
        )}
      </Card>
    </div>
  );
};
