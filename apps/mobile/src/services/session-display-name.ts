/** Local label only. Never an identifier, shell argument, Git ref, or workflow input. */
export const MAX_SESSION_NAME = 48;
export function normalizeSessionDisplayName(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  // Reject control/bidi formatting and line breaks before normalizing whitespace.
  if (/[\p{Cc}\p{Cf}]/u.test(value)) return null;
  const label=value.normalize('NFC').trim().replace(/ +/g,' ');
  if (!label) return '';
  if ([...label].length>MAX_SESSION_NAME || !/^[\p{L}\p{M}\p{N} ._()\-]+$/u.test(label) ||
    /(?:gh[pousr]_|github_pat_|sk-|AKIA[0-9A-Z]{12,}|eyJ[A-Za-z0-9_-]{10,})/i.test(label)) return null;
  return label;
}
