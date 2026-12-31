/**
 * The environment catalogue (master prompt §8).
 *
 * Every entry is a real place a session can run, with the exact `runs-on` label
 * GitHub documents, or an explicit statement that no verified provider exists.
 * Nothing here is inferred from a marketing page: the hosted labels, their
 * architectures and their sizes come from GitHub's own hosted-runner table, read
 * on 2026-12-09, and the container tags come from the registry that publishes
 * them.
 *
 * Two rules this file exists to enforce:
 *
 * 1. A category is not relabelled as another. Windows Server images are not
 *    Windows 11, a container on a Linux runner is not a native distribution, and
 *    an emulator is not an operating system.
 * 2. A status is earned. `available` means a session actually ran here in Agent
 *    Hub; everything else says what it is waiting for.
 */
import type { Arch } from './types';

export type EnvironmentFamily = 'linux' | 'windows' | 'macos' | 'bsd' | 'other';

export type RuntimeType =
  | 'hosted-runner'
  | 'container'
  | 'vm'
  | 'emulator'
  | 'simulator'
  | 'wsl'
  | 'self-hosted'
  | 'unsupported';

/**
 * - `available`     a session ran on this exact label in Agent Hub
 * - `experimental`  real and documented, not yet run here
 * - `unavailable`   no verified provider exists
 * - `requires-self-hosted`  possible only on infrastructure the user supplies
 */
export type EnvironmentStatus = 'available' | 'experimental' | 'unavailable' | 'requires-self-hosted';

export interface Resources {
  cpu: number;
  ramGb: number;
  diskGb: number;
}

export interface EnvironmentRecord {
  id: string;
  name: string;
  family: EnvironmentFamily;
  /** Distribution and version, e.g. "Ubuntu 24.04 LTS". */
  distribution: string;
  runtimeType: RuntimeType;
  provider: string;
  /** The exact `runs-on` label, or the image reference for containers. */
  label: string;
  /**
   * What a `-latest` alias currently means. GitHub documents `-latest` as the
   * latest stable image without naming it, so this says exactly that rather than
   * guessing a version.
   */
  aliasOf?: string;
  architecture: Arch;
  /** Sizes from GitHub's hosted-runner table; private repositories differ. */
  resources: { publicRepo: Resources; privateRepo: Resources };
  /** Plan or visibility restrictions worth knowing before a session is started. */
  restrictions: string[];
  shell: string;
  packageManager: string;
  /** How a PTY is obtained on this runtime. */
  ptyBackend: string;
  /** Container images use the host runner's kernel; native images do not. */
  kernel: 'own' | 'host';
  /** Agents proven to install and launch here. Empty until a run proves one. */
  compatibleAgents: string[];
  provisioningWorkflow: string | null;
  status: EnvironmentStatus;
  /** Null unless a session actually ran here; ISO date when it did. */
  verifiedAt: string | null;
  notes: string[];
  sourceUrl: string;
}

const HOSTED = 'https://docs.github.com/en/actions/reference/runners/github-hosted-runners';
const VERIFIED_TODAY = '2026-12-09';

const linuxX64 = (id: string, name: string, distribution: string, notes: string[] = []): EnvironmentRecord => ({
  id,
  name,
  family: 'linux',
  distribution,
  runtimeType: 'hosted-runner',
  provider: 'github',
  label: id,
  architecture: 'x64',
  resources: {
    publicRepo: { cpu: 4, ramGb: 16, diskGb: 14 },
    privateRepo: { cpu: 2, ramGb: 8, diskGb: 14 },
  },
  restrictions: ['Included Actions minutes; Linux bills at the base rate.'],
  shell: 'bash',
  packageManager: 'apt',
  ptyBackend: 'node-pty (Linux PTY), tmux session',
  kernel: 'own',
  compatibleAgents: id === 'ubuntu-24.04' ? ['codex'] : [],
  provisioningWorkflow: 'agent-hub-codex.yml',
  status: id === 'ubuntu-24.04' ? 'available' : 'experimental',
  verifiedAt: id === 'ubuntu-24.04' ? VERIFIED_TODAY : null,
  notes:
    id === 'ubuntu-24.04'
      ? ['The only environment a real Agent Hub session has run on.', ...notes]
      : ['Documented by GitHub; no Agent Hub session has run on this image yet.', ...notes],
  sourceUrl: HOSTED,
});

const linuxArm = (id: string, name: string, distribution: string): EnvironmentRecord => ({
  ...linuxX64(id, name, distribution),
  architecture: 'arm64',
  compatibleAgents: [],
  status: 'experimental',
  verifiedAt: null,
  notes: ['ARM64 image. Native modules such as node-pty must build for arm64; not tested here.'],
});

const windowsImage = (id: string, name: string, distribution: string, notes: string[] = []): EnvironmentRecord => ({
  id,
  name,
  family: 'windows',
  distribution,
  runtimeType: 'hosted-runner',
  provider: 'github',
  label: id,
  architecture: 'x64',
  resources: {
    publicRepo: { cpu: 4, ramGb: 16, diskGb: 14 },
    privateRepo: { cpu: 2, ramGb: 8, diskGb: 14 },
  },
  restrictions: ['Actions minutes at the Windows multiplier.'],
  shell: 'powershell',
  packageManager: 'winget / choco (image dependent)',
  ptyBackend: 'ConPTY through node-pty',
  kernel: 'own',
  compatibleAgents: [],
  provisioningWorkflow: null,
  status: 'experimental',
  verifiedAt: null,
  notes: ['ConPTY has not been exercised by Agent Hub on this image.', ...notes],
  sourceUrl: HOSTED,
});

const macImage = (id: string, name: string, distribution: string, architecture: Arch, cpu: number, ramGb: number): EnvironmentRecord => ({
  id,
  name,
  family: 'macos',
  distribution,
  runtimeType: 'hosted-runner',
  provider: 'github',
  label: id,
  architecture,
  resources: {
    publicRepo: { cpu, ramGb, diskGb: 14 },
    privateRepo: { cpu, ramGb, diskGb: 14 },
  },
  restrictions: ['Actions minutes at the macOS multiplier.', 'Provisioning can be slow at peak demand.'],
  shell: 'zsh',
  packageManager: 'homebrew',
  ptyBackend: 'node-pty (macOS PTY)',
  kernel: 'own',
  compatibleAgents: [],
  provisioningWorkflow: null,
  status: 'experimental',
  verifiedAt: null,
  notes: [architecture === 'arm64' ? 'Apple Silicon image.' : 'Intel image, the only kind with a static UDID.'],
  sourceUrl: HOSTED,
});

const container = (
  id: string,
  name: string,
  distribution: string,
  image: string,
  packageManager: string,
  notes: string[],
): EnvironmentRecord => ({
  id,
  name,
  family: 'linux',
  distribution,
  runtimeType: 'container',
  provider: 'github-hosted runner running a container',
  label: image,
  architecture: 'x64',
  resources: {
    publicRepo: { cpu: 4, ramGb: 16, diskGb: 14 },
    privateRepo: { cpu: 2, ramGb: 8, diskGb: 14 },
  },
  restrictions: ['Shares the host runner kernel.', 'The image tag must be pinned before a session uses it.'],
  shell: 'sh',
  packageManager,
  ptyBackend: 'node-pty inside the container',
  kernel: 'host',
  compatibleAgents: [],
  provisioningWorkflow: null,
  status: 'experimental',
  verifiedAt: null,
  notes: ['Container on a hosted runner, not a native image of this distribution.', ...notes],
  sourceUrl: 'https://hub.docker.com/',
});

const unavailable = (
  id: string,
  name: string,
  family: EnvironmentFamily,
  runtimeType: RuntimeType,
  reason: string,
  status: EnvironmentStatus = 'unavailable',
): EnvironmentRecord => ({
  id,
  name,
  family,
  distribution: name,
  runtimeType,
  provider: 'none',
  label: '',
  architecture: 'x64',
  resources: {
    publicRepo: { cpu: 0, ramGb: 0, diskGb: 0 },
    privateRepo: { cpu: 0, ramGb: 0, diskGb: 0 },
  },
  restrictions: [],
  shell: '',
  packageManager: '',
  ptyBackend: '',
  kernel: runtimeType === 'container' ? 'host' : 'own',
  compatibleAgents: [],
  provisioningWorkflow: null,
  status,
  verifiedAt: null,
  notes: [reason],
  sourceUrl: HOSTED,
});

/** A `-latest` alias: real, allowed, but it does not name a version. */
const alias = (id: string, name: string, base: EnvironmentRecord): EnvironmentRecord => ({
  ...base,
  id,
  name,
  label: id,
  aliasOf: `${base.label} or newer`,
  compatibleAgents: [],
  status: 'experimental',
  verifiedAt: null,
  notes: [
    'A moving alias. GitHub documents -latest as the latest stable image without naming it, so a session should pin the version label instead.',
  ],
});

const linux2204 = linuxX64('ubuntu-22.04', 'Ubuntu 22.04 LTS', 'Ubuntu 22.04 LTS');
const linux2404 = linuxX64('ubuntu-24.04', 'Ubuntu 24.04 LTS', 'Ubuntu 24.04 LTS');
const linux2604 = linuxX64('ubuntu-26.04', 'Ubuntu 26.04 LTS', 'Ubuntu 26.04 LTS');

export const ENVIRONMENTS: EnvironmentRecord[] = [
  // ---- A. native GitHub-hosted images ----
  linux2204,
  linux2404,
  linux2604,
  linuxArm('ubuntu-22.04-arm', 'Ubuntu 22.04 LTS (ARM64)', 'Ubuntu 22.04 LTS'),
  linuxArm('ubuntu-24.04-arm', 'Ubuntu 24.04 LTS (ARM64)', 'Ubuntu 24.04 LTS'),
  linuxArm('ubuntu-26.04-arm', 'Ubuntu 26.04 LTS (ARM64)', 'Ubuntu 26.04 LTS'),
  {
    ...linuxX64('ubuntu-slim', 'Ubuntu (single CPU, container)', 'Ubuntu, single CPU'),
    resources: {
      publicRepo: { cpu: 1, ramGb: 5, diskGb: 14 },
      privateRepo: { cpu: 1, ramGb: 5, diskGb: 14 },
    },
    kernel: 'host',
    restrictions: ['Runs in a container on a shared VM, unprivileged.', 'Job timeout is 15 minutes.'],
    notes: ['Too short-lived and too restricted for an interactive agent session; listed for completeness.'],
  },
  alias('ubuntu-latest', 'Ubuntu (latest)', linux2404),

  windowsImage('windows-2022', 'Windows Server 2022', 'Windows Server 2022'),
  windowsImage('windows-2025', 'Windows Server 2025', 'Windows Server 2025'),
  windowsImage('windows-2025-vs2026', 'Windows Server 2025 with Visual Studio 2026', 'Windows Server 2025'),
  windowsImage('windows-11-arm', 'Windows 11 (ARM64)', 'Windows 11', ['ARM64 image; listed by GitHub as windows-11-arm.']),
  windowsImage('windows-11-vs2026-arm', 'Windows 11 with Visual Studio 2026 (ARM64)', 'Windows 11', ['ARM64 image.']),
  alias('windows-latest', 'Windows Server (latest)', windowsImage('windows-alias-base', 'Windows Server', 'Windows Server')),

  macImage('macos-15', 'macOS 15 (Apple Silicon)', 'macOS 15', 'arm64', 3, 7),
  macImage('macos-26', 'macOS 26 (Apple Silicon)', 'macOS 26', 'arm64', 3, 7),
  macImage('xcode-27', 'macOS with Xcode 27 (Apple Silicon)', 'macOS, Xcode 27', 'arm64', 3, 7),
  macImage('macos-15-intel', 'macOS 15 (Intel)', 'macOS 15', 'x64', 4, 14),
  macImage('macos-26-intel', 'macOS 26 (Intel)', 'macOS 26', 'x64', 4, 14),
  alias('macos-latest', 'macOS (latest, Apple Silicon)', macImage('macos-alias-base', 'macOS', 'macOS', 'arm64', 3, 7)),

  // ---- B. containers on a hosted runner ----
  container('container-ubuntu', 'Ubuntu container', 'Ubuntu 24.04 (noble)', 'ubuntu:noble', 'apt', []),
  container('container-debian', 'Debian container', 'Debian 13 (trixie)', 'debian:trixie', 'apt', []),
  container('container-arch', 'Arch Linux container', 'Arch Linux (rolling)', 'archlinux:base', 'pacman', [
    'Rolling release: the image changes under you, so pin a dated tag.',
  ]),
  container('container-fedora', 'Fedora container', 'Fedora 45', 'fedora:45', 'dnf', []),
  container('container-kali', 'Kali Linux container', 'Kali Linux (rolling)', 'kalilinux/kali-rolling:latest', 'apt', [
    'The rolling image ships almost nothing by default; tool groups are installed on demand.',
  ]),
  container('container-alpine', 'Alpine Linux container', 'Alpine Linux 3.25', 'alpine:3.25', 'apk', [
    'musl libc: prebuilt native modules such as node-pty will not load. Needs a source build.',
  ]),
  container('container-rocky', 'Rocky Linux container', 'Rocky Linux 10', 'rockylinux:10-minimal', 'dnf', [
    'The minimal image has no compiler or headers; they must be installed before node-pty can build.',
  ]),
  container('container-nixos', 'NixOS container', 'NixOS 2.36 image', 'nixos/nix:2.36.0', 'nix', [
    'The published image is the Nix tooling image, not a full NixOS system.',
  ]),
  container('container-opensuse', 'openSUSE Tumbleweed container', 'openSUSE Tumbleweed', 'opensuse/tumbleweed', 'zypper', [
    'Tag not resolved yet: the image repository must be pinned before use.',
  ]),
  unavailable(
    'container-mint',
    'Linux Mint container',
    'linux',
    'container',
    'No official Linux Mint container image is published, so there is nothing verified to pull.',
  ),

  // ---- C. Windows beyond the hosted server images ----
  unavailable(
    'windows-11-x64',
    'Windows 11 (x64)',
    'windows',
    'vm',
    'No GitHub-hosted Windows 11 x64 image exists. A Windows Server image is not Windows 11, and this app will not relabel one as the other.',
  ),

  // ---- D. macOS beyond the hosted images ----
  unavailable(
    'ios-simulator',
    'iOS Simulator',
    'macos',
    'simulator',
    'A simulator on a macOS runner, not a separate operating system. No Agent Hub session has used one.',
    'experimental',
  ),

  // ---- E. BSD family ----
  unavailable('freebsd', 'FreeBSD', 'bsd', 'unsupported', 'No GitHub-hosted FreeBSD image. Needs a provider or self-hosted infrastructure the baseline must not require.'),
  unavailable('openbsd', 'OpenBSD', 'bsd', 'unsupported', 'No GitHub-hosted OpenBSD image.'),
  unavailable('netbsd', 'NetBSD', 'bsd', 'unsupported', 'No GitHub-hosted NetBSD image.'),

  // ---- F. other runtimes ----
  unavailable(
    'android-emulator',
    'Android Emulator',
    'other',
    'emulator',
    'Runs on a Linux runner with KVM where the runner provides it. The repository has an emulator CI job, but no Agent Hub session has driven one.',
    'experimental',
  ),
  unavailable(
    'chromeos-linux',
    'ChromeOS Linux',
    'other',
    'unsupported',
    'Not a standard Actions operating system. Would need a separate VM or container provider.',
  ),
  unavailable(
    'wsl',
    'WSL on a Windows runner',
    'windows',
    'wsl',
    'A layer on a Windows host. Whether the hosted image supports it has not been tested.',
    'experimental',
  ),
];

export function environmentById(id: string): EnvironmentRecord | null {
  return ENVIRONMENTS.find((environment) => environment.id === id) ?? null;
}

/** Environments a session can actually be started on today. */
export function startableEnvironments(): EnvironmentRecord[] {
  return ENVIRONMENTS.filter((environment) => environment.status === 'available' || environment.status === 'experimental');
}

/** Every label a workflow is allowed to pass to `runs-on`, aliases excluded. */
export function catalogRunnerLabels(): string[] {
  return ENVIRONMENTS.filter((environment) => environment.runtimeType === 'hosted-runner' && !environment.aliasOf && environment.label).map(
    (environment) => environment.label,
  );
}
