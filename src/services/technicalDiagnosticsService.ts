import { adminClient } from '../api/adminClient';
import type {
  TechnicalDiagnosticCategory,
  TechnicalDiagnosticEvent,
  TechnicalDiagnosticSeverity,
  TechnicalDiagnosticsSummary,
} from '../types';

export interface DiagnosticEventQuery {
  category?: TechnicalDiagnosticCategory | 'ALL';
  severity?: TechnicalDiagnosticSeverity | 'ALL';
  search?: string;
  limit?: number;
}

export async function fetchDiagnosticEvents(
  query: DiagnosticEventQuery = {},
): Promise<TechnicalDiagnosticEvent[]> {
  const params = new URLSearchParams();
  if (query.category && query.category !== 'ALL') params.set('category', query.category);
  if (query.severity && query.severity !== 'ALL') params.set('severity', query.severity);
  if (query.search?.trim()) params.set('search', query.search.trim());
  if (query.limit !== undefined) params.set('limit', String(query.limit));

  const qs = params.toString();
  const res = await adminClient.get(`/admin/diagnostics/events${qs ? `?${qs}` : ''}`);
  return Array.isArray(res.data) ? (res.data as TechnicalDiagnosticEvent[]) : [];
}

export async function fetchDiagnosticsSummary(
  hours: number = 24,
): Promise<TechnicalDiagnosticsSummary> {
  const res = await adminClient.get(`/admin/diagnostics/summary?hours=${hours}`);
  return res.data as TechnicalDiagnosticsSummary;
}

export async function forceStopSingleMatch(
  matchId: string,
  reason?: string,
): Promise<{ matchId: string; status: string; serverPort?: number; message: string }> {
  const res = await adminClient.post(`/Match/${encodeURIComponent(matchId)}/force-stop`, {
    reason: reason?.trim() || undefined,
  });
  return res.data;
}
