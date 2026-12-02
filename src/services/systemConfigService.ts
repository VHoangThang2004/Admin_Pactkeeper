import { adminClient } from '../api/adminClient';
import type { GamePortInfo, SetGamePortLockResponse, SystemConfig } from '../types';

export interface UpdateSystemConfigPayload {
  maintenanceMode: boolean;
  maintenanceTitle: string;
  maintenanceMessage: string;
  maintenanceEstimatedEndUtc: string | null;
  matchmakingMaxQueueSeconds: number;
  maxConcurrentMatches: number;
  enableRankedQueue: boolean;
  enableFriendlyMatches: boolean;
  enableGachaSummons: boolean;
  enableTopUpStore: boolean;
  rationale?: string;
}

export async function fetchSystemConfig(): Promise<SystemConfig> {
  const res = await adminClient.get('/admin/system-config');
  return res.data as SystemConfig;
}

export async function updateSystemConfig(
  payload: UpdateSystemConfigPayload,
): Promise<SystemConfig> {
  const res = await adminClient.put('/admin/system-config', payload);
  return res.data as SystemConfig;
}

export async function fetchGamePorts(): Promise<GamePortInfo[]> {
  const res = await adminClient.get('/admin/system-config/game-ports');
  return Array.isArray(res.data) ? (res.data as GamePortInfo[]) : [];
}

export async function setGamePortLock(
  port: number,
  locked: boolean,
  rationale?: string,
): Promise<SetGamePortLockResponse> {
  const res = await adminClient.patch(`/admin/system-config/game-ports/${port}`, {
    locked,
    rationale: rationale?.trim() || undefined,
  });
  return res.data as SetGamePortLockResponse;
}

export function formatPortRangeLabel(ports: GamePortInfo[]): string {
  if (ports.length === 0) return 'No ports configured';
  const sorted = [...ports].map((p) => p.port).sort((a, b) => a - b);
  if (sorted.length === 1) return `Port ${sorted[0]}`;
  const isContiguous = sorted.every((p, idx) => idx === 0 || p === sorted[idx - 1] + 1);
  if (isContiguous) return `Ports ${sorted[0]}–${sorted[sorted.length - 1]}`;
  return `${sorted.length} ports (${sorted[0]}–${sorted[sorted.length - 1]})`;
}
