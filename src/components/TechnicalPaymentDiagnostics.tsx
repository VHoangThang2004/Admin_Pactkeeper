import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  CreditCard,
  RefreshCw,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  XCircle,
} from 'lucide-react';
import { Badge, type BadgeVariant } from '@astryxdesign/core/Badge';
import { Banner } from '@astryxdesign/core/Banner';
import { Button } from '@astryxdesign/core/Button';
import { Card } from '@astryxdesign/core/Card';
import { EmptyState } from '@astryxdesign/core/EmptyState';
import { Grid } from '@astryxdesign/core/Grid';
import { HStack, VStack } from '@astryxdesign/core/Stack';
import { Icon } from '@astryxdesign/core/Icon';
import { IconButton } from '@astryxdesign/core/IconButton';
import { SegmentedControl, SegmentedControlItem } from '@astryxdesign/core/SegmentedControl';
import { Selector } from '@astryxdesign/core/Selector';
import { Table, pixel, proportional, type TableColumn } from '@astryxdesign/core/Table';
import { Text } from '@astryxdesign/core/Text';
import { TextInput } from '@astryxdesign/core/TextInput';
import { adminClient } from '../api/adminClient';
import { ConsolePage } from './ConsolePage';
import { SensitiveActionModal } from './SensitiveActionModal';
import { recordAuditEvent } from '../services/adminSecurityService';
import { fetchTechnicalPaymentIssues } from '../services/technicalDiagnosticsService';
import type { TechnicalPaymentOrder } from '../types';

type TechStatusFilter = 'ISSUES' | 'PENDING' | 'CANCELLED' | 'PAID' | 'ALL';
type TechOrderRow = TechnicalPaymentOrder & Record<string, unknown>;

const LIMIT_OPTIONS = [
  { value: '50', label: '50 orders' },
  { value: '100', label: '100 orders' },
  { value: '200', label: '200 orders' },
  { value: '0', label: 'All (up to 500)' },
];

const getStatusBadge = (status: TechnicalPaymentOrder['status']): { variant: BadgeVariant; label: string } => {
  if (status === 'PAID') return { variant: 'success', label: 'PAID' };
  if (status === 'PENDING') return { variant: 'warning', label: 'PENDING' };
  return { variant: 'error', label: 'CANCELLED' };
};

export const TechnicalPaymentDiagnostics: React.FC = () => {
  const [orders, setOrders] = useState<TechnicalPaymentOrder[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<TechStatusFilter>('ISSUES');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [limit, setLimit] = useState<number>(100);

  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [syncingCode, setSyncingCode] = useState<number | null>(null);
  const [cancelTarget, setCancelTarget] = useState<TechnicalPaymentOrder | null>(null);
  const [cancelLoading, setCancelLoading] = useState<boolean>(false);
  const [cancelError, setCancelError] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ status: 'success' | 'error'; text: string } | null>(null);

  const fetchOrdersSnapshot = useCallback(async () => {
    try {
      const list = await fetchTechnicalPaymentIssues({
        status: statusFilter,
        search: searchQuery,
        limit,
      });
      return { orders: list, error: null as string | null };
    } catch (err: any) {
      return {
        orders: [] as TechnicalPaymentOrder[],
        error:
          err?.response?.status === 404
            ? 'Endpoint GET /api/payment/technical/issues is not active on this backend build yet. Restart Backend_Pactkeeper to enable technical payment diagnostics.'
            : err?.response?.data?.message || 'Unable to load PayOS technical order queue.',
      };
    }
  }, [statusFilter, searchQuery, limit]);

  const reloadOrders = useCallback(async () => {
    const snap = await fetchOrdersSnapshot();
    setOrders(snap.orders);
    setError(snap.error);
  }, [fetchOrdersSnapshot]);

  useEffect(() => {
    let active = true;
    fetchOrdersSnapshot()
      .then((snap) => {
        if (!active) return;
        setOrders(snap.orders);
        setError(snap.error);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [fetchOrdersSnapshot]);

  const handleRefresh = async () => {
    setLoading(true);
    try {
      await reloadOrders();
    } finally {
      setLoading(false);
    }
  };

  const handleCopy = (val: string) => {
    navigator.clipboard?.writeText(val);
    setCopiedKey(val);
    setTimeout(() => setCopiedKey(null), 1800);
  };

  const handleResync = useCallback(
    async (order: TechnicalPaymentOrder) => {
      setSyncingCode(order.orderCode);
      setNotice(null);
      try {
        const res = await adminClient.post(`/payment/sync/${order.orderCode}`);
        const nextStatus = res.data?.status || order.status;
        await recordAuditEvent({
          action: 'PAYMENT_ORDER_TECH_RESYNC',
          category: 'PAYMENT',
          severity: 'MEDIUM',
          targetType: 'PurchaseOrder',
          targetId: String(order.orderCode),
          targetLabel: `Order #${order.orderCode}`,
          beforeState: { status: order.status },
          afterState: { status: nextStatus },
        });
        setNotice({
          status: 'success',
          text: `Order #${order.orderCode}: ${res.data?.message || `Reconciled status → ${nextStatus}`}`,
        });
        await reloadOrders();
      } catch (err: any) {
        setNotice({
          status: 'error',
          text: err?.response?.data?.message || `Failed to reconcile order #${order.orderCode}.`,
        });
      } finally {
        setSyncingCode(null);
      }
    },
    [reloadOrders],
  );

  const handleConfirmCancel = async (rationale: string) => {
    if (!cancelTarget) return;
    setCancelLoading(true);
    setCancelError(null);
    try {
      const res = await adminClient.post(`/payment/cancel-order/${cancelTarget.orderCode}`);
      await recordAuditEvent({
        action: 'PAYMENT_ORDER_TECH_CANCELLED',
        category: 'PAYMENT',
        severity: 'HIGH',
        targetType: 'PurchaseOrder',
        targetId: String(cancelTarget.orderCode),
        targetLabel: `Order #${cancelTarget.orderCode}`,
        rationale,
        beforeState: { status: cancelTarget.status },
        afterState: { status: 'CANCELLED' },
      });
      setNotice({
        status: 'success',
        text: res.data?.message || `Order #${cancelTarget.orderCode} cancelled.`,
      });
      setCancelTarget(null);
      await reloadOrders();
    } catch (err: any) {
      setCancelError(
        err?.response?.data?.message ||
          `Failed to cancel order #${cancelTarget.orderCode}. Ensure backend is restarted with Technical Support cancel permission.`,
      );
    } finally {
      setCancelLoading(false);
    }
  };

  const counts = useMemo(() => {
    let pending = 0;
    let stuck = 0;
    let cancelled = 0;
    let paid = 0;
    for (const o of orders) {
      if (o.status === 'PENDING') {
        pending++;
        if (o.isExpiredWindow) stuck++;
      } else if (o.status === 'CANCELLED') {
        cancelled++;
      } else if (o.status === 'PAID') {
        paid++;
      }
    }
    return { pending, stuck, cancelled, paid };
  }, [orders]);

  const columns = useMemo<TableColumn<TechOrderRow>[]>(
    () => [
      {
        key: 'orderCode',
        header: 'Order Code',
        width: pixel(190),
        renderCell: (row) => (
          <HStack gap={1} vAlign="center">
            <Text type="code" size="xsm" weight="semibold" hasTabularNumbers>
              #{row.orderCode}
            </Text>
            <IconButton
              label={`Copy order code ${row.orderCode}`}
              tooltip={copiedKey === String(row.orderCode) ? 'Copied!' : 'Copy order code'}
              variant="ghost"
              size="sm"
              icon={<Icon icon={copiedKey === String(row.orderCode) ? Check : Copy} />}
              onClick={() => handleCopy(String(row.orderCode))}
            />
          </HStack>
        ),
      },
      {
        key: 'player',
        header: 'Player & Pack Ref',
        width: proportional(1.8, { minWidth: 220 }),
        renderCell: (row) => (
          <VStack gap={0.5}>
            <HStack gap={1} vAlign="center">
              <Text type="code" size="xsm" weight="semibold">
                {row.playerId}
              </Text>
              <IconButton
                label={`Copy player ID ${row.playerId}`}
                tooltip={copiedKey === row.playerId ? 'Copied!' : 'Copy Player ID'}
                variant="ghost"
                size="sm"
                icon={<Icon icon={copiedKey === row.playerId ? Check : Copy} />}
                onClick={() => handleCopy(row.playerId)}
              />
            </HStack>
            <Text type="code" size="xsm" color="secondary" hasTabularNumbers>
              Pack #{row.topUpPackId.slice(-6)} • {row.gemsAmount.toLocaleString()} Gems
            </Text>
          </VStack>
        ),
      },
      {
        key: 'status',
        header: 'Technical Status',
        width: pixel(190),
        renderCell: (row) => {
          const sb = getStatusBadge(row.status);
          return (
            <HStack gap={1.5} vAlign="center" wrap="wrap">
              <Badge label={sb.label} variant={sb.variant} />
              {row.isExpiredWindow && (
                <Badge
                  label="EXPIRED >15m"
                  variant="error"
                  icon={<Icon icon={AlertTriangle} />}
                />
              )}
              {!row.hasCheckoutUrl && row.status === 'PENDING' && (
                <Badge label="NO CHECKOUT URL" variant="warning" />
              )}
            </HStack>
          );
        },
      },
      {
        key: 'age',
        header: 'Created / Age',
        width: pixel(180),
        renderCell: (row) => (
          <VStack gap={0.5}>
            <Text type="code" size="xsm" hasTabularNumbers>
              {new Date(row.createdAt).toLocaleString()}
            </Text>
            <Text type="code" size="xsm" color="secondary" hasTabularNumbers>
              Age: {row.ageMinutes < 60 ? `${row.ageMinutes.toFixed(0)}m` : `${(row.ageMinutes / 60).toFixed(1)}h`}
            </Text>
          </VStack>
        ),
      },
      {
        key: 'actions',
        header: 'Technical Actions',
        width: pixel(210),
        align: 'end',
        renderCell: (row) => (
          <HStack gap={1.5} hAlign="end" vAlign="center">
            {row.status === 'PENDING' ? (
              <>
                <Button
                  variant="secondary"
                  size="sm"
                  isLoading={syncingCode === row.orderCode}
                  icon={<Icon icon={RefreshCw} />}
                  label="Re-Sync"
                  onClick={() => handleResync(row)}
                />
                <Button
                  variant="destructive"
                  size="sm"
                  icon={<Icon icon={XCircle} />}
                  label="Cancel"
                  onClick={() => {
                    setCancelError(null);
                    setCancelTarget(row);
                  }}
                />
              </>
            ) : (
              <Badge
                label={row.status === 'PAID' ? 'Settled' : 'Closed'}
                variant="neutral"
                icon={<Icon icon={row.status === 'PAID' ? CheckCircle2 : ShieldCheck} />}
              />
            )}
          </HStack>
        ),
      },
    ],
    [copiedKey, syncingCode, handleResync],
  );

  return (
    <ConsolePage
      badge="PAYOS TECHNICAL ORDER DIAGNOSTICS"
      badgeVariant="info"
      icon={<Icon icon={CreditCard} size="md" color="info" />}
      title="PAYMENT ORDER DIAGNOSTICS"
      subtitle="Investigate stuck PENDING/CANCELLED PayOS orders, run gateway reconciliation, and clear expired checkout sessions without exposing VND business revenue."
      meta={
        <HStack gap={2} vAlign="center" wrap="wrap">
          <Badge label="NON-FINANCIAL VIEW • VND HIDDEN" variant="info" />
          <Badge
            label={`${counts.pending} Pending`}
            variant={counts.pending > 0 ? 'warning' : 'neutral'}
          />
          {counts.stuck > 0 && (
            <Badge label={`${counts.stuck} Expired >15m`} variant="error" />
          )}
        </HStack>
      }
      actions={
        <Button
          variant="primary"
          size="sm"
          isLoading={loading}
          icon={<Icon icon={RefreshCw} />}
          label="Refresh Queue"
          onClick={handleRefresh}
        />
      }
      banner={
        notice ? (
          <Banner
            status={notice.status}
            title={notice.status === 'success' ? 'Order Reconciled' : 'Operation Failed'}
            description={notice.text}
            isDismissable
            onDismiss={() => setNotice(null)}
          />
        ) : error ? (
          <Banner
            status="warning"
            title="Technical Payment Endpoint Unavailable"
            description={error}
          />
        ) : undefined
      }
    >
      <VStack gap={4}>
        <Grid columns={{ minWidth: 180, max: 4 }} gap={3}>
          <Card variant="default" padding={4}>
            <VStack gap={1}>
              <HStack justify="between" vAlign="center">
                <Text type="label" size="xsm" color="secondary">
                  Pending Orders
                </Text>
                <Icon icon={Clock} size="sm" color="warning" />
              </HStack>
              <Text size="xl" weight="bold" type="code" hasTabularNumbers>
                {counts.pending}
              </Text>
              <Text type="supporting" size="xsm" color="secondary">
                Awaiting PayOS webhook / sync
              </Text>
            </VStack>
          </Card>

          <Card variant="default" padding={4}>
            <VStack gap={1}>
              <HStack justify="between" vAlign="center">
                <Text type="label" size="xsm" color="secondary">
                  Expired Window (&gt;15m)
                </Text>
                <Icon icon={AlertTriangle} size="sm" color="error" />
              </HStack>
              <Text size="xl" weight="bold" type="code" hasTabularNumbers>
                {counts.stuck}
              </Text>
              <Text type="supporting" size="xsm" color="secondary">
                Safe to Re-Sync or Cancel
              </Text>
            </VStack>
          </Card>

          <Card variant="default" padding={4}>
            <VStack gap={1}>
              <HStack justify="between" vAlign="center">
                <Text type="label" size="xsm" color="secondary">
                  Cancelled / Failed
                </Text>
                <Icon icon={XCircle} size="sm" color="error" />
              </HStack>
              <Text size="xl" weight="bold" type="code" hasTabularNumbers>
                {counts.cancelled}
              </Text>
              <Text type="supporting" size="xsm" color="secondary">
                Expired or user/staff cancelled
              </Text>
            </VStack>
          </Card>

          <Card variant="default" padding={4}>
            <VStack gap={1}>
              <HStack justify="between" vAlign="center">
                <Text type="label" size="xsm" color="secondary">
                  Confirmed (In View)
                </Text>
                <Icon icon={CheckCircle2} size="sm" color="success" />
              </HStack>
              <Text size="xl" weight="bold" type="code" hasTabularNumbers>
                {counts.paid}
              </Text>
              <Text type="supporting" size="xsm" color="secondary">
                Gems &amp; bundle items granted
              </Text>
            </VStack>
          </Card>
        </Grid>

        <Card padding={4}>
          <VStack gap={3}>
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex-1 min-w-[220px]">
                <TextInput
                  label="Search orders"
                  isLabelHidden
                  size="sm"
                  value={searchQuery}
                  onChange={setSearchQuery}
                  startIcon={Search}
                  placeholder="Search by OrderCode, Player ID, or Pack ID..."
                  hasClear
                  width="100%"
                />
              </div>

              <SegmentedControl
                label="Filter order status"
                value={statusFilter}
                onChange={(val) => setStatusFilter(val as TechStatusFilter)}
                size="sm"
              >
                <SegmentedControlItem value="ISSUES" label="Issues" />
                <SegmentedControlItem value="PENDING" label="Pending" />
                <SegmentedControlItem value="CANCELLED" label="Cancelled" />
                <SegmentedControlItem value="PAID" label="Paid" />
                <SegmentedControlItem value="ALL" label="All" />
              </SegmentedControl>

              <Selector
                label="Orders limit"
                isLabelHidden
                startIcon={SlidersHorizontal}
                options={LIMIT_OPTIONS}
                value={String(limit)}
                onChange={(val) => setLimit(Number(val))}
                variant="secondary"
                size="sm"
                width={136}
              />
            </div>

            {orders.length === 0 ? (
              <EmptyState
                isCompact
                icon={<Icon icon={ShieldCheck} size="lg" color="success" />}
                title={loading ? 'Loading PayOS diagnostic queue...' : 'No orders match this filter'}
                description={
                  loading
                    ? 'Querying /api/payment/technical/issues...'
                    : 'Switch filter to All to inspect settled orders as well.'
                }
              />
            ) : (
              <div className="rounded-lg border border-[var(--color-border)] pk-scrollable-panel max-h-[540px]">
                <Table
                  data={orders as TechOrderRow[]}
                  columns={columns}
                  idKey="id"
                  density="balanced"
                  dividers="rows"
                  hasHover
                />
              </div>
            )}
          </VStack>
        </Card>
      </VStack>

      <SensitiveActionModal
        isOpen={cancelTarget !== null}
        title="Cancel Stuck PayOS Order"
        description="Cancels this PENDING PayOS payment link on the gateway and marks the order CANCELLED in MongoDB."
        severity="HIGH"
        actionLabel="Cancel Order"
        targetSummary={
          cancelTarget
            ? `Order #${cancelTarget.orderCode} • Player ${cancelTarget.playerId} • Age ${cancelTarget.ageMinutes.toFixed(0)}m`
            : undefined
        }
        loading={cancelLoading}
        error={cancelError}
        onCancel={() => {
          setCancelTarget(null);
          setCancelError(null);
        }}
        onConfirm={handleConfirmCancel}
      />
    </ConsolePage>
  );
};
