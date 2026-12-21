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
    heading: 'Dashboard Guide',
    tag: 'OPERATIONS',
    tagVariant: 'yellow',
    steps: [
      {
        badge: 'STEP 1 · OVERVIEW',
        badgeVariant: 'neutral',
        title: 'Monitor Key Metrics',
        description:
          'Check online players, active matches, PayOS revenue summary, and server health at a glance.',
      },
      {
        badge: 'STEP 2 · PLAYERS',
        badgeVariant: 'cyan',
        title: 'View Active Players',
        description:
          'Filter Online, In-Battle, and Offline players in real time and jump straight to player profiles or match logs.',
      },
      {
        badge: 'STEP 3 · INFRASTRUCTURE',
        badgeVariant: 'info',
        title: 'Open Infrastructure Controls',
        description:
          'Use the Infrastructure panel to check server health, lock or unlock game ports, toggle access gates, or review error logs.',
      },
      {
        badge: 'STEP 4 · SHORTCUTS',
        badgeVariant: 'purple',
        title: 'Navigate with Ctrl+K',
        description:
          'Press Ctrl+K anywhere to search pages, toggle theme or table density, or jump to quick actions.',
      },
    ],
  },
  '/infrastructure': {
    heading: 'Infrastructure Guide',
    tag: 'INFRASTRUCTURE',
    tagVariant: 'info',
    steps: [
      {
        badge: 'STEP 1 · HEALTH',
        badgeVariant: 'info',
        title: 'Monitor Server & Database Health',
        description:
          'Check live server CPU/RAM usage, core service status, and database connection latency.',
      },
      {
        badge: 'STEP 2 · GAME PORTS',
        badgeVariant: 'cyan',
        title: 'Manage Game Ports Pool',
        description:
          'Lock or unlock ports for new matches, enable Auto-Refresh (5s–30s), spot externally occupied ports, or Force Stop stuck matches.',
      },
      {
        badge: 'STEP 3 · ACCESS GATES',
        badgeVariant: 'error',
        title: 'Emergency Access Controls',
        description:
          'Instantly block new player logins, pause matchmaking queues, or Force Stop all active matches during urgent incidents.',
      },
    ],
  },
  '/players': {
    heading: 'Players Guide',
    tag: 'ACCOUNTS',
    tagVariant: 'cyan',
    steps: [
      {
        badge: 'STEP 1 · SEARCH',
        badgeVariant: 'neutral',
        title: 'Find Player Accounts',
        description:
          'Search by username, Player ID, or account status (Online, Offline, Banned) to locate any player.',
      },
      {
        badge: 'STEP 2 · PROFILE',
        badgeVariant: 'cyan',
        title: 'Inspect Full Account Details',
        description:
          'Open a player profile to view Gold/Gems balances, rank stats, owned Heroes/Weapons/Trinkets, story progress, and match history.',
      },
      {
        badge: 'STEP 3 · BALANCES',
        badgeVariant: 'yellow',
        title: 'Adjust Gold & Gems',
        description:
          'Credit or deduct currency for player compensation or support fixes with a required audit reason.',
      },
      {
        badge: 'STEP 4 · MODERATION',
        badgeVariant: 'error',
        title: 'Ban or Unban Accounts',
        description:
          'Temporarily or permanently ban accounts with a documented reason, or lift an existing ban. All actions are audit logged.',
      },
    ],
  },
  '/matches': {
    heading: 'Matches Guide',
    tag: 'OPERATIONS',
    tagVariant: 'blue',
    steps: [
      {
        badge: 'STEP 1 · DIRECTORY',
        badgeVariant: 'neutral',
        title: 'Browse Live & Past Matches',
        description:
          'Filter PvP, Ranked, Friendly, and Story matches by game mode, player name, date, or Match ID.',
      },
      {
        badge: 'STEP 2 · SERVER LOGS',
        badgeVariant: 'purple',
        title: 'Inspect Match Logs',
        description:
          'Read live or archived match server logs, filter by WARN or ERROR, and investigate disconnects or bugs.',
      },
      {
        badge: 'STEP 3 · EXPORT',
        badgeVariant: 'cyan',
        title: 'Copy or Download Logs',
        description:
          'Copy Match IDs or download log files locally before older logs are archived.',
      },
      {
        badge: 'STEP 4 · ACTIONS',
        badgeVariant: 'yellow',
        title: 'Stop Stuck Matches',
        description:
          'Use Force Stop on an active match if a session hangs so the game port and both players are freed immediately.',
      },
    ],
  },
  '/support': {
    heading: 'Support Guide',
    tag: 'SUPPORT',
    tagVariant: 'cyan',
    steps: [
      {
        badge: 'STEP 1 · TICKETS',
        badgeVariant: 'neutral',
        title: 'Select a Player Ticket',
        description:
          'Incoming player support messages appear in real time. Select a player from the list on the left to open the chat.',
      },
      {
        badge: 'STEP 2 · REPLY',
        badgeVariant: 'cyan',
        title: 'Chat & Send Images',
        description:
          'Reply directly or use quick reply templates, and attach screenshots to help resolve account, billing, or match issues.',
      },
      {
        badge: 'STEP 3 · VERIFY',
        badgeVariant: 'yellow',
        title: 'Cross-Check Records',
        description:
          'Check player inventory in Players, logs in Matches, or receipts in Payments before issuing compensation.',
      },
      {
        badge: 'STEP 4 · RESOLVE',
        badgeVariant: 'success',
        title: 'Close & Document',
        description:
          'Confirm the issue is resolved and include the ticket context whenever adjusting balances or lifting a ban.',
      },
    ],
  },
  '/balance': {
    heading: 'Balance & Versions Guide',
    tag: 'GAME MANAGEMENT',
    tagVariant: 'purple',
    steps: [
      {
        badge: 'STEP 1 · POST-UPDATE WINDOW',
        badgeVariant: 'neutral',
        title: 'Analyze Post-Update Telemetry',
        description:
          'Telemetry defaults to the active version since the latest game update. Detect outliers (≥60% or ≤40% winrate) and compare against saved snapshots.',
      },
      {
        badge: 'STEP 2 · STRATEGIC DRAFT',
        badgeVariant: 'cyan',
        title: 'Stage Balance in Draft (Speed/SP First)',
        description:
          'Click Stage Balance to queue stat changes in Draft without mutating live production. Prioritise Speed / SP before altering HP.',
      },
      {
        badge: 'STEP 3 · SCHEDULE & DRAIN',
        badgeVariant: 'yellow',
        title: 'Schedule Maintenance & Force Logout',
        description:
          'Schedule maintenance to lock logins & matchmaking queue, wait up to 60 minutes until 0 active matches, and force logout all player sessions.',
      },
      {
        badge: 'STEP 4 · PUBLISH & LAUNCH',
        badgeVariant: 'success',
        title: 'Publish Mandatory Patch & Launch Server',
        description:
          'Atomically archive the old snapshot, apply the draft, enforce mandatory update (Min = Latest), broadcast patch notes + optional gift, then Launch Server.',
      },
    ],
  },
  '/rewards': {
    heading: 'Quests & Rewards Guide',
    tag: 'GAME MANAGEMENT',
    tagVariant: 'purple',
    steps: [
      {
        badge: 'STEP 1 · ACTIVITY',
        badgeVariant: 'neutral',
        title: 'Choose Player Activity',
        description:
          'Link each quest to a game action: PvP/Ranked matches, Story chapters, Gacha pulls, Top-Ups, or Shop purchases.',
      },
      {
        badge: 'STEP 2 · GOAL',
        badgeVariant: 'purple',
        title: 'Set Conditions & Target',
        description:
          'Add optional conditions (such as Victory or surviving Heroes) and set the count players must reach to complete the quest.',
      },
      {
        badge: 'STEP 3 · STATUS',
        badgeVariant: 'cyan',
        title: 'Activate or Pause Live',
        description:
          'Toggle any quest Active or Paused at any time; changes apply immediately on the live game server.',
      },
      {
        badge: 'STEP 4 · REWARD',
        badgeVariant: 'success',
        title: 'Players Claim Rewards',
        description:
          'Once a player reaches the target, the quest becomes claimable and grants Gems, Heroes, Weapons, or Trinkets.',
      },
    ],
  },
  '/events': {
    heading: 'Events Guide',
    tag: 'GAME MANAGEMENT',
    tagVariant: 'cyan',
    steps: [
      {
        badge: 'STEP 1 · STATUS',
        badgeVariant: 'neutral',
        title: 'Monitor Active Events',
        description:
          'View status, cycle numbers, and remaining time for Login 7 Days, X2 First Top-Up, Ascension Rewards, and Visit Website.',
      },
      {
        badge: 'STEP 2 · CYCLES',
        badgeVariant: 'yellow',
        title: 'Start New Event Cycles',
        description:
          'Re-activate Login 7 Days or X2 First Top-Up with a custom duration. Enable Reset Progress so all players can join the new cycle.',
      },
      {
        badge: 'STEP 3 · X2 BONUS',
        badgeVariant: 'success',
        title: 'Top-Up Bonus Sync',
        description:
          'Toggling X2 First Top-Up updates bonus Gems immediately in-game and on the Web Top-Up Store.',
      },
      {
        badge: 'STEP 4 · AUDIT',
        badgeVariant: 'purple',
        title: 'Audit Logging',
        description:
          'Every event activation, cycle reset, and deactivation is recorded in Security & Access audit logs.',
      },
    ],
  },
  '/shops': {
    heading: 'Shops Guide',
    tag: 'GAME MANAGEMENT',
    tagVariant: 'cyan',
    steps: [
      {
        badge: 'STEP 1 · SCHEDULE',
        badgeVariant: 'neutral',
        title: 'Create Permanent or Event Shops',
        description:
          'Set the shop name, display order, campaign start/end dates, and optional daily open hours.',
      },
      {
        badge: 'STEP 2 · ITEMS',
        badgeVariant: 'purple',
        title: 'Add Heroes, Gear & Gems',
        description:
          'Stock Units, Weapons, Trinkets, or Gem packs priced in Gems, with unlimited or capped purchase quantities.',
      },
      {
        badge: 'STEP 3 · LIMITS',
        badgeVariant: 'yellow',
        title: 'Configure Reset Cycles',
        description:
          'Choose Lifetime, Daily (00:00 UTC), or Weekly (Monday UTC) purchase resets. Editing a shop preserves player purchase history.',
      },
      {
        badge: 'STEP 4 · PUBLISH',
        badgeVariant: 'success',
        title: 'Open or Pause Shops',
        description:
          'Save new shops as Paused drafts or open them immediately. Duplicate Hero or gear purchases grant compensation Gems.',
      },
    ],
  },
  '/gacha': {
    heading: 'Gacha Banners Guide',
    tag: 'GAME MANAGEMENT',
    tagVariant: 'purple',
    steps: [
      {
        badge: 'STEP 1 · BANNER',
        badgeVariant: 'neutral',
        title: 'Create & Schedule Banners',
        description:
          'Configure gacha banner title, schedule window, pull options, and featured Heroes or equipment.',
      },
      {
        badge: 'STEP 2 · RATES & PITY',
        badgeVariant: 'yellow',
        title: 'Set Drop Weights & Pity',
        description:
          'Configure item weights and hard pity thresholds to control summon probabilities.',
      },
      {
        badge: 'STEP 3 · PUBLISH',
        badgeVariant: 'cyan',
        title: 'Activate or Pause Live',
        description:
          'Enable or hide banners immediately without restarting the server.',
      },
      {
        badge: 'STEP 4 · AUDIT',
        badgeVariant: 'error',
        title: 'Protected Changes',
        description:
          'Deleting or modifying live banners requires confirmation and logs before/after changes.',
      },
    ],
  },
  '/content': {
    heading: 'Game Content Guide',
    tag: 'GAME MANAGEMENT',
    tagVariant: 'cyan',
    steps: [
      {
        badge: 'STEP 1 · CATALOG',
        badgeVariant: 'neutral',
        title: 'Select Item Category',
        description:
          'Switch between Heroes, Chapters, Weapons, Trinkets, Classes, and Skills, or jump here from Balance & Versions.',
      },
      {
        badge: 'STEP 2 · STATS',
        badgeVariant: 'cyan',
        title: 'Edit Combat Stats',
        description:
          'Update Hero grade stats (HP, Speed, SP, Damage) or Weapon and Trinket stat modifiers directly.',
      },
      {
        badge: 'STEP 3 · BALANCE POLICY',
        badgeVariant: 'yellow',
        title: 'Use Patch Drafts for Live Balance',
        description:
          'For combat balance adjustments on live Heroes, Weapons, or Trinkets, stage changes via Balance & Versions → Stage Balance and publish during scheduled maintenance.',
      },
      {
        badge: 'STEP 4 · DELETE',
        badgeVariant: 'error',
        title: 'Guarded Deletions',
        description:
          'Deleting items requires confirmation and a reason, and is recorded in the Audit Log.',
      },
    ],
  },
  '/payments': {
    heading: 'Payments Guide',
    tag: 'OPERATIONS',
    tagVariant: 'yellow',
    steps: [
      {
        badge: 'STEP 1 · ANALYTICS',
        badgeVariant: 'neutral',
        title: 'Track VND Revenue',
        description:
          'Review gross revenue, paid vs pending PayOS orders, and daily sales trends by date range.',
      },
      {
        badge: 'STEP 2 · ORDERS',
        badgeVariant: 'cyan',
        title: 'Search & Export Orders',
        description:
          'Filter orders by order number, Player ID, or status, verify receipts, and export CSV reports.',
      },
      {
        badge: 'STEP 3 · RECONCILE',
        badgeVariant: 'yellow',
        title: 'Sync or Cancel Pending Orders',
        description:
          'Open any pending receipt to reconcile status with PayOS or cancel expired checkout sessions.',
      },
      {
        badge: 'STEP 4 · SUPPORT',
        badgeVariant: 'success',
        title: 'Verify Payment Tickets',
        description:
          'Confirm settled PayOS receipts before adjusting player Gem balances in Players.',
      },
    ],
  },
  '/top-up': {
    heading: 'Top-Up Packs Guide',
    tag: 'GAME MANAGEMENT',
    tagVariant: 'yellow',
    steps: [
      {
        badge: 'STEP 1 · CATALOG',
        badgeVariant: 'neutral',
        title: 'Browse Crystals & Bundles',
        description:
          'Filter all storefront packs by Gem denominations or item bundles and review active vs hidden status.',
      },
      {
        badge: 'STEP 2 · CREATE',
        badgeVariant: 'cyan',
        title: 'Create Packs & Rewards',
        description:
          'Set VND price, Astral Gems amount, and optional Hero, Weapon, or Trinket attachments when adding a new pack.',
      },
      {
        badge: 'STEP 3 · AVAILABILITY',
        badgeVariant: 'yellow',
        title: 'Toggle Storefront Visibility',
        description:
          'Enable or hide packs on the Web Top-Up Store immediately without affecting historical payment records.',
      },
    ],
  },
  '/security': {
    heading: 'Security & Access Guide',
    tag: 'SECURITY',
    tagVariant: 'error',
    steps: [
      {
        badge: 'STEP 1 · ACCOUNTS',
        badgeVariant: 'neutral',
        title: 'Manage Staff Accounts',
        description:
          'Create admin, moderator, and support accounts, assign roles, lock or unlock accounts, and reset passwords.',
      },
      {
        badge: 'STEP 2 · PERMISSIONS',
        badgeVariant: 'purple',
        title: 'Configure Role Permissions',
        description:
          'Control which pages and actions each staff role can access. Security & Access remains Admin-only.',
      },
      {
        badge: 'STEP 3 · AUDIT LOG',
        badgeVariant: 'yellow',
        title: 'Review Action History',
        description:
          'Inspect critical changes (bans, balance edits, version publishes, content updates) with before/after details and CSV export.',
      },
      {
        badge: 'STEP 4 · LOGIN LOGS',
        badgeVariant: 'cyan',
        title: 'Monitor Sign-In Activity',
        description:
          'Review successful logins, failed attempts, and blocked access attempts in Login History.',
      },
    ],
  },
};

export function resolvePageGuide(pathname: string): PageGuideDefinition | null {
  if (PAGE_GUIDES[pathname]) return PAGE_GUIDES[pathname];
  const trimmed = pathname.replace(/\/+$/, '') || '/';
  return PAGE_GUIDES[trimmed] ?? null;
}
