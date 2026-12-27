export type CounselRole = 'Admin' | 'Server' | 'Moderator' | 'Technical Support' | 'Support';

export interface User {
  id: string;
  username: string;
  email: string;
  role: 'Player' | CounselRole;
}

export interface AuthResponse {
  token: string;
  username: string;
  role: CounselRole | string;
  playerId?: string;
}

export interface ServerState {
  loginBlocked: boolean;
  matchmakingBlocked: boolean;
}

export interface SystemConfig {
  id: string;
  configKey: string;
  maintenanceMode: boolean;
  maintenanceTitle: string;
  maintenanceMessage: string;
  maintenanceEstimatedEndUtc?: string | null;
  matchmakingMaxQueueSeconds: number;
  maxConcurrentMatches: number;
  enableRankedQueue: boolean;
  enableFriendlyMatches: boolean;
  enableGachaSummons: boolean;
  enableTopUpStore: boolean;
  gamePortLocks?: Record<string, boolean> | null;
  updatedAt: string;
  updatedBy: string;
}

export type GamePortRuntimeStatus = 'in-use' | 'bound-by-other-process' | 'free';

export interface GamePortInfo {
  port: number;
  locked: boolean;
  status: GamePortRuntimeStatus;
  matchId?: string | null;
  mode?: string | null;
}

export interface SetGamePortLockResponse {
  port: number;
  locked: boolean;
  unlockedGamePorts: number[];
}

export interface ServerHealthHostMetrics {
  cpuCores: number;
  cpuPercent: number | null;
  ramTotalMb: number | null;
  ramUsedMb: number | null;
  uptimeSeconds: number | null;
  loadAverage1m: number | null;
}

export interface ServerHealthBackendMetrics {
  cpuPercent: number;
  ramMb: number;
}

export interface ServerHealthDatabaseMetrics {
  connected: boolean;
  databaseName?: string | null;
  pingMs?: number | null;
  error?: string | null;
}

export interface ServerHealthMatchServer {
  matchId: string;
  port: number;
  mode: string;
  alive: boolean;
  cpuPercent: number | null;
  ramMb: number | null;
}

export interface ServerHealthApiRouteMetric {
  route: string;
  totalRequests: number;
  error4xxCount: number;
  error5xxCount: number;
  errorRatePercent: number;
  avgLatencyMs: number;
  maxLatencyMs: number;
}

export interface ServerHealthApiMetrics {
  uptimeSeconds: number;
  totalRequests: number;
  status2xxCount: number;
  status4xxCount: number;
  status5xxCount: number;
  errorRatePercent: number;
  serverErrorRatePercent: number;
  avgLatencyMs: number;
  p95LatencyMs: number;
  recentWindowCount: number;
  errorsLast5Min: number;
  topRoutes: ServerHealthApiRouteMetric[];
}

export interface ServerHealthResponse {
  sampledAtUtc: string;
  host: ServerHealthHostMetrics;
  backend: ServerHealthBackendMetrics;
  database?: ServerHealthDatabaseMetrics | null;
  api?: ServerHealthApiMetrics | null;
  matchServers: ServerHealthMatchServer[];
}

export type TechnicalDiagnosticCategory =
  | 'LOGIN_ERROR'
  | 'MATCHMAKING_ERROR'
  | 'PAYMENT_ERROR'
  | 'SYSTEM_ERROR';

export type TechnicalDiagnosticSeverity = 'WARN' | 'ERROR' | 'CRITICAL';

export interface TechnicalDiagnosticEvent {
  id: string;
  timestampUtc: string;
  category: TechnicalDiagnosticCategory;
  severity: TechnicalDiagnosticSeverity;
  source: string;
  message: string;
  playerId?: string | null;
  username?: string | null;
  matchId?: string | null;
  orderCode?: number | null;
  requestPath?: string | null;
  statusCode?: number | null;
  ipAddress?: string | null;
  details?: string | null;
}

export interface TechnicalDiagnosticsSummary {
  hoursWindow: number;
  totalEvents: number;
  loginErrorsCount: number;
  matchmakingErrorsCount: number;
  paymentErrorsCount: number;
  systemErrorsCount: number;
  criticalCount: number;
  api: ServerHealthApiMetrics;
}

export type PlayerPresenceState = 'Online' | 'InBattle' | 'Offline';

export interface OwnedUnitRecord {
  ownedUnitId: string;
  unitDefinitionUId: number;
  grade: number;
  unlockedClassIds: number[];
  equippedMovementSkillId: number;
  equippedOwnedWeaponId: string;
  equippedOwnedTrinketId: string;
  equippedClassSkillId: number;
}

export interface OwnedWeaponRecord {
  ownedWeaponId: string;
  weaponDefinitionId: number;
}

export interface OwnedTrinketRecord {
  ownedTrinketId: string;
  trinketDefinitionId: number;
}

export interface GachaPityStateRecord {
  pullsSinceRare: number;
  guaranteedFeatured: boolean;
}

export interface StoryProgressRecord {
  chapterId: number;
  sceneId: number;
  isCompleted: boolean;
  isChapterCompleted: boolean;
  startedAt?: string;
  updatedAt?: string;
  completedAt?: string | null;
}

export interface RewardProgressRecord {
  id: string;
  ruleId: string;
  ruleTitle?: string;
  currentCount: number;
  targetCount?: number;
  isCompleted: boolean;
  completedAt?: string | null;
  isReceived: boolean;
  receivedAt?: string | null;
}

export interface PlayerAdminDetails extends PlayerProfile {
  rating?: number;
  rankTier?: number;
  rankWins?: number;
  rankLosses?: number;
  banDuration?: string | null;
  ownedUnitsCount?: number;
  ownedWeaponsCount?: number;
  ownedTrinketsCount?: number;
  ownedUnits?: OwnedUnitRecord[];
  ownedWeapons?: OwnedWeaponRecord[];
  ownedTrinkets?: OwnedTrinketRecord[];
  gachaPityByBanner?: Record<string, GachaPityStateRecord>;
  storyProgress?: StoryProgressRecord[];
  currentStoryChapterId?: number;
  currentStorySceneId?: number;
  teamLoadoutUIds?: number[];
  rewardProgress?: RewardProgressRecord[];
}

export interface PlayerProfile {
  id?: string;
  playerId: string;
  username: string;
  level: number;
  experience: number;
  gold?: number;
  gems?: number;
  gachaTickets?: number;
  stamina?: number;
  lastLogin?: string;
  isBanned?: boolean;
  banReason?: string | null;
  isOnline?: boolean;
  presenceStatus?: string;
  presence?: PlayerPresenceState;
  presenceDetails?: string;
  presenceInfo?: any;
  lastActiveTime?: string;
  lastSeen?: string;
  activeMatch?: { matchId: string; mode?: string; serverIp?: string; serverPort?: number };
}

export type GachaPullType = 'Single' | 'Five' | 'Ten';
export type GachaRewardType = 'Unit' | 'Weapon' | 'Trinket' | 'Gems';

export interface GachaPullOption {
  pullType: GachaPullType;
  price: number;
}

export interface GachaRewardDto {
  type: GachaRewardType;
  definitionId: number;
  classId: number;
  amount: number;
}

export interface GachaBannerItem {
  reward: GachaRewardDto;
  weight: number;
  isFeatured: boolean;
  rewardTier: 1 | 2 | 3;
}

export interface GachaBanner {
  id: string;
  title: string;
  description: string;
  bannerImageUrl?: string;
  startTime: string | null;
  endTime: string | null;
  isPermanent: boolean;
  costPerPull: number;
  pullOptions: GachaPullOption[];
  pityThreshold: number | null;
  currencyType: 'Gems';
  featuredUnitIds: number[];
  featuredWeaponIds: number[];
  items: GachaBannerItem[];
  isActive: boolean;
  createdAt?: string;
}

export interface GachaBannerStats {
  bannerId: string;
  bannerName: string;
  totalPullTransactions: number;
  totalDraws: number;
  totalGemsSpent: number;
  uniquePlayers: number;
  duplicateDraws: number;
  compensationGemsAwarded: number;
  drawsByTier: Record<string, number>;
}

export type SceneType = 'Cutscene' | 'Dialogue' | 'Battle';

export interface ChapterConfig {
  id?: string;
  chapterId: number;
  title: string;
  mapId: string;
  scenes: SceneConfig[];
}

export interface SceneConfig {
  sceneId: number;
  type: SceneType | string;
  autoResume: boolean;
  autoAdvance: boolean;
  description: string;
  mapId: string;
}

export interface UnitGradeStats {
  grade: number;
  maxHP: number;
  speed: number;
  maxSkillPoint: number;
  damageMultiplier: number;
  damageReduction: number;
}

export interface EquipmentStatModifiers {
  maxHP: number;
  speed: number;
  maxSkillPoint: number;
  damageMultiplier: number;
  damageReduction: number;
}

export interface UnitDefinition {
  id?: string;
  uId: number;
  unitName: string;
  name?: string;
  passiveSkillId: number;
  classIds: number[];
  givenAtRegister: boolean;
  statsByGrade: UnitGradeStats[];
}

export interface WeaponDefinition {
  id?: string;
  weaponId: number;
  name: string;
  classId: number;
  skillId: number;
  statModifiers: EquipmentStatModifiers;
  givenAtRegister: boolean;
}

export interface TrinketDefinition {
  id?: string;
  trinketId: number;
  name: string;
  skillId: number;
  statModifiers: EquipmentStatModifiers;
  givenAtRegister: boolean;
}

export interface ClassDefinition {
  id?: string;
  classId: number;
  name: string;
  className?: string;
  movementSkillId: number;
  classSkillId: number;
}

export interface SkillDefinition {
  id?: string;
  skillId: number;
  name?: string;
}

export interface TopUpPackDto {
  id: string;
  name: string;
  priceVnd: number;
  gemsAmount: number;
  isAvailable: boolean;
  unitDefinitionIds?: number[];
  weaponDefinitionIds?: number[];
  trinketDefinitionIds?: number[];
  unitNames?: string[];
  weaponNames?: string[];
  trinketNames?: string[];
}

export interface ActiveChatPlayerDto {
  playerId: string;
  username?: string;
  playerName?: string;
  latestMessageText?: string;
  latestMessageTime?: string;
  lastMessage?: string;
  lastMessageAt?: string;
}

export interface SupportMessageDto {
  id: string;
  sender: string;
  senderName: string;
  text: string;
  attachmentUrl?: string;
  createdAt: string;
}

export type SupportTicketStatus = 'OPEN' | 'IN_PROGRESS' | 'WAITING_RATING' | 'RESOLVED';

export type SupportTicketCategory =
  | 'BUG'
  | 'REPORT_PLAYER'
  | 'ACCOUNT_APPEAL'
  | 'PAYMENT'
  | 'FEEDBACK';

export interface SupportTicketDto {
  id: string;
  ticketCode: string;
  playerId: string;
  playerName: string;
  category: SupportTicketCategory | string;
  subCategory?: string;
  subject: string;
  description: string;
  targetReference?: string;
  clientVersion?: string;
  attachmentUrl?: string;
  status: SupportTicketStatus | string;
  adminResponse?: string;
  handledBy?: string;
  rating?: number | null;
  ratingComment?: string;
  ratedAt?: string | null;
  createdAt: string;
  updatedAt: string;
  resolvedAt?: string | null;
}

export interface PurchaseOrder {
  id: string;
  orderCode: number;
  playerId: string;
  amount: number;
  packId: string;
  status: 'PAID' | 'PENDING' | 'CANCELLED';
  createdAt: string;
  webhookSignature?: string;
  signature?: string;
}

export type MatchLogLevel = 'INFO' | 'WARN' | 'ERROR' | 'SYSTEM';

export interface MatchLogLine {
  lineNumber: number;
  raw: string;
  level: MatchLogLevel;
  tag?: string;
  timestamp?: string;
  message: string;
}

export interface MatchLogResponse {
  matchId: string;
  logPath?: string;
  source?: string;
  lines: MatchLogLine[];
  rawText: string;
  retrievedAt: string;
  serverStatus?: 'active' | 'completed' | 'crashed' | 'terminated';
}

export interface MatchHistoryItem {
  matchId: string;
  id?: string;
  mode?: string;
  status?: string | number;
  player1Id?: string;
  player2Id?: string;
  player1Name?: string;
  player2Name?: string;
  createdAt?: string;
  completedAt?: string;
  winnerPlayerId?: string;
  serverIp?: string;
  serverPort?: number;
  hasLogFile?: boolean;
}

export interface PlayerRankedMatchHistoryItem {
  matchId: string;
  mode: string;
  opponentId: string;
  opponentName: string;
  isWinner: boolean;
  isDraw: boolean;
  isForfeit: boolean;
  scoreDelta: number;
  hasScoreDelta: boolean;
  completedAt: string;
}

export interface LogFileInfo {
  matchId: string;
  fileName: string;
  fileSizeBytes: number;
  lastModifiedUtc: string;
  createdAtUtc: string;
  mode?: string | null;
  status?: string | null;
  player1Id?: string | null;
  player2Id?: string | null;
  player1Name?: string | null;
  player2Name?: string | null;
  serverIp?: string | null;
  serverPort?: number | null;
}

export type AdminPermissionKey =
  | 'dashboard.view'
  | 'server.killswitch'
  | 'system.config'
  | 'players.view'
  | 'players.ban'
  | 'treasury.adjust'
  | 'matches.view'
  | 'matches.logs'
  | 'balance.view'
  | 'balance.manage'
  | 'rewards.view'
  | 'rewards.manage'
  | 'events.view'
  | 'events.manage'
  | 'shops.manage'
  | 'gacha.manage'
  | 'content.manage'
  | 'payments.view'
  | 'payments.manage'
  | 'support.chat'
  | 'security.accounts'
  | 'security.roles'
  | 'security.audit';

export type AuditLogSeverity = 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW';

export type DataSourceOrigin =
  | 'BACKEND_API'
  | 'LOCAL_SESSION_BUFFER'
  | 'SYSTEM_DEFAULT';

export type AdminAccountStatus = 'ACTIVE' | 'LOCKED' | 'DISABLED';

export interface AdminAccountSummary {
  id: string;
  username: string;
  email?: string;
  role: CounselRole | string;
  status: AdminAccountStatus;
  createdAt?: string;
  lastLoginAt?: string;
  lastLoginIp?: string;
  customPermissions?: AdminPermissionKey[];
  source?: DataSourceOrigin;
}

export interface RoleDefinition {
  id: string;
  name: string;
  description: string;
  permissions: AdminPermissionKey[];
  isSystemDefault?: boolean;
  accountCount?: number;
  updatedAt?: string;
  source?: DataSourceOrigin;
}

export interface AuditLogEntry {
  id: string;
  timestamp: string;
  actorUsername: string;
  actorRole: CounselRole | string;
  action: string;
  category:
    | 'AUTH'
    | 'SERVER'
    | 'PLAYER'
    | 'TREASURY'
    | 'GACHA'
    | 'REWARD'
    | 'SHOP'
    | 'CONTENT'
    | 'PAYMENT'
    | 'SECURITY';
  severity: AuditLogSeverity;
  targetType?: string;
  targetId?: string;
  targetLabel?: string;
  rationale?: string;
  beforeState?: Record<string, unknown>;
  afterState?: Record<string, unknown>;
  status: 'SUCCESS' | 'FAILED';
  errorMessage?: string;
  source: DataSourceOrigin;
}

export type LoginHistoryStatus =
  | 'SUCCESS'
  | 'FAILED'
  | 'DENIED_PLAYER'
  | 'LOGOUT'
  | 'SESSION_EXPIRED';

export interface LoginHistoryEntry {
  id: string;
  timestamp: string;
  username: string;
  attemptedRole?: string;
  resolvedRole?: string;
  status: LoginHistoryStatus;
  ipAddress?: string;
  userAgent?: string;
  reason?: string;
  source: DataSourceOrigin;
}

export interface ChangePasswordRequest {
  currentPassword: string;
  newPassword: string;
}

export interface CreateAdminAccountRequest {
  username: string;
  password: string;
  email?: string;
  role: string;
}

export type BalanceEntityType = 'unit' | 'weapon' | 'trinket' | 'skill';

export type BalanceModeFilter = 'ALL' | 'PVP' | 'RANKED' | 'FRIENDLY';

export type BalanceTimeWindowPreset =
  | 'SINCE_LAST_UPDATE'
  | '7D'
  | '14D'
  | '30D'
  | 'CUSTOM'
  | 'ALL_TIME';

export type BalanceWindowScope =
  | 'SINCE_LAST_UPDATE'
  | 'VERSION_WINDOW'
  | 'CUSTOM_RANGE'
  | 'ALL_TIME';

export type BalanceSnapshotTriggerType =
  | 'AUTO_ON_VERSION_PUBLISH'
  | 'BACKFILL_HISTORY'
  | 'MANUAL'
  | 'HOTFIX_BASELINE';

export type BalanceOutlierTransition =
  | 'RESOLVED'
  | 'PERSISTING'
  | 'NEW_OUTLIER'
  | 'BALANCED';

export interface BalanceTelemetryMetric {
  entityType: BalanceEntityType;
  entityId: string;
  name: string;
  pickCount: number;
  pickRate: number;
  winCount: number;
  winRate: number;
  avgDamage: number;
  avgDamageTaken?: number;
  avgHealing?: number;
  survivalRate?: number;
  avgKills?: number;
  isOutlier?: boolean;
  sampleMatches: number;
}

export interface BalanceTelemetryResponse {
  patchVersion: string;
  availablePatchVersions: string[];
  mode: string;
  totalMatches: number;
  generatedAt: string;
  activeVersion?: string;
  activeVersionUpdatedAt?: string;
  balanceWindowStartUtc?: string;
  balanceBaselineNote?: string;
  appliedFromDate?: string;
  appliedToDate?: string;
  windowScope?: BalanceWindowScope;
  units: BalanceTelemetryMetric[];
  weapons: BalanceTelemetryMetric[];
  trinkets: BalanceTelemetryMetric[];
  skills: BalanceTelemetryMetric[];
}

export interface GameVersionReleaseEntry {
  version: string;
  fileName: string;
  fileSizeLabel: string;
  downloadUrl: string;
  releasedAtUtc: string;
  endedAtUtc?: string;
  patchNotes: string;
}

export interface GameVersionConfig {
  latestVersion: string;
  minSupportedVersion: string;
  downloadUrl: string;
  patchNotes: string;
  updatedAt?: string;
  balanceWindowStartUtc?: string;
  balanceBaselineNote?: string;
  archivedSnapshotId?: string;
  archivedPatchVersion?: string;
  updatedBy?: string;
  releaseHistory?: GameVersionReleaseEntry[];
}

export interface UpdateGameVersionPayload {
  latestVersion: string;
  minSupportedVersion: string;
  downloadUrl: string;
  patchNotes: string;
  snapshotPreviousVersion?: boolean;
}

export interface CreateBalanceSnapshotPayload {
  patchVersion?: string;
  label?: string;
  mode?: string;
  fromDate?: string;
  toDate?: string;
  sinceLastUpdate?: boolean;
  resetBalanceBaseline?: boolean;
  patchNotes?: string;
}

export interface BalanceSnapshotSummary {
  id: string;
  patchVersion: string;
  label: string;
  mode: string;
  windowStartUtc?: string;
  windowEndUtc: string;
  triggerType: BalanceSnapshotTriggerType | string;
  patchNotes?: string;
  totalMatches: number;
  outlierCount: number;
  createdAt: string;
  createdBy: string;
}

export interface BalanceSnapshotDetail extends BalanceSnapshotSummary {
  units: BalanceTelemetryMetric[];
  weapons: BalanceTelemetryMetric[];
  trinkets: BalanceTelemetryMetric[];
  skills: BalanceTelemetryMetric[];
}

export interface BalanceComparisonEndpoint {
  source: 'SNAPSHOT' | 'LIVE_CURRENT' | string;
  snapshotId?: string;
  patchVersion: string;
  label: string;
  windowStartUtc?: string;
  windowEndUtc?: string;
  totalMatches: number;
  outlierCount: number;
}

export interface BalanceComparisonItem {
  id: number;
  name: string;
  category: string;
  basePickCount: number;
  targetPickCount: number;
  basePickRate: number;
  targetPickRate: number;
  pickRateDelta: number;
  baseWinRate: number;
  targetWinRate: number;
  winRateDelta: number;
  baseAvgDamage: number;
  targetAvgDamage: number;
  avgDamageDelta: number;
  baseIsOutlier: boolean;
  targetIsOutlier: boolean;
  outlierStatus: BalanceOutlierTransition;
}

export interface BalanceComparisonSummary {
  outliersResolved: number;
  outliersPersisting: number;
  newOutliers: number;
  matchVolumeDelta: number;
}

export interface BalanceComparisonResponse {
  base: BalanceComparisonEndpoint;
  target: BalanceComparisonEndpoint;
  summary: BalanceComparisonSummary;
  units: BalanceComparisonItem[];
  weapons: BalanceComparisonItem[];
  trinkets: BalanceComparisonItem[];
  skills: BalanceComparisonItem[];
}

export type RewardActionType =
  | 'MatchResult'
  | 'StoryProgress'
  | 'GachaPull'
  | 'Purchase'
  | 'ShopPurchase'
  | string;

export type RewardConditionOp = '==' | '!=' | '>' | '>=' | '<' | '<=';

export interface RewardConditionDto {
  field: string;
  op: RewardConditionOp | string;
  value: string;
}

export interface RewardItemDto {
  type: GachaRewardType;
  definitionId: number;
  classId: number;
  amount: number;
}

export interface RewardRuleDto {
  id: string;
  actionType: RewardActionType;
  conditions: RewardConditionDto[];
  accumulateField: string | null;
  targetCount: number;
  reward: RewardItemDto;
  isActive: boolean;
  title: string;
  description: string;
}

export interface UpsertRewardRulePayload {
  actionType: RewardActionType;
  conditions: RewardConditionDto[];
  accumulateField: string | null;
  targetCount: number;
  reward: RewardItemDto;
  title: string;
  description: string;
}

export interface RewardRuleStatsDto {
  ruleId: string;
  totalPlayers: number;
  inProgressCount: number;
  completedCount: number;
  readyToClaimCount: number;
  claimedCount: number;
}

export interface PlayerActionLogDto {
  id: string;
  playerId: string;
  actionType: RewardActionType;
  referenceId: string;
  facts: Record<string, unknown>;
  timestamp: string;
}

export type ShopResetPeriod = 'Lifetime' | 'Daily' | 'Weekly';

export interface ShopItemDto {
  id: string;
  reward: RewardItemDto;
  rewardTier: 1 | 2 | 3;
  price: number;
  purchaseLimit: number | null;
}

export interface ShopDto {
  id: string;
  name: string;
  description: string;
  displayOrder: number;
  items: ShopItemDto[];
  resetPeriod: ShopResetPeriod;
  isActive: boolean;
  startDate: string | null;
  expiryDate: string | null;
  dailyStartTime: string | null;
  dailyEndTime: string | null;
  createdAt: string;
}

export interface UpsertShopPayload {
  name: string;
  description: string;
  displayOrder: number;
  items: ShopItemDto[];
  resetPeriod: ShopResetPeriod;
  startDate: string | null;
  expiryDate: string | null;
  dailyStartTime: string | null;
  dailyEndTime: string | null;
}

export type GameEventKey =
  | 'login_7_days'
  | 'x2_first_topup'
  | 'ascension_rewards'
  | 'visit_website'
  | string;

export type GameEventType = 'timed' | 'one_time' | string;

export interface AdminEventConfigDto {
  eventKey: GameEventKey;
  title: string;
  eventType: GameEventType;
  isEnabled: boolean;
  isActiveNow: boolean;
  defaultDurationDays: number;
  remainingSeconds: number;
  startAtUtc: string | null;
  endAtUtc: string | null;
  cycleNumber: number;
  updatedAt: string;
}

export interface ActivateEventRequestDto {
  durationDays?: number | null;
  resetCycle?: boolean;
}

export interface BalanceStatSnapshot {
  maxHP: number;
  speed: number;
  maxSkillPoint: number;
  damageMultiplier: number;
  damageReduction: number;
}

export type BalanceStrategyTier = 'TEMPO_SPEED_SP' | 'SCALING_DMG' | 'HIGH_RISK_HP';

export interface BalanceDraftItem {
  itemId: string;
  entityType: 'UNIT' | 'WEAPON' | 'TRINKET';
  entityId: number;
  entityName: string;
  grade?: number | null;
  currentStats: BalanceStatSnapshot;
  proposedStats: BalanceStatSnapshot;
  strategyTier: BalanceStrategyTier;
  modifiesHp: boolean;
  fairnessWarning?: string;
  rationale: string;
  updatedBy: string;
  updatedAtUtc: string;
}

export interface BalancePatchDraft {
  id: string;
  baseVersion: string;
  targetVersion: string;
  status: 'DRAFT' | 'APPLIED' | 'DISCARDED' | string;
  summary: string;
  items: BalanceDraftItem[];
  createdBy: string;
  createdAtUtc: string;
  updatedBy: string;
  updatedAtUtc: string;
  appliedAtUtc?: string | null;
  appliedBy?: string | null;
  maintenanceCycleId?: string | null;
}

export interface UpsertBalanceDraftItemPayload {
  entityType: 'UNIT' | 'WEAPON' | 'TRINKET';
  entityId: number;
  grade?: number | null;
  proposedStats: BalanceStatSnapshot;
  targetVersion?: string;
  summary?: string;
  rationale: string;
}

export type MaintenanceCycleStatus =
  | 'SCHEDULED'
  | 'DRAINING'
  | 'MAINTENANCE_ACTIVE'
  | 'COMPLETED'
  | 'CANCELLED';

export interface MaintenanceActionRecord {
  timestampUtc: string;
  category: string;
  action: string;
  target: string;
  summary: string;
  actor: string;
}

export interface MaintenanceCycle {
  id: string;
  status: MaintenanceCycleStatus | string;
  title: string;
  noticeMessage: string;
  scheduledStartUtc: string;
  scheduledEndUtc?: string | null;
  maxDrainMinutes: number;
  drainStartedAtUtc?: string | null;
  drainDeadlineUtc?: string | null;
  playersKickedAtUtc?: string | null;
  notification24hSentAtUtc?: string | null;
  notification15mSentAtUtc?: string | null;
  kickedPlayerCount: number;
  forceStoppedMatchCount: number;
  linkedDraftId?: string | null;
  patchPublished: boolean;
  updatedGameVersion: boolean;
  previousVersion: string;
  targetVersion: string;
  downloadUrl: string;
  patchNotes: string;
  archivedSnapshotId?: string | null;
  appliedDraftItemCount: number;
  compensationGems: number;
  compensationSent: boolean;
  compensationRecipientCount: number;
  performedActions: MaintenanceActionRecord[];
  scheduledBy: string;
  createdAtUtc: string;
  publishedBy?: string | null;
  publishedAtUtc?: string | null;
  launchedBy?: string | null;
  launchedAtUtc?: string | null;
  cancelledBy?: string | null;
  cancelledAtUtc?: string | null;
}

export interface MaintenanceStatusResponse {
  activeCycle: MaintenanceCycle | null;
  recentCycles: MaintenanceCycle[];
  loginBlocked: boolean;
  matchmakingBlocked: boolean;
  maintenanceMode: boolean;
  enableRankedQueue: boolean;
  enableFriendlyMatches: boolean;
  enableGachaSummons: boolean;
  enableTopUpStore: boolean;
  onlinePlayersCount: number;
  inLobbyPlayersCount: number;
  inMatchPlayersCount: number;
  queuedPlayersCount: number;
  activeMatchesCount: number;
  remainingDrainSeconds: number | null;
  activeDraft: BalancePatchDraft | null;
  currentVersion: string;
  minSupportedVersion: string;
}

export interface ScheduleMaintenancePayload {
  title: string;
  noticeMessage: string;
  scheduledStartUtc: string;
  scheduledEndUtc?: string | null;
  maxDrainMinutes: number;
  broadcastAdvanceNotice: boolean;
  linkedDraftId?: string;
  targetVersion?: string;
}

export interface PublishMaintenancePatchPayload {
  updateGameVersion: boolean;
  resetBalanceBaseline?: boolean;
  targetVersion: string;
  downloadUrl: string;
  patchNotes: string;
  announcementTitle?: string;
  applyActiveDraft: boolean;
  compensationGems: number;
}

export interface PublishMaintenancePatchResult {
  cycle: MaintenanceCycle;
  gameVersion: GameVersionConfig;
  archivedSnapshot: BalanceSnapshotDetail | null;
  appliedDraftItems: number;
  compensationRecipients: number;
}




