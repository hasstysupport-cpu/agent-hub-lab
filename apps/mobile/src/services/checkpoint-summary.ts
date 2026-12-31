/**
 * Turning a terminal tail into a checkpoint summary.
 *
 * Kept free of imports so plain node can test it. The tail arrives with carriage
 * returns, ANSI colour codes and cursor moves; a summary that keeps them is noise
 * in the next session's prompt.
 */

/** How much of the tail a summary keeps. */
export const SUMMARY_TAIL_CHARS = 4000;

export function summarizeTail(tail: string, limit: number = SUMMARY_TAIL_CHARS): string {
  const clean = String(tail ?? '')
    .replace(/\r\n?/g, '\n')
    // CSI sequences: colours, cursor moves, erase
    .replace(/\u001b\[[0-9;?]*[A-Za-z]/g, '')
    // OSC sequences, which end with BEL or ST
    .replace(/\u001b\][^\u0007\u001b]*(\u0007|\u001b\\)/g, '')
    // any other escape
    .replace(/\u001b[@-_]/g, '')
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '')
    .trim();

  if (clean.length <= limit) return clean;
  return `…${clean.slice(clean.length - limit)}`;
}
