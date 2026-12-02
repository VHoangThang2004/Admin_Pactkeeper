import { adminClient } from '../api/adminClient';
import type { ActivateEventRequestDto, AdminEventConfigDto } from '../types';

export interface EventCatalogMeta {
  shortTag: string;
  summary: string;
  highlightStyle: 'chips' | 'bullets';
  rewardTotalBadge?: string;
  rewardHighlights: string[];
  resetImpactNote: string;
  syncScope: string;
}

const EVENT_METADATA: Record<string, EventCatalogMeta> = {
  login_7_days: {
    shortTag: 'DAILY LOGIN',
    summary:
      '7-day cumulative daily login event. Players unlock one reward for each calendar day they log in while the event is open.',
    highlightStyle: 'chips',
    rewardTotalBadge: 'Total: 1,600 Gems',
    rewardHighlights: [
      'Day 1 · 160 Gems',
      'Day 2 · 160 Gems',
      'Day 3 · 320 Gems',
      'Day 4 · 160 Gems',
      'Day 5 · 160 Gems',
      'Day 6 · 160 Gems',
      'Day 7 · 480 Gems',
    ],
    resetImpactNote:
      'Starting a new cycle clears check-in progress so every player can claim all 7 days again.',
    syncScope: 'In-Game',
  },
  x2_first_topup: {
    shortTag: 'TOP-UP BONUS',
    summary:
      'Automatically grants +100% bonus Gems (2× total Gems) on a player’s first completed Gem purchase during the active event.',
    highlightStyle: 'bullets',
    rewardTotalBadge: '2× Gems Bonus',
    rewardHighlights: [
      '2× Gems on the first completed purchase (any Gem pack or bundle with Gems)',
      'Applies once per player account per active cycle',
      'Shared across the in-game store and Web Top-Up Portal',
    ],
    resetImpactNote:
      'Starting a new cycle refreshes eligibility so returning buyers can receive the X2 First Top-Up bonus again.',
    syncScope: 'In-Game + Web Top-Up Portal',
  },
  ascension_rewards: {
    shortTag: 'ACCOUNT MILESTONE',
    summary:
      'One-time level progression milestones. Automatically hides for a player once all milestone rewards have been claimed.',
    highlightStyle: 'chips',
    rewardTotalBadge: 'Total: 6,500 Gems',
    rewardHighlights: [
      'Lv.2 · 500 Gems',
      'Lv.5 · 800 Gems',
      'Lv.10 · 1,000 Gems',
      'Lv.15 · 1,200 Gems',
      'Lv.20 · 1,400 Gems',
      'Lv.30 · 1,600 Gems',
    ],
    resetImpactNote:
      'One-time account event — turning this event off or back on does not reset milestones already claimed.',
    syncScope: 'In-Game',
  },
  visit_website: {
    shortTag: 'COMMUNITY',
    summary:
      'One-time community task rewarding players for visiting the official PactKeeper website.',
    highlightStyle: 'bullets',
    rewardTotalBadge: '1,000 Gems',
    rewardHighlights: [
      'Awards 1,000 Gems once after visiting the official website and claiming',
      'Automatically hides from the event menu after the reward is claimed',
    ],
    resetImpactNote:
      'One-time account event — turning this event off or back on does not reset players who already claimed it.',
    syncScope: 'In-Game',
  },
};

export function getEventCatalogMeta(eventKey: string): EventCatalogMeta {
  return (
    EVENT_METADATA[eventKey] ?? {
      shortTag: 'LIVE EVENT',
      summary: 'Active live-ops event available to players.',
      highlightStyle: 'bullets',
      rewardHighlights: ['Standard event rewards'],
      resetImpactNote: 'Timed events can be re-activated with a new cycle.',
      syncScope: 'In-Game',
    }
  );
}

export function formatEventCountdown(remainingSeconds: number): string {
  const safe = Math.max(0, Math.floor(remainingSeconds));
  if (safe <= 0) return 'Ended';
  const days = Math.floor(safe / 86_400);
  const hours = Math.floor((safe % 86_400) / 3_600);
  const minutes = Math.floor((safe % 3_600) / 60);
  const seconds = safe % 60;
  if (days > 0) return `${days}d ${hours}h ${minutes}m`;
  if (hours > 0) return `${hours}h ${minutes}m ${seconds}s`;
  return `${minutes}m ${seconds}s`;
}

export function extractEventApiError(err: unknown, fallback: string): string {
  const e = err as {
    response?: { data?: { message?: string; title?: string } | string };
    message?: string;
  };
  if (typeof e?.response?.data === 'string' && e.response.data.trim()) {
    return e.response.data.trim();
  }
  if (e?.response?.data && typeof e.response.data === 'object') {
    if (e.response.data.message) return e.response.data.message;
    if (e.response.data.title) return e.response.data.title;
  }
  return e?.message || fallback;
}

export async function fetchAdminEvents(): Promise<AdminEventConfigDto[]> {
  const res = await adminClient.get<AdminEventConfigDto[]>('/events/admin');
  return Array.isArray(res.data) ? res.data : [];
}

export async function activateAdminEvent(
  eventKey: string,
  payload?: ActivateEventRequestDto,
): Promise<AdminEventConfigDto> {
  const res = await adminClient.post<AdminEventConfigDto>(
    `/events/admin/${encodeURIComponent(eventKey)}/activate`,
    payload ?? { resetCycle: true },
  );
  return res.data;
}

export async function deactivateAdminEvent(eventKey: string): Promise<AdminEventConfigDto> {
  const res = await adminClient.post<AdminEventConfigDto>(
    `/events/admin/${encodeURIComponent(eventKey)}/deactivate`,
  );
  return res.data;
}
