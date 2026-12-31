/**
 * Prompt construction (section 11.5).
 *
 * Memory retrieval is scoped, not a dump. This turns records into one block of
 * text a session can be given, in priority order, inside a token budget, with
 * every credential-shaped string removed on the way out.
 */
import { redact } from './redact';
import { SCOPE_ORDER, SCOPE_TITLES, estimateTokens, select } from './retrieval';
import type { BuildOptions, MemoryContext, MemoryPrompt, MemoryRecord, PromptSection } from './types';

export const DEFAULT_BUDGET_TOKENS = 2000;

function render(record: MemoryRecord): string {
  if (record.scope === 'summary') {
    const parts: string[] = [];
    if (record.content) parts.push(record.content.trim());
    if (record.workDone) parts.push(`Done: ${record.workDone.trim()}`);
    if (record.workRemaining) parts.push(`Next: ${record.workRemaining.trim()}`);
    return parts.join(' | ');
  }
  const tags = record.tags && record.tags.length > 0 ? ` [${record.tags.join(', ')}]` : '';
  return `${record.content.trim()}${tags}`;
}

/**
 * Build the memory block for a session prompt.
 *
 * The budget is a hard cap on the whole block, applied in scope order: once a
 * scope would overflow, its remaining records are counted as dropped and lower
 * scopes still get a chance at what is left.
 */
export function buildMemoryPrompt(
  records: MemoryRecord[],
  ctx: MemoryContext,
  options: BuildOptions = {},
): MemoryPrompt {
  const budget = Math.max(0, options.budgetTokens ?? DEFAULT_BUDGET_TOKENS);
  const perScopeLimit = Math.max(1, options.perScopeLimit ?? 20);
  const context: MemoryContext = {
    ...ctx,
    requestText: options.useRequestText === false ? undefined : ctx.requestText,
  };

  const { byScope, excluded } = select(records, context, perScopeLimit);

  const sections: PromptSection[] = [];
  let totalTokens = 0;
  let dropped = 0;
  let redacted = 0;

  for (const scope of SCOPE_ORDER) {
    const bucket = byScope[scope];
    if (bucket.length === 0) continue;

    const title = SCOPE_TITLES[scope];
    const heading = `## ${title}`;
    // The heading is paid for once, only if at least one item fits.
    const headingTokens = estimateTokens(`${heading}\n`);
    const items: string[] = [];
    let sectionTokens = 0;

    for (const record of bucket) {
      const { text, changed } = redact(render(record));
      if (!text) {
        dropped += 1;
        continue;
      }
      const line = `- ${text}`;
      const lineTokens = estimateTokens(`${line}\n`);
      const cost = items.length === 0 ? headingTokens + lineTokens : lineTokens;
      if (totalTokens + sectionTokens + cost > budget) {
        dropped += 1;
        continue;
      }
      if (changed) redacted += 1;
      items.push(line);
      sectionTokens += cost;
    }

    if (items.length === 0) continue;
    totalTokens += sectionTokens;
    sections.push({
      scope,
      title,
      items,
      tokens: sectionTokens,
      dropped: bucket.length - items.length,
    });
  }

  const text = sections
    .map((section) => `## ${section.title}\n${section.items.join('\n')}`)
    .join('\n\n');

  return { text, sections, totalTokens, dropped, excluded, redacted };
}
