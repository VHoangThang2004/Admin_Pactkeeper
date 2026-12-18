import axios from 'axios';
import { adminClient } from '../api/adminClient';
import type {
  BalanceComparisonEndpoint,
  BalanceComparisonItem,
  BalanceComparisonResponse,
  BalanceEntityType,
  BalanceOutlierTransition,
  BalanceSnapshotDetail,
  BalanceSnapshotSummary,
  BalanceTelemetryMetric,
  BalanceTelemetryResponse,
  BalanceWindowScope,
  CreateBalanceSnapshotPayload,
  GameVersionConfig,
  GameVersionReleaseEntry,
  UpdateGameVersionPayload,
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
