/**
 * Types for scoped memory (master build prompt v2.0, section 11.5).
 *
 * The four memory scopes and knowledge items come out of the database as rows;
 * this package decides what a session actually sees, in what order, and within
 * what budget. It holds no credentials and does no I/O.
 */

export type MemoryScope = 'project' | 'agent' | 'global' | 'summary' | 'knowledge';

/** One row from any memory table, normalized. */
export interface MemoryRecord {
  id: string;
  scope: MemoryScope;
  content: string;
  tags?: string[];
  /** 1 (trivia) to 5 (always include). */
  importance?: number;
  pinned?: boolean;
  archived?: boolean;
  /** ISO timestamp of the last write. */
  updatedAt: string;
  source?: string;
  projectId?: string | null;
  agentId?: string | null;
  /** For summaries: what was done and what is left. */
  workDone?: string | null;
  workRemaining?: string | null;
}

/** What the current session is about, used to select and rank. */
export interface MemoryContext {
  projectId?: string | null;
  agentId?: string | null;
  /** Words from the user's current request, used as a relevance signal. */
  requestText?: string;
  /** ISO timestamp, injected so ranking is testable. */
  now?: string;
}

export interface PromptSection {
  scope: MemoryScope;
  title: string;
  items: string[];
  tokens: number;
  /** Records that were relevant but did not fit. */
  dropped: number;
}

export interface MemoryPrompt {
  text: string;
  sections: PromptSection[];
  totalTokens: number;
  /** Records excluded by the budget, across all scopes. */
  dropped: number;
  /** Records excluded because they are archived or belong to another scope. */
  excluded: number;
  /** Records whose text had a credential pattern removed. */
  redacted: number;
}

export interface BuildOptions {
  /** Hard cap on the prompt's estimated tokens. */
  budgetTokens?: number;
  /** Cap per scope before the budget is applied. */
  perScopeLimit?: number;
  /** Include the request text as a relevance boost. Default true. */
  useRequestText?: boolean;
}
