/**
 * Operating-system registry.
 *
 * One allowlisted GitHub-hosted runner label per OS family. A workflow pins its
 * own label from here; nothing downstream may accept a user-supplied `runs-on`
 * value (section 10 of the master prompt).
 */
import type { Arch, OsId } from './types';

export interface RunnerProfile {
  os: OsId;
  displayName: string;
  /** The only label this family's workflow is allowed to use. */
  label: string;
  architecture: Arch;
  shell: string;
  supportsPTY: boolean;
  /** GUI streaming is advertised separately and is off everywhere for now. */
  supportsGUI: boolean;
  /** Rough statement about Actions minutes, shown before launch. */
  costClass: 'included-minutes' | 'multiplied-minutes';
  costNote: string;
  workflowFile: string;
  notes: string[];
}

export const RUNNER_PROFILES: Record<OsId, RunnerProfile> = {
  linux: {
    os: 'linux',
    displayName: 'Linux',
    label: 'ubuntu-24.04',
    architecture: 'x64',
    shell: 'bash',
    supportsPTY: true,
    supportsGUI: false,
    costClass: 'included-minutes',
    costNote: 'Standard Linux runner. Consumes Actions minutes at the normal rate for the repository.',
    workflowFile: 'runner-linux.yml',
    notes: ['Default and the only end-to-end proven path today.', 'tmux + node-pty carry the session.'],
  },
  windows: {
    os: 'windows',
    displayName: 'Windows',
    label: 'windows-2025',
    architecture: 'x64',
    shell: 'powershell',
    supportsPTY: true,
    supportsGUI: false,
    costClass: 'multiplied-minutes',
    costNote: 'Windows runners consume Actions minutes at a higher multiplier than Linux.',
    workflowFile: 'runner-windows.yml',
    notes: ['ConPTY through node-pty; no tmux assumption.', 'No public RDP, ever.'],
  },
  macos: {
    os: 'macos',
    displayName: 'macOS',
    label: 'macos-15',
    architecture: 'arm64',
    shell: 'zsh',
    supportsPTY: true,
    supportsGUI: false,
    costClass: 'multiplied-minutes',
    costNote: 'macOS runners consume Actions minutes at the highest multiplier of the three.',
    workflowFile: 'runner-macos.yml',
    notes: ['Apple Silicon image; Xcode tooling varies by image.', 'GUI streaming is not advertised.'],
  },
};

export const OS_IDS: OsId[] = ['linux', 'windows', 'macos'];

export const ALLOWED_RUNNER_LABELS: string[] = OS_IDS.map((os) => RUNNER_PROFILES[os].label);

export function runnerProfile(os: OsId): RunnerProfile {
  return RUNNER_PROFILES[os];
}

export function isOsId(value: string): value is OsId {
  return (OS_IDS as string[]).includes(value);
}

/** The workflow file an app launch for this OS dispatches. */
export function workflowFileForOs(os: OsId): string {
  return RUNNER_PROFILES[os].workflowFile;
}
