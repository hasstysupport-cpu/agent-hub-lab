/**
 * The five display modes, in one place.
 *
 * The master prompt numbers the modes A-F; the database keeps the same set under
 * `sessions.display_mode`, whose check constraint lists the ids below
 * (supabase/migrations/20261209000100_agent_hub_core.sql). This module is the
 * app's only copy of them, and a test reads that migration and fails if the two
 * ever drift apart.
 *
 * `status` is not decoration. A mode is 'ready' only when something real feeds
 * it today:
 *
 *   A terminal        the live PTY stream through the gateway
 *   B native          the session's structured events, recorded by the app
 *   C web             OpenCode only; independently authenticated capability checked on open
 *   D remote desktop  separate fresh authorized host capability, not a default runner mode
 *   E headless        the workflow run, its jobs and its steps
 *
 * A mode that cannot be fed says why instead of opening an empty screen.
 */
import type { TranslationKey } from '../i18n/en';

export type DisplayMode = 'terminal' | 'native' | 'web' | 'remote-desktop' | 'headless';

export type ModeLetter = 'A' | 'B' | 'C' | 'D' | 'E';

/**
 * ready            something feeds this view now
 * waiting_on_runner  the view exists, but no runner supplies its content yet
 * unsupported       nothing in the runner can feed it
 */
export type ModeStatus = 'ready' | 'waiting_on_runner' | 'unsupported';

export interface DisplayModeSpec {
  id: DisplayMode;
  letter: ModeLetter;
  /** i18n key for the mode's name. */
  labelKey: TranslationKey;
  /** i18n key for what the mode actually shows. */
  detailKey: TranslationKey;
  status: ModeStatus;
  /** i18n key explaining a status that is not 'ready'. */
  reasonKey?: TranslationKey;
  /** Where the mode opens. Absent when unsupported. */
  route?: (sessionId: string) => string;
}

export const DISPLAY_MODES: DisplayModeSpec[] = [
  {
    id: 'terminal',
    letter: 'A',
    labelKey: 'mode_terminal',
    detailKey: 'mode_terminal_detail',
    status: 'ready',
    route: (sid) => `/terminal/${sid}`,
  },
  {
    id: 'native',
    letter: 'B',
    labelKey: 'mode_native',
    detailKey: 'mode_native_detail',
    status: 'ready',
    route: (sid) => `/conversation/${sid}`,
  },
  {
    id: 'web',
    letter: 'C',
    labelKey: 'mode_web',
    detailKey: 'mode_web_detail',
    status: 'waiting_on_runner',
    reasonKey: 'mode_web_reason',
    route: (sid) => `/web-ui/${sid}`,
  },
  {
    id: 'remote-desktop',
    letter: 'D',
    labelKey: 'mode_remote_desktop',
    detailKey: 'mode_remote_desktop_detail',
    status: 'unsupported',
    reasonKey: 'mode_remote_desktop_reason',
  },
  {
    id: 'headless',
    letter: 'E',
    labelKey: 'mode_headless',
    detailKey: 'mode_headless_detail',
    status: 'ready',
    route: (sid) => `/monitor/${sid}`,
  },
];

export const DISPLAY_MODE_IDS: DisplayMode[] = DISPLAY_MODES.map((mode) => mode.id);

export function isDisplayMode(value: unknown): value is DisplayMode {
  return typeof value === 'string' && (DISPLAY_MODE_IDS as string[]).includes(value);
}

/** The spec for a mode id. Anything unrecognised reads as the terminal, the default the database also uses. */
export function displayMode(id: string | undefined | null): DisplayModeSpec {
  return DISPLAY_MODES.find((mode) => mode.id === id) ?? DISPLAY_MODES[0];
}

/** Modes a person can open right now, in prompt order. */
export function openableModes(): DisplayModeSpec[] {
  return DISPLAY_MODES.filter((mode) => mode.status !== 'unsupported');
}

/** Agent-specific Web guard. The mode ID and route remain stable. A legacy
 * record without an agent may ask the trusted native host issuer to identify
 * it, but must never fall back to a generic or unauthenticated Web source. */
export type SessionWebAccess = 'opencode' | 'legacy-discovery' | 'unavailable';
export function sessionWebAccess(record: {agentId?:unknown}|null|undefined):SessionWebAccess {
  if(!record)return 'unavailable';
  if(record.agentId==='opencode')return 'opencode';
  return record.agentId===undefined?'legacy-discovery':'unavailable';
}
