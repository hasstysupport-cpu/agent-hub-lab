/**
 * Arabic in the terminal stream.
 *
 * xterm.js draws a fixed grid: one glyph per cell, left to right, and it does not
 * join Arabic letters or run right-to-left text. The PTY stream itself is fine —
 * it is UTF-8 like any other — so the fix is a second reading of the same bytes
 * through the platform text engine, which does shape and bidi correctly.
 *
 * These helpers are the pure part of that: strip the escape codes the grid would
 * have interpreted, find the lines that carry Arabic, and hand back plain text.
 */

/** CSI, OSC and the other escape sequences a PTY stream carries. */
const ANSI = [
  // CSI: ESC [ ... final byte
  /\u001b\[[0-9;?]*[ -/]*[@-~]/g,
  // OSC: ESC ] ... BEL or ST
  /\u001b\][^\u0007\u001b]*(?:\u0007|\u001b\\)/g,
  // other two-byte escapes
  /\u001b[@-Z\\-_]/g,
  // leftover control bytes that would render as boxes
  // \u0008 (backspace) is kept: the line assembler applies it rather than printing it.
  /[\u0000-\u0007\u000b\u000c\u000e-\u001f\u007f]/g,
];

export function stripAnsi(input: string): string {
  let out = input;
  for (const pattern of ANSI) out = out.replace(pattern, '');
  return out;
}

/** Arabic, Arabic Supplement/Extended, and the presentation forms. */
const ARABIC = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/;

export function hasArabic(line: string): boolean {
  return ARABIC.test(line);
}

export interface ArabicLine {
  text: string;
  /** True when the line carries Arabic and must be laid out right-to-left. */
  rtl: boolean;
}

/**
 * Turn a raw terminal buffer into lines that are safe to render as text.
 *
 * Carriage returns and backspaces are applied the way a terminal would apply
 * them on a single line, so a progress bar that redraws itself does not leave a
 * pile of fragments behind. Trailing blank lines are dropped and the result is
 * capped to the last `limit` lines.
 */
export function arabicLines(buffer: string, limit = 400): ArabicLine[] {
  const plain = stripAnsi(buffer);
  const rows: string[] = [];
  for (const raw of plain.split('\n')) {
    let line = '';
    for (const ch of raw) {
      if (ch === '\r') line = '';
      else if (ch === '\b') line = line.slice(0, -1);
      else if (ch === '\t') line += '    ';
      else line += ch;
    }
    rows.push(line.replace(/\s+$/, ''));
  }
  while (rows.length && rows[rows.length - 1] === '') rows.pop();
  const kept = rows.slice(-limit);
  return kept.map((text) => ({ text, rtl: hasArabic(text) }));
}

/** Lines that actually carry Arabic, newest last. Used for the readable view. */
export function arabicOnly(buffer: string, limit = 400): ArabicLine[] {
  return arabicLines(buffer, limit * 4)
    .filter((line) => line.rtl)
    .slice(-limit);
}
