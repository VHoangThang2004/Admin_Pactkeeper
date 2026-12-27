import axios from 'axios';
import { adminClient } from '../api/adminClient';
import type {
  BalanceComparisonEndpoint,
  BalanceComparisonItem,
  BalanceComparisonResponse,
  BalanceDraftItem,
  BalanceEntityType,
  BalanceOutlierTransition,
  BalancePatchDraft,
  BalanceSnapshotDetail,
  BalanceSnapshotSummary,
  BalanceStatSnapshot,
  BalanceStrategyTier,
  BalanceTelemetryMetric,
  BalanceTelemetryResponse,
  BalanceWindowScope,
  CreateBalanceSnapshotPayload,
  GameVersionConfig,
  GameVersionReleaseEntry,
  MaintenanceActionRecord,
  MaintenanceCycle,
  MaintenanceStatusResponse,
  PublishMaintenancePatchPayload,
  PublishMaintenancePatchResult,
  ScheduleMaintenancePayload,
  UpdateGameVersionPayload,
  UpsertBalanceDraftItemPayload,
} from '../types';

export interface ServiceResult<T> {
  data: T | null;
  backendConnected: boolean;
  statusCode?: number;
  error?: string;
}

export interface BalanceTelemetryQuery {
  patchVersion?: string;
  mode?: string;
  fromDate?: string;
  toDate?: string;
  sinceLastUpdate?: boolean;
}

export interface BalanceCompareQuery {
  baseSnapshotId: string;
  targetSnapshotId?: string;
  targetLive?: boolean;
  mode?: string;
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' ? (value as Record<string, unknown>) : {};
}

function pickString(obj: Record<string, unknown>, keys: string[], fallback = ''): string {
  for (const key of keys) {
    const val = obj[key];
    if (typeof val === 'string' && val.trim().length > 0) {
      return val.trim();
    }
    if (typeof val === 'number' && Number.isFinite(val)) {
      return String(val);
    }
  }
  return fallback;
}

function pickNumber(obj: Record<string, unknown>, keys: string[]): number | undefined {
  for (const key of keys) {
    const val = obj[key];
    if (typeof val === 'number' && Number.isFinite(val)) {
      return val;
    }
    if (typeof val === 'string' && val.trim() !== '') {
      const parsed = Number(val);
      if (Number.isFinite(parsed)) return parsed;
    }
  }
  return undefined;
}

function pickBoolean(obj: Record<string, unknown>, keys: string[]): boolean | undefined {
  for (const key of keys) {
    const val = obj[key];
    if (typeof val === 'boolean') return val;
  }
  return undefined;
}

function normalizePercent(raw: number | undefined, numerator?: number, denominator?: number): number {
  if (
    typeof numerator === 'number' &&
    typeof denominator === 'number' &&
    denominator > 0 &&
    raw === undefined
  ) {
    return Number(((numerator / denominator) * 100).toFixed(2));
  }
  if (raw === undefined || !Number.isFinite(raw)) return 0;
  if (raw > 0 && raw <= 1) {
    return Number((raw * 100).toFixed(2));
  }
  return Number(raw.toFixed(2));
}

function normalizeSignedPercentDelta(raw: number | undefined): number {
  if (raw === undefined || !Number.isFinite(raw)) return 0;
  if (Math.abs(raw) <= 1) {
    return Number((raw * 100).toFixed(2));
  }
  return Number(raw.toFixed(2));
}

function normalizeEntityType(raw: unknown, fallback: BalanceEntityType): BalanceEntityType {
  if (typeof raw !== 'string') return fallback;
  const lower = raw.trim().toLowerCase();
  if (lower.includes('unit') || lower.includes('hero') || lower.includes('character')) return 'unit';
  if (lower.includes('weapon')) return 'weapon';
  if (lower.includes('trinket')) return 'trinket';
  if (lower.includes('skill')) return 'skill';
  return fallback;
}

function normalizeMetric(
  rawItem: unknown,
  fallbackType: BalanceEntityType,
  totalMatches: number
): BalanceTelemetryMetric {
  const item = asRecord(rawItem);
  const entityType = normalizeEntityType(
    item.category ?? item.Category ?? item.entityType ?? item.EntityType ?? item.type ?? item.Type,
    fallbackType
  );
  const entityId = pickString(item, ['id', 'Id', 'entityId', 'EntityId', 'uId', 'UId', 'skillId', 'SkillId'], 'unknown');
  const name = pickString(item, ['name', 'Name', 'entityName', 'EntityName', 'displayName', 'DisplayName'], entityId);
  const pickCount = pickNumber(item, ['pickCount', 'PickCount', 'picks', 'Picks', 'usageCount', 'UsageCount']) ?? 0;
  const winCount = pickNumber(item, ['winCount', 'WinCount', 'wins', 'Wins']) ?? 0;
  const sampleMatches =
    pickNumber(item, ['totalMatches', 'TotalMatches', 'sampleMatches', 'SampleMatches', 'matchCount', 'MatchCount']) ??
    totalMatches;

  const rawWinRate = pickNumber(item, ['winRate', 'WinRate', 'winRatePercent', 'WinRatePercent']);
  const rawPickRate = pickNumber(item, ['pickRate', 'PickRate', 'pickRatePercent', 'PickRatePercent']);
  const rawSurvivalRate = pickNumber(item, ['survivalRate', 'SurvivalRate', 'survivalRatePercent', 'SurvivalRatePercent']);

  return {
    entityType,
    entityId,
    name,
    pickCount,
    pickRate: normalizePercent(rawPickRate, pickCount, sampleMatches > 0 ? sampleMatches : totalMatches),
    winCount,
    winRate: normalizePercent(rawWinRate, winCount, pickCount),
    avgDamage: Number(
      (pickNumber(item, ['avgDamage', 'AvgDamage', 'averageDamage', 'AverageDamage', 'avgDamageDealt', 'AvgDamageDealt']) ?? 0).toFixed(1)
    ),
    avgDamageTaken: pickNumber(item, ['avgDamageTaken', 'AvgDamageTaken', 'averageDamageTaken']),
    avgHealing: pickNumber(item, ['avgHealing', 'AvgHealing', 'avgHealingDone', 'AvgHealingDone']),
    survivalRate:
      rawSurvivalRate !== undefined ? normalizePercent(rawSurvivalRate) : undefined,
    avgKills: pickNumber(item, ['avgKills', 'AvgKills', 'averageKills']),
    isOutlier: pickBoolean(item, ['isOutlier', 'IsOutlier']),
    sampleMatches,
  };
}

function normalizeWindowScope(raw: string): BalanceWindowScope {
  const upper = raw.trim().toUpperCase();
  if (upper === 'SINCE_LAST_UPDATE') return 'SINCE_LAST_UPDATE';
  if (upper === 'VERSION_WINDOW') return 'VERSION_WINDOW';
  if (upper === 'CUSTOM_RANGE') return 'CUSTOM_RANGE';
  return 'ALL_TIME';
}

function normalizeTelemetryResponse(raw: unknown, query: BalanceTelemetryQuery): BalanceTelemetryResponse {
  const root = asRecord(raw);
  const totalMatches =
    pickNumber(root, ['totalMatches', 'TotalMatches', 'matchCount', 'MatchCount', 'sampleSize', 'SampleSize']) ?? 0;

  const rawUnits = (root.units ?? root.Units) as unknown[] | undefined;
  const rawWeapons = (root.weapons ?? root.Weapons) as unknown[] | undefined;
  const rawTrinkets = (root.trinkets ?? root.Trinkets) as unknown[] | undefined;
  const rawSkills = (root.skills ?? root.Skills) as unknown[] | undefined;
  const rawFlat = (root.metrics ?? root.Metrics ?? root.items ?? root.Items) as unknown[] | undefined;

  let units: BalanceTelemetryMetric[] = Array.isArray(rawUnits)
    ? rawUnits.map((item) => normalizeMetric(item, 'unit', totalMatches))
    : [];
  let weapons: BalanceTelemetryMetric[] = Array.isArray(rawWeapons)
    ? rawWeapons.map((item) => normalizeMetric(item, 'weapon', totalMatches))
    : [];
  let trinkets: BalanceTelemetryMetric[] = Array.isArray(rawTrinkets)
    ? rawTrinkets.map((item) => normalizeMetric(item, 'trinket', totalMatches))
    : [];
  let skills: BalanceTelemetryMetric[] = Array.isArray(rawSkills)
    ? rawSkills.map((item) => normalizeMetric(item, 'skill', totalMatches))
    : [];

  if (Array.isArray(rawFlat) && units.length + weapons.length + trinkets.length + skills.length === 0) {
    const normalized = rawFlat.map((item) => normalizeMetric(item, 'unit', totalMatches));
    units = normalized.filter((m) => m.entityType === 'unit');
    weapons = normalized.filter((m) => m.entityType === 'weapon');
    trinkets = normalized.filter((m) => m.entityType === 'trinket');
    skills = normalized.filter((m) => m.entityType === 'skill');
  }

  const rawPatches = (root.availablePatchVersions ?? root.AvailablePatchVersions ?? root.patches ?? root.Patches) as unknown;
  const availablePatchVersions = Array.isArray(rawPatches)
    ? rawPatches.map((p) => String(p).trim()).filter(Boolean)
    : [];

  const patchVersion = pickString(
    root,
    ['patchVersion', 'PatchVersion', 'version', 'Version'],
    query.patchVersion || 'ALL'
  );
  if (patchVersion && patchVersion !== 'ALL' && !availablePatchVersions.includes(patchVersion)) {
    availablePatchVersions.unshift(patchVersion);
  }

  const rawScope = pickString(root, ['windowScope', 'WindowScope'], query.sinceLastUpdate ? 'SINCE_LAST_UPDATE' : 'ALL_TIME');

  return {
    patchVersion,
    availablePatchVersions,
    mode: pickString(root, ['mode', 'Mode'], query.mode || 'ALL'),
    totalMatches,
    generatedAt: pickString(root, ['generatedAt', 'GeneratedAt', 'timestamp', 'Timestamp'], new Date().toISOString()),
    activeVersion: pickString(root, ['activeVersion', 'ActiveVersion']) || undefined,
    activeVersionUpdatedAt: pickString(root, ['activeVersionUpdatedAt', 'ActiveVersionUpdatedAt']) || undefined,
    balanceWindowStartUtc: pickString(root, ['balanceWindowStartUtc', 'BalanceWindowStartUtc']) || undefined,
    balanceBaselineNote: pickString(root, ['balanceBaselineNote', 'BalanceBaselineNote']) || undefined,
    appliedFromDate: pickString(root, ['appliedFromDate', 'AppliedFromDate']) || undefined,
    appliedToDate: pickString(root, ['appliedToDate', 'AppliedToDate']) || undefined,
    windowScope: normalizeWindowScope(rawScope),
    units,
    weapons,
    trinkets,
    skills,
  };
}

function normalizeReleaseEntry(raw: unknown): GameVersionReleaseEntry {
  const obj = asRecord(raw);
  return {
    version: pickString(obj, ['version', 'Version']),
    fileName: pickString(obj, ['fileName', 'FileName']),
    fileSizeLabel: pickString(obj, ['fileSizeLabel', 'FileSizeLabel']),
    downloadUrl: pickString(obj, ['downloadUrl', 'DownloadUrl']),
    releasedAtUtc: pickString(obj, ['releasedAtUtc', 'ReleasedAtUtc']),
    endedAtUtc: pickString(obj, ['endedAtUtc', 'EndedAtUtc']) || undefined,
    patchNotes: pickString(obj, ['patchNotes', 'PatchNotes']),
  };
}

function normalizeGameVersion(raw: unknown): GameVersionConfig {
  const root = asRecord(raw);
  const rawHistory = (root.releaseHistory ?? root.ReleaseHistory) as unknown[] | undefined;
  return {
    latestVersion: pickString(root, ['latestVersion', 'LatestVersion', 'version', 'Version']),
    minSupportedVersion: pickString(root, ['minSupportedVersion', 'MinSupportedVersion', 'minVersion', 'MinVersion']),
    downloadUrl: pickString(root, ['downloadUrl', 'DownloadUrl', 'updateUrl', 'UpdateUrl']),
    patchNotes: pickString(root, ['patchNotes', 'PatchNotes', 'releaseNotes', 'ReleaseNotes']),
    updatedAt: pickString(root, ['updatedAt', 'UpdatedAt', 'lastUpdatedAt', 'LastUpdatedAt']) || undefined,
    balanceWindowStartUtc:
      pickString(root, ['balanceWindowStartUtc', 'BalanceWindowStartUtc']) || undefined,
    balanceBaselineNote:
      pickString(root, ['balanceBaselineNote', 'BalanceBaselineNote']) || undefined,
    archivedSnapshotId:
      pickString(root, ['archivedSnapshotId', 'ArchivedSnapshotId']) || undefined,
    archivedPatchVersion:
      pickString(root, ['archivedPatchVersion', 'ArchivedPatchVersion']) || undefined,
    updatedBy: pickString(root, ['updatedBy', 'UpdatedBy']) || undefined,
    releaseHistory: Array.isArray(rawHistory) ? rawHistory.map(normalizeReleaseEntry) : [],
  };
}

function normalizeSnapshotSummary(raw: unknown): BalanceSnapshotSummary {
  const obj = asRecord(raw);
  return {
    id: pickString(obj, ['id', 'Id']),
    patchVersion: pickString(obj, ['patchVersion', 'PatchVersion']),
    label: pickString(obj, ['label', 'Label'], 'Version Snapshot'),
    mode: pickString(obj, ['mode', 'Mode'], 'ALL'),
    windowStartUtc: pickString(obj, ['windowStartUtc', 'WindowStartUtc']) || undefined,
    windowEndUtc: pickString(obj, ['windowEndUtc', 'WindowEndUtc'], new Date().toISOString()),
    triggerType: pickString(obj, ['triggerType', 'TriggerType'], 'MANUAL'),
    patchNotes: pickString(obj, ['patchNotes', 'PatchNotes']) || undefined,
    totalMatches: pickNumber(obj, ['totalMatches', 'TotalMatches']) ?? 0,
    outlierCount: pickNumber(obj, ['outlierCount', 'OutlierCount']) ?? 0,
    createdAt: pickString(obj, ['createdAt', 'CreatedAt'], new Date().toISOString()),
    createdBy: pickString(obj, ['createdBy', 'CreatedBy'], 'System'),
  };
}

function normalizeSnapshotDetail(raw: unknown): BalanceSnapshotDetail {
  const summary = normalizeSnapshotSummary(raw);
  const obj = asRecord(raw);
  const rawUnits = (obj.units ?? obj.Units) as unknown[] | undefined;
  const rawWeapons = (obj.weapons ?? obj.Weapons) as unknown[] | undefined;
  const rawTrinkets = (obj.trinkets ?? obj.Trinkets) as unknown[] | undefined;
  const rawSkills = (obj.skills ?? obj.Skills) as unknown[] | undefined;

  return {
    ...summary,
    units: Array.isArray(rawUnits) ? rawUnits.map((u) => normalizeMetric(u, 'unit', summary.totalMatches)) : [],
    weapons: Array.isArray(rawWeapons) ? rawWeapons.map((w) => normalizeMetric(w, 'weapon', summary.totalMatches)) : [],
    trinkets: Array.isArray(rawTrinkets) ? rawTrinkets.map((t) => normalizeMetric(t, 'trinket', summary.totalMatches)) : [],
    skills: Array.isArray(rawSkills) ? rawSkills.map((s) => normalizeMetric(s, 'skill', summary.totalMatches)) : [],
  };
}

function normalizeComparisonEndpoint(raw: unknown): BalanceComparisonEndpoint {
  const obj = asRecord(raw);
  return {
    source: pickString(obj, ['source', 'Source'], 'SNAPSHOT'),
    snapshotId: pickString(obj, ['snapshotId', 'SnapshotId']) || undefined,
    patchVersion: pickString(obj, ['patchVersion', 'PatchVersion']),
    label: pickString(obj, ['label', 'Label']),
    windowStartUtc: pickString(obj, ['windowStartUtc', 'WindowStartUtc']) || undefined,
    windowEndUtc: pickString(obj, ['windowEndUtc', 'WindowEndUtc']) || undefined,
    totalMatches: pickNumber(obj, ['totalMatches', 'TotalMatches']) ?? 0,
    outlierCount: pickNumber(obj, ['outlierCount', 'OutlierCount']) ?? 0,
  };
}

function normalizeOutlierStatus(raw: string): BalanceOutlierTransition {
  const upper = raw.trim().toUpperCase();
  if (upper === 'RESOLVED') return 'RESOLVED';
  if (upper === 'PERSISTING') return 'PERSISTING';
  if (upper === 'NEW_OUTLIER') return 'NEW_OUTLIER';
  return 'BALANCED';
}

function normalizeComparisonItem(raw: unknown): BalanceComparisonItem {
  const obj = asRecord(raw);
  const baseWr = normalizePercent(pickNumber(obj, ['baseWinRate', 'BaseWinRate']));
  const targetWr = normalizePercent(pickNumber(obj, ['targetWinRate', 'TargetWinRate']));
  const basePr = normalizePercent(pickNumber(obj, ['basePickRate', 'BasePickRate']));
  const targetPr = normalizePercent(pickNumber(obj, ['targetPickRate', 'TargetPickRate']));
  const rawWrDelta = pickNumber(obj, ['winRateDelta', 'WinRateDelta']);
  const rawPrDelta = pickNumber(obj, ['pickRateDelta', 'PickRateDelta']);
  const baseDmg = Number((pickNumber(obj, ['baseAvgDamage', 'BaseAvgDamage']) ?? 0).toFixed(1));
  const targetDmg = Number((pickNumber(obj, ['targetAvgDamage', 'TargetAvgDamage']) ?? 0).toFixed(1));
  const rawDmgDelta = pickNumber(obj, ['avgDamageDelta', 'AvgDamageDelta']);

  return {
    id: pickNumber(obj, ['id', 'Id']) ?? 0,
    name: pickString(obj, ['name', 'Name'], 'Unknown'),
    category: pickString(obj, ['category', 'Category'], 'Unit'),
    basePickCount: pickNumber(obj, ['basePickCount', 'BasePickCount']) ?? 0,
    targetPickCount: pickNumber(obj, ['targetPickCount', 'TargetPickCount']) ?? 0,
    basePickRate: basePr,
    targetPickRate: targetPr,
    pickRateDelta:
      rawPrDelta !== undefined ? normalizeSignedPercentDelta(rawPrDelta) : Number((targetPr - basePr).toFixed(2)),
    baseWinRate: baseWr,
    targetWinRate: targetWr,
    winRateDelta:
      rawWrDelta !== undefined ? normalizeSignedPercentDelta(rawWrDelta) : Number((targetWr - baseWr).toFixed(2)),
    baseAvgDamage: baseDmg,
    targetAvgDamage: targetDmg,
    avgDamageDelta:
      rawDmgDelta !== undefined ? Number(rawDmgDelta.toFixed(1)) : Number((targetDmg - baseDmg).toFixed(1)),
    baseIsOutlier: pickBoolean(obj, ['baseIsOutlier', 'BaseIsOutlier']) ?? false,
    targetIsOutlier: pickBoolean(obj, ['targetIsOutlier', 'TargetIsOutlier']) ?? false,
    outlierStatus: normalizeOutlierStatus(pickString(obj, ['outlierStatus', 'OutlierStatus'], 'BALANCED')),
  };
}

function normalizeComparisonResponse(raw: unknown): BalanceComparisonResponse {
  const root = asRecord(raw);
  const summaryObj = asRecord(root.summary ?? root.Summary);
  const rawUnits = (root.units ?? root.Units) as unknown[] | undefined;
  const rawWeapons = (root.weapons ?? root.Weapons) as unknown[] | undefined;
  const rawTrinkets = (root.trinkets ?? root.Trinkets) as unknown[] | undefined;
  const rawSkills = (root.skills ?? root.Skills) as unknown[] | undefined;

  return {
    base: normalizeComparisonEndpoint(root.base ?? root.Base),
    target: normalizeComparisonEndpoint(root.target ?? root.Target),
    summary: {
      outliersResolved: pickNumber(summaryObj, ['outliersResolved', 'OutliersResolved']) ?? 0,
      outliersPersisting: pickNumber(summaryObj, ['outliersPersisting', 'OutliersPersisting']) ?? 0,
      newOutliers: pickNumber(summaryObj, ['newOutliers', 'NewOutliers']) ?? 0,
      matchVolumeDelta: pickNumber(summaryObj, ['matchVolumeDelta', 'MatchVolumeDelta']) ?? 0,
    },
    units: Array.isArray(rawUnits) ? rawUnits.map(normalizeComparisonItem) : [],
    weapons: Array.isArray(rawWeapons) ? rawWeapons.map(normalizeComparisonItem) : [],
    trinkets: Array.isArray(rawTrinkets) ? rawTrinkets.map(normalizeComparisonItem) : [],
    skills: Array.isArray(rawSkills) ? rawSkills.map(normalizeComparisonItem) : [],
  };
}

function extractAxiosError(err: unknown, fallbackMessage: string): { statusCode?: number; message: string } {
  if (axios.isAxiosError(err)) {
    const statusCode = err.response?.status;
    const responseData = err.response?.data as Record<string, unknown> | string | undefined;
    if (typeof responseData === 'string' && responseData.trim()) {
      return { statusCode, message: responseData.trim() };
    }
    if (responseData && typeof responseData === 'object') {
      const msg = pickString(responseData, ['message', 'Message', 'error', 'Error', 'title', 'Title']);
      if (msg) return { statusCode, message: msg };
    }
    return { statusCode, message: err.message || fallbackMessage };
  }
  return { message: err instanceof Error ? err.message : fallbackMessage };
}

export async function fetchBalanceTelemetry(
  query: BalanceTelemetryQuery
): Promise<ServiceResult<BalanceTelemetryResponse>> {
  try {
    const params: Record<string, string | boolean> = {};
    if (query.patchVersion && query.patchVersion !== 'ALL') {
      params.patchVersion = query.patchVersion;
    }
    if (query.mode && query.mode !== 'ALL') {
      params.mode = query.mode;
    }
    if (query.fromDate) {
      params.fromDate = query.fromDate;
    }
    if (query.toDate) {
      params.toDate = query.toDate;
    }
    if (query.sinceLastUpdate) {
      params.sinceLastUpdate = true;
    }

    const res = await adminClient.get('/analytics/balance', { params });
    return {
      data: normalizeTelemetryResponse(res.data, query),
      backendConnected: true,
      statusCode: res.status,
    };
  } catch (err) {
    const parsed = extractAxiosError(err, 'Unable to load balance telemetry.');
    return {
      data: null,
      backendConnected: false,
      statusCode: parsed.statusCode,
      error: parsed.message,
    };
  }
}

export async function fetchBalanceSnapshots(
  patchVersion?: string
): Promise<ServiceResult<BalanceSnapshotSummary[]>> {
  try {
    const params: Record<string, string> = {};
    if (patchVersion && patchVersion !== 'ALL') {
      params.patchVersion = patchVersion;
    }
    const res = await adminClient.get('/analytics/balance/snapshots', { params });
    const list = Array.isArray(res.data) ? res.data.map(normalizeSnapshotSummary) : [];
    return {
      data: list,
      backendConnected: true,
      statusCode: res.status,
    };
  } catch (err) {
    const parsed = extractAxiosError(err, 'Unable to load saved balance snapshots.');
    return {
      data: null,
      backendConnected: false,
      statusCode: parsed.statusCode,
      error: parsed.message,
    };
  }
}

export async function fetchBalanceSnapshotById(
  id: string
): Promise<ServiceResult<BalanceSnapshotDetail>> {
  try {
    const res = await adminClient.get(`/analytics/balance/snapshots/${encodeURIComponent(id)}`);
    return {
      data: normalizeSnapshotDetail(res.data),
      backendConnected: true,
      statusCode: res.status,
    };
  } catch (err) {
    const parsed = extractAxiosError(err, 'Unable to load snapshot detail.');
    return {
      data: null,
      backendConnected: false,
      statusCode: parsed.statusCode,
      error: parsed.message,
    };
  }
}

export async function createBalanceSnapshot(
  payload: CreateBalanceSnapshotPayload
): Promise<ServiceResult<BalanceSnapshotDetail>> {
  try {
    const res = await adminClient.post('/analytics/balance/snapshots', payload);
    return {
      data: normalizeSnapshotDetail(res.data),
      backendConnected: true,
      statusCode: res.status,
    };
  } catch (err) {
    const parsed = extractAxiosError(err, 'Failed to save balance snapshot.');
    return {
      data: null,
      backendConnected: false,
      statusCode: parsed.statusCode,
      error: parsed.message,
    };
  }
}

export async function backfillBalanceSnapshots(): Promise<ServiceResult<BalanceSnapshotSummary[]>> {
  try {
    const res = await adminClient.post('/analytics/balance/snapshots/backfill');
    const list = Array.isArray(res.data) ? res.data.map(normalizeSnapshotSummary) : [];
    return {
      data: list,
      backendConnected: true,
      statusCode: res.status,
    };
  } catch (err) {
    const parsed = extractAxiosError(err, 'Failed to backfill historical version snapshots.');
    return {
      data: null,
      backendConnected: false,
      statusCode: parsed.statusCode,
      error: parsed.message,
    };
  }
}

export async function deleteBalanceSnapshot(id: string): Promise<ServiceResult<boolean>> {
  try {
    const res = await adminClient.delete(`/analytics/balance/snapshots/${encodeURIComponent(id)}`);
    return {
      data: true,
      backendConnected: true,
      statusCode: res.status,
    };
  } catch (err) {
    const parsed = extractAxiosError(err, 'Failed to delete balance snapshot.');
    return {
      data: null,
      backendConnected: false,
      statusCode: parsed.statusCode,
      error: parsed.message,
    };
  }
}

export async function compareBalanceVersions(
  query: BalanceCompareQuery
): Promise<ServiceResult<BalanceComparisonResponse>> {
  try {
    const params: Record<string, string | boolean> = {
      baseSnapshotId: query.baseSnapshotId,
    };
    if (query.targetLive) {
      params.targetLive = true;
    } else if (query.targetSnapshotId) {
      params.targetSnapshotId = query.targetSnapshotId;
    }
    if (query.mode && query.mode !== 'ALL') {
      params.mode = query.mode;
    }

    const res = await adminClient.get('/analytics/balance/compare', { params });
    return {
      data: normalizeComparisonResponse(res.data),
      backendConnected: true,
      statusCode: res.status,
    };
  } catch (err) {
    const parsed = extractAxiosError(err, 'Unable to compare version balance statistics.');
    return {
      data: null,
      backendConnected: false,
      statusCode: parsed.statusCode,
      error: parsed.message,
    };
  }
}

export async function fetchGameVersion(): Promise<ServiceResult<GameVersionConfig>> {
  try {
    const res = await adminClient.get('/system/version');
    return {
      data: normalizeGameVersion(res.data),
      backendConnected: true,
      statusCode: res.status,
    };
  } catch (err) {
    const parsed = extractAxiosError(err, 'Unable to load current game version.');
    return {
      data: null,
      backendConnected: false,
      statusCode: parsed.statusCode,
      error: parsed.message,
    };
  }
}

export async function updateGameVersion(
  payload: UpdateGameVersionPayload
): Promise<ServiceResult<GameVersionConfig>> {
  try {
    const res = await adminClient.put('/admin/game-version', payload);
    const normalized =
      res.data && typeof res.data === 'object'
        ? normalizeGameVersion(res.data)
        : {
            ...payload,
            updatedAt: new Date().toISOString(),
          };
    return {
      data: normalized,
      backendConnected: true,
      statusCode: res.status,
    };
  } catch (err) {
    const parsed = extractAxiosError(err, 'Failed to publish game version.');
    return {
      data: null,
      backendConnected: false,
      statusCode: parsed.statusCode,
      error: parsed.message,
    };
  }
}

function normalizeStatSnapshot(raw: unknown): BalanceStatSnapshot {
  const obj = asRecord(raw);
  return {
    maxHP: pickNumber(obj, ['maxHP', 'MaxHP']) ?? 0,
    speed: pickNumber(obj, ['speed', 'Speed']) ?? 0,
    maxSkillPoint: pickNumber(obj, ['maxSkillPoint', 'MaxSkillPoint']) ?? 0,
    damageMultiplier: pickNumber(obj, ['damageMultiplier', 'DamageMultiplier']) ?? 0,
    damageReduction: pickNumber(obj, ['damageReduction', 'DamageReduction']) ?? 0,
  };
}

function normalizeStrategyTier(raw: string): BalanceStrategyTier {
  const upper = raw.trim().toUpperCase();
  if (upper === 'HIGH_RISK_HP') return 'HIGH_RISK_HP';
  if (upper === 'SCALING_DMG') return 'SCALING_DMG';
  return 'TEMPO_SPEED_SP';
}

function normalizeDraftItem(raw: unknown): BalanceDraftItem {
  const obj = asRecord(raw);
  const rawType = pickString(obj, ['entityType', 'EntityType'], 'UNIT').toUpperCase();
  const entityType = rawType === 'WEAPON' ? 'WEAPON' : rawType === 'TRINKET' ? 'TRINKET' : 'UNIT';
  const grade = pickNumber(obj, ['grade', 'Grade']);
  return {
    itemId: pickString(obj, ['itemId', 'ItemId']),
    entityType,
    entityId: pickNumber(obj, ['entityId', 'EntityId']) ?? 0,
    entityName: pickString(obj, ['entityName', 'EntityName']),
    grade: grade !== undefined ? grade : null,
    currentStats: normalizeStatSnapshot(obj.currentStats ?? obj.CurrentStats),
    proposedStats: normalizeStatSnapshot(obj.proposedStats ?? obj.ProposedStats),
    strategyTier: normalizeStrategyTier(pickString(obj, ['strategyTier', 'StrategyTier'], 'TEMPO_SPEED_SP')),
    modifiesHp: pickBoolean(obj, ['modifiesHp', 'ModifiesHp']) ?? false,
    fairnessWarning: pickString(obj, ['fairnessWarning', 'FairnessWarning']) || undefined,
    rationale: pickString(obj, ['rationale', 'Rationale']),
    updatedBy: pickString(obj, ['updatedBy', 'UpdatedBy'], 'Admin'),
    updatedAtUtc: pickString(obj, ['updatedAtUtc', 'UpdatedAtUtc'], new Date().toISOString()),
  };
}

function normalizeBalanceDraft(raw: unknown): BalancePatchDraft | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = asRecord(raw);
  const id = pickString(obj, ['id', 'Id']);
  if (!id) return null;
  const rawItems = (obj.items ?? obj.Items) as unknown[] | undefined;
  return {
    id,
    baseVersion: pickString(obj, ['baseVersion', 'BaseVersion']),
    targetVersion: pickString(obj, ['targetVersion', 'TargetVersion']),
    status: pickString(obj, ['status', 'Status'], 'DRAFT'),
    summary: pickString(obj, ['summary', 'Summary']),
    items: Array.isArray(rawItems) ? rawItems.map(normalizeDraftItem) : [],
    createdBy: pickString(obj, ['createdBy', 'CreatedBy'], 'Admin'),
    createdAtUtc: pickString(obj, ['createdAtUtc', 'CreatedAtUtc'], new Date().toISOString()),
    updatedBy: pickString(obj, ['updatedBy', 'UpdatedBy'], 'Admin'),
    updatedAtUtc: pickString(obj, ['updatedAtUtc', 'UpdatedAtUtc'], new Date().toISOString()),
    appliedAtUtc: pickString(obj, ['appliedAtUtc', 'AppliedAtUtc']) || null,
    appliedBy: pickString(obj, ['appliedBy', 'AppliedBy']) || null,
    maintenanceCycleId: pickString(obj, ['maintenanceCycleId', 'MaintenanceCycleId']) || null,
  };
}

function normalizeMaintenanceAction(raw: unknown): MaintenanceActionRecord {
  const obj = asRecord(raw);
  return {
    timestampUtc: pickString(obj, ['timestampUtc', 'TimestampUtc']),
    category: pickString(obj, ['category', 'Category'], 'Config'),
    action: pickString(obj, ['action', 'Action']),
    target: pickString(obj, ['target', 'Target']),
    summary: pickString(obj, ['summary', 'Summary']),
    actor: pickString(obj, ['actor', 'Actor'], 'Admin'),
  };
}

function normalizeMaintenanceCycle(raw: unknown): MaintenanceCycle | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = asRecord(raw);
  const id = pickString(obj, ['id', 'Id']);
  if (!id) return null;
  const rawActions = (obj.performedActions ?? obj.PerformedActions) as unknown[] | undefined;
  return {
    id,
    status: pickString(obj, ['status', 'Status'], 'SCHEDULED'),
    title: pickString(obj, ['title', 'Title'], 'Scheduled Maintenance'),
    noticeMessage: pickString(obj, ['noticeMessage', 'NoticeMessage']),
    scheduledStartUtc: pickString(obj, ['scheduledStartUtc', 'ScheduledStartUtc']),
    scheduledEndUtc: pickString(obj, ['scheduledEndUtc', 'ScheduledEndUtc']) || null,
    maxDrainMinutes: pickNumber(obj, ['maxDrainMinutes', 'MaxDrainMinutes']) ?? 60,
    drainStartedAtUtc: pickString(obj, ['drainStartedAtUtc', 'DrainStartedAtUtc']) || null,
    drainDeadlineUtc: pickString(obj, ['drainDeadlineUtc', 'DrainDeadlineUtc']) || null,
    playersKickedAtUtc: pickString(obj, ['playersKickedAtUtc', 'PlayersKickedAtUtc']) || null,
    notification24hSentAtUtc: pickString(obj, ['notification24hSentAtUtc', 'Notification24hSentAtUtc']) || null,
    notification15mSentAtUtc: pickString(obj, ['notification15mSentAtUtc', 'Notification15mSentAtUtc']) || null,
    kickedPlayerCount: pickNumber(obj, ['kickedPlayerCount', 'KickedPlayerCount']) ?? 0,
    forceStoppedMatchCount: pickNumber(obj, ['forceStoppedMatchCount', 'ForceStoppedMatchCount']) ?? 0,
    linkedDraftId: pickString(obj, ['linkedDraftId', 'LinkedDraftId']) || null,
    patchPublished: pickBoolean(obj, ['patchPublished', 'PatchPublished']) ?? false,
    updatedGameVersion: pickBoolean(obj, ['updatedGameVersion', 'UpdatedGameVersion']) ?? false,
    previousVersion: pickString(obj, ['previousVersion', 'PreviousVersion']),
    targetVersion: pickString(obj, ['targetVersion', 'TargetVersion']),
    downloadUrl: pickString(obj, ['downloadUrl', 'DownloadUrl']),
    patchNotes: pickString(obj, ['patchNotes', 'PatchNotes']),
    archivedSnapshotId: pickString(obj, ['archivedSnapshotId', 'ArchivedSnapshotId']) || null,
    appliedDraftItemCount: pickNumber(obj, ['appliedDraftItemCount', 'AppliedDraftItemCount']) ?? 0,
    compensationGems: pickNumber(obj, ['compensationGems', 'CompensationGems']) ?? 0,
    compensationSent: pickBoolean(obj, ['compensationSent', 'CompensationSent']) ?? false,
    compensationRecipientCount: pickNumber(obj, ['compensationRecipientCount', 'CompensationRecipientCount']) ?? 0,
    performedActions: Array.isArray(rawActions) ? rawActions.map(normalizeMaintenanceAction) : [],
    scheduledBy: pickString(obj, ['scheduledBy', 'ScheduledBy'], 'Admin'),
    createdAtUtc: pickString(obj, ['createdAtUtc', 'CreatedAtUtc'], new Date().toISOString()),
    publishedBy: pickString(obj, ['publishedBy', 'PublishedBy']) || null,
    publishedAtUtc: pickString(obj, ['publishedAtUtc', 'PublishedAtUtc']) || null,
    launchedBy: pickString(obj, ['launchedBy', 'LaunchedBy']) || null,
    launchedAtUtc: pickString(obj, ['launchedAtUtc', 'LaunchedAtUtc']) || null,
    cancelledBy: pickString(obj, ['cancelledBy', 'CancelledBy']) || null,
    cancelledAtUtc: pickString(obj, ['cancelledAtUtc', 'CancelledAtUtc']) || null,
  };
}

function normalizeMaintenanceStatus(raw: unknown): MaintenanceStatusResponse {
  const obj = asRecord(raw);
  const rawRecent = (obj.recentCycles ?? obj.RecentCycles) as unknown[] | undefined;
  const rem = pickNumber(obj, ['remainingDrainSeconds', 'RemainingDrainSeconds']);
  return {
    activeCycle: normalizeMaintenanceCycle(obj.activeCycle ?? obj.ActiveCycle),
    recentCycles: Array.isArray(rawRecent)
      ? rawRecent.map(normalizeMaintenanceCycle).filter((c): c is MaintenanceCycle => c !== null)
      : [],
    loginBlocked: pickBoolean(obj, ['loginBlocked', 'LoginBlocked']) ?? false,
    matchmakingBlocked: pickBoolean(obj, ['matchmakingBlocked', 'MatchmakingBlocked']) ?? false,
    maintenanceMode: pickBoolean(obj, ['maintenanceMode', 'MaintenanceMode']) ?? false,
    enableRankedQueue: pickBoolean(obj, ['enableRankedQueue', 'EnableRankedQueue']) ?? true,
    enableFriendlyMatches: pickBoolean(obj, ['enableFriendlyMatches', 'EnableFriendlyMatches']) ?? true,
    enableGachaSummons: pickBoolean(obj, ['enableGachaSummons', 'EnableGachaSummons']) ?? true,
    enableTopUpStore: pickBoolean(obj, ['enableTopUpStore', 'EnableTopUpStore']) ?? true,
    onlinePlayersCount: pickNumber(obj, ['onlinePlayersCount', 'OnlinePlayersCount']) ?? 0,
    inLobbyPlayersCount: pickNumber(obj, ['inLobbyPlayersCount', 'InLobbyPlayersCount']) ?? 0,
    inMatchPlayersCount: pickNumber(obj, ['inMatchPlayersCount', 'InMatchPlayersCount']) ?? 0,
    queuedPlayersCount: pickNumber(obj, ['queuedPlayersCount', 'QueuedPlayersCount']) ?? 0,
    activeMatchesCount: pickNumber(obj, ['activeMatchesCount', 'ActiveMatchesCount']) ?? 0,
    remainingDrainSeconds: rem !== undefined ? rem : null,
    activeDraft: normalizeBalanceDraft(obj.activeDraft ?? obj.ActiveDraft),
    currentVersion: pickString(obj, ['currentVersion', 'CurrentVersion']),
    minSupportedVersion: pickString(obj, ['minSupportedVersion', 'MinSupportedVersion']),
  };
}

export async function fetchActiveBalanceDraft(): Promise<ServiceResult<BalancePatchDraft | null>> {
  try {
    const res = await adminClient.get('/analytics/balance/drafts/active');
    return {
      data: normalizeBalanceDraft(res.data),
      backendConnected: true,
      statusCode: res.status,
    };
  } catch (err) {
    const parsed = extractAxiosError(err, 'Unable to load active balance draft.');
    return { data: null, backendConnected: false, statusCode: parsed.statusCode, error: parsed.message };
  }
}

export async function upsertBalanceDraftItem(
  payload: UpsertBalanceDraftItemPayload
): Promise<ServiceResult<BalancePatchDraft>> {
  try {
    const res = await adminClient.post('/analytics/balance/drafts/items', payload);
    const normalized = normalizeBalanceDraft(res.data);
    return {
      data: normalized,
      backendConnected: true,
      statusCode: res.status,
    };
  } catch (err) {
    const parsed = extractAxiosError(err, 'Failed to stage balance adjustment.');
    return { data: null, backendConnected: false, statusCode: parsed.statusCode, error: parsed.message };
  }
}

export async function removeBalanceDraftItem(
  draftId: string,
  itemId: string
): Promise<ServiceResult<BalancePatchDraft>> {
  try {
    const res = await adminClient.delete(
      `/analytics/balance/drafts/${encodeURIComponent(draftId)}/items/${encodeURIComponent(itemId)}`
    );
    return {
      data: normalizeBalanceDraft(res.data),
      backendConnected: true,
      statusCode: res.status,
    };
  } catch (err) {
    const parsed = extractAxiosError(err, 'Failed to remove staged draft item.');
    return { data: null, backendConnected: false, statusCode: parsed.statusCode, error: parsed.message };
  }
}

export async function discardBalanceDraft(draftId: string): Promise<ServiceResult<BalancePatchDraft>> {
  try {
    const res = await adminClient.delete(`/analytics/balance/drafts/${encodeURIComponent(draftId)}`);
    return {
      data: normalizeBalanceDraft(res.data),
      backendConnected: true,
      statusCode: res.status,
    };
  } catch (err) {
    const parsed = extractAxiosError(err, 'Failed to discard balance draft.');
    return { data: null, backendConnected: false, statusCode: parsed.statusCode, error: parsed.message };
  }
}

export async function fetchMaintenanceStatus(): Promise<ServiceResult<MaintenanceStatusResponse>> {
  try {
    const res = await adminClient.get('/admin/maintenance/status');
    return {
      data: normalizeMaintenanceStatus(res.data),
      backendConnected: true,
      statusCode: res.status,
    };
  } catch (err) {
    const parsed = extractAxiosError(err, 'Unable to load maintenance workflow status.');
    return { data: null, backendConnected: false, statusCode: parsed.statusCode, error: parsed.message };
  }
}

export async function scheduleMaintenance(
  payload: ScheduleMaintenancePayload
): Promise<ServiceResult<MaintenanceCycle>> {
  try {
    const res = await adminClient.post('/admin/maintenance/schedule', payload);
    return {
      data: normalizeMaintenanceCycle(res.data),
      backendConnected: true,
      statusCode: res.status,
    };
  } catch (err) {
    const parsed = extractAxiosError(err, 'Failed to schedule maintenance.');
    return { data: null, backendConnected: false, statusCode: parsed.statusCode, error: parsed.message };
  }
}

export async function startMaintenanceDrain(cycleId: string): Promise<ServiceResult<MaintenanceCycle>> {
  try {
    const res = await adminClient.post(`/admin/maintenance/${encodeURIComponent(cycleId)}/start-drain`);
    return {
      data: normalizeMaintenanceCycle(res.data),
      backendConnected: true,
      statusCode: res.status,
    };
  } catch (err) {
    const parsed = extractAxiosError(err, 'Failed to start maintenance drain.');
    return { data: null, backendConnected: false, statusCode: parsed.statusCode, error: parsed.message };
  }
}

export async function forceKickMaintenance(cycleId: string): Promise<ServiceResult<MaintenanceCycle>> {
  try {
    const res = await adminClient.post(`/admin/maintenance/${encodeURIComponent(cycleId)}/force-kick`);
    return {
      data: normalizeMaintenanceCycle(res.data),
      backendConnected: true,
      statusCode: res.status,
    };
  } catch (err) {
    const parsed = extractAxiosError(err, 'Failed to force logout players and enter maintenance.');
    return { data: null, backendConnected: false, statusCode: parsed.statusCode, error: parsed.message };
  }
}

export async function publishMaintenancePatch(
  cycleId: string,
  payload: PublishMaintenancePatchPayload
): Promise<ServiceResult<PublishMaintenancePatchResult>> {
  try {
    const res = await adminClient.post(
      `/admin/maintenance/${encodeURIComponent(cycleId)}/publish-patch`,
      payload
    );
    const root = asRecord(res.data);
    const cycle = normalizeMaintenanceCycle(root.cycle ?? root.Cycle);
    if (!cycle) {
      return { data: null, backendConnected: true, statusCode: res.status, error: 'Invalid publish response.' };
    }
    return {
      data: {
        cycle,
        gameVersion: normalizeGameVersion(root.gameVersion ?? root.GameVersion),
        archivedSnapshot:
          root.archivedSnapshot || root.ArchivedSnapshot
            ? normalizeSnapshotDetail(root.archivedSnapshot ?? root.ArchivedSnapshot)
            : null,
        appliedDraftItems: pickNumber(root, ['appliedDraftItems', 'AppliedDraftItems']) ?? 0,
        compensationRecipients: pickNumber(root, ['compensationRecipients', 'CompensationRecipients']) ?? 0,
      },
      backendConnected: true,
      statusCode: res.status,
    };
  } catch (err) {
    const parsed = extractAxiosError(err, 'Failed to publish patch during maintenance.');
    return { data: null, backendConnected: false, statusCode: parsed.statusCode, error: parsed.message };
  }
}

export async function launchServerAfterMaintenance(cycleId: string): Promise<ServiceResult<MaintenanceCycle>> {
  try {
    const res = await adminClient.post(`/admin/maintenance/${encodeURIComponent(cycleId)}/launch`);
    return {
      data: normalizeMaintenanceCycle(res.data),
      backendConnected: true,
      statusCode: res.status,
    };
  } catch (err) {
    const parsed = extractAxiosError(err, 'Failed to launch server after maintenance.');
    return { data: null, backendConnected: false, statusCode: parsed.statusCode, error: parsed.message };
  }
}

export async function cancelMaintenanceSchedule(cycleId: string): Promise<ServiceResult<MaintenanceCycle>> {
  try {
    const res = await adminClient.post(`/admin/maintenance/${encodeURIComponent(cycleId)}/cancel`);
    return {
      data: normalizeMaintenanceCycle(res.data),
      backendConnected: true,
      statusCode: res.status,
    };
  } catch (err) {
    const parsed = extractAxiosError(err, 'Failed to cancel scheduled maintenance.');
    return { data: null, backendConnected: false, statusCode: parsed.statusCode, error: parsed.message };
  }
}
