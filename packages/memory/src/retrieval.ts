/**
 * Scope selection and ranking (section 11.5).
 *
 * Rules, in order:
 *   1. archived records never reach a session
 *   2. a record only belongs to a session if its scope matches the session's
 *      project and agent
 *   3. pinned first, then importance, then relevance to the current request,
 *      then most recently updated
 *
 * Relevance is keyword overlap, deliberately simple. There is no embedding
 * index yet and pretending otherwise would hide that fact.
 */
import type { MemoryContext, MemoryRecord, MemoryScope } from './types';

export function estimateTokens(text: string): number {
  // Rough and honest: about four characters per token for English, less for
  // Arabic. Used only to bound a prompt, never to bill anything.
  return Math.ceil(text.length / 4);
}

const STOP_WORDS = new Set([
  'the', 'a', 'an', 'and', 'or', 'to', 'of', 'in', 'on', 'for', 'is', 'are', 'be',
  'with', 'this', 'that', 'it', 'as', 'at', 'by', 'from', 'we', 'you', 'i', 'my',
]);

function keywords(text: string): string[] {
  return (text.toLowerCase().match(/[\p{L}\p{N}_-]{3,}/gu) || []).filter((w) => !STOP_WORDS.has(w));
}

/** 0 when nothing overlaps, 1 when every request keyword appears. */
export function relevance(record: MemoryRecord, ctx: MemoryContext): number {
  const request = (ctx.requestText || '').trim();
  if (!request) return 0;
  const wanted = new Set(keywords(request));
  if (wanted.size === 0) return 0;
  const haystack = `${record.content} ${(record.tags || []).join(' ')}`.toLowerCase();
  let hits = 0;
  for (const word of wanted) if (haystack.includes(word)) hits += 1;
  return hits / wanted.size;
}

/** Whether a record belongs to this session at all. */
export function isEligible(record: MemoryRecord, ctx: MemoryContext): boolean {
  if (record.archived) return false;
  const project = ctx.projectId || null;
  const agent = ctx.agentId || null;

  switch (record.scope) {
    case 'project':
      return Boolean(project) && record.projectId === project;
    case 'agent':
      return Boolean(agent) && record.agentId === agent;
    case 'global':
      return true;
    case 'summary':
      return !record.projectId || record.projectId === project;
    case 'knowledge':
      return !record.projectId || record.projectId === project;
    default:
      return false;
  }
}

function time(iso: string): number {
  const t = Date.parse(iso);
  return Number.isFinite(t) ? t : 0;
}

/** Deterministic ordering: pinned, importance, relevance, recency. */
export function rank(records: MemoryRecord[], ctx: MemoryContext): MemoryRecord[] {
  return [...records]
    .map((record) => ({ record, score: relevance(record, ctx) }))
    .sort((a, b) => {
      const pin = Number(Boolean(b.record.pinned)) - Number(Boolean(a.record.pinned));
      if (pin !== 0) return pin;
      const importance = (b.record.importance || 0) - (a.record.importance || 0);
      if (importance !== 0) return importance;
      if (b.score !== a.score) return b.score - a.score;
      return time(b.record.updatedAt) - time(a.record.updatedAt);
    })
    .map((entry) => entry.record);
}

/** The order scopes appear in a prompt, highest priority first. */
export const SCOPE_ORDER: MemoryScope[] = ['project', 'agent', 'global', 'summary', 'knowledge'];

export const SCOPE_TITLES: Record<MemoryScope, string> = {
  project: 'Project memory',
  agent: 'Agent memory',
  global: 'Account memory',
  summary: 'Recent sessions',
  knowledge: 'Knowledge',
};

export interface Selection {
  byScope: Record<MemoryScope, MemoryRecord[]>;
  /** Count of records that were dropped for belonging to another scope or being archived. */
  excluded: number;
}

/**
 * Group eligible records by scope, ranked, de-duplicated and capped per scope.
 *
 * A record whose text appears twice (a summary quoting a memory, say) is kept
 * once, in the higher-priority scope.
 */
export function select(records: MemoryRecord[], ctx: MemoryContext, perScopeLimit = 20): Selection {
  const byScope: Record<MemoryScope, MemoryRecord[]> = {
    project: [], agent: [], global: [], summary: [], knowledge: [],
  };
  const seen = new Set<string>();
  let excluded = 0;

  const eligible = records.filter((record) => {
    if (isEligible(record, ctx)) return true;
    excluded += 1;
    return false;
  });

  // Walk scopes in priority order so a duplicate survives in the strongest scope
  // it belongs to, then rank inside each scope.
  for (const scope of SCOPE_ORDER) {
    const bucket = byScope[scope];
    for (const record of rank(eligible.filter((r) => r.scope === scope), ctx)) {
      const key = record.content.trim().replace(/\s+/g, ' ').toLowerCase();
      if (!key || seen.has(key) || bucket.length >= perScopeLimit) {
        excluded += 1;
        continue;
      }
      seen.add(key);
      bucket.push(record);
    }
  }

  return { byScope, excluded };
}
