import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import * as signalR from '@microsoft/signalr';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Clock,
  Copy,
  ExternalLink,
  Eye,
  Headphones,
  Inbox,
  MessageSquare,
  Paperclip,
  Receipt,
  RefreshCw,
  Search,
  Send,
  ShieldCheck,
  Swords,
  User,
  X,
} from 'lucide-react';
import { Avatar } from '@astryxdesign/core/Avatar';
import { Badge } from '@astryxdesign/core/Badge';
import { Banner } from '@astryxdesign/core/Banner';
import { Button } from '@astryxdesign/core/Button';
import { Card } from '@astryxdesign/core/Card';
import { EmptyState } from '@astryxdesign/core/EmptyState';
import { Icon } from '@astryxdesign/core/Icon';
import { IconButton } from '@astryxdesign/core/IconButton';
import { SegmentedControl, SegmentedControlItem } from '@astryxdesign/core/SegmentedControl';
import { HStack, StackItem, VStack } from '@astryxdesign/core/Stack';
import { StatusDot } from '@astryxdesign/core/StatusDot';
import { Heading, Text } from '@astryxdesign/core/Text';
import { TextInput } from '@astryxdesign/core/TextInput';
import { adminClient } from '../api/adminClient';
import { ConsolePage } from '../components/ConsolePage';
import { OrderDetailModal } from '../components/OrderDetailModal';
import { SupportTicketsPanel } from '../components/SupportTicketsPanel';
import { ImageLightboxModal } from '../components/ui/ImageLightboxModal';
import {
  ChatTranscriptSkeleton,
  SupportQueueSkeleton,
} from '../components/ui/LoadingState';
import { useRealtimePresence } from '../hooks/useRealtimePresence';
import { recordAuditEvent } from '../services/adminSecurityService';
import type {
  ActiveChatPlayerDto,
  AdminPermissionKey,
  CounselRole,
  PurchaseOrder,
  SupportMessageDto,
  SupportTicketDto,
  TopUpPackDto,
} from '../types';
import { hasPermission } from '../utils/permissions';
import { getPlayerPresence } from '../utils/presence';
import { getPresenceBadgeVariant } from '../utils/presenceAstryx';

const ORDER_REF_REGEX = /\[(?:ORDER:#?|TXN-)(\d+)\]/gi;

function extractOrderRefs(text: string): { orderCodes: string[]; cleanText: string } {
  const orderCodes: string[] = [];
  const seen = new Set<string>();
  const cleanText = text
    .replace(ORDER_REF_REGEX, (_match, code: string) => {
      if (!seen.has(code)) {
        seen.add(code);
        orderCodes.push(code);
      }
      return '';
    })
    .replace(/\s{2,}/g, ' ')
    .trim();
  return { orderCodes, cleanText };
}

function formatSnippetWithOrderRefs(text: string): string {
  return text.replace(ORDER_REF_REGEX, (_match, code: string) => `Order #${code}`);
}

interface ActiveMatchSummary {
  matchId: string;
  mode?: string;
}

interface RawSupportPlayerRecord {
  playerId?: string;
  playerName?: string;
  username?: string;
  latestMessageText?: string;
  lastMessage?: string;
  latestMessageTime?: string;
  lastMessageAt?: string;
}

interface RawMatchHistoryRecord {
  matchId?: string;
  id?: string;
  status?: string | number;
  mode?: string;
  player1Id?: string;
  player2Id?: string;
}

function getPresenceDotVariant(state: string): 'success' | 'neutral' | 'error' {
  if (state === 'InBattle' || state === 'Online') return 'success';
  return 'neutral';
}

const MessageAttachment: React.FC<{ url: string; onZoom?: (url: string) => void }> = ({
  url,
  onZoom,
}) => {
  const [imgFailed, setImgFailed] = useState(false);

  if (imgFailed) {
    return (
      <a
        href={url}
        target="_blank"
        rel="noopener noreferrer"
        className="mt-1 inline-flex items-center gap-1.5 rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-surface-subtle)] px-2.5 py-1.5 text-xs font-medium text-[var(--color-accent-primary)] hover:underline"
      >
        <Paperclip size={13} />
        <span>View Attachment</span>
        <ExternalLink size={12} />
      </a>
    );
  }

  return (
    <button
      type="button"
      onClick={() => onZoom?.(url)}
      className="pk-attachment-btn mt-1.5 block overflow-hidden rounded-lg border border-[var(--color-border-subtle)] bg-black/20 cursor-zoom-in"
      title="Click to inspect attachment"
    >
      <img
        src={url}
        alt="Support message attachment"
        onError={() => setImgFailed(true)}
        className="pk-attachment-thumb max-h-48 w-auto max-w-full object-contain"
      />
    </button>
  );
};

const QUICK_TRIAGE_REPLIES = [
  {
    label: 'Investigating',
    text: 'Hello! Our support team has received your ticket and is checking the server logs now.',
  },
  {
    label: 'Order Verified',
    text: 'We have verified your PayOS receipt and confirmed your Gems have been added to your account.',
  },
  {
    label: 'Restart Client',
    text: 'Could you please fully restart the PactKeeper client and relogin so your session state refreshes cleanly?',
  },
  {
    label: 'Resolved',
    text: 'This issue has been resolved on our end. Let us know right here if you run into any further trouble!',
  },
];

/**
 * Player Support Desk & Live Chat Room (Screen 45 & 46).
 * Preserves SignalR /hubs/support real-time updates, HTTP endpoints, and battle inspection deep links.
 */
interface LiveSupportProps {
  role?: CounselRole;
  permissions?: AdminPermissionKey[];
}

export const LiveSupport: React.FC<LiveSupportProps> = ({
  role = 'Admin',
  permissions,
}) => {
  const canManagePayments = hasPermission(role, 'payments.manage', permissions);
  const canViewPayments = hasPermission(role, 'payments.view', permissions);
  const canViewPlayers = hasPermission(role, 'players.view', permissions);
  const navigate = useNavigate();
  const [workspaceTab, setWorkspaceTab] = useState<'CHAT' | 'TICKETS'>('CHAT');
  const [tickets, setTickets] = useState<SupportTicketDto[]>([]);
  const [ticketsLoading, setTicketsLoading] = useState(true);
  const [ticketsError, setTicketsError] = useState<string | null>(null);
  const [players, setPlayers] = useState<ActiveChatPlayerDto[]>([]);
  const [selectedPlayerId, setSelectedPlayerId] = useState<string>('');
  const [loadedChatPlayerId, setLoadedChatPlayerId] = useState<string>('');
  const [messages, setMessages] = useState<SupportMessageDto[]>([]);
  const [allOrders, setAllOrders] = useState<PurchaseOrder[]>([]);
  const [packMap, setPackMap] = useState<Map<string, TopUpPackDto>>(() => new Map());
  const [ordersStripOverride, setOrdersStripOverride] = useState<{
    playerId: string;
    open: boolean;
  } | null>(null);
  const [syncingOrderCode, setSyncingOrderCode] = useState<number | null>(null);
  const [inspectingOrderCode, setInspectingOrderCode] = useState<string | null>(null);
  const [inspectingOrderLoading, setInspectingOrderLoading] = useState<boolean>(false);
  const [orderModalActionLoading, setOrderModalActionLoading] = useState<'sync' | 'cancel' | null>(
    null,
  );
  const [orderSyncNotice, setOrderSyncNotice] = useState<{
    playerId: string;
    type: 'success' | 'error';
    text: string;
  } | null>(null);
  const [replyText, setReplyText] = useState('');
  const [queueFilter, setQueueFilter] = useState('');
  const [queueScope, setQueueScope] = useState<'ALL' | 'ACTIVE'>('ALL');
  const [isConnected, setIsConnected] = useState(false);
  const [loading, setLoading] = useState(true);
  const messagesLoading = Boolean(selectedPlayerId) && loadedChatPlayerId !== selectedPlayerId;
  const [sendError, setSendError] = useState<string | null>(null);
  const [queueError, setQueueError] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [zoomImageUrl, setZoomImageUrl] = useState<string | null>(null);
  const [pendingAttachmentUrl, setPendingAttachmentUrl] = useState<string | null>(null);
  const [pendingAttachmentName, setPendingAttachmentName] = useState<string>('');
  const [uploadingAttachment, setUploadingAttachment] = useState<boolean>(false);
  const [sendingMessage, setSendingMessage] = useState<boolean>(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const [activeMatchesMap, setActiveMatchesMap] = useState<Map<string, ActiveMatchSummary>>(
    () => new Map(),
  );

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, selectedPlayerId]);
  const { trackedPlayers } = useRealtimePresence();
  const trackedPresenceMap = useMemo(
    () => new Map(trackedPlayers.map((tp) => [tp.playerId, tp.presence])),
    [trackedPlayers],
  );

  const resolvePlayerPresence = useCallback(
    (playerId: string, fallbackTime?: string) => {
      const unified = trackedPresenceMap.get(playerId);
      if (unified) return unified;
      return getPlayerPresence(playerId, activeMatchesMap, fallbackTime);
    },
    [trackedPresenceMap, activeMatchesMap],
  );

  const selectedPlayerIdRef = useRef(selectedPlayerId);
  useEffect(() => {
    selectedPlayerIdRef.current = selectedPlayerId;
  }, [selectedPlayerId]);

  const activePlayer = players.find((p) => p.playerId === selectedPlayerId);
  const activePlayerRealName =
    (activePlayer?.playerName || activePlayer?.username || '').trim() ||
    messages
      .find(
        (m) =>
          m.sender !== 'admin' &&
          m.sender !== 'Admin' &&
          m.senderName &&
          m.senderName.trim(),
      )
      ?.senderName?.trim() ||
    (selectedPlayerId ? `Player #${selectedPlayerId.slice(-4).toUpperCase()}` : 'Player');

  const fetchSupportOrdersContext = useCallback(async () => {
    const [ordersRes, packsRes] = await Promise.allSettled([
      adminClient.get('/payment/history'),
      adminClient.get('/topuppack/all'),
    ]);
    const orders =
      ordersRes.status === 'fulfilled' && Array.isArray(ordersRes.value.data)
        ? (ordersRes.value.data.map((raw: any) => ({
            ...raw,
            id: String(raw.id ?? raw.orderCode ?? ''),
            orderCode: Number(raw.orderCode ?? 0),
            playerId: String(raw.playerId ?? ''),
            packId: String(raw.packId ?? raw.topUpPackId ?? ''),
            amount: Number(raw.amount ?? 0),
            status: (raw.status || 'PENDING') as PurchaseOrder['status'],
            createdAt: String(raw.createdAt ?? ''),
          })) as PurchaseOrder[])
        : null;
    const packs =
      packsRes.status === 'fulfilled' && Array.isArray(packsRes.value.data)
        ? (packsRes.value.data as TopUpPackDto[])
        : null;
    return { orders, packs };
  }, []);

  const loadSupportOrdersContext = useCallback(async () => {
    const { orders, packs } = await fetchSupportOrdersContext();
    if (orders) setAllOrders(orders);
    if (packs) {
      const next = new Map<string, TopUpPackDto>();
      packs.forEach((pk) => {
        if (pk.id) next.set(pk.id, pk);
      });
      setPackMap(next);
    }
  }, [fetchSupportOrdersContext]);

  useEffect(() => {
    let active = true;
    void fetchSupportOrdersContext().then(({ orders, packs }) => {
      if (!active) return;
      if (orders) setAllOrders(orders);
      if (packs) {
        const next = new Map<string, TopUpPackDto>();
        packs.forEach((pk) => {
          if (pk.id) next.set(pk.id, pk);
        });
        setPackMap(next);
      }
    });
    return () => {
      active = false;
    };
  }, [fetchSupportOrdersContext]);

  const ordersByCode = useMemo(() => {
    const map = new Map<string, PurchaseOrder>();
    allOrders.forEach((o) => map.set(String(o.orderCode), o));
    return map;
  }, [allOrders]);

  const activePlayerOrders = useMemo(() => {
    if (!selectedPlayerId) return [];
    return allOrders
      .filter((o) => o.playerId === selectedPlayerId)
      .sort((a, b) => (new Date(b.createdAt).getTime() || 0) - (new Date(a.createdAt).getTime() || 0))
      .slice(0, 5);
  }, [allOrders, selectedPlayerId]);

  const activePlayerPendingCount = useMemo(
    () => activePlayerOrders.filter((o) => o.status === 'PENDING').length,
    [activePlayerOrders],
  );

  const ordersStripOpen =
    ordersStripOverride && ordersStripOverride.playerId === selectedPlayerId
      ? ordersStripOverride.open
      : activePlayerPendingCount > 0;

  const activeOrderSyncNotice =
    orderSyncNotice && orderSyncNotice.playerId === selectedPlayerId ? orderSyncNotice : null;

  const handleSyncOrderInline = useCallback(
    async (orderCode: number) => {
      if (syncingOrderCode !== null) return;
      const targetPlayerId = selectedPlayerId;
      setSyncingOrderCode(orderCode);
      setOrderSyncNotice(null);
      try {
        const res = await adminClient.post(`/Payment/sync/${orderCode}`);
        await loadSupportOrdersContext();
        const nextStatus = res.data?.status ? ` (${res.data.status})` : '';
        setOrderSyncNotice({
          playerId: targetPlayerId,
          type: 'success',
          text:
            res.data?.message ||
            `Synced Order #${orderCode} with PayOS${nextStatus}.`,
        });
      } catch {
        setOrderSyncNotice({
          playerId: targetPlayerId,
          type: 'error',
          text: `Failed to sync Order #${orderCode} with PayOS.`,
        });
      } finally {
        setSyncingOrderCode(null);
      }
    },
    [syncingOrderCode, selectedPlayerId, loadSupportOrdersContext],
  );

  const handleOpenOrderModal = useCallback(
    (code: string | number) => {
      const normalized = String(code).trim();
      if (!normalized) return;
      setInspectingOrderCode(normalized);
      if (!ordersByCode.has(normalized)) {
        setInspectingOrderLoading(true);
        void loadSupportOrdersContext().finally(() => {
          setInspectingOrderLoading(false);
        });
      }
    },
    [ordersByCode, loadSupportOrdersContext],
  );

  const handleSyncOrderFromModal = useCallback(
    async (order: PurchaseOrder) => {
      if (!canManagePayments || orderModalActionLoading !== null) return;
      setOrderModalActionLoading('sync');
      try {
        const res = await adminClient.post(`/Payment/sync/${order.orderCode}`);
        await loadSupportOrdersContext();
        const nextStatus = res.data?.status ? ` (${res.data.status})` : '';
        setOrderSyncNotice({
          playerId: selectedPlayerId,
          type: 'success',
          text:
            res.data?.message ||
            `Synced Order #${order.orderCode} with PayOS${nextStatus}.`,
        });
      } catch {
        setOrderSyncNotice({
          playerId: selectedPlayerId,
          type: 'error',
          text: `Failed to sync Order #${order.orderCode} with PayOS.`,
        });
      } finally {
        setOrderModalActionLoading(null);
      }
    },
    [canManagePayments, orderModalActionLoading, selectedPlayerId, loadSupportOrdersContext],
  );

  const handleCancelOrderFromModal = useCallback(
    async (order: PurchaseOrder) => {
      if (!canManagePayments || orderModalActionLoading !== null) return;
      setOrderModalActionLoading('cancel');
      try {
        const res = await adminClient.post(`/Payment/cancel-order/${order.orderCode}`);
        void recordAuditEvent({
          action: 'PAYOS_ORDER_CANCELLED',
          category: 'PAYMENT',
          severity: 'HIGH',
          targetType: 'PurchaseOrder',
          targetId: String(order.orderCode),
          targetLabel: `Order #${order.orderCode}`,
          beforeState: { status: order.status },
          afterState: { status: 'CANCELLED' },
        });
        await loadSupportOrdersContext();
        setOrderSyncNotice({
          playerId: selectedPlayerId,
          type: 'success',
          text: res.data?.message || `Cancelled pending Order #${order.orderCode}.`,
        });
      } catch {
        setOrderSyncNotice({
          playerId: selectedPlayerId,
          type: 'error',
          text: `Failed to cancel pending Order #${order.orderCode}.`,
        });
      } finally {
        setOrderModalActionLoading(null);
      }
    },
    [canManagePayments, orderModalActionLoading, selectedPlayerId, loadSupportOrdersContext],
  );

  const inspectingOrder = inspectingOrderCode
    ? ordersByCode.get(inspectingOrderCode) ?? null
    : null;
  const inspectingPack = inspectingOrder ? packMap.get(inspectingOrder.packId) : undefined;

  const loadSupportQueueData = useCallback(async () => {
    const [supportRes, matchRes] = await Promise.allSettled([
      adminClient.get('/support/admin/players', { params: { _t: Date.now() } }),
      adminClient.get('/Match/history'),
    ]);

    const matchMap = new Map<string, ActiveMatchSummary>();
    if (matchRes.status === 'fulfilled' && Array.isArray(matchRes.value.data)) {
      (matchRes.value.data as RawMatchHistoryRecord[]).forEach((m) => {
        const s = String(m.status ?? '').toLowerCase();
        const isLive =
          s === 'inprogress' ||
          s === 'active' ||
          s === 'playing' ||
          s === 'running' ||
          m.status === 1;
        if (isLive) {
          const mId = m.matchId || m.id || '';
          if (m.player1Id) matchMap.set(m.player1Id, { matchId: mId, mode: m.mode });
          if (m.player2Id) matchMap.set(m.player2Id, { matchId: mId, mode: m.mode });
        }
      });
    }

    let mappedPlayers: ActiveChatPlayerDto[] = [];
    if (supportRes.status === 'fulfilled' && Array.isArray(supportRes.value.data)) {
      mappedPlayers = (supportRes.value.data as RawSupportPlayerRecord[]).map((p) => {
        const resolvedName = (p.playerName || p.username || '').trim();
        const messageSnippet = p.latestMessageText || p.lastMessage || '';
        const timeSnippet = p.latestMessageTime
          ? new Date(p.latestMessageTime).toLocaleTimeString([], {
              hour: '2-digit',
              minute: '2-digit',
            })
          : p.lastMessageAt || '';
        return {
          playerId: p.playerId || '',
          playerName: resolvedName,
          username: resolvedName,
          latestMessageText: messageSnippet,
          lastMessage: messageSnippet,
          latestMessageTime: p.latestMessageTime || '',
          lastMessageAt: timeSnippet,
        };
      });
    }

    return {
      matchMap,
      mappedPlayers,
      supportFailed: supportRes.status === 'rejected',
    };
  }, []);

  const applySupportQueue = useCallback(
    (result: {
      matchMap: Map<string, ActiveMatchSummary>;
      mappedPlayers: ActiveChatPlayerDto[];
      supportFailed: boolean;
    }) => {
      setActiveMatchesMap(result.matchMap);
      setPlayers(result.mappedPlayers);
      setQueueError(
        result.supportFailed ? 'Unable to load the support queue from the server.' : null,
      );
      if (result.mappedPlayers.length > 0 && !selectedPlayerIdRef.current) {
        setSelectedPlayerId(result.mappedPlayers[0].playerId);
      }
    },
    [],
  );

  const loadSupportTicketsData = useCallback(async () => {
    const res = await adminClient.get<SupportTicketDto[]>('/support/tickets/admin', {
      params: { _t: Date.now() },
    });
    return Array.isArray(res.data) ? res.data : [];
  }, []);

  const fetchTickets = useCallback(async () => {
    setTicketsLoading(true);
    try {
      const items = await loadSupportTicketsData();
      setTickets(items);
      setTicketsError(null);
    } catch {
      setTicketsError('Unable to load structured support tickets from the server.');
    } finally {
      setTicketsLoading(false);
    }
  }, [loadSupportTicketsData]);

  const fetchPlayers = useCallback(async () => {
    setLoading(true);
    try {
      const result = await loadSupportQueueData();
      applySupportQueue(result);
    } catch {
      setQueueError('Failed to refresh active support inquiries.');
    } finally {
      setLoading(false);
    }
  }, [loadSupportQueueData, applySupportQueue]);

  useEffect(() => {
    let active = true;
    loadSupportQueueData()
      .then((result) => {
        if (active) applySupportQueue(result);
      })
      .catch(() => {
        if (active) setQueueError('Unable to connect to the support queue.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    loadSupportTicketsData()
      .then((items) => {
        if (active) {
          setTickets(items);
          setTicketsError(null);
        }
      })
      .catch(() => {
        if (active) {
          setTicketsError('Unable to load structured support tickets from the server.');
        }
      })
      .finally(() => {
        if (active) setTicketsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [loadSupportQueueData, applySupportQueue, loadSupportTicketsData]);

  useEffect(() => {
    if (!selectedPlayerId) return;
    let active = true;

    const syncSelectedChat = (isInitial: boolean) => {
      adminClient
        .get<SupportMessageDto[]>(`/support/admin/chat/${selectedPlayerId}`, {
          params: { _t: Date.now() },
        })
        .then((res) => {
          if (!active) return;
          const next = Array.isArray(res.data) ? res.data : [];
          setMessages((prev) => {
            if (
              !isInitial &&
              prev.length === next.length &&
              prev[prev.length - 1]?.id === next[next.length - 1]?.id
            ) {
              return prev;
            }
            return next;
          });
          if (isInitial) {
            setSendError(null);
            setLoadedChatPlayerId(selectedPlayerId);
          }
        })
        .catch(() => {
          if (active && isInitial) {
            setMessages([]);
            setLoadedChatPlayerId(selectedPlayerId);
          }
        });
    };

    syncSelectedChat(true);

    const interval = window.setInterval(() => {
      if (active && document.visibilityState === 'visible') {
        syncSelectedChat(false);
      }
    }, 2000);

    const handleVisibility = () => {
      if (active && document.visibilityState === 'visible') {
        syncSelectedChat(false);
      }
    };

    window.addEventListener('focus', handleVisibility);
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      active = false;
      window.clearInterval(interval);
      window.removeEventListener('focus', handleVisibility);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [selectedPlayerId]);

  useEffect(() => {
    let active = true;
    let retryTimer: ReturnType<typeof setTimeout> | null = null;

    const syncQueueAndTickets = () => {
      if (!active) return;
      loadSupportQueueData()
        .then((res) => {
          if (active) applySupportQueue(res);
        })
        .catch(() => {});
      loadSupportTicketsData()
        .then((items) => {
          if (active) {
            setTickets(items);
            setTicketsError(null);
          }
        })
        .catch(() => {});
    };

    // Vercel Rewrites do not proxy WebSocket upgrades and buffer SSE; use LongPolling on proxied prod URLs
    const useProxySafeTransports = !import.meta.env.DEV;

    const connection = new signalR.HubConnectionBuilder()
      .withUrl('/hubs/support', {
        accessTokenFactory: () => sessionStorage.getItem('adminToken') || '',
        ...(useProxySafeTransports
          ? {
              transport: signalR.HttpTransportType.LongPolling,
            }
          : {}),
      })
      .withAutomaticReconnect([0, 1000, 2000, 5000, 10000])
      .configureLogging(signalR.LogLevel.Warning)
      .build();

    const startWithRetry = () => {
      if (!active) return;
      if (connection.state !== signalR.HubConnectionState.Disconnected) return;
      connection
        .start()
        .then(() => {
          if (!active) return;
          setIsConnected(true);
          syncQueueAndTickets();
        })
        .catch(() => {
          if (!active) return;
          setIsConnected(false);
          retryTimer = setTimeout(startWithRetry, 8000);
        });
    };

    startWithRetry();

    connection.onreconnecting(() => {
      if (active) setIsConnected(false);
    });
    connection.onreconnected(() => {
      if (!active) return;
      setIsConnected(true);
      syncQueueAndTickets();
    });
    connection.onclose(() => {
      if (!active) return;
      setIsConnected(false);
      retryTimer = setTimeout(startWithRetry, 8000);
    });

    connection.on('ReceiveMessage', (senderPlayerId: string, messageData: SupportMessageDto) => {
      if (!active) return;
      if (senderPlayerId === selectedPlayerIdRef.current) {
        setMessages((prev) => {
          if (messageData?.id && prev.some((m) => m.id === messageData.id)) {
            return prev;
          }
          return [...prev, messageData];
        });
      }
      loadSupportQueueData()
        .then((res) => {
          if (active) applySupportQueue(res);
        })
        .catch(() => {});
    });

    connection.on('TicketUpdated', (updatedTicket: SupportTicketDto) => {
      if (!active || !updatedTicket?.id) return;
      setTickets((prev) => {
        const exists = prev.some((t) => t.id === updatedTicket.id);
        const next = exists
          ? prev.map((t) => (t.id === updatedTicket.id ? updatedTicket : t))
          : [updatedTicket, ...prev];
        return [...next].sort(
          (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
        );
      });
    });

    // Resilient background sync for queue & tickets (guarantees live updates even if SignalR is blocked)
    const queuePollInterval = window.setInterval(() => {
      if (active && document.visibilityState === 'visible') {
        syncQueueAndTickets();
      }
    }, 3000);

    const handleVisibility = () => {
      if (active && document.visibilityState === 'visible') {
        syncQueueAndTickets();
      }
    };

    window.addEventListener('focus', handleVisibility);
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      active = false;
      if (retryTimer) clearTimeout(retryTimer);
      window.clearInterval(queuePollInterval);
      window.removeEventListener('focus', handleVisibility);
      document.removeEventListener('visibilitychange', handleVisibility);
      void connection.stop();
    };
  }, [loadSupportQueueData, applySupportQueue, loadSupportTicketsData]);

  const uploadAttachmentFile = async (file: File) => {
    const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;
    if (file.size > MAX_UPLOAD_BYTES) {
      setSendError('Attachment exceeds 5 MB limit. Please choose a smaller image.');
      return;
    }

    setSendError(null);
    setUploadingAttachment(true);
    const formData = new FormData();
    formData.append('file', file);

    try {
      const res = await adminClient.post<{ url: string }>('/support/upload', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      if (res.data?.url) {
        setPendingAttachmentUrl(res.data.url);
        setPendingAttachmentName(file.name || 'screenshot.png');
      } else {
        setSendError('Upload succeeded but server returned no attachment URL.');
      }
    } catch (err: unknown) {
      const responseMsg = (
        err as { response?: { data?: { message?: string } } }
      )?.response?.data?.message;
      setSendError(responseMsg || 'Failed to upload attachment.');
    } finally {
      setUploadingAttachment(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleFileInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      void uploadAttachmentFile(file);
    }
  };

  const handleComposerPaste = (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const items = e.clipboardData?.items;
    if (!items) return;
    for (const item of Array.from(items)) {
      if (item.type.startsWith('image/')) {
        const file = item.getAsFile();
        if (file) {
          e.preventDefault();
          void uploadAttachmentFile(file);
          return;
        }
      }
    }
  };

  const handleSendMessage = async (submittedText: string) => {
    const trimmed = submittedText.trim();
    const attachmentToSend = pendingAttachmentUrl;
    if ((!trimmed && !attachmentToSend) || !selectedPlayerId || sendingMessage) return;

    setSendError(null);
    setReplyText('');
    setPendingAttachmentUrl(null);
    setPendingAttachmentName('');
    setSendingMessage(true);

    try {
      const res = await adminClient.post(`/support/admin/chat/${selectedPlayerId}`, {
        text: trimmed,
        attachmentUrl: attachmentToSend || '',
      });
      if (res.data) {
        setMessages((prev) => {
          if (res.data.id && prev.some((m) => m.id === res.data.id)) return prev;
          return [...prev, res.data];
        });
      }
    } catch (err: unknown) {
      const responseMsg = (
        err as { response?: { data?: { message?: string } } }
      )?.response?.data?.message;
      setSendError(responseMsg || 'Failed to send reply to player.');
      setReplyText(trimmed);
      if (attachmentToSend) setPendingAttachmentUrl(attachmentToSend);
    } finally {
      setSendingMessage(false);
    }
  };

  const handleCopyPlayerId = async (playerId: string) => {
    try {
      await navigator.clipboard.writeText(playerId);
      setCopiedId(playerId);
      window.setTimeout(() => {
        setCopiedId((prev) => (prev === playerId ? null : prev));
      }, 1500);
    } catch {
      // Ignore clipboard permission denials
    }
  };

  const activeQueueCount = useMemo(
    () =>
      players.filter((p) => {
        const presence = resolvePlayerPresence(
          p.playerId,
          p.latestMessageTime || p.lastMessageAt,
        );
        return presence.state === 'Online' || presence.state === 'InBattle';
      }).length,
    [players, resolvePlayerPresence],
  );

  const filteredPlayers = useMemo(() => {
    const q = queueFilter.trim().toLowerCase();
    return players.filter((p) => {
      if (queueScope === 'ACTIVE') {
        const presence = resolvePlayerPresence(
          p.playerId,
          p.latestMessageTime || p.lastMessageAt,
        );
        if (presence.state === 'Offline') return false;
      }
      if (!q) return true;
      const name = (p.playerName || p.username || '').toLowerCase();
      const id = p.playerId.toLowerCase();
      const snippet = (p.latestMessageText || p.lastMessage || '').toLowerCase();
      return name.includes(q) || id.includes(q) || snippet.includes(q);
    });
  }, [players, queueFilter, queueScope, resolvePlayerPresence]);

  const activePresence = selectedPlayerId
    ? resolvePlayerPresence(selectedPlayerId, activePlayer?.latestMessageTime)
    : null;
  const activeMatchInfo = selectedPlayerId ? activeMatchesMap.get(selectedPlayerId) : undefined;

  const activeTicketsCount = useMemo(
    () => tickets.filter((t) => t.status === 'OPEN' || t.status === 'IN_PROGRESS').length,
    [tickets]
  );

  const handleOpenLiveChatForPlayer = useCallback((playerId: string) => {
    setSelectedPlayerId(playerId);
    setWorkspaceTab('CHAT');
  }, []);

  const handleTicketUpdated = useCallback((updated: SupportTicketDto) => {
    setTickets((prev) => {
      const exists = prev.some((t) => t.id === updated.id);
      const next = exists
        ? prev.map((t) => (t.id === updated.id ? updated : t))
        : [updated, ...prev];
      return [...next].sort(
        (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
      );
    });
  }, []);

  return (
    <ConsolePage
      fillBody
      badge="SUPPORT"
      badgeVariant="info"
      icon={<Icon icon={Headphones} size="md" color="accent" />}
      title="Support"
      subtitle="Manage real-time player chats and Help Center tickets."
      meta={
        <HStack gap={1.5} vAlign="center">
          <StatusDot
            variant={isConnected ? 'success' : 'warning'}
            label={isConnected ? 'Live chat connected' : 'Live chat standby'}
          />
          <Text type="code" size="xsm" color="secondary">
            {isConnected ? 'Live Connected' : 'Standby'}
          </Text>
          <Badge label={`${players.length} Chats`} variant="neutral" />
          <Badge
            label={`${activeTicketsCount} Active Tickets`}
            variant={activeTicketsCount > 0 ? 'warning' : 'neutral'}
          />
        </HStack>
      }
      actions={
        <HStack gap={2} vAlign="center" wrap="wrap">
          <SegmentedControl
            label="Switch support workspace"
            value={workspaceTab}
            onChange={(val) => setWorkspaceTab(val as 'CHAT' | 'TICKETS')}
            size="sm"
          >
            <SegmentedControlItem
              value="CHAT"
              label={`Live Chat (${loading && players.length === 0 ? '...' : players.length})`}
            />
            <SegmentedControlItem
              value="TICKETS"
              label={`Tickets (${ticketsLoading && tickets.length === 0 ? '...' : tickets.length})`}
            />
          </SegmentedControl>
          <Button
            label="Sync Queue"
            variant="secondary"
            size="md"
            icon={<RefreshCw size={15} className={loading || ticketsLoading ? 'animate-spin' : ''} />}
            isLoading={loading || ticketsLoading}
            onClick={() => {
              void fetchPlayers();
              void fetchTickets();
            }}
          />
        </HStack>
      }
      banner={
        queueError && workspaceTab === 'CHAT' ? (
          <Banner
            status="warning"
            title="Support Queue Sync Notice"
            description={queueError}
            isDismissable
            onDismiss={() => setQueueError(null)}
          />
        ) : undefined
      }
    >
      {workspaceTab === 'TICKETS' ? (
        <SupportTicketsPanel
          tickets={tickets}
          loading={ticketsLoading}
          error={ticketsError}
          onRefresh={() => void fetchTickets()}
          onTicketUpdated={handleTicketUpdated}
          onOpenLiveChat={handleOpenLiveChatForPlayer}
          onZoomImage={(url) => setZoomImageUrl(url)}
        />
      ) : (
      /* Split Support Console (Fills remaining height cleanly!) */
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 flex-1 min-h-0">
        {/* Left Column: Active Player Inquiries */}
        <Card
          padding={0}
          elevation="low"
          className="flex flex-col h-[340px] lg:h-full min-h-0"
        >
          <div className="shrink-0 p-3.5 sm:p-4 border-b border-[var(--color-border-subtle)]">
            <VStack gap={2}>
              <HStack justify="between" vAlign="center" gap={2}>
                <HStack gap={2} vAlign="center">
                  <Icon icon={MessageSquare} size="sm" color="accent" />
                  <Heading level={2} className="font-cinzel">
                    INQUIRIES ({loading && players.length === 0 ? '...' : filteredPlayers.length})
                  </Heading>
                </HStack>
                <IconButton
                  icon={<RefreshCw size={15} className={loading ? 'animate-spin' : ''} />}
                  label="Refresh queue"
                  size="sm"
                  variant="ghost"
                  isLoading={loading}
                  onClick={() => void fetchPlayers()}
                />
              </HStack>

              <SegmentedControl
                label="Filter queue by activity"
                value={queueScope}
                onChange={(val) => setQueueScope(val as 'ALL' | 'ACTIVE')}
                size="sm"
              >
                <SegmentedControlItem
                  value="ALL"
                  label={`All (${loading && players.length === 0 ? '...' : players.length})`}
                />
                <SegmentedControlItem
                  value="ACTIVE"
                  label={`Online / Battle (${loading && players.length === 0 ? '...' : activeQueueCount})`}
                />
              </SegmentedControl>

              <TextInput
                label="Filter support queue"
                isLabelHidden
                size="sm"
                placeholder="Search player name, ID, or message..."
                value={queueFilter}
                onChange={setQueueFilter}
                hasClear
                startIcon={<Search size={14} />}
              />
            </VStack>
          </div>

          {loading && players.length === 0 ? (
            <SupportQueueSkeleton items={6} label="Loading active inquiries..." />
          ) : filteredPlayers.length === 0 ? (
            <div className="flex-1 min-h-0 flex items-center justify-center p-6">
              <EmptyState
                icon={<Inbox size={26} />}
                title={
                  players.length === 0
                    ? 'No Active Tickets'
                    : 'No Matching Tickets'
                }
                description={
                  players.length === 0
                    ? 'Waiting for incoming player support requests.'
                    : 'Clear search or switch queue filter to inspect other inquiries.'
                }
                actions={
                  queueFilter || queueScope !== 'ALL' ? (
                    <Button
                      label="Reset Filters"
                      variant="ghost"
                      size="sm"
                      onClick={() => {
                        setQueueFilter('');
                        setQueueScope('ALL');
                      }}
                    />
                  ) : undefined
                }
              />
            </div>
          ) : (
            <div
              className="flex-1 min-h-0 overflow-y-auto divide-y divide-[var(--color-border-subtle)]"
              role="listbox"
              aria-label="Player support inquiries"
            >
              {filteredPlayers.map((p) => {
                const isSelected = selectedPlayerId === p.playerId;
                const pName = (p.playerName || p.username || '').trim();
                const displayName = pName
                  ? pName
                  : isSelected && activePlayerRealName && !activePlayerRealName.startsWith('Player')
                    ? activePlayerRealName
                    : `Player #${p.playerId.slice(-4).toUpperCase()}`;
                const presence = resolvePlayerPresence(
                  p.playerId,
                  p.latestMessageTime || p.lastMessageAt,
                );

                return (
                  <button
                    key={p.playerId}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    onClick={() => setSelectedPlayerId(p.playerId)}
                    className="w-full text-left p-3.5 transition-colors cursor-pointer hover:bg-[var(--color-surface-hover)] focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--color-accent-primary)]"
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
                        <HStack gap={3} vAlign="center" className="min-w-0">
                          <Avatar
                            name={displayName}
                            shape="circle"
                            size="md"
                            tooltip={false}
                          />
                          <VStack gap={0.5} className="min-w-0">
                            <Text weight="semibold" size="sm" maxLines={1}>
                              {displayName}
                            </Text>
                            <HStack gap={1.5} vAlign="center">
                              <StatusDot
                                variant={getPresenceDotVariant(presence.state)}
                                label={presence.label}
                              />
                              <Text type="code" size="xsm" color="secondary">
                                #{p.playerId.slice(-6).toUpperCase()}
                              </Text>
                            </HStack>
                          </VStack>
                        </HStack>

                        <StackItem size="static">
                          <HStack gap={1} vAlign="center">
                            <Icon icon={Clock} size="xsm" color="secondary" />
                            <Text type="code" size="xsm" color="secondary">
                              {p.lastMessageAt || 'Recent'}
                            </Text>
                          </HStack>
                        </StackItem>
                      </HStack>

                      <Text type="supporting" size="xsm" maxLines={1}>
                        “{p.latestMessageText ? formatSnippetWithOrderRefs(p.latestMessageText) : 'No message snippet'}”
                      </Text>

                      {presence.state === 'InBattle' && (
                        <div>
                          <Badge
                            label="In Combat Session"
                            variant="warning"
                            icon={<Swords size={11} />}
                          />
                        </div>
                      )}
                    </VStack>
                  </button>
                );
              })}
            </div>
          )}
        </Card>

        {/* Right 2 Columns: Live Conversation & Astryx ChatLayout */}
        <Card
          padding={0}
          elevation="low"
          className="lg:col-span-2 flex flex-col h-[520px] lg:h-full min-h-0"
        >
          {selectedPlayerId ? (
            <>
              {/* Conversation Header */}
              <div className="shrink-0 p-3.5 sm:p-4 border-b border-[var(--color-border-subtle)] bg-[var(--color-surface-subtle)]">
                <HStack justify="between" vAlign="center" wrap="wrap" gap={3}>
                  <HStack gap={3} vAlign="center" className="min-w-0">
                    <Avatar
                      name={activePlayerRealName}
                      shape="circle"
                      size="md"
                      tooltip={false}
                    />
                    <VStack gap={0.5} className="min-w-0">
                      <Heading level={2}>
                        {activePlayerRealName}
                      </Heading>
                      <HStack gap={1.5} vAlign="center">
                        <Text type="code" size="xsm" color="secondary" maxLines={1}>
                          ID: {selectedPlayerId}
                        </Text>
                        <IconButton
                          icon={
                            copiedId === selectedPlayerId ? (
                              <Check size={13} />
                            ) : (
                              <Copy size={13} />
                            )
                          }
                          label={
                            copiedId === selectedPlayerId
                              ? 'Player ID copied'
                              : 'Copy Player ID'
                          }
                          size="sm"
                          variant="ghost"
                          onClick={() => void handleCopyPlayerId(selectedPlayerId)}
                        />
                      </HStack>
                    </VStack>
                  </HStack>

                  <HStack gap={2} vAlign="center" wrap="wrap">
                    <Button
                      label="Player Profile"
                      variant="ghost"
                      size="sm"
                      icon={<User size={14} />}
                      href={`/players?search=${encodeURIComponent(selectedPlayerId)}`}
                    />
                    {activeMatchInfo && (
                      <Button
                        label="Inspect Battle"
                        variant="secondary"
                        size="sm"
                        icon={<Swords size={14} />}
                        href={`/matches?matchId=${activeMatchInfo.matchId}`}
                      />
                    )}
                    {activePresence && (
                      <HStack gap={1.5} vAlign="center">
                        <StatusDot
                          variant={getPresenceDotVariant(activePresence.state)}
                          label={activePresence.label}
                        />
                        <Badge
                          label={activePresence.label}
                          variant={getPresenceBadgeVariant(activePresence.state)}
                        />
                      </HStack>
                    )}
                  </HStack>
                </HStack>

                {/* Quick Triage Reply Macros */}
                <div className="mt-2.5 pt-2 border-t border-[var(--color-border-subtle)] flex items-center gap-1.5 flex-wrap">
                  <Text type="label" size="xsm" color="secondary">
                    Quick Fill:
                  </Text>
                  {QUICK_TRIAGE_REPLIES.map((macro) => (
                    <button
                      key={macro.label}
                      type="button"
                      onClick={() => setReplyText(macro.text)}
                      className="rounded-full border border-[var(--color-border-subtle)] bg-[var(--color-background-surface)] px-2.5 py-0.5 text-xs font-medium text-[var(--color-text-secondary)] hover:border-[var(--color-accent-primary)] hover:text-[var(--color-text-primary)] transition-colors cursor-pointer"
                    >
                      + {macro.label}
                    </button>
                  ))}
                </div>

                {/* Collapsible Player Payment Orders Context Strip */}
                <div className="mt-2 pt-2 border-t border-[var(--color-border-subtle)]">
                  <div className="flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        setOrdersStripOverride({
                          playerId: selectedPlayerId,
                          open: !ordersStripOpen,
                        })
                      }
                      className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] cursor-pointer"
                    >
                      <Receipt size={13} />
                      <span>
                        Player Payment Orders ({activePlayerOrders.length})
                      </span>
                      {activePlayerPendingCount > 0 && (
                        <Badge
                          label={`${activePlayerPendingCount} Pending`}
                          variant="warning"
                        />
                      )}
                      {ordersStripOpen ? (
                        <ChevronUp size={13} />
                      ) : (
                        <ChevronDown size={13} />
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => void loadSupportOrdersContext()}
                      className="inline-flex items-center gap-1 text-[11px] text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] cursor-pointer"
                      title="Refresh payment orders"
                    >
                      <RefreshCw size={11} />
                      <span>Refresh</span>
                    </button>
                  </div>

                  {activeOrderSyncNotice && (
                    <div
                      className={`mt-1.5 rounded-md px-2.5 py-1 text-xs ${
                        activeOrderSyncNotice.type === 'success'
                          ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-500/25'
                          : 'bg-red-500/10 text-red-700 dark:text-red-300 border border-red-500/25'
                      }`}
                    >
                      {activeOrderSyncNotice.text}
                    </div>
                  )}

                  {ordersStripOpen && (
                    <div className="mt-2 flex flex-col gap-1.5 max-h-36 overflow-y-auto pr-1">
                      {activePlayerOrders.length === 0 ? (
                        <Text type="supporting" size="xsm" color="secondary">
                          No top-up orders recorded for this player yet.
                        </Text>
                      ) : (
                        activePlayerOrders.map((order) => {
                          const pack = packMap.get(order.packId);
                          const isPending = order.status === 'PENDING';
                          const isSyncing = syncingOrderCode === order.orderCode;
                          const badgeVariant =
                            order.status === 'PAID'
                              ? 'success'
                              : isPending
                                ? 'warning'
                                : 'neutral';

                          return (
                            <div
                              key={order.id}
                              className="flex items-center justify-between gap-2 rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-background-surface)] px-2.5 py-1.5 text-xs"
                            >
                              <div className="min-w-0 flex items-center gap-2 flex-wrap">
                                <span className="font-mono font-semibold text-[var(--color-text-primary)]">
                                  Order #{order.orderCode}
                                </span>
                                <Badge label={order.status} variant={badgeVariant} />
                                <span className="text-[var(--color-text-secondary)] truncate">
                                  {pack?.name ? `${pack.name} · ` : ''}
                                  {order.amount.toLocaleString('vi-VN')} VND
                                </span>
                                <span className="text-[11px] text-[var(--color-text-secondary)] opacity-80">
                                  {new Date(order.createdAt).toLocaleString([], {
                                    month: 'short',
                                    day: '2-digit',
                                    hour: '2-digit',
                                    minute: '2-digit',
                                  })}
                                </span>
                              </div>

                              <div className="flex items-center gap-1.5 shrink-0">
                                {isPending && (
                                  <button
                                    type="button"
                                    disabled={syncingOrderCode !== null}
                                    onClick={() => void handleSyncOrderInline(order.orderCode)}
                                    className="inline-flex items-center gap-1 rounded-md bg-[var(--color-accent-primary)] px-2 py-0.5 text-[11px] font-medium text-white hover:opacity-90 disabled:opacity-50 cursor-pointer"
                                  >
                                    <RefreshCw
                                      size={11}
                                      className={isSyncing ? 'animate-spin' : ''}
                                    />
                                    <span>{isSyncing ? 'Syncing...' : 'Sync PayOS'}</span>
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => handleOpenOrderModal(order.orderCode)}
                                  className="inline-flex items-center gap-1 rounded-md border border-[var(--color-border-subtle)] px-2 py-0.5 text-[11px] font-medium text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] cursor-pointer"
                                  title="View order receipt & verification"
                                >
                                  <Eye size={11} />
                                  <span>Inspect</span>
                                </button>
                              </div>
                            </div>
                          );
                        })
                      )}
                    </div>
                  )}
                </div>
              </div>

              {/* Chat Transcript & Pinned Non-Clipped Composer (SDK_Pactkeeper Parity) */}
              <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
                <div className="pk-chat-messages">
                  {messagesLoading ? (
                    <ChatTranscriptSkeleton
                      label={`Loading chat history for ${activePlayerRealName}...`}
                    />
                  ) : messages.length === 0 ? (
                    <div className="flex-1 flex items-center justify-center">
                      <EmptyState
                        icon={<MessageSquare size={26} />}
                        title="No Previous Messages Exchanged"
                        description={`Send a message below to reply to ${activePlayerRealName}.`}
                      />
                    </div>
                  ) : (
                    messages.map((m, index) => {
                      const isAdmin =
                        m.sender === 'admin' ||
                        m.sender === 'Admin' ||
                        m.senderName === 'System Admin' ||
                        m.senderName === 'Support';
                      const stableKey =
                        m.id || `${m.sender}-${m.createdAt || ''}-${index}`;
                      const senderLabel = isAdmin
                        ? 'Support Team'
                        : m.senderName || activePlayerRealName;
                      const timestampLabel = m.createdAt
                        ? new Date(m.createdAt).toLocaleTimeString([], {
                            hour: '2-digit',
                            minute: '2-digit',
                          })
                        : '';
                      const rawText = m.text?.trim() || '';
                      const { orderCodes, cleanText } = extractOrderRefs(rawText);
                      const hasText = Boolean(cleanText);
                      const hasOrderRefs = orderCodes.length > 0;
                      const hasAttachment = Boolean(m.attachmentUrl);

                      return (
                        <div
                          key={stableKey}
                          className={`flex items-end gap-2.5 ${isAdmin ? 'justify-end' : 'justify-start'}`}
                        >
                          {!isAdmin && (
                            <Avatar
                              name={senderLabel}
                              size="sm"
                              shape="circle"
                              tooltip={false}
                            />
                          )}

                          <div
                            className={
                              isAdmin ? 'pk-chat-bubble-admin' : 'pk-chat-bubble-player'
                            }
                          >
                            <div className="flex items-center justify-between gap-3 mb-1">
                              <span className="inline-flex items-center gap-1 text-xs font-semibold opacity-90">
                                {isAdmin ? (
                                  <ShieldCheck size={13} />
                                ) : (
                                  <User size={13} />
                                )}
                                {senderLabel}
                              </span>
                              {timestampLabel && (
                                <span className="font-mono text-[11px] opacity-75">
                                  {timestampLabel}
                                </span>
                              )}
                            </div>

                            {hasOrderRefs && (
                              <div className="mb-1.5 flex flex-col gap-1.5">
                                {orderCodes.map((code) => {
                                  const matched = ordersByCode.get(code);
                                  const pack = matched ? packMap.get(matched.packId) : undefined;
                                  const isPending = matched?.status === 'PENDING';
                                  const isSyncing =
                                    matched !== undefined && syncingOrderCode === matched.orderCode;
                                  const badgeVariant =
                                    matched?.status === 'PAID'
                                      ? 'success'
                                      : isPending
                                        ? 'warning'
                                        : 'neutral';

                                  return (
                                    <div
                                      key={code}
                                      className="rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-background-surface)] text-[var(--color-text-primary)] p-2.5 text-xs"
                                    >
                                      <div className="flex items-center justify-between gap-2 flex-wrap">
                                        <span className="inline-flex items-center gap-1 font-mono font-semibold">
                                          <Receipt size={13} />
                                          Order #{code}
                                        </span>
                                        {matched ? (
                                          <Badge label={matched.status} variant={badgeVariant} />
                                        ) : (
                                          <Badge label="Referenced" variant="neutral" />
                                        )}
                                      </div>

                                      {matched ? (
                                        <div className="mt-1 text-[11px] text-[var(--color-text-secondary)]">
                                          {pack?.name ? `${pack.name} · ` : ''}
                                          {matched.amount.toLocaleString('vi-VN')} VND ·{' '}
                                          {new Date(matched.createdAt).toLocaleString([], {
                                            month: 'short',
                                            day: '2-digit',
                                            hour: '2-digit',
                                            minute: '2-digit',
                                          })}
                                        </div>
                                      ) : (
                                        <div className="mt-1 text-[11px] text-[var(--color-text-secondary)]">
                                          Order reference attached by player
                                        </div>
                                      )}

                                      <div className="mt-2 flex items-center gap-1.5 flex-wrap">
                                        {isPending && matched && (
                                          <button
                                            type="button"
                                            disabled={syncingOrderCode !== null}
                                            onClick={() =>
                                              void handleSyncOrderInline(matched.orderCode)
                                            }
                                            className="inline-flex items-center gap-1 rounded-md bg-[var(--color-accent-primary)] px-2 py-0.5 text-[11px] font-medium text-white hover:opacity-90 disabled:opacity-50 cursor-pointer"
                                          >
                                            <RefreshCw
                                              size={11}
                                              className={isSyncing ? 'animate-spin' : ''}
                                            />
                                            <span>{isSyncing ? 'Syncing...' : 'Sync PayOS'}</span>
                                          </button>
                                        )}
                                        <button
                                          type="button"
                                          onClick={() => handleOpenOrderModal(code)}
                                          className="inline-flex items-center gap-1 rounded-md border border-[var(--color-border-subtle)] px-2 py-0.5 text-[11px] font-medium text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] cursor-pointer"
                                        >
                                          <Eye size={11} />
                                          <span>View Order</span>
                                        </button>
                                      </div>
                                    </div>
                                  );
                                })}
                              </div>
                            )}

                            {hasText && (
                              <p className="text-sm leading-relaxed whitespace-pre-wrap m-0">
                                {cleanText}
                              </p>
                            )}
                            {hasAttachment && m.attachmentUrl && (
                              <MessageAttachment
                                url={m.attachmentUrl}
                                onZoom={(url) => setZoomImageUrl(url)}
                              />
                            )}
                            {!hasText && !hasOrderRefs && !hasAttachment && (
                              <p className="text-sm italic opacity-75 m-0">
                                (Empty message)
                              </p>
                            )}
                          </div>

                          {isAdmin && (
                            <Avatar
                              name={senderLabel}
                              size="sm"
                              shape="circle"
                              tooltip={false}
                            />
                          )}
                        </div>
                      );
                    })
                  )}
                  <div ref={messagesEndRef} />
                </div>

                {/* Pinned Composer with Image Attachment & Paste Support */}
                <form
                  className="pk-chat-composer"
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (replyText.trim() || pendingAttachmentUrl) {
                      void handleSendMessage(replyText);
                    }
                  }}
                >
                  {sendError && (
                    <div className="mb-2">
                      <Banner status="error" title="Send Failed" description={sendError} />
                    </div>
                  )}

                  {pendingAttachmentUrl && (
                    <div className="mb-2 flex items-center justify-between gap-2 rounded-lg border border-[var(--color-border)] bg-[var(--color-background-card)] px-2.5 py-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <img
                          src={pendingAttachmentUrl}
                          alt="Pending attachment preview"
                          className="h-10 w-10 rounded object-cover border border-[var(--color-border-subtle)] shrink-0 cursor-zoom-in"
                          onClick={() => setZoomImageUrl(pendingAttachmentUrl)}
                        />
                        <div className="min-w-0">
                          <div className="text-xs font-semibold truncate text-[var(--color-text-primary)]">
                            {pendingAttachmentName || 'Attached image'}
                          </div>
                          <div className="text-[11px] text-[var(--color-text-secondary)]">
                            Ready to send with reply
                          </div>
                        </div>
                      </div>
                      <IconButton
                        type="button"
                        variant="ghost"
                        size="sm"
                        label="Remove attachment"
                        tooltip="Remove attachment"
                        icon={<Icon icon={X} size="sm" />}
                        onClick={() => {
                          setPendingAttachmentUrl(null);
                          setPendingAttachmentName('');
                        }}
                      />
                    </div>
                  )}

                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={handleFileInputChange}
                  />

                  <div className="flex items-end gap-2">
                    <IconButton
                      type="button"
                      variant="secondary"
                      size="md"
                      label="Attach image"
                      tooltip={uploadingAttachment ? 'Uploading image...' : 'Attach image (max 5 MB) or Ctrl+V paste'}
                      isDisabled={uploadingAttachment || sendingMessage}
                      icon={<Icon icon={Paperclip} size="sm" />}
                      onClick={() => fileInputRef.current?.click()}
                    />
                    <textarea
                      className="pk-chat-textarea flex-1"
                      rows={2}
                      value={replyText}
                      onChange={(e) => {
                        setReplyText(e.target.value);
                        if (sendError) setSendError(null);
                      }}
                      onPaste={handleComposerPaste}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && !e.shiftKey) {
                          e.preventDefault();
                          if (replyText.trim() || pendingAttachmentUrl) {
                            void handleSendMessage(replyText);
                          }
                        }
                      }}
                      placeholder={
                        uploadingAttachment
                          ? 'Uploading attachment...'
                          : `Reply to ${activePlayerRealName}... (Enter to send, Ctrl+V to paste image)`
                      }
                    />
                    <Button
                      type="submit"
                      variant="primary"
                      size="md"
                      label="Send"
                      isLoading={sendingMessage || uploadingAttachment}
                      icon={<Icon icon={Send} size="sm" />}
                      isDisabled={(!replyText.trim() && !pendingAttachmentUrl) || uploadingAttachment}
                    />
                  </div>
                </form>
              </div>
            </>
          ) : (
            <div className="flex-1 min-h-0 flex items-center justify-center p-6">
              <EmptyState
                icon={<MessageSquare size={32} />}
                title="No Player Selected"
                description="Select a ticket from the list on the left to read and reply."
              />
            </div>
          )}
        </Card>
      </div>
      )}

      <OrderDetailModal
        isOpen={Boolean(inspectingOrderCode)}
        order={inspectingOrder}
        fallbackOrderCode={inspectingOrderCode}
        loading={inspectingOrderLoading}
        pack={inspectingPack}
        playerName={
          inspectingOrder?.playerId === selectedPlayerId
            ? activePlayerRealName
            : undefined
        }
        canManagePayments={canManagePayments}
        canViewPlayers={canViewPlayers}
        actionLoading={orderModalActionLoading}
        onClose={() => {
          setInspectingOrderCode(null);
          setInspectingOrderLoading(false);
        }}
        onSyncOrder={(order) => void handleSyncOrderFromModal(order)}
        onCancelOrder={(order) => void handleCancelOrderFromModal(order)}
        onInspectPlayer={(playerId) =>
          navigate(`/players?search=${encodeURIComponent(playerId)}`)
        }
        onOpenInPayments={
          canViewPayments
            ? (code) => navigate(`/payments?orderCode=${encodeURIComponent(String(code))}`)
            : undefined
        }
      />

      <ImageLightboxModal
        src={zoomImageUrl}
        title={`Attachment — ${activePlayerRealName}`}
        onClose={() => setZoomImageUrl(null)}
      />
    </ConsolePage>
  );
};
