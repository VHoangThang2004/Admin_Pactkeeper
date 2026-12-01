import { adminClient } from '../api/adminClient';
import type { SystemConfig } from '../types';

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
