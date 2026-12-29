import React, { useState } from 'react';
import {
  Check,
  Clock,
  Copy,
  ExternalLink,
  Receipt,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  UserCheck,
  XCircle,
} from 'lucide-react';
import { Badge } from '@astryxdesign/core/Badge';
import { Button } from '@astryxdesign/core/Button';
import { Card } from '@astryxdesign/core/Card';
import { Dialog, DialogHeader } from '@astryxdesign/core/Dialog';
import { EmptyState } from '@astryxdesign/core/EmptyState';
import { Icon } from '@astryxdesign/core/Icon';
import { HStack, StackItem, VStack } from '@astryxdesign/core/Stack';
import { Text } from '@astryxdesign/core/Text';
import type { PurchaseOrder, TopUpPackDto } from '../types';
import { InlineLoadingState } from './ui/LoadingState';

interface OrderDetailModalProps {
  isOpen: boolean;
  order: PurchaseOrder | null;
  fallbackOrderCode?: string | number | null;
  loading?: boolean;
  pack?: TopUpPackDto;
  playerName?: string;
  canManagePayments: boolean;
  canViewPlayers: boolean;
  actionLoading: 'sync' | 'cancel' | null;
  onClose: () => void;
  onSyncOrder?: (order: PurchaseOrder) => void;
  onCancelOrder?: (order: PurchaseOrder) => void;
  onInspectPlayer?: (playerId: string) => void;
  onOpenInPayments?: (orderCode: string | number) => void;
  onCopiedSignature?: () => void;
}

const formatVnd = (amount: number): string =>
  `${Math.round(amount || 0).toLocaleString('vi-VN')} ₫`;

const formatDateTime = (iso?: string): string => {
  if (!iso) return '—';
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return '—';
  return dt.toLocaleString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
};

const getOrderStatusBadge = (
  status: string,
): { variant: 'success' | 'warning' | 'error' | 'neutral' } => {
  if (status === 'PAID') return { variant: 'success' };
  if (status === 'PENDING') return { variant: 'warning' };
  if (status === 'CANCELLED') return { variant: 'error' };
  return { variant: 'neutral' };
};

const getOrderSignature = (order: PurchaseOrder | null): string => {
  if (!order) return '';
  const raw = order as unknown as Record<string, unknown>;
  const sig =
    raw.webhookSignature ?? raw.signature ?? raw.payOsSignature ?? raw.transactionSignature ?? '';
  return typeof sig === 'string' ? sig.trim() : '';
};

export const OrderDetailModal: React.FC<OrderDetailModalProps> = ({
  isOpen,
  order,
  fallbackOrderCode,
  loading = false,
  pack,
  playerName,
  canManagePayments,
  canViewPlayers,
  actionLoading,
  onClose,
  onSyncOrder,
  onCancelOrder,
  onInspectPlayer,
  onOpenInPayments,
  onCopiedSignature,
}) => {
  const [copiedSig, setCopiedSig] = useState(false);

  const displayOrderCode = order ? String(order.orderCode) : String(fallbackOrderCode ?? '');
  const selectedSig = getOrderSignature(order);

  const handleCopySignature = () => {
    if (!selectedSig) return;
    navigator.clipboard
      .writeText(selectedSig)
      .then(() => {
        setCopiedSig(true);
        onCopiedSignature?.();
        window.setTimeout(() => setCopiedSig(false), 1800);
      })
      .catch(() => {
        // Clipboard access denied
      });
  };

  return (
    <Dialog
      isOpen={isOpen}
      onOpenChange={(open) => {
        if (!open && actionLoading === null) {
          onClose();
        }
      }}
      purpose="info"
      width={540}
      maxHeight="88dvh"
      padding={5}
    >
      <div className="flex flex-col flex-1 min-h-0 gap-4">
        <div className="shrink-0">
          <DialogHeader
            title={displayOrderCode ? `Order #${displayOrderCode}` : 'Order Details'}
            subtitle="PayOS Order Receipt & Payment Verification"
            endContent={
              order ? (
                <Badge
                  label={order.status}
                  variant={getOrderStatusBadge(order.status).variant}
                />
              ) : undefined
            }
            onOpenChange={() => {
              if (actionLoading === null) onClose();
            }}
          />
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto pr-1">
          {loading && !order ? (
            <InlineLoadingState
              label={`Loading Order #${displayOrderCode}...`}
              description="Fetching latest PayOS receipt and verification details."
            />
          ) : !order ? (
            <EmptyState
              isCompact
              icon={<Receipt size={26} />}
              title={`Order #${displayOrderCode} Not Found`}
              description="This order reference was not found in the current PayOS history. You can open Payments to search the full ledger."
            />
          ) : (
            <VStack gap={3}>
              <Card padding={4} variant="muted">
                <VStack gap={3}>
                  <HStack justify="between" vAlign="center" gap={3}>
                    <Text type="label" size="xsm" color="secondary">
                      Internal Order ID
                    </Text>
                    <Text type="code" size="xsm">
                      {order.id}
                    </Text>
                  </HStack>

                  <HStack justify="between" vAlign="start" gap={3}>
                    <Text type="label" size="xsm" color="secondary">
                      Player Account
                    </Text>
                    <VStack gap={0} className="text-right">
                      <Text weight="semibold" size="sm">
                        {playerName || 'Username unavailable'}
                      </Text>
                      <Text type="code" size="xsm" color="secondary">
                        {order.playerId}
                      </Text>
                    </VStack>
                  </HStack>

                  <HStack justify="between" vAlign="center" gap={3}>
                    <Text type="label" size="xsm" color="secondary">
                      Top-Up Pack
                    </Text>
                    <Text size="sm" weight="medium">
                      {pack?.name || order.packId || 'Unknown Pack'}
                      {pack
                        ? ` (${(pack.gemsAmount ?? 0).toLocaleString('en-US')} Gems)`
                        : ''}
                    </Text>
                  </HStack>

                  <HStack justify="between" vAlign="center" gap={3}>
                    <Text type="label" size="xsm" color="secondary">
                      Settlement Amount
                    </Text>
                    <Text type="code" size="base" weight="bold" hasTabularNumbers>
                      {formatVnd(order.amount)}
                    </Text>
                  </HStack>

                  <HStack justify="between" vAlign="center" gap={3}>
                    <Text type="label" size="xsm" color="secondary">
                      Created At
                    </Text>
                    <Text type="code" size="xsm">
                      {formatDateTime(order.createdAt)}
                    </Text>
                  </HStack>
                </VStack>
              </Card>

              <Card padding={4} variant="muted">
                <VStack gap={2}>
                  <HStack justify="between" vAlign="center" gap={3}>
                    <Text type="label" size="xsm" color="secondary">
                      Payment Verification
                    </Text>
                    {order.status === 'PAID' ? (
                      <HStack gap={1.5} vAlign="center">
                        <Icon icon={ShieldCheck} size="sm" color="success" />
                        <Text type="code" size="xsm" weight="semibold">
                          {selectedSig
                            ? 'PayOS Paid (Verified Receipt)'
                            : 'PayOS Settled (Server Verified)'}
                        </Text>
                      </HStack>
                    ) : order.status === 'PENDING' ? (
                      <HStack gap={1.5} vAlign="center">
                        <Icon icon={Clock} size="sm" color="warning" />
                        <Text type="code" size="xsm" weight="semibold">
                          Awaiting PayOS Confirmation
                        </Text>
                      </HStack>
                    ) : (
                      <HStack gap={1.5} vAlign="center">
                        <Icon icon={ShieldAlert} size="sm" color="error" />
                        <Text type="code" size="xsm" weight="semibold">
                          Cancelled / Unsettled
                        </Text>
                      </HStack>
                    )}
                  </HStack>

                  {selectedSig && (
                    <HStack justify="between" vAlign="center" gap={2}>
                      <Text type="code" size="xsm" color="secondary" maxLines={1}>
                        {selectedSig}
                      </Text>
                      <StackItem size="static">
                        <Button
                          label={copiedSig ? 'Copied' : 'Copy'}
                          variant="ghost"
                          size="sm"
                          icon={copiedSig ? <Check size={13} /> : <Copy size={13} />}
                          onClick={handleCopySignature}
                        />
                      </StackItem>
                    </HStack>
                  )}
                </VStack>
              </Card>
            </VStack>
          )}
        </div>

        <div className="shrink-0 pt-3 border-t border-[var(--color-border-subtle)]">
          <HStack justify="between" vAlign="center" wrap="wrap" gap={2}>
            <HStack gap={2} wrap="wrap">
              {order && canViewPlayers && onInspectPlayer && (
                <Button
                  label="Inspect Player"
                  variant="secondary"
                  size="md"
                  icon={<UserCheck size={14} />}
                  onClick={() => {
                    onClose();
                    onInspectPlayer(order.playerId);
                  }}
                />
              )}
              {order && order.status === 'PENDING' && canManagePayments && onSyncOrder && (
                <Button
                  label="Sync PayOS"
                  variant="secondary"
                  size="md"
                  icon={<RefreshCw size={14} />}
                  isLoading={actionLoading === 'sync'}
                  isDisabled={actionLoading !== null}
                  onClick={() => onSyncOrder(order)}
                />
              )}
              {order && order.status === 'PENDING' && canManagePayments && onCancelOrder && (
                <Button
                  label="Cancel Order"
                  variant="destructive"
                  size="md"
                  icon={<XCircle size={14} />}
                  isLoading={actionLoading === 'cancel'}
                  isDisabled={actionLoading !== null}
                  onClick={() => onCancelOrder(order)}
                />
              )}
              {displayOrderCode && onOpenInPayments && (
                <Button
                  label="Open in Payments"
                  variant="ghost"
                  size="md"
                  icon={<ExternalLink size={14} />}
                  onClick={() => {
                    onClose();
                    onOpenInPayments(displayOrderCode);
                  }}
                />
              )}
            </HStack>
            <Button
              label="Close"
              variant="primary"
              size="md"
              isDisabled={actionLoading !== null}
              onClick={onClose}
            />
          </HStack>
        </div>
      </div>
    </Dialog>
  );
};
