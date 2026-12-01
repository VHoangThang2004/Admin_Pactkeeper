import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Activity, RefreshCw, Swords } from 'lucide-react';
import { Badge } from '@astryxdesign/core/Badge';
import { Button } from '@astryxdesign/core/Button';
import { HStack } from '@astryxdesign/core/HStack';
import { Icon } from '@astryxdesign/core/Icon';
import { Text } from '@astryxdesign/core/Text';
import { adminClient } from '../api/adminClient';
import { fetchAvailableLogFiles } from '../api/matchLogApi';
import { ConsolePage } from '../components/ConsolePage';
import { MatchLogInspector } from '../components/MatchLogInspector';
import type { AdminPermissionKey, CounselRole, LogFileInfo, MatchHistoryItem } from '../types';
import { hasPermission } from '../utils/permissions';
import { isAiOrVirtualPlayerId } from '../utils/presence';

interface MatchSupervisionProps {
  role?: CounselRole;
  permissions?: AdminPermissionKey[];
}

export const MatchSupervision: React.FC<MatchSupervisionProps> = ({
  role = 'Admin',
  permissions,
}) => {
  const canInspectLogs = hasPermission(role, 'matches.logs', permissions);
  const [searchParams] = useSearchParams();
  const queryMatchId = searchParams.get('matchId') || '';
  const [prevQueryMatchId, setPrevQueryMatchId] = useState<string>(queryMatchId);
  const [targetMatchId, setTargetMatchId] = useState<string>(queryMatchId);
  const targetMatchIdRef = useRef<string>(targetMatchId);

  useEffect(() => {
    targetMatchIdRef.current = targetMatchId;
  }, [targetMatchId]);

  if (queryMatchId !== prevQueryMatchId) {
    setPrevQueryMatchId(queryMatchId);
    if (queryMatchId) {
      setTargetMatchId(queryMatchId);
    }
  }

  const [matches, setMatches] = useState<MatchHistoryItem[]>([]);
  const [logFiles, setLogFiles] = useState<LogFileInfo[]>([]);
  const [playerNamesMap, setPlayerNamesMap] = useState<Map<string, string>>(new Map());
  const [loading, setLoading] = useState<boolean>(true);

  const loadMatchTelemetry = useCallback(async () => {
    const [matchRes, logFilesData, playerRes] = await Promise.allSettled([
      adminClient.get('/Match/history'),
      canInspectLogs ? fetchAvailableLogFiles(0) : Promise.resolve<LogFileInfo[]>([]),
      adminClient.get('/player/all'),
    ]);

    const matchesList =
      matchRes.status === 'fulfilled' && Array.isArray(matchRes.value.data)
        ? (matchRes.value.data as MatchHistoryItem[])
        : null;
    const filesList =
      logFilesData.status === 'fulfilled' && Array.isArray(logFilesData.value)
        ? logFilesData.value
        : null;

    let pMap: Map<string, string> | null = null;
    if (playerRes.status === 'fulfilled' && Array.isArray(playerRes.value.data)) {
      pMap = new Map<string, string>();
      playerRes.value.data.forEach((p: any) => {
        if (p.playerId && !isAiOrVirtualPlayerId(p.playerId)) {
          const name =
            (p.username || '').trim() || `Traveler #${p.playerId.slice(-4).toUpperCase()}`;
          pMap!.set(p.playerId, name);
        }
      });
    }

    return { matchesList, filesList, pMap };
  }, [canInspectLogs]);

  const applyMatchTelemetry = useCallback(
    (snapshot: Awaited<ReturnType<typeof loadMatchTelemetry>>) => {
      if (snapshot.matchesList) setMatches(snapshot.matchesList);
      if (snapshot.filesList) setLogFiles(snapshot.filesList);
      if (snapshot.pMap) setPlayerNamesMap(snapshot.pMap);

      if (!targetMatchIdRef.current) {
        if (canInspectLogs && snapshot.filesList && snapshot.filesList.length > 0) {
          const newest = [...snapshot.filesList].sort((a, b) => {
            const timeA = a.lastModifiedUtc ? new Date(a.lastModifiedUtc).getTime() : 0;
            const timeB = b.lastModifiedUtc ? new Date(b.lastModifiedUtc).getTime() : 0;
            return timeB - timeA;
          })[0];
          if (newest?.matchId) {
            setTargetMatchId(newest.matchId);
          }
        } else if (!canInspectLogs && snapshot.matchesList && snapshot.matchesList.length > 0) {
          const first = snapshot.matchesList[0];
          if (first?.matchId) {
            setTargetMatchId(first.matchId);
          }
        }
      }
    },
    [canInspectLogs],
  );

  const fetchAllData = useCallback(async () => {
    setLoading(true);
    try {
      const snapshot = await loadMatchTelemetry();
      applyMatchTelemetry(snapshot);
    } catch {
      // Graceful error fallback
    } finally {
      setLoading(false);
    }
  }, [loadMatchTelemetry, applyMatchTelemetry]);

  useEffect(() => {
    let active = true;
    loadMatchTelemetry()
      .then((snapshot) => {
        if (active) applyMatchTelemetry(snapshot);
      })
      .catch(() => {
        // Graceful error fallback
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [loadMatchTelemetry, applyMatchTelemetry]);

  const liveMatches = useMemo(() => {
    return matches.filter((m) => {
      const s = String(m.status || '').toLowerCase();
      return (
        s === 'pending' ||
        s === 'inprogress' ||
        s === 'active' ||
        s === 'playing' ||
        s === 'running' ||
        m.status === 1
      );
    });
  }, [matches]);

  return (
    <ConsolePage
      fillBody
      badge="DEDICATED SERVER DIAGNOSTICS & MATCH SUPERVISION"
      badgeVariant="info"
      meta={
        <HStack gap={2} vAlign="center" wrap="wrap">
          <Text type="code" size="xsm" color="secondary">
            Netcode NGO 7777–7800
          </Text>
          <Badge
            label={loading ? 'Live: ...' : `${liveMatches.length} Live Battles`}
            variant={liveMatches.length > 0 ? 'success' : 'neutral'}
            icon={<Icon icon={Activity} />}
          />
          <Badge
            label={loading ? 'Matches: ...' : `${matches.length} Recorded`}
            variant="info"
          />
          {canInspectLogs && (
            <Badge
              label={loading ? 'VPS Logs: ...' : `${logFiles.length} VPS Files`}
              variant="yellow"
            />
          )}
        </HStack>
      }
      icon={<Icon icon={Swords} size="lg" color="accent" />}
      title="MATCH SUPERVISION & SERVER LOGS"
      subtitle="Unified Dedicated Server Diagnostics combining live VPS battle logs with match combatants, modes, and server telemetry."
      actions={
        <HStack gap={2} vAlign="center">
          {targetMatchId && (
            <Button
              variant="ghost"
              size="sm"
              label="Clear Target"
              onClick={() => setTargetMatchId('')}
            />
          )}
          <Button
            variant="secondary"
            size="sm"
            isLoading={loading}
            icon={<Icon icon={RefreshCw} />}
            label="Sync Telemetry"
            onClick={fetchAllData}
          />
        </HStack>
      }
    >
      <div className="flex-1 min-h-0 flex flex-col">
        <MatchLogInspector
          initialMatchId={targetMatchId}
          onSelectMatch={setTargetMatchId}
          matches={matches}
          playerNamesMap={playerNamesMap}
          externalLogFiles={logFiles}
          onRefreshDirectory={fetchAllData}
          canInspectLogs={canInspectLogs}
          fillHeight
        />
      </div>
    </ConsolePage>
  );
};

export default MatchSupervision;
