import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertOctagon,
  AlertTriangle,
  CreditCard,
  Download,
  Filter,
  KeyRound,
  RefreshCw,
  Search,
  ServerCrash,
  SlidersHorizontal,
  Swords,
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
import { Link } from '@astryxdesign/core/Link';
import { SegmentedControl, SegmentedControlItem } from '@astryxdesign/core/SegmentedControl';
import { Selector } from '@astryxdesign/core/Selector';
import { Table, pixel, proportional, type TableColumn } from '@astryxdesign/core/Table';
import { Text } from '@astryxdesign/core/Text';
import { TextInput } from '@astryxdesign/core/TextInput';
import { VStack } from '@astryxdesign/core/VStack';
import {
  fetchDiagnosticEvents,
  fetchDiagnosticsSummary,
} from '../services/technicalDiagnosticsService';
import type {
  ServerHealthApiRouteMetric,
  TechnicalDiagnosticCategory,
  TechnicalDiagnosticEvent,
  TechnicalDiagnosticSeverity,
  TechnicalDiagnosticsSummary,
} from '../types';

type CategoryFilter = 'ALL' | TechnicalDiagnosticCategory;
type SeverityFilter = 'ALL' | TechnicalDiagnosticSeverity;
type RouteMetricRow = ServerHealthApiRouteMetric & Record<string, unknown>;

const CATEGORY_OPTIONS = [
  { value: 'ALL', label: 'All Categories' },
  { value: 'LOGIN_ERROR', label: 'Login Errors' },
  { value: 'MATCHMAKING_ERROR', label: 'Matchmaking & Matches' },
  { value: 'PAYMENT_ERROR', label: 'PayOS & Payments' },
  { value: 'SYSTEM_ERROR', label: 'Server Errors' },
];

const LIMIT_OPTIONS = [
  { value: '50', label: '50 events' },
  { value: '100', label: '100 events' },
  { value: '200', label: '200 events' },
  { value: '0', label: 'All (up to 500)' },
];

const getSeverityVariant = (
  severity: TechnicalDiagnosticSeverity,
): 'error' | 'warning' | 'neutral' => {
  if (severity === 'CRITICAL' || severity === 'ERROR') return 'error';
  if (severity === 'WARN') return 'warning';
  return 'neutral';
};

const getCategoryVariant = (
  category: TechnicalDiagnosticCategory,
): 'yellow' | 'info' | 'error' | 'warning' => {
  switch (category) {
    case 'LOGIN_ERROR':
      return 'warning';
    case 'MATCHMAKING_ERROR':
      return 'info';
    case 'PAYMENT_ERROR':
      return 'yellow';
    default:
      return 'error';
  }
};

const getCategoryLabel = (category: TechnicalDiagnosticCategory): string => {
  switch (category) {
    case 'LOGIN_ERROR':
      return 'LOGIN';
    case 'MATCHMAKING_ERROR':
      return 'MATCHMAKING';
    case 'PAYMENT_ERROR':
      return 'PAYOS';
    default:
      return 'SYSTEM';
  }
};

export const TechnicalDiagnosticsPanel: React.FC = () => {
  const [summary, setSummary] = useState<TechnicalDiagnosticsSummary | null>(null);
  const [events, setEvents] = useState<TechnicalDiagnosticEvent[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const [categoryFilter, setCategoryFilter] = useState<CategoryFilter>('ALL');
  const [severityFilter, setSeverityFilter] = useState<SeverityFilter>('ALL');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [limit, setLimit] = useState<number>(100);
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const fetchDiagnosticsSnapshot = useCallback(async () => {
    const [sumRes, evtRes] = await Promise.allSettled([
      fetchDiagnosticsSummary(24),
      fetchDiagnosticEvents({
        category: categoryFilter,
        severity: severityFilter,
        search: searchQuery,
        limit,
      }),
    ]);

    if (sumRes.status === 'rejected' && evtRes.status === 'rejected') {
      const status =
        sumRes.reason?.response?.status ?? evtRes.reason?.response?.status;
      return {
        summary: null,
        events: null,
        error:
          status === 404
            ? 'Technical diagnostics are currently unavailable on the server.'
            : sumRes.reason?.response?.data?.message || 'Unable to load technical diagnostics.',
      };
    }

    return {
      summary: sumRes.status === 'fulfilled' ? sumRes.value : null,
      events: evtRes.status === 'fulfilled' ? evtRes.value : null,
      error: null,
    };
  }, [categoryFilter, severityFilter, searchQuery, limit]);

  useEffect(() => {
    let active = true;
    fetchDiagnosticsSnapshot()
      .then((snap) => {
        if (!active) return;
        setError(snap.error);
        if (snap.summary) setSummary(snap.summary);
        if (snap.events) setEvents(snap.events);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [fetchDiagnosticsSnapshot]);

  const handleRefresh = async () => {
    setLoading(true);
    try {
      const snap = await fetchDiagnosticsSnapshot();
      setError(snap.error);
      if (snap.summary) setSummary(snap.summary);
      if (snap.events) setEvents(snap.events);
    } finally {
      setLoading(false);
    }
  };

  const handleExportCsv = () => {
    if (events.length === 0) return;
    const headers = [
      'TimestampUtc',
      'Category',
      'Severity',
      'Source',
      'StatusCode',
      'RequestPath',
      'PlayerId',
      'Username',
      'MatchId',
      'OrderCode',
      'IpAddress',
      'Message',
    ];
    const escapeCsv = (val: unknown) => `"${String(val ?? '').replaceAll('"', '""')}"`;
    const rows = events.map((e) =>
      [
        e.timestampUtc,
        e.category,
        e.severity,
        e.source,
        e.statusCode ?? '',
        e.requestPath ?? '',
        e.playerId ?? '',
        e.username ?? '',
        e.matchId ?? '',
        e.orderCode ?? '',
        e.ipAddress ?? '',
        e.message,
      ]
        .map(escapeCsv)
        .join(','),
    );
    const csv = [headers.join(','), ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `pactkeeper-diagnostics-${new Date().toISOString().slice(0, 19).replaceAll(':', '-')}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const routeColumns = useMemo<TableColumn<RouteMetricRow>[]>(
    () => [
      {
        key: 'route',
        header: 'Service Route',
        width: proportional(2, { minWidth: 260 }),
        renderCell: (row) => (
          <Text type="code" size="xsm" weight="semibold" className="whitespace-nowrap">
            {row.route}
          </Text>
        ),
      },
      {
        key: 'requests',
        header: 'Requests',
        width: pixel(115),
        align: 'end',
        renderCell: (row) => (
          <Text type="code" size="xsm" hasTabularNumbers className="whitespace-nowrap">
            {row.totalRequests.toLocaleString()}
          </Text>
        ),
      },
      {
        key: 'clientErrors',
        header: 'Client Errors',
        width: pixel(145),
        align: 'end',
        renderCell: (row) => (
          <Badge
            label={row.error4xxCount.toLocaleString()}
            variant={row.error4xxCount > 0 ? 'warning' : 'neutral'}
          />
        ),
      },
      {
        key: 'serverErrors',
        header: 'Server Errors',
        width: pixel(150),
        align: 'end',
        renderCell: (row) => (
          <Badge
            label={row.error5xxCount.toLocaleString()}
            variant={row.error5xxCount > 0 ? 'error' : 'neutral'}
          />
        ),
      },
      {
        key: 'rate',
        header: 'Error %',
        width: pixel(120),
        align: 'end',
        renderCell: (row) => (
          <Badge
            label={`${row.errorRatePercent.toFixed(1)}%`}
            variant={
              row.error5xxCount > 0
                ? 'error'
                : row.errorRatePercent >= 10
                  ? 'warning'
                  : 'success'
            }
          />
        ),
      },
      {
        key: 'latency',
        header: 'Avg / Max ms',
        width: pixel(210),
        align: 'end',
        renderCell: (row) => (
          <Text
            type="code"
            size="xsm"
            color="secondary"
            hasTabularNumbers
            className="whitespace-nowrap"
          >
            {row.avgLatencyMs.toFixed(1)} / {row.maxLatencyMs.toFixed(0)} ms
          </Text>
        ),
      },
    ],
    [],
  );

  const api = summary?.api ?? null;

  return (
    <VStack gap={4}>
      {error && (
        <Banner
          status="warning"
          title="Technical Diagnostics Unavailable"
          description={error}
        />
      )}

      {/* 24h Incident Category Summary (clickable quick filters) */}
      <Grid columns={{ minWidth: 190, max: 4 }} gap={3}>
        <button
          type="button"
          onClick={() =>
            setCategoryFilter((prev) => (prev === 'LOGIN_ERROR' ? 'ALL' : 'LOGIN_ERROR'))
          }
          className={`text-left rounded-xl transition-all ${
            categoryFilter === 'LOGIN_ERROR' ? 'ring-2 ring-[var(--color-accent)]' : ''
          }`}
        >
          <Card variant="default" padding={4} className="pk-interactive-card h-full">
            <VStack gap={1.5}>
              <HStack justify="between" vAlign="center">
                <Text type="label" size="xsm" color="secondary">
                  Player Login Errors (24h)
                </Text>
                <Icon icon={KeyRound} size="sm" color="warning" />
              </HStack>
              <Text size="xl" weight="bold" type="code" hasTabularNumbers>
                {summary?.loginErrorsCount ?? 0}
              </Text>
              <Text type="supporting" size="xsm" color="secondary">
                Steam, Google &amp; account sign-ins
              </Text>
            </VStack>
          </Card>
        </button>

        <button
          type="button"
          onClick={() =>
            setCategoryFilter((prev) =>
              prev === 'MATCHMAKING_ERROR' ? 'ALL' : 'MATCHMAKING_ERROR',
            )
          }
          className={`text-left rounded-xl transition-all ${
            categoryFilter === 'MATCHMAKING_ERROR' ? 'ring-2 ring-[var(--color-accent)]' : ''
          }`}
        >
          <Card variant="default" padding={4} className="pk-interactive-card h-full">
            <VStack gap={1.5}>
              <HStack justify="between" vAlign="center">
                <Text type="label" size="xsm" color="secondary">
                  Matchmaking &amp; Matches (24h)
                </Text>
                <Icon icon={Swords} size="sm" color="info" />
              </HStack>
              <Text size="xl" weight="bold" type="code" hasTabularNumbers>
                {summary?.matchmakingErrorsCount ?? 0}
              </Text>
              <Text type="supporting" size="xsm" color="secondary">
                Full ports, start failures, disconnects
              </Text>
            </VStack>
          </Card>
        </button>

        <button
          type="button"
          onClick={() =>
            setCategoryFilter((prev) => (prev === 'PAYMENT_ERROR' ? 'ALL' : 'PAYMENT_ERROR'))
          }
          className={`text-left rounded-xl transition-all ${
            categoryFilter === 'PAYMENT_ERROR' ? 'ring-2 ring-[var(--color-accent)]' : ''
          }`}
        >
          <Card variant="default" padding={4} className="pk-interactive-card h-full">
            <VStack gap={1.5}>
              <HStack justify="between" vAlign="center">
                <Text type="label" size="xsm" color="secondary">
                  PayOS &amp; Payments (24h)
                </Text>
                <Icon icon={CreditCard} size="sm" color="accent" />
              </HStack>
              <Text size="xl" weight="bold" type="code" hasTabularNumbers>
                {summary?.paymentErrorsCount ?? 0}
              </Text>
              <Text type="supporting" size="xsm" color="secondary">
                Checkout link, order sync &amp; verification errors
              </Text>
            </VStack>
          </Card>
        </button>

        <button
          type="button"
          onClick={() =>
            setCategoryFilter((prev) => (prev === 'SYSTEM_ERROR' ? 'ALL' : 'SYSTEM_ERROR'))
          }
          className={`text-left rounded-xl transition-all ${
            categoryFilter === 'SYSTEM_ERROR' ? 'ring-2 ring-[var(--color-accent)]' : ''
          }`}
        >
          <Card variant="default" padding={4} className="pk-interactive-card h-full">
            <VStack gap={1.5}>
              <HStack justify="between" vAlign="center">
                <Text type="label" size="xsm" color="secondary">
                  Server Errors (24h)
                </Text>
                <Icon icon={ServerCrash} size="sm" color="error" />
              </HStack>
              <Text size="xl" weight="bold" type="code" hasTabularNumbers>
                {summary?.systemErrorsCount ?? 0}
              </Text>
              <Text type="supporting" size="xsm" color="secondary">
                {summary?.criticalCount ?? 0} Critical events recorded
              </Text>
            </VStack>
          </Card>
        </button>
      </Grid>

      {/* Service Response Time & Error Breakdown */}
      {api && (
        <Card padding={4}>
          <VStack gap={3}>
            <HStack justify="between" vAlign="center" wrap="wrap" gap={2}>
              <HStack gap={2} vAlign="center">
                <Icon icon={Activity} size="md" color="info" />
                <VStack gap={0.5}>
                  <Heading level={3} className="font-cinzel">
                    SERVICE RESPONSE TIME &amp; ERROR BREAKDOWN
                  </Heading>
                  <Text type="supporting" size="xsm" color="secondary">
                    Live server request monitoring • {api.totalRequests.toLocaleString()} total
                    requests since last restart
                  </Text>
                </VStack>
              </HStack>

              <HStack gap={2} vAlign="center" wrap="wrap">
                <Badge
                  label={`Error Rate: ${api.errorRatePercent.toFixed(2)}%`}
                  variant={
                    api.status5xxCount > 0
                      ? 'error'
                      : api.errorRatePercent >= 5
                        ? 'warning'
                        : 'success'
                  }
                />
                <Badge label={`Avg ${api.avgLatencyMs.toFixed(1)} ms`} variant="info" />
                <Badge label={`Peak ${api.p95LatencyMs.toFixed(1)} ms`} variant="neutral" />
                <Badge
                  label={`5m Errors: ${api.errorsLast5Min}`}
                  variant={api.errorsLast5Min > 0 ? 'warning' : 'neutral'}
                />
              </HStack>
            </HStack>

            {api.topRoutes.length === 0 ? (
              <Text type="supporting" size="xsm" color="secondary">
                No server traffic recorded yet since last restart.
              </Text>
            ) : (
              <div className="rounded-lg border border-[var(--color-border)] pk-scrollable-panel max-h-[320px]">
                <div className="min-w-[1000px]">
                  <Table
                    data={api.topRoutes as RouteMetricRow[]}
                    columns={routeColumns}
                    idKey="route"
                    density="compact"
                    dividers="rows"
                    hasHover
                  />
                </div>
              </div>
            )}
          </VStack>
        </Card>
      )}

      {/* Diagnostic Event Stream */}
      <Card padding={4}>
        <VStack gap={3}>
          <HStack justify="between" vAlign="center" wrap="wrap" gap={2}>
            <HStack gap={2} vAlign="center">
              <Icon icon={AlertOctagon} size="md" color="error" />
              <VStack gap={0.5}>
                <Heading level={3} className="font-cinzel">
                  TECHNICAL INCIDENT LOG
                </Heading>
                <Text type="supporting" size="xsm" color="secondary">
                  Recorded operational &amp; technical incident history
                </Text>
              </VStack>
            </HStack>

            <HStack gap={2} vAlign="center" wrap="wrap">
              <Button
                variant="secondary"
                size="sm"
                isDisabled={events.length === 0}
                icon={<Icon icon={Download} />}
                label="Export CSV"
                onClick={handleExportCsv}
              />
              <Button
                variant="primary"
                size="sm"
                isLoading={loading}
                icon={<Icon icon={RefreshCw} />}
                label="Refresh Logs"
                onClick={handleRefresh}
              />
            </HStack>
          </HStack>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex-1 min-w-[220px]">
              <TextInput
                label="Search diagnostic logs"
                isLabelHidden
                size="sm"
                value={searchQuery}
                onChange={setSearchQuery}
                startIcon={Search}
                placeholder="Search message, player, match ID, order number..."
                hasClear
                width="100%"
              />
            </div>

            <Selector
              label="Filter by diagnostic category"
              isLabelHidden
              startIcon={Filter}
              options={CATEGORY_OPTIONS}
              value={categoryFilter}
              onChange={(val) => setCategoryFilter(val as CategoryFilter)}
              variant="secondary"
              size="sm"
              width={215}
            />

            <SegmentedControl
              label="Filter by severity"
              value={severityFilter}
              onChange={(val) => setSeverityFilter(val as SeverityFilter)}
              size="sm"
            >
              <SegmentedControlItem value="ALL" label="ALL" />
              <SegmentedControlItem value="CRITICAL" label="CRITICAL" />
              <SegmentedControlItem value="ERROR" label="ERROR" />
              <SegmentedControlItem value="WARN" label="WARN" />
            </SegmentedControl>

            <Selector
              label="Limit diagnostic events"
              isLabelHidden
              startIcon={SlidersHorizontal}
              options={LIMIT_OPTIONS}
              value={String(limit)}
              onChange={(val) => setLimit(Number(val))}
              variant="secondary"
              size="sm"
              width={165}
            />
          </div>

          <Divider />

          {events.length === 0 ? (
            <EmptyState
              isCompact
              icon={<Icon icon={AlertTriangle} size="lg" color="secondary" />}
              title={
                loading
                  ? 'Loading technical diagnostic events...'
                  : 'No technical diagnostic events found'
              }
              description={
                loading
                  ? 'Loading technical incident logs...'
                  : 'No matching login, matchmaking, payment, or server incidents recorded.'
              }
            />
          ) : (
            <div className="max-h-[520px] overflow-y-auto pr-1 space-y-2">
              {events.map((evt) => {
                const isExpanded = expandedId === evt.id;
                return (
                  <Card key={evt.id} variant="muted" padding={3}>
                    <VStack gap={1.5}>
                      <HStack justify="between" vAlign="center" wrap="wrap" gap={2}>
                        <HStack gap={1.5} vAlign="center" wrap="wrap">
                          <Badge
                            label={evt.severity}
                            variant={getSeverityVariant(evt.severity)}
                          />
                          <Badge
                            label={getCategoryLabel(evt.category)}
                            variant={getCategoryVariant(evt.category)}
                          />
                          <Text type="code" size="xsm" weight="semibold">
                            {evt.source}
                          </Text>
                          {evt.statusCode != null && (
                            <Badge
                              label={`Status ${evt.statusCode}`}
                              variant={evt.statusCode >= 500 ? 'error' : 'warning'}
                            />
                          )}
                        </HStack>

                        <Text type="code" size="xsm" color="secondary" hasTabularNumbers>
                          {new Date(evt.timestampUtc).toLocaleString()}
                        </Text>
                      </HStack>

                      <Text size="sm" weight="medium">
                        {evt.message}
                      </Text>

                      <HStack justify="between" vAlign="center" wrap="wrap" gap={2}>
                        <HStack gap={2} vAlign="center" wrap="wrap">
                          {evt.requestPath && (
                            <Text type="code" size="xsm" color="secondary">
                              {evt.requestPath}
                            </Text>
                          )}
                          {(evt.username || evt.playerId) && (
                            <Text type="code" size="xsm" color="secondary">
                              User: {evt.username || evt.playerId}
                            </Text>
                          )}
                          {evt.matchId && (
                            <Link href={`/matches?matchId=${encodeURIComponent(evt.matchId)}`}>
                              <Text type="code" size="xsm" color="accent">
                                Match #{evt.matchId.slice(0, 8)} →
                              </Text>
                            </Link>
                          )}
                          {evt.orderCode != null && (
                            <Link href="/payments">
                              <Text type="code" size="xsm" color="accent">
                                Order #{evt.orderCode} →
                              </Text>
                            </Link>
                          )}
                          {evt.ipAddress && (
                            <Text type="code" size="xsm" color="secondary">
                              IP: {evt.ipAddress}
                            </Text>
                          )}
                        </HStack>

                        {evt.details && (
                          <Button
                            variant="ghost"
                            size="sm"
                            label={isExpanded ? 'Hide Details' : 'Details'}
                            onClick={() => setExpandedId(isExpanded ? null : evt.id)}
                          />
                        )}
                      </HStack>

                      {isExpanded && evt.details && (
                        <pre className="mt-1 rounded-md border border-[var(--color-border-subtle)] bg-[var(--color-bg-default)] p-2.5 text-xs font-mono whitespace-pre-wrap break-all overflow-x-auto">
                          {evt.details}
                        </pre>
                      )}
                    </VStack>
                  </Card>
                );
              })}
            </div>
          )}
        </VStack>
      </Card>
    </VStack>
  );
};
