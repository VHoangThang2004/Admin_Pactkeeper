import type { BadgeVariant } from '@astryxdesign/core/Badge';

export interface PageGuideStep {
  badge: string;
  badgeVariant: BadgeVariant;
  title: string;
  description: string;
}

export interface PageGuideDefinition {
  heading: string;
  tag: string;
  tagVariant: BadgeVariant;
  steps: PageGuideStep[];
}

export const PAGE_GUIDES: Record<string, PageGuideDefinition> = {
  '/': {
    heading: 'How Dashboard Overview Works',
    tag: 'COMMAND OPERATIONS',
    tagVariant: 'yellow',
    steps: [
      {
        badge: 'STEP 1 · SNAPSHOT',
        badgeVariant: 'neutral',
        title: 'Monitor Live Realm Pulse',
        description:
          'View real-time CCU, active match counts, PayOS treasury summary, and a compact Infrastructure & Game Ports health pulse.',
      },
      {
        badge: 'STEP 2 · ROSTER',
        badgeVariant: 'cyan',
        title: 'Track Active Hero Presence',
        description:
          'Filter live Online, In-Battle, and Offline players in real time and jump directly to match logs or player accounts.',
      },
      {
        badge: 'STEP 3 · INFRA OPS',
        badgeVariant: 'info',
        title: 'Escalate to Infrastructure & Ops',
        description:
          'Open Infrastructure & Ops from the sidebar or pulse card to check server health, lock/unlock Game Ports, toggle emergency controls, or review technical incidents.',
      },
      {
        badge: 'STEP 4 · QUICK NAV',
        badgeVariant: 'purple',
        title: 'Jump Anywhere with Ctrl+K',
        description:
          'Press Ctrl+K to open the Command Palette and switch instantly between Operations, LiveOps, and Security modules.',
      },
    ],
  },
  '/infrastructure': {
    heading: 'How Infrastructure & Ops Works',
    tag: 'INFRASTRUCTURE & TROUBLESHOOTING',
    tagVariant: 'info',
    steps: [
      {
        badge: 'STEP 1 · HEALTH & PORTS',
        badgeVariant: 'info',
        title: 'Check Server, Database & Game Ports',
        description:
          'Monitor server CPU/RAM, database latency, and every Game Port. Lock or unlock ports for new matches, spot externally occupied ports, or Force Stop stuck sessions.',
      },
      {
        badge: 'STEP 2 · EMERGENCY GATES',
        badgeVariant: 'error',
        title: 'Emergency Access Controls',
        description:
          'Instantly block new player logins, pause matchmaking queues, or Force Stop all active matches when handling urgent live incidents.',
      },
      {
        badge: 'STEP 3 · SYSTEM CONFIG',
        badgeVariant: 'yellow',
        title: 'Maintenance & Feature Toggles',
        description:
          'Configure the Maintenance Mode banner (automatically updates Login & Queue gates) and live game feature toggles synced to players.',
      },
      {
        badge: 'STEP 4 · DIAGNOSTICS',
        badgeVariant: 'purple',
        title: 'Review Technical Incidents',
        description:
          'Check service response times and filter 24h Login, Matchmaking, PayOS, and Server error logs with one-click CSV export.',
      },
    ],
  },
  '/players': {
    heading: 'How Player Management Works',
    tag: 'DIRECTORY & SANCTIONS',
    tagVariant: 'cyan',
    steps: [
      {
        badge: 'STEP 1 · SEARCH',
        badgeVariant: 'neutral',
        title: 'Find & Filter Players',
        description:
          'Search by Username, Player ID, or status (Online / Offline / Banned) to locate any traveler account in the unified directory.',
      },
      {
        badge: 'STEP 2 · INSPECT',
        badgeVariant: 'cyan',
        title: 'Inspect Full Profile',
        description:
          'Open the Player Inspector to check wallet balances (Gold/Gems), rank rating, owned Units/Weapons/Trinkets, and recent matches.',
      },
      {
        badge: 'STEP 3 · TREASURY',
        badgeVariant: 'yellow',
        title: 'Adjust Gold & Gems',
        description:
          'With Economy & Stats editing permission, credit or deduct currency for compensation or bug recovery with a mandatory audit rationale.',
      },
      {
        badge: 'STEP 4 · SANCTIONS',
        badgeVariant: 'error',
        title: 'Enforce Ban / Unban',
        description:
          'Suspend or restore accounts with a documented violation reason. All sanctions are tracked in Security Audit Log.',
      },
    ],
  },
  '/matches': {
    heading: 'How Match Supervision Works',
    tag: 'LIVEOPS & DIAGNOSTICS',
    tagVariant: 'blue',
    steps: [
      {
        badge: 'STEP 1 · SESSIONS',
        badgeVariant: 'neutral',
        title: 'Browse Live & Past Matches',
        description:
          'Filter PvP, Ranked, and Friendly match sessions by status (LIVE, COMPLETED, CANCELLED), mode, or Match ID.',
      },
      {
        badge: 'STEP 2 · SERVER LOGS',
        badgeVariant: 'purple',
        title: 'Inspect Dedicated Server Logs',
        description:
          'Open server battle logs, filter by WARN or ERROR, and diagnose crashes or match issues in real time.',
      },
      {
        badge: 'STEP 3 · EXPORT',
        badgeVariant: 'cyan',
        title: 'Copy or Download Logs',
        description:
          'Copy Match IDs or download full log files locally before older logs are archived.',
      },
      {
        badge: 'STEP 4 · CROSS-CHECK',
        badgeVariant: 'yellow',
        title: 'Verify Combat Results',
        description:
          'Inspect per-match rosters, duration, and completion status — completed PvP and Ranked matches also feed Balance Analytics.',
      },
    ],
  },
  '/support': {
    heading: 'How Live Support Desk Works',
    tag: 'REAL-TIME SUPPORT',
    tagVariant: 'cyan',
    steps: [
      {
        badge: 'STEP 1 · QUEUE',
        badgeVariant: 'neutral',
        title: 'Pick Incoming Player Tickets',
        description:
          'Incoming support conversations arrive in real time. Select a player thread from the left queue to respond.',
      },
      {
        badge: 'STEP 2 · REPLY',
        badgeVariant: 'cyan',
        title: 'Chat & Share Attachments',
        description:
          'Reply in real time and attach screenshots or evidence images to resolve billing, account, or gameplay inquiries.',
      },
      {
        badge: 'STEP 3 · INVESTIGATE',
        badgeVariant: 'yellow',
        title: 'Verify Account Details',
        description:
          'Cross-check player inventory, match logs, or PayOS receipts in Player Management / PayOS Vault before issuing compensation.',
      },
      {
        badge: 'STEP 4 · RESOLVE',
        badgeVariant: 'success',
        title: 'Close & Document',
        description:
          'Confirm the player issue is resolved and ensure any currency adjustment or unban carries a clear ticket rationale.',
      },
    ],
  },
  '/balance': {
    heading: 'How Balance Analytics & Releases Works',
    tag: 'END-TO-END LIVEOPS LOOP',
    tagVariant: 'purple',
    steps: [
      {
        badge: 'STEP 1 · TELEMETRY',
        badgeVariant: 'neutral',
        title: 'Review Match Stats Manually',
        description:
          'Inspect Winrate, Pickrate & Avg Damage from completed PvP/Ranked matches. Outliers (≥60% or ≤40%) are flagged automatically.',
      },
      {
        badge: 'STEP 2A · LIVE TUNING',
        badgeVariant: 'cyan',
        title: 'Hotfix in Game Content Codex',
        description:
          'For Unit, Weapon, or Trinket stats, click "Edit Stats". Changes take effect in the next match with no game update required.',
      },
      {
        badge: 'STEP 2B · NEW RELEASE',
        badgeVariant: 'yellow',
        title: 'Publish New Game Version',
        description:
          'For skill or gameplay logic changes, release the updated game build and publish the latest version and download link in Tab 2.',
      },
    ],
  },
  '/rewards': {
    heading: 'How Quests & Rewards Work',
    tag: 'LIVEOPS · QUESTS',
    tagVariant: 'purple',
    steps: [
      {
        badge: 'STEP 1 · ACTIVITY',
        badgeVariant: 'neutral',
        title: 'Choose Player Activity',
        description:
          'Link each quest to a live game activity: PvP/Ranked matches, Story chapters, Gacha summons, Top-Ups, or In-Game Shop purchases.',
      },
      {
        badge: 'STEP 2 · GOAL',
        badgeVariant: 'purple',
        title: 'Set Requirements & Goal',
        description:
          'Add optional criteria (e.g. Match Outcome is Victory, Surviving Heroes at least 3) and choose how many times or total units players must reach.',
      },
      {
        badge: 'STEP 3 · TEST',
        badgeVariant: 'cyan',
        title: 'Preview in Rule Tester',
        description:
          'Use the Rule Tester tab with quick scenarios to confirm your quest triggers and calculates progress as expected before promoting it.',
      },
      {
        badge: 'STEP 4 · CLAIM',
        badgeVariant: 'success',
        title: 'Players Claim Rewards',
        description:
          'When players reach the target goal, the quest is marked Ready to Claim. Gems, Heroes, Weapons, or Trinkets are granted upon claim.',
      },
    ],
  },
  '/shops': {
    heading: 'How In-Game Shops Work',
    tag: 'LIVEOPS · GEM STORE',
    tagVariant: 'cyan',
    steps: [
      {
        badge: 'STEP 1 · STOREFRONT',
        badgeVariant: 'neutral',
        title: 'Create Permanent or Event Shops',
        description:
          'Configure shop name, display order, and optional campaign start/end dates or daily UTC open hours (even overnight windows).',
      },
      {
        badge: 'STEP 2 · CATALOG',
        badgeVariant: 'purple',
        title: 'Stock Heroes, Gear & Gems',
        description:
          'Add Units (with Starting Class), Weapons, Trinkets, or Gem packs priced in Gems. Set each item as Unlimited or capped per reset cycle.',
      },
      {
        badge: 'STEP 3 · RESET CYCLE',
        badgeVariant: 'yellow',
        title: 'Control Purchase Limits',
        description:
          'Choose Lifetime, Daily (00:00 UTC), or Weekly (Monday UTC) quota resets. Editing an existing shop preserves players’ purchase counters.',
      },
      {
        badge: 'STEP 4 · PUBLISH',
        badgeVariant: 'success',
        title: 'Open or Pause Safely',
        description:
          'New shops can be saved as Paused drafts or opened immediately. Duplicate hero/gear purchases automatically grant compensation Gems.',
      },
    ],
  },
  '/gacha': {
    heading: 'How Gacha & Banners Works',
    tag: 'LIVEOPS ECONOMY',
    tagVariant: 'purple',
    steps: [
      {
        badge: 'STEP 1 · BANNERS',
        badgeVariant: 'neutral',
        title: 'Configure Summon Banners',
        description:
          'Create or edit gacha banners with featured Units/Weapons/Trinkets, banner currency cost, and active schedule windows.',
      },
      {
        badge: 'STEP 2 · RATES & PITY',
        badgeVariant: 'yellow',
        title: 'Tune Drop Rates & Pity',
        description:
          'Set drop probabilities and guaranteed featured pity thresholds so summon economies remain fair and predictable.',
      },
      {
        badge: 'STEP 3 · TOGGLE LIVE',
        badgeVariant: 'cyan',
        title: 'Activate or Pause Windows',
        description:
          'Enable or hide banners immediately without restarting the game server. Active banners sync directly to clients.',
      },
      {
        badge: 'STEP 4 · AUDIT',
        badgeVariant: 'error',
        title: 'Protected Changes',
        description:
          'Deleting or altering live banners triggers confirmation guards and records full before/after snapshots in Audit Log.',
      },
    ],
  },
  '/content': {
    heading: 'How Game Content Codex Works',
    tag: 'GAME CONTENT CATALOG',
    tagVariant: 'cyan',
    steps: [
      {
        badge: 'STEP 1 · SELECT TAB',
        badgeVariant: 'neutral',
        title: 'Choose Item Category',
        description:
          'Switch between Units, Weapons, Trinkets, Chapters, Classes, and Skills, or jump directly here from Balance Analytics ("Edit Stats").',
      },
      {
        badge: 'STEP 2 · EDIT STATS',
        badgeVariant: 'cyan',
        title: 'Tune Combat Parameters',
        description:
          'Edit Unit grade stats (HP, Speed, SP, Damage) or Weapon and Trinket stat modifiers directly from the portal.',
      },
      {
        badge: 'STEP 3 · LIVE APPLY',
        badgeVariant: 'success',
        title: 'Instant Next-Match Effect',
        description:
          'Stat edits for Units, Weapons, and Trinkets take effect in the next match without requiring players to update the game.',
      },
      {
        badge: 'STEP 4 · SAFE DELETE',
        badgeVariant: 'error',
        title: 'Guarded Deletions',
        description:
          'Destructive removals require explicit confirmation and rationale, and are recorded in Security & RBAC Audit Log.',
      },
    ],
  },
  '/events': {
    heading: 'How Live Events Control Works',
    tag: 'LIVEOPS & CAMPAIGNS',
    tagVariant: 'cyan',
    steps: [
      {
        badge: 'STEP 1 · MONITOR',
        badgeVariant: 'neutral',
        title: 'Inspect All 4 Default Events',
        description:
          'View live status, cycle numbers, and remaining countdowns for Login 7 Days, X2 First Top-Up, Ascension Rewards, and Visit Website.',
      },
      {
        badge: 'STEP 2 · RE-ACTIVATE',
        badgeVariant: 'yellow',
        title: 'Launch New Timed Cycles',
        description:
          'Re-activate Login 7 Days or X2 First Top-Up with a custom duration. Keep Reset Progress enabled so all players can participate again.',
      },
      {
        badge: 'STEP 3 · X2 BONUS',
        badgeVariant: 'success',
        title: 'In-Game & Web Top-Up Sync',
        description:
          'Turning X2 First Top-Up on or off immediately updates top-up bonuses in-game and on the Web Top-Up Portal.',
      },
      {
        badge: 'STEP 4 · AUDIT',
        badgeVariant: 'purple',
        title: 'Governance & Audit Trail',
        description:
          'All event activations, cycle resets, and deactivations are recorded in Security & RBAC Audit Log.',
      },
    ],
  },
  '/payments': {
    heading: 'How PayOS & Top-Up Vault Works',
    tag: 'FINANCE & STOREFRONT',
    tagVariant: 'yellow',
    steps: [
      {
        badge: 'STEP 1 · REVENUE',
        badgeVariant: 'neutral',
        title: 'Monitor VND Revenue KPIs',
        description:
          'Review gross revenue, paid vs pending PayOS orders, and daily top-up trends across the storefront.',
      },
      {
        badge: 'STEP 2 · LEDGER',
        badgeVariant: 'cyan',
        title: 'Filter & Export Receipts',
        description:
          'Search orders by Order Code, Player ID, or status and export CSV ledgers for financial reconciliation.',
      },
      {
        badge: 'STEP 3 · PACKS',
        badgeVariant: 'yellow',
        title: 'Manage Crystal Packs',
        description:
          'With Top-Up Pack management permission, toggle storefront crystal packs and bundles on or off on the Web Top-Up Portal.',
      },
      {
        badge: 'STEP 4 · VERIFY',
        badgeVariant: 'success',
        title: 'Resolve Payment Tickets',
        description:
          'Cross-check order status here before crediting Gems in Player Management when assisting a player on Live Support.',
      },
    ],
  },
  '/security': {
    heading: 'How Security & RBAC Works',
    tag: 'GOVERNANCE & AUDIT',
    tagVariant: 'error',
    steps: [
      {
        badge: 'STEP 1 · ACCOUNTS',
        badgeVariant: 'neutral',
        title: 'Manage Staff Accounts',
        description:
          'Create Counsel Admin accounts, assign roles, lock/unlock compromised staff, reset passwords, or revoke active sessions.',
      },
      {
        badge: 'STEP 2 · ROLE MATRIX',
        badgeVariant: 'purple',
        title: 'Configure Role Permissions',
        description:
          'Assign module permissions per staff role (Admin, Moderator, Technical Support) so each team only sees what they need.',
      },
      {
        badge: 'STEP 3 · AUDIT LOG',
        badgeVariant: 'yellow',
        title: 'Inspect Sensitive Actions',
        description:
          'Review every critical action (bans, currency edits, game version publishes, content changes) with before/after details and CSV export.',
      },
      {
        badge: 'STEP 4 · LOGIN TRAIL',
        badgeVariant: 'cyan',
        title: 'Track Authentication Events',
        description:
          'Monitor successful logins, failed attempts, and denied player access in Login History to spot suspicious activity early.',
      },
    ],
  },
};

export function resolvePageGuide(pathname: string): PageGuideDefinition | null {
  if (PAGE_GUIDES[pathname]) return PAGE_GUIDES[pathname];
  const trimmed = pathname.replace(/\/+$/, '') || '/';
  return PAGE_GUIDES[trimmed] ?? null;
}
