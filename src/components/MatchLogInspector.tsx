import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  Filter,
  FolderOpen,
  PanelLeftClose,
  PanelLeftOpen,
  Power,
  Radio,
  RefreshCw,
  Search,
  Server,
  SlidersHorizontal,
  Swords,
  Terminal,
  User,
} from 'lucide-react';
import { Badge } from '@astryxdesign/core/Badge';
import { Banner } from '@astryxdesign/core/Banner';
import { Button } from '@astryxdesign/core/Button';
import { Card } from '@astryxdesign/core/Card';
import { Divider } from '@astryxdesign/core/Divider';
import { EmptyState } from '@astryxdesign/core/EmptyState';
import { HStack } from '@astryxdesign/core/HStack';
import { Icon } from '@astryxdesign/core/Icon';
import { IconButton } from '@astryxdesign/core/IconButton';
import { InputGroup } from '@astryxdesign/core/InputGroup';
import { Selector } from '@astryxdesign/core/Selector';
import { StatusDot } from '@astryxdesign/core/StatusDot';
import { Switch } from '@astryxdesign/core/Switch';
import { Text } from '@astryxdesign/core/Text';
import { TextInput } from '@astryxdesign/core/TextInput';
import { VStack } from '@astryxdesign/core/VStack';
import { fetchAvailableLogFiles, fetchMatchLogs } from '../api/matchLogApi';
import type { LogFileInfo, MatchHistoryItem, MatchLogLevel, MatchLogResponse } from '../types';
import { downloadLogText, formatLogDateTime } from '../utils/logFormat';
import { isAiOrVirtualPlayerId } from '../utils/presence';
import { LogTerminalView } from './LogTerminalView';
import { SupportQueueSkeleton } from './ui/LoadingState';

type ModeFilter = 'ALL' | 'PVP' | 'RANKED' | 'STORY' | 'FRIENDLY';

const MODE_FILTER_OPTIONS = [
  { value: 'ALL', label: 'All Modes' },
  { value: 'PVP', label: 'PVP' },
  { value: 'RANKED', label: 'Ranked' },
  { value: 'STORY', label: 'Story' },
  { value: 'FRIENDLY', label: 'Friendly' },
];

const LIMIT_PRESETS = [50, 100, 200, 500];

interface EnrichedLogEntry {
  matchId: string;
  fileName: string;
  fileSizeBytes: number;
  timestampIso: string;
  mode: string;
  status: string;
  isLive: boolean;
  player1Id: string;
  player2Id: string;
  player1Name: string;
  player2Name: string;
  hasCombatants: boolean;
  combatantsText: string;
  serverHost: string;
  hasLogFile: boolean;
}

interface MatchLogInspectorProps {
  initialMatchId?: string;
  onSelectMatch?: (matchId: string) => void;
  fillHeight?: boolean;
  matches?: MatchHistoryItem[];
  directoryLoading?: boolean;
  playerNamesMap?: Map<string, string>;
  externalLogFiles?: LogFileInfo[];
  onRefreshDirectory?: () => Promise<void> | void;
  canInspectLogs?: boolean;
  canForceStop?: boolean;
  onRequestForceStop?: (matchId: string, summary: string) => void;
}

const isMatchStatusLive = (status: string | number | null | undefined): boolean => {
  if (status === 1) return true;
  const s = String(status ?? '').toLowerCase();
  return (
    s === 'pending' ||
    s === 'active' ||
    s === 'inprogress' ||
    s === 'playing' ||
    s === 'running' ||
    s === 'finishing'
  );
};

const getModeBadgeVariant = (mode: string): 'yellow' | 'info' | 'success' | 'neutral' => {
  const upper = mode.toUpperCase();
  if (upper === 'RANKED') return 'yellow';
  if (upper === 'STORY') return 'success';
  if (upper === 'PVP') return 'info';
  return 'neutral';
};

const resolveParticipantName = (
  explicitName: string | null | undefined,
  playerId: string | null | undefined,
  playerNamesMap?: Map<string, string>,
  fallbackLabel?: string,
): string => {
  if (explicitName && explicitName.trim()) return explicitName.trim();
  if (playerId && isAiOrVirtualPlayerId(playerId)) return 'AI Opponent';
  if (playerId) {
    const mapped = playerNamesMap?.get(playerId);
    if (mapped) return mapped;
    return `Player #${playerId.slice(-4).toUpperCase()}`;
  }
  return fallbackLabel || '';
};

interface InferredLogHint {
  mode: string;
  sceneLabel?: string;
  port?: number;
  player1Id?: string;
  player2Id?: string;
}

const inferHintFromRawLog = (rawText: string): InferredLogHint | null => {
  if (!rawText) return null;
  const snippet = rawText.slice(0, 65536);

  let mode = '';
  const modeMatch = snippet.match(/(?:-mode\s+|mode\s*[=:]\s*)(story|ranked|friendly|pvp)\b/i);
  if (modeMatch) {
    mode = modeMatch[1].toUpperCase();
  } else if (/StoryEncounterRegistry|MD_PVE_|PlotSequencer/i.test(snippet)) {
    mode = 'STORY';
  }

  const portMatch = snippet.match(/(?:-port\s+|port\s*[=:]\s*)(\d{4,5})\b/i);
  const port = portMatch ? Number(portMatch[1]) : undefined;

  let sceneLabel: string | undefined;
  const csArgs = snippet.match(/-chapterId\s+(\d+)\s+-sceneId\s+(\d+)/i);
  if (csArgs) {
    sceneLabel = `C${csArgs[1]}·S${csArgs[2]}`;
  } else {
    const csName = snippet.match(/\bC(\d+)_?S(\d+)(?:_Server|\b)/i);
    if (csName) {
      sceneLabel = `C${csName[1]}·S${csName[2]}`;
    }
  }

  const playerMatches = Array.from(snippet.matchAll(/player(?:Id|_id)\s*[=:]\s*([a-fA-F0-9]{24})\b/gi))
    .map((m) => m[1])
    .filter((v, idx, arr) => arr.findIndex((x) => x.toLowerCase() === v.toLowerCase()) === idx);

  if (!mode && !port && playerMatches.length === 0) return null;
  return {
    mode,
    sceneLabel,
    port,
    player1Id: playerMatches[0],
    player2Id: playerMatches[1],
  };
};

export const MatchLogInspector: React.FC<MatchLogInspectorProps> = ({
  initialMatchId = '',
  onSelectMatch,
  fillHeight = false,
  matches = [],
  directoryLoading = false,
  playerNamesMap,
  externalLogFiles,
  onRefreshDirectory,
  canInspectLogs = true,
  canForceStop = false,
  onRequestForceStop,
}) => {
  const [selectedMatchId, setSelectedMatchId] = useState<string>(initialMatchId);
  const [prevInitialMatchId, setPrevInitialMatchId] = useState<string>(initialMatchId);
  const [inputMatchId, setInputMatchId] = useState<string>(initialMatchId);
  const [logData, setLogData] = useState<MatchLogResponse | null>(null);
  const [internalLogFiles, setInternalLogFiles] = useState<LogFileInfo[]>([]);
  const [rescanning, setRescanning] = useState<boolean>(false);
  const [browseExpanded, setBrowseExpanded] = useState<boolean>(true);
  const [browseSearch, setBrowseSearch] = useState<string>('');
  const [modeFilter, setModeFilter] = useState<ModeFilter>('ALL');
  const [displayLimit, setDisplayLimit] = useState<number | 'ALL'>('ALL');
  const [manualLoading, setManualLoading] = useState<boolean>(false);
  const [resolvedMatchId, setResolvedMatchId] = useState<string>('');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [errorKind, setErrorKind] = useState<
    'log_file_unavailable' | 'match_not_found' | 'generic' | null
  >(null);
  const [filterLevel, setFilterLevel] = useState<MatchLogLevel | 'ALL'>('ALL');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [autoRefresh, setAutoRefresh] = useState<boolean>(false);
  const [copied, setCopied] = useState<boolean>(false);
  const [copiedGuid, setCopiedGuid] = useState<string | null>(null);
  const [autoScroll, setAutoScroll] = useState<boolean>(false);
  const [inferredHints, setInferredHints] = useState<Record<string, InferredLogHint>>({});

  const terminalBodyRef = useRef<HTMLDivElement | null>(null);
  const selectedMatchIdRef = useRef<string>(selectedMatchId);

  useEffect(() => {
    selectedMatchIdRef.current = selectedMatchId;
  }, [selectedMatchId]);

  if (initialMatchId !== prevInitialMatchId) {
    setPrevInitialMatchId(initialMatchId);
    if (initialMatchId !== selectedMatchId) {
      setSelectedMatchId(initialMatchId);
      setInputMatchId(initialMatchId);
    }
  }

  const availableLogFiles = externalLogFiles ?? internalLogFiles;

  const loading =
    canInspectLogs &&
    (manualLoading || (Boolean(selectedMatchId) && resolvedMatchId !== selectedMatchId));

  const matchesById = useMemo(() => {
    const map = new Map<string, MatchHistoryItem>();
    for (const m of matches) {
      const key = (m.matchId || m.id || '').trim().toLowerCase();
      if (key) {
        map.set(key, m);
      }
    }
    return map;
  }, [matches]);

  const enrichedEntries = useMemo<EnrichedLogEntry[]>(() => {
    if (canInspectLogs) {
      const sorted = [...availableLogFiles].sort((a, b) => {
        const timeA = a.lastModifiedUtc ? new Date(a.lastModifiedUtc).getTime() : 0;
        const timeB = b.lastModifiedUtc ? new Date(b.lastModifiedUtc).getTime() : 0;
        return timeB - timeA;
      });

      return sorted.map((file) => {
        const key = file.matchId.trim().toLowerCase();
        const matchRec = matchesById.get(key);
        const hint = inferredHints[key];
        const mode = String(file.mode || matchRec?.mode || hint?.mode || '').trim().toUpperCase();
        const status = String(file.status ?? matchRec?.status ?? (hint ? 'archived' : '')).trim();
        const p1Id = file.player1Id || matchRec?.player1Id || hint?.player1Id || '';
        const p2Id = file.player2Id || matchRec?.player2Id || hint?.player2Id || '';
        const p1Name = resolveParticipantName(
          file.player1Name || matchRec?.player1Name,
          p1Id,
          playerNamesMap,
          mode === 'STORY' ? 'Story Player (Legacy Log)' : '',
        );
        const storyAiLabel = hint?.sceneLabel ? `AI Opponent (${hint.sceneLabel})` : 'AI Opponent';
        const p2Name = resolveParticipantName(
          file.player2Name || matchRec?.player2Name,
          p2Id,
          playerNamesMap,
          mode === 'STORY' && p1Name ? storyAiLabel : '',
        );
        const hasCombatants = Boolean(p1Name || p2Name);
        const combatantsText = hasCombatants
          ? `${p1Name || 'Player 1'} vs ${p2Name || (mode === 'STORY' ? storyAiLabel : 'Player 2')}`
          : 'Unlinked Server Log';
        const ip = file.serverIp || matchRec?.serverIp || '';
        const port = file.serverPort ?? matchRec?.serverPort ?? hint?.port;
        const serverHost = ip ? (port ? `${ip}:${port}` : ip) : port ? `Port :${port}` : '';

        return {
          matchId: file.matchId,
          fileName: file.fileName,
          fileSizeBytes: file.fileSizeBytes,
          timestampIso: file.lastModifiedUtc || file.createdAtUtc || matchRec?.createdAt || '',
          mode,
          status,
          isLive: isMatchStatusLive(file.status ?? matchRec?.status),
          player1Id: p1Id,
          player2Id: p2Id,
          player1Name: p1Name,
          player2Name: p2Name,
          hasCombatants,
          combatantsText,
          serverHost,
          hasLogFile: true,
        };
      });
    }

    // Fallback directory for roles with matches.view but without matches.logs (e.g. default Moderator)
    const sortedMatches = [...matches].sort((a, b) => {
      const timeA = a.createdAt ? new Date(a.createdAt).getTime() : 0;
      const timeB = b.createdAt ? new Date(b.createdAt).getTime() : 0;
      return timeB - timeA;
    });

    return sortedMatches.map((m) => {
      const mId = m.matchId || m.id || '';
      const mode = String(m.mode || 'PVP').trim().toUpperCase();
      const p1Id = m.player1Id || '';
      const p2Id = m.player2Id || '';
      const p1Name = resolveParticipantName(m.player1Name, p1Id, playerNamesMap, 'Player 1');
      const p2Name = resolveParticipantName(
        m.player2Name,
        p2Id,
        playerNamesMap,
        mode === 'STORY' ? 'AI Opponent' : 'Player 2',
      );
      const serverHost = m.serverIp
        ? m.serverPort
          ? `${m.serverIp}:${m.serverPort}`
          : m.serverIp
        : m.serverPort
          ? `Port :${m.serverPort}`
          : '';

      return {
        matchId: mId,
        fileName: `${mId}.log`,
        fileSizeBytes: 0,
        timestampIso: m.createdAt || '',
        mode,
        status: String(m.status ?? 'completed'),
        isLive: isMatchStatusLive(m.status),
        player1Id: p1Id,
        player2Id: p2Id,
        player1Name: p1Name,
        player2Name: p2Name,
        hasCombatants: true,
        combatantsText: `${p1Name} vs ${p2Name}`,
        serverHost,
        hasLogFile: false,
      };
    });
  }, [availableLogFiles, matches, matchesById, playerNamesMap, canInspectLogs, inferredHints]);

  const selectedEntry = useMemo(() => {
    if (!selectedMatchId) return null;
    const key = selectedMatchId.trim().toLowerCase();
    const fromDirectory = enrichedEntries.find((e) => e.matchId.trim().toLowerCase() === key);
    if (fromDirectory) return fromDirectory;
    const matchRec = matchesById.get(key);
    if (!matchRec) return null;
    const mode = String(matchRec.mode || 'PVP').trim().toUpperCase();
    const p1Name = resolveParticipantName(
      matchRec.player1Name,
      matchRec.player1Id,
      playerNamesMap,
      'Player 1',
    );
    const p2Name = resolveParticipantName(
      matchRec.player2Name,
      matchRec.player2Id,
      playerNamesMap,
      mode === 'STORY' ? 'AI Opponent' : 'Player 2',
    );
    return {
      matchId: matchRec.matchId || selectedMatchId,
      fileName: `${matchRec.matchId || selectedMatchId}.log`,
      fileSizeBytes: 0,
      timestampIso: matchRec.createdAt || '',
      mode,
      status: String(matchRec.status ?? 'completed'),
      isLive: isMatchStatusLive(matchRec.status),
      player1Id: matchRec.player1Id || '',
      player2Id: matchRec.player2Id || '',
      player1Name: p1Name,
      player2Name: p2Name,
      hasCombatants: true,
      combatantsText: `${p1Name} vs ${p2Name}`,
      serverHost: matchRec.serverIp
        ? matchRec.serverPort
          ? `${matchRec.serverIp}:${matchRec.serverPort}`
          : matchRec.serverIp
        : matchRec.serverPort
          ? `Port :${matchRec.serverPort}`
          : '',
      hasLogFile: false,
    };
  }, [selectedMatchId, enrichedEntries, matchesById, playerNamesMap]);

  const applyInternalFiles = useCallback((files: LogFileInfo[]) => {
    setInternalLogFiles(files);
    if (!selectedMatchIdRef.current && files.length > 0) {
      const newest = [...files].sort((a, b) => {
        const timeA = a.lastModifiedUtc ? new Date(a.lastModifiedUtc).getTime() : 0;
        const timeB = b.lastModifiedUtc ? new Date(b.lastModifiedUtc).getTime() : 0;
        return timeB - timeA;
      })[0];
      setSelectedMatchId(newest.matchId);
      setInputMatchId(newest.matchId);
    }
  }, []);

  const refreshFiles = useCallback(async () => {
    setRescanning(true);
    try {
      if (onRefreshDirectory) {
        await onRefreshDirectory();
      } else if (canInspectLogs) {
        const files = await fetchAvailableLogFiles(0);
        applyInternalFiles(files);
      }
    } catch {
      // Graceful fallback
    } finally {
      setRescanning(false);
    }
  }, [onRefreshDirectory, canInspectLogs, applyInternalFiles]);

  // Only self-fetch when parent doesn't supply externalLogFiles
  useEffect(() => {
    if (externalLogFiles !== undefined || !canInspectLogs) return;
    let active = true;
    fetchAvailableLogFiles(0)
      .then((files) => {
        if (active) applyInternalFiles(files);
      })
      .catch(() => {
        // Graceful fallback
      });
    return () => {
      active = false;
    };
  }, [externalLogFiles, canInspectLogs, applyInternalFiles]);

  const resolveLogFetchError = useCallback(
    (err: any, targetId: string) => {
      if (err?.response?.status === 404) {
        const data = err.response?.data;
        const key = targetId.trim().toLowerCase();
        const matchRec = matchesById.get(key);
        const matchExists =
          data?.reason === 'log_file_unavailable' ||
          data?.matchExists === true ||
          Boolean(matchRec);

        if (matchExists) {
          const hostIp = data?.serverIp || matchRec?.serverIp || '';
          const hostPort = data?.serverPort ?? matchRec?.serverPort;
          const hostText = hostIp
            ? ` (server ${hostPort ? `${hostIp}:${hostPort}` : hostIp})`
            : '';
          return {
            kind: 'log_file_unavailable' as const,
            message: `Match "${targetId}" exists in match history${hostText}, but its server log file (${targetId}.log) is no longer available on the current VPS (likely from a previous server or cleaned up).`,
          };
        }

        return {
          kind: 'match_not_found' as const,
          message: `No match or server log file found for Match ID "${targetId}".`,
        };
      }

      return {
        kind: 'generic' as const,
        message: err?.message || 'Unable to connect to the game server.',
      };
    },
    [matchesById],
  );

  const loadLogs = useCallback(
    async (matchIdToLoad: string, silent = false) => {
      if (!matchIdToLoad || !canInspectLogs) return;
      if (!silent) {
        setManualLoading(true);
        setErrorMessage(null);
        setErrorKind(null);
      }

      try {
        const data = await fetchMatchLogs(matchIdToLoad);
        setLogData(data);
        setErrorMessage(null);
        setErrorKind(null);
        const hint = inferHintFromRawLog(data.rawText);
        if (hint) {
          const key = matchIdToLoad.trim().toLowerCase();
          setInferredHints((prev) => (prev[key] ? prev : { ...prev, [key]: hint }));
        }
      } catch (err: any) {
        if (!silent) {
          setLogData(null);
          const resolved = resolveLogFetchError(err, matchIdToLoad);
          setErrorKind(resolved.kind);
          setErrorMessage(resolved.message);
        }
      } finally {
        setResolvedMatchId(matchIdToLoad);
        if (!silent) {
          setManualLoading(false);
        }
      }
    },
    [canInspectLogs, resolveLogFetchError],
  );

  useEffect(() => {
    if (!selectedMatchId || !canInspectLogs) return;
    let active = true;
    fetchMatchLogs(selectedMatchId)
      .then((data) => {
        if (!active) return;
        setLogData(data);
        setErrorMessage(null);
        setErrorKind(null);
        const hint = inferHintFromRawLog(data.rawText);
        if (hint) {
          const key = selectedMatchId.trim().toLowerCase();
          setInferredHints((prev) => (prev[key] ? prev : { ...prev, [key]: hint }));
        }
      })
      .catch((err: any) => {
        if (!active) return;
        setLogData(null);
        const resolved = resolveLogFetchError(err, selectedMatchId);
        setErrorKind(resolved.kind);
        setErrorMessage(resolved.message);
      })
      .finally(() => {
        if (active) setResolvedMatchId(selectedMatchId);
      });
    return () => {
      active = false;
    };
  }, [selectedMatchId, canInspectLogs, resolveLogFetchError]);

  useEffect(() => {
    if (!autoRefresh || !selectedMatchId || !canInspectLogs) return;
    const el = terminalBodyRef.current;
    if (el) {
      el.scrollTop = el.scrollHeight;
    }
    const interval = setInterval(() => {
      void loadLogs(selectedMatchId, true);
    }, 3000);
    return () => clearInterval(interval);
  }, [autoRefresh, selectedMatchId, canInspectLogs, loadLogs]);

  useEffect(() => {
    const el = terminalBodyRef.current;
    if (!el) return;
    if (autoScroll || autoRefresh) {
      window.requestAnimationFrame(() => {
        if (terminalBodyRef.current) {
          terminalBodyRef.current.scrollTop = terminalBodyRef.current.scrollHeight;
        }
      });
    }
  }, [logData, autoScroll, autoRefresh]);

  const handleSelectTarget = (matchId: string) => {
    setInputMatchId(matchId);
    setSelectedMatchId(matchId);
    onSelectMatch?.(matchId);
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (inputMatchId.trim()) {
      handleSelectTarget(inputMatchId.trim());
    }
  };

  const handleCopyGuid = (id: string, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    navigator.clipboard.writeText(id);
    setCopiedGuid(id);
    setTimeout(() => setCopiedGuid(null), 1800);
  };

  const handleCopyLogs = () => {
    if (!logData) return;
    navigator.clipboard.writeText(logData.rawText);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleDownloadLog = () => {
    if (!logData) return;
    downloadLogText(selectedMatchId, logData.rawText);
  };

  const filteredAllEntries = useMemo(() => {
    const q = browseSearch.trim().toLowerCase();
    return enrichedEntries.filter((entry) => {
      if (modeFilter !== 'ALL' && entry.mode !== modeFilter) return false;
      if (!q) return true;
      const dt = formatLogDateTime(entry.timestampIso);
      return (
        entry.matchId.toLowerCase().includes(q) ||
        entry.fileName.toLowerCase().includes(q) ||
        entry.combatantsText.toLowerCase().includes(q) ||
        entry.player1Id.toLowerCase().includes(q) ||
        entry.player2Id.toLowerCase().includes(q) ||
        entry.mode.toLowerCase().includes(q) ||
        entry.status.toLowerCase().includes(q) ||
        dt.full.toLowerCase().includes(q)
      );
    });
  }, [enrichedEntries, browseSearch, modeFilter]);

  const visibleEntries = useMemo(() => {
    if (displayLimit === 'ALL') return filteredAllEntries;
    return filteredAllEntries.slice(0, displayLimit);
  }, [filteredAllEntries, displayLimit]);

  const currentTotal = enrichedEntries.length;

  const limitSelectOptions = useMemo(() => {
    const presets = [...LIMIT_PRESETS];
    if (currentTotal > 500) {
      presets.push(1000);
    }
    return [
      ...presets.map((n) => ({ value: String(n), label: `${n} logs` })),
      { value: 'ALL', label: `All (${currentTotal})` },
    ];
  }, [currentTotal]);

  const quickPickOptions = useMemo(() => {
    return visibleEntries.map((entry, idx) => {
      const dt = formatLogDateTime(entry.timestampIso);
      const modeTag = entry.mode ? `[${entry.mode}] ` : '';
      const shortId = entry.matchId.slice(0, 8);
      return {
        value: entry.matchId,
        label: `${idx === 0 ? '★ ' : `#${idx + 1} `}${modeTag}${entry.combatantsText} • ${dt.date} ${dt.time} (#${shortId})`,
      };
    });
  }, [visibleEntries]);

  const containerClass = fillHeight
    ? 'flex-1 min-h-0 grid grid-cols-1 xl:grid-cols-12 gap-3 overflow-hidden'
    : 'grid grid-cols-1 xl:grid-cols-12 gap-3';

  return (
    <div className={containerClass}>
      {/* Left IDE Rail: Unified VPS Log & Match Combatants Directory */}
      {browseExpanded && (
        <Card
          variant="default"
          padding={0}
          className={`xl:col-span-4 flex flex-col min-h-0 overflow-hidden ${fillHeight ? '' : 'max-h-[680px]'}`}
        >
          {/* Directory Header */}
          <div className="shrink-0 p-3 border-b border-[var(--color-border-subtle)] bg-[var(--color-bg-muted)]">
            <VStack gap={2}>
              <HStack justify="between" vAlign="center" gap={2}>
                <HStack gap={1.5} vAlign="center">
                  <Icon icon={FolderOpen} size="sm" color="accent" />
                  <Text type="label" size="xsm" weight="bold" className="font-cinzel">
                    {canInspectLogs ? 'SERVER LOGS & MATCHES' : 'MATCH DIRECTORY'}
                  </Text>
                  <Badge label={`${currentTotal}`} variant="info" />
                </HStack>

                <HStack gap={1.5} vAlign="center">
                  <Selector
                    label="Max logs to display"
                    isLabelHidden
                    startIcon={SlidersHorizontal}
                    options={limitSelectOptions}
                    value={String(displayLimit)}
                    onChange={(val) => setDisplayLimit(val === 'ALL' ? 'ALL' : Number(val))}
                    variant="secondary"
                    size="sm"
                    width={155}
                  />
                  <IconButton
                    label="Rescan server log files"
                    tooltip="Refresh server logs & matches"
                    variant="secondary"
                    size="sm"
                    isLoading={rescanning}
                    icon={<Icon icon={RefreshCw} />}
                    onClick={refreshFiles}
                  />
                </HStack>
              </HStack>

              {/* Manual Match ID Search */}
              {canInspectLogs && (
                <form onSubmit={handleSearchSubmit}>
                  <InputGroup label="Load custom Match ID" isLabelHidden>
                    <TextInput
                      label="Custom Match ID"
                      isLabelHidden
                      size="sm"
                      value={inputMatchId}
                      onChange={setInputMatchId}
                      startIcon={Search}
                      placeholder="Paste Match ID to load..."
                      width="100%"
                    />
                    <Button type="submit" variant="primary" size="sm" label="Load" />
                  </InputGroup>
                </form>
              )}

              {/* Filter Directory by Player, Mode, Date, or Match ID */}
              <div className="flex items-center gap-1.5">
                <div className="flex-1 min-w-0">
                  <TextInput
                    label="Filter by player, mode, date, or Match ID"
                    isLabelHidden
                    value={browseSearch}
                    onChange={setBrowseSearch}
                    startIcon={Filter}
                    placeholder="Filter player, mode, date, ID..."
                    hasClear
                    size="sm"
                    width="100%"
                  />
                </div>
                <Selector
                  label="Filter by game mode"
                  isLabelHidden
                  options={MODE_FILTER_OPTIONS}
                  value={modeFilter}
                  onChange={(val) => setModeFilter(val as ModeFilter)}
                  variant="secondary"
                  size="sm"
                  width={132}
                />
              </div>
            </VStack>
          </div>

          {/* Scrollable Unified Log / Match List */}
          <div className="flex-1 min-h-0 overflow-y-auto p-2.5 space-y-2">
            {directoryLoading && currentTotal === 0 ? (
              <SupportQueueSkeleton items={6} label="Loading matches & server logs..." />
            ) : visibleEntries.length === 0 ? (
              <EmptyState
                isCompact
                title={
                  currentTotal === 0
                    ? 'No server log files currently detected'
                    : 'No logs match the active filter'
                }
                description={
                  currentTotal === 0
                    ? 'Older logs are periodically archived; paste a specific Match ID above to look it up.'
                    : 'Try clearing the player/ID search or switching the mode filter back to All Modes.'
                }
              />
            ) : (
              visibleEntries.map((entry, idx) => {
                const isSelected =
                  selectedMatchId.trim().toLowerCase() === entry.matchId.trim().toLowerCase();
                const dt = formatLogDateTime(entry.timestampIso);
                const kb = entry.fileSizeBytes > 0 ? `${(entry.fileSizeBytes / 1024).toFixed(1)} KB` : null;

                return (
                  <Card
                    key={`${entry.fileName}-${entry.matchId}`}
                    variant={isSelected ? 'yellow' : 'default'}
                    padding={2}
                    className="cursor-pointer transition-colors"
                    onClick={() => handleSelectTarget(entry.matchId)}
                  >
                    <VStack gap={1.5}>
                      {/* Top Metadata Strip: Index + Mode + Timestamp + Size */}
                      <HStack justify="between" vAlign="center" gap={1.5} wrap="wrap">
                        <HStack gap={1} vAlign="center" wrap="wrap">
                          <Badge
                            label={idx === 0 ? 'LATEST' : `#${idx + 1}`}
                            variant={idx === 0 ? 'success' : 'neutral'}
                          />
                          {entry.mode && (
                            <Badge
                              label={entry.mode}
                              variant={getModeBadgeVariant(entry.mode)}
                            />
                          )}
                          {entry.isLive && (
                            <Badge label="LIVE" variant="error" icon={<Icon icon={Radio} />} />
                          )}
                        </HStack>

                        <HStack gap={1.5} vAlign="center">
                          <Text type="code" size="xsm" color="secondary" hasTabularNumbers>
                            {dt.date} {dt.time}
                          </Text>
                          {kb && <Badge label={kb} variant="neutral" />}
                        </HStack>
                      </HStack>

                      {/* Primary Line: Combatants (Player 1 vs Player 2) */}
                      <HStack gap={1.5} vAlign="center" className="min-w-0">
                        <Icon
                          icon={Swords}
                          size="xsm"
                          color={entry.hasCombatants ? 'accent' : 'secondary'}
                        />
                        {entry.hasCombatants ? (
                          <div className="min-w-0 flex-1 truncate text-sm leading-tight">
                            <span className="font-semibold text-[var(--color-text-primary)]">
                              {entry.player1Name || 'Player 1'}
                            </span>
                            <span className="mx-1.5 text-xs font-medium text-[var(--color-text-secondary)]">
                              vs
                            </span>
                            <span className="font-semibold text-[var(--color-text-primary)]">
                              {entry.player2Name || (entry.mode === 'STORY' ? 'AI Opponent' : 'Player 2')}
                            </span>
                          </div>
                        ) : (
                          <Text size="xsm" color="secondary" maxLines={1}>
                            Unlinked Server Log (No Match Record)
                          </Text>
                        )}
                      </HStack>

                      {/* Secondary Line: Single Clean Match ID + Copy + Action */}
                      <HStack justify="between" vAlign="center" gap={2}>
                        <HStack gap={1} vAlign="center" className="min-w-0 flex-1">
                          <span
                            className="font-mono text-xs text-[var(--color-text-secondary)] truncate"
                            title={entry.matchId}
                          >
                            #{entry.matchId}
                          </span>
                          <IconButton
                            label={`Copy Match ID ${entry.matchId}`}
                            tooltip={copiedGuid === entry.matchId ? 'Copied!' : 'Copy full Match ID'}
                            variant="ghost"
                            size="sm"
                            icon={<Icon icon={copiedGuid === entry.matchId ? Check : Copy} />}
                            onClick={(e) => handleCopyGuid(entry.matchId, e)}
                          />
                        </HStack>

                        {isSelected ? (
                          <HStack gap={1} vAlign="center" className="shrink-0">
                            <StatusDot variant="success" isPulsing label="Selected" />
                            <Badge label="ACTIVE" variant="success" />
                          </HStack>
                        ) : (
                          <Button
                            variant="secondary"
                            size="sm"
                            label={canInspectLogs ? 'Open' : 'View'}
                            onClick={(e) => {
                              e.stopPropagation();
                              handleSelectTarget(entry.matchId);
                            }}
                          />
                        )}
                      </HStack>
                    </VStack>
                  </Card>
                );
              })
            )}
          </div>

          <div className="shrink-0 px-3 py-2 border-t border-[var(--color-border-subtle)] bg-[var(--color-bg-muted)]">
            <HStack gap={1.5} vAlign="center" justify="between">
              <HStack gap={1.5} vAlign="center">
                <Icon icon={Clock} size="xsm" color="accent" />
                <Text type="code" size="xsm" color="secondary" hasTabularNumbers>
                  Showing {visibleEntries.length} of {filteredAllEntries.length}
                  {filteredAllEntries.length !== currentTotal ? ` (${currentTotal} total)` : ''}
                </Text>
              </HStack>
              <Text type="code" size="xsm" color="accent" weight="bold">
                {selectedMatchId ? `#${selectedMatchId.slice(0, 8)}` : 'None'}
              </Text>
            </HStack>
          </div>
        </Card>
      )}

      {/* Right Main Pane: Match Context + Stream Controls + Full-Height Terminal */}
      <div
        className={`${browseExpanded ? 'xl:col-span-8' : 'xl:col-span-12'} flex flex-col min-h-0 gap-2.5 overflow-hidden`}
      >
        {/* Stream Controls & Active Match Context Header */}
        <Card variant="default" padding={3} className="shrink-0">
          <VStack gap={2}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2 min-w-0 flex-1">
                <Button
                  variant={browseExpanded ? 'secondary' : 'primary'}
                  size="sm"
                  icon={<Icon icon={browseExpanded ? PanelLeftClose : PanelLeftOpen} />}
                  label={browseExpanded ? 'Hide Files' : `Files (${currentTotal})`}
                  onClick={() => setBrowseExpanded((prev) => !prev)}
                />

                <div className="w-[320px] max-w-full">
                  <Selector
                    label="Select Server Log File"
                    isLabelHidden
                    size="sm"
                    options={quickPickOptions}
                    value={selectedMatchId}
                    hasSearch
                    placeholder={`Quick pick (${visibleEntries.length} matches)...`}
                    onChange={(val) => {
                      if (val) handleSelectTarget(val);
                    }}
                    width="100%"
                  />
                </div>

                {canInspectLogs &&
                  (logData ? (
                    <Badge
                      label="LIVE SERVER LOG"
                      variant="success"
                      icon={<Icon icon={Radio} />}
                    />
                  ) : (
                    <HStack gap={1.5} vAlign="center">
                      <Icon icon={Terminal} size="xsm" color="accent" />
                      <Text type="code" size="xsm" color="secondary">
                        logs/*.log
                      </Text>
                    </HStack>
                  ))}
              </div>

              {canInspectLogs && (
                <HStack gap={2} vAlign="center" wrap="wrap">
                  <Switch
                    label={autoRefresh ? 'TAIL -F (Live)' : 'TAIL -F'}
                    value={autoRefresh}
                    isDisabled={!selectedMatchId}
                    size="sm"
                    onChange={(checked) => setAutoRefresh(checked)}
                  />
                  <Button
                    variant="secondary"
                    size="sm"
                    isDisabled={!selectedMatchId}
                    isLoading={loading}
                    icon={<Icon icon={RefreshCw} />}
                    label="Sync"
                    onClick={() => loadLogs(selectedMatchId)}
                  />
                  <Button
                    variant="secondary"
                    size="sm"
                    isDisabled={!logData}
                    icon={<Icon icon={copied ? CheckCircle2 : Copy} />}
                    label={copied ? 'Copied!' : 'Copy'}
                    onClick={handleCopyLogs}
                  />
                  <Button
                    variant="secondary"
                    size="sm"
                    isDisabled={!logData}
                    icon={<Icon icon={Download} />}
                    label="Export .log"
                    tooltip="Download full .log file"
                    onClick={handleDownloadLog}
                  />
                </HStack>
              )}
            </div>

            {selectedEntry && (
              <>
                <Divider />
                <HStack justify="between" vAlign="center" wrap="wrap" gap={2}>
                  <HStack gap={2} vAlign="center" wrap="wrap">
                    <HStack gap={1.5} vAlign="center">
                      <Icon icon={Swords} size="sm" color="accent" />
                      <Text size="sm" weight="semibold">
                        {selectedEntry.combatantsText}
                      </Text>
                    </HStack>
                    {selectedEntry.mode && (
                      <Badge
                        label={selectedEntry.mode}
                        variant={getModeBadgeVariant(selectedEntry.mode)}
                      />
                    )}
                    {selectedEntry.status && (
                      <Badge
                        label={selectedEntry.isLive ? 'LIVE' : selectedEntry.status.toUpperCase()}
                        variant={selectedEntry.isLive ? 'error' : 'neutral'}
                      />
                    )}
                    {selectedEntry.serverHost && (
                      <HStack gap={1} vAlign="center">
                        <Icon icon={Server} size="xsm" color="info" />
                        <Text type="code" size="xsm" color="secondary" hasTabularNumbers>
                          {selectedEntry.serverHost}
                        </Text>
                      </HStack>
                    )}
                  </HStack>

                  <HStack gap={1.5} vAlign="center" wrap="wrap">
                    <Text type="code" size="xsm" color="secondary">
                      ID: {selectedEntry.matchId}
                    </Text>
                    <IconButton
                      label="Copy full Match ID"
                      tooltip={copiedGuid === selectedEntry.matchId ? 'Copied!' : 'Copy full Match ID'}
                      variant="ghost"
                      size="sm"
                      icon={<Icon icon={copiedGuid === selectedEntry.matchId ? Check : Copy} />}
                      onClick={(e) => handleCopyGuid(selectedEntry.matchId, e)}
                    />
                    {selectedEntry.isLive && canForceStop && onRequestForceStop && (
                      <Button
                        variant="destructive"
                        size="sm"
                        icon={<Icon icon={Power} />}
                        label="Force Stop"
                        tooltip="Force terminate this single live match instance"
                        onClick={() =>
                          onRequestForceStop(
                            selectedEntry.matchId,
                            `${selectedEntry.mode || 'MATCH'} • ${selectedEntry.combatantsText}${selectedEntry.serverHost ? ` (${selectedEntry.serverHost})` : ''}`,
                          )
                        }
                      />
                    )}
                  </HStack>
                </HStack>
              </>
            )}
          </VStack>
        </Card>

        {canInspectLogs ? (
          <>
            {errorMessage && (() => {
              const relatedPlayerIds = new Set(
                [selectedEntry?.player1Id, selectedEntry?.player2Id].filter(
                  (id): id is string => Boolean(id && !isAiOrVirtualPlayerId(id)),
                ),
              );
              const latestRelatedLog =
                errorKind === 'log_file_unavailable' && relatedPlayerIds.size > 0
                  ? enrichedEntries.find(
                      (e) =>
                        e.hasLogFile &&
                        e.matchId.trim().toLowerCase() !== selectedMatchId.trim().toLowerCase() &&
                        (relatedPlayerIds.has(e.player1Id) || relatedPlayerIds.has(e.player2Id)),
                    )
                  : undefined;

              return (
                <div className="shrink-0 flex flex-col gap-2">
                  <Banner
                    status={errorKind === 'log_file_unavailable' ? 'warning' : 'error'}
                    title={
                      errorKind === 'log_file_unavailable'
                        ? 'Log File Unavailable on Current Server'
                        : 'Server Response'
                    }
                    description={errorMessage}
                  />
                  {latestRelatedLog && (
                    <HStack justify="between" vAlign="center" wrap="wrap" gap={2} className="px-1">
                      <Text type="supporting" size="xsm">
                        Latest available server log for this player: #{latestRelatedLog.matchId.slice(0, 8)} (
                        {formatLogDateTime(latestRelatedLog.timestampIso).full})
                      </Text>
                      <Button
                        variant="secondary"
                        size="sm"
                        label={`Open Latest Log (#${latestRelatedLog.matchId.slice(0, 8)})`}
                        onClick={() => handleSelectTarget(latestRelatedLog.matchId)}
                      />
                    </HStack>
                  )}
                </div>
              );
            })()}

            <LogTerminalView
              logData={logData}
              loading={loading}
              errorMessage={errorMessage}
              selectedMatchId={selectedMatchId}
              filterLevel={filterLevel}
              onFilterLevelChange={setFilterLevel}
              searchQuery={searchQuery}
              onSearchQueryChange={setSearchQuery}
              autoScroll={autoScroll}
              onToggleAutoScroll={() => setAutoScroll((prev) => !prev)}
              terminalBodyRef={terminalBodyRef}
              fillHeight={fillHeight}
            />
          </>
        ) : (
          <Card variant="default" padding={4} className="flex-1 min-h-0 overflow-y-auto">
            <VStack gap={3}>
              <Banner
                status="info"
                title="Dedicated Server Log Stream Restricted"
                description="Your current role can view match players and details. Viewing server logs requires View Server Logs permission."
              />
              {selectedEntry ? (
                <Card variant="muted" padding={4}>
                  <VStack gap={2}>
                    <Text type="label" size="xsm" className="font-cinzel">
                      SELECTED MATCH OVERVIEW
                    </Text>
                    <HStack justify="between" wrap="wrap" gap={2}>
                      <HStack gap={1.5} vAlign="center">
                        <Icon icon={User} size="xsm" color="info" />
                        <Text size="sm" weight="semibold">
                          Player 1:
                        </Text>
                      </HStack>
                      <Text type="code" size="sm">
                        {selectedEntry.player1Name || selectedEntry.player1Id || 'N/A'}
                      </Text>
                    </HStack>
                    <Divider />
                    <HStack justify="between" wrap="wrap" gap={2}>
                      <HStack gap={1.5} vAlign="center">
                        <Icon icon={User} size="xsm" color="error" />
                        <Text size="sm" weight="semibold">
                          Player 2:
                        </Text>
                      </HStack>
                      <Text type="code" size="sm">
                        {selectedEntry.player2Name || selectedEntry.player2Id || 'N/A'}
                      </Text>
                    </HStack>
                    <Divider />
                    <HStack justify="between" wrap="wrap" gap={2}>
                      <Text type="supporting" size="xsm">
                        Recorded Time:
                      </Text>
                      <Text type="code" size="xsm" hasTabularNumbers>
                        {formatLogDateTime(selectedEntry.timestampIso).full}
                      </Text>
                    </HStack>
                  </VStack>
                </Card>
              ) : (
                <EmptyState
                  title="Select a match from the directory"
                  description="Select any match on the left to view players, game mode, and server assignment."
                />
              )}
            </VStack>
          </Card>
        )}
      </div>
    </div>
  );
};
