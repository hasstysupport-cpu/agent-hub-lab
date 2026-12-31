/**
 * The environment catalogue (catalogue prompt §4).
 *
 * Two sources, no duplicates: the native and container entries Agent Hub already
 * dispatches to come straight from the execution registry, and everything the
 * catalogue must show but cannot dispatch to is added here with the reason.
 *
 * A distribution is never presented as a GitHub-hosted image. Where a family has
 * no hosted image, the card says which runtime kind it would need instead.
 */
import { ENVIRONMENTS } from '../../agent-registry/src/environments';
import type { EnvironmentRecord } from '../../agent-registry/src/environments';
import type { CatalogImage, CatalogStatus, EnvironmentCatalogItem, EnvironmentCategory, RuntimeKind } from './types';

const mark = (logoId: string, sourceUrl: string): CatalogImage => ({
  logoId,
  sourceUrl,
  sourceKind: 'simple-icons-or-official-asset',
  usageNote: 'Trademark of its owner, used only to identify the operating system or runtime.',
});

const missingMark = (note = 'No official mark could be sourced; the card shows the name only and the audit records the gap.'): CatalogImage => ({
  logoId: null,
  sourceUrl: '',
  sourceKind: 'none',
  usageNote: note,
});

/**
 * Microsoft's own guidelines require a trademark licence for any use of a
 * Windows logo, symbol or icon, and say its product icons can never be used
 * without an express licence. The card is therefore name-only by design, not
 * because a file could not be found.
 */
const WINDOWS_MARK_NOTE =
  'No official mark is used on Windows cards: Microsoft requires a trademark licence to use any Windows logo, symbol or icon. The audit records the terms that were checked.';

function categoryFor(record: EnvironmentRecord): EnvironmentCategory {
  if (record.runtimeType === 'container') return 'container';
  if (record.runtimeType === 'emulator' || record.runtimeType === 'simulator') return 'mobile-emulator';
  if (record.family === 'windows') return 'windows';
  if (record.family === 'macos') return 'macos';
  if (record.family === 'bsd') return 'bsd';
  if (record.runtimeType === 'hosted-runner') return 'native-runner';
  return 'other';
}

const LOGO_FOR_DISTRIBUTION: Record<string, string> = {
  'ubuntu-22.04': 'ubuntu',
  'ubuntu-24.04': 'ubuntu',
  'ubuntu-26.04': 'ubuntu',
  'ubuntu-latest': 'ubuntu',
  'ubuntu-slim': 'ubuntu',
  'ubuntu-22.04-arm': 'ubuntu',
  'ubuntu-24.04-arm': 'ubuntu',
  'ubuntu-26.04-arm': 'ubuntu',
  'windows-2022': '',
  'windows-2025': '',
  'windows-2025-vs2026': '',
  'windows-latest': '',
  'windows-11-arm': '',
  'windows-11-vs2026-arm': '',
  'macos-15': 'macos',
  'macos-26': 'macos',
  'macos-latest': 'macos',
  'macos-15-intel': 'macos',
  'macos-26-intel': 'macos',
  'xcode-27': 'macos',
  'container-ubuntu': 'ubuntu',
  'container-debian': 'debian',
  'container-arch': 'arch',
  'container-fedora': 'fedora',
  'container-kali': 'kali',
  'container-alpine': 'alpine',
  'container-rocky': 'rocky',
  'container-nixos': 'nixos',
  'container-opensuse': 'opensuse-tumbleweed',
  'container-mint': 'mint',
  'freebsd': 'freebsd',
  'openbsd': 'openbsd',
  'netbsd': 'netbsd',
  'ios-simulator': 'apple',
  'android-emulator': 'android',
  'chromeos-linux': 'chromeos',
};

function statusFor(record: EnvironmentRecord): CatalogStatus {
  if (record.status === 'available') return 'verified';
  if (record.status === 'experimental') return 'not_tested';
  return 'unavailable';
}

const FROM_REGISTRY: EnvironmentCatalogItem[] = ENVIRONMENTS.map((record) => ({
  id: record.id,
  name: record.name,
  category: categoryFor(record),
  family: record.family,
  version: record.distribution,
  architectures: [record.architecture],
  runtimeKind: (record.runtimeType === 'hosted-runner'
    ? 'github-hosted-runner'
    : record.runtimeType === 'container'
      ? 'container'
      : record.runtimeType === 'emulator'
        ? 'emulator'
        : record.runtimeType === 'simulator'
          ? 'simulator'
          : record.runtimeType === 'wsl'
            ? 'wsl'
            : record.runtimeType === 'vm'
              ? 'vm'
              : record.runtimeType === 'unsupported'
                ? 'catalog-only'
                : 'self-hosted') as RuntimeKind,
  provider: record.provider,
  logo: LOGO_FOR_DISTRIBUTION[record.id]
    ? mark(LOGO_FOR_DISTRIBUTION[record.id], record.sourceUrl)
    : record.family === 'windows'
      ? missingMark(WINDOWS_MARK_NOTE)
      : missingMark(),
  runnerLabels: record.runtimeType === 'hosted-runner' && record.label ? [record.label] : [],
  baseImage: record.runtimeType === 'container' ? record.label : undefined,
  available: record.status === 'available' || record.status === 'experimental',
  status: statusFor(record),
  officialWebsite: record.sourceUrl,
  limitations: [...record.restrictions, ...record.notes],
  sources: [record.sourceUrl],
}));

const DISTRO_DOCS = 'https://hub.docker.com/';

interface DistroSeed {
  id: string;
  name: string;
  version: string;
  image: string;
  packageManager: string;
  architectures: string[];
  notes: string[];
}

const DISTROS: DistroSeed[] = [
  { id: 'alma', name: 'AlmaLinux', version: '9', image: 'almalinux:9', packageManager: 'dnf', architectures: ['x64', 'arm64'], notes: ['Community rebuild of RHEL.'] },
  { id: 'centos-stream', name: 'CentOS Stream', version: '10', image: 'quay.io/centos/centos:stream10', packageManager: 'dnf', architectures: ['x64', 'arm64'], notes: ['Upstream of RHEL, not a stable release clone.'] },
  { id: 'rhel', name: 'Red Hat Enterprise Linux', version: '9', image: 'registry.access.redhat.com/ubi9/ubi', packageManager: 'dnf', architectures: ['x64', 'arm64'], notes: ['Subscription and redistribution terms apply to the full distribution; the UBI image is the redistributable base.'] },
  { id: 'oracle', name: 'Oracle Linux', version: '9', image: 'oraclelinux:9', packageManager: 'dnf', architectures: ['x64', 'arm64'], notes: ['RHEL-compatible; no mark used, Oracle requires permission (see the audit).'] },
  { id: 'amazonlinux', name: 'Amazon Linux', version: '2023', image: 'amazonlinux:2023', packageManager: 'dnf', architectures: ['x64', 'arm64'], notes: ['AWS-tuned distribution; no mark used, AWS requires permission (see the audit).'] },
  { id: 'popos', name: 'Pop!_OS', version: '24.04', image: 'pop-os:latest', packageManager: 'apt', architectures: ['x64'], notes: ['System76 distribution; desktop-oriented, so a container is a shell of it.'] },
  { id: 'elementary', name: 'elementary OS', version: '8', image: 'elementaryos:latest', packageManager: 'apt', architectures: ['x64'], notes: ['Desktop distribution built on Ubuntu.'] },
  { id: 'zorin', name: 'Zorin OS', version: '17', image: 'zorin:latest', packageManager: 'apt', architectures: ['x64'], notes: ['Desktop distribution; not published as an official server image.'] },
  { id: 'opensuse-leap', name: 'openSUSE Leap', version: '16', image: 'opensuse/leap:16', packageManager: 'zypper', architectures: ['x64', 'arm64'], notes: ['Fixed-release openSUSE.'] },
  { id: 'opensuse-tumbleweed', name: 'openSUSE Tumbleweed', version: 'rolling', image: 'opensuse/tumbleweed', packageManager: 'zypper', architectures: ['x64', 'arm64'], notes: ['Rolling release.'] },
  { id: 'nixos', name: 'NixOS', version: 'rolling', image: 'nixos/nix', packageManager: 'nix', architectures: ['x64', 'arm64'], notes: ['The published image is the Nix toolchain, not a booted NixOS system.'] },
  { id: 'gentoo', name: 'Gentoo', version: 'rolling', image: 'gentoo/stage3', packageManager: 'portage', architectures: ['x64', 'arm64'], notes: ['Source-based; long install times are inherent.'] },
  { id: 'manjaro', name: 'Manjaro', version: 'rolling', image: 'manjaro:latest', packageManager: 'pacman', architectures: ['x64'], notes: ['Arch-based; community images.'] },
  { id: 'endeavouros', name: 'EndeavourOS', version: 'rolling', image: 'endeavouros:latest', packageManager: 'pacman', architectures: ['x64'], notes: ['Arch-based; community images.'] },
  { id: 'void', name: 'Void Linux', version: 'rolling', image: 'voidlinux/voidlinux', packageManager: 'xbps', architectures: ['x64', 'arm64'], notes: ['musl and glibc variants exist; musl changes binary compatibility.'] },
  { id: 'slackware', name: 'Slackware', version: '15', image: 'slackware:latest', packageManager: 'slackpkg', architectures: ['x64'], notes: ['Community images only.'] },
  { id: 'steamos', name: 'SteamOS', version: '3', image: '', packageManager: 'pacman', architectures: ['x64'], notes: ['Ships with Steam Deck hardware; no general hosted image, and Valve\'s brand assets are behind a partner portal.'] },
  { id: 'raspberry-pi-os', name: 'Raspberry Pi OS', version: 'bookworm', image: 'raspbian:bookworm', packageManager: 'apt', architectures: ['arm64'], notes: ['ARM-oriented; the community image is 32-bit unless stated.'] },
];

const EXTRA_DISTROS: EnvironmentCatalogItem[] = DISTROS.map((distro) => ({
  id: distro.id,
  name: distro.name,
  category: 'linux-distribution',
  family: 'linux',
  version: distro.version,
  architectures: distro.architectures,
  runtimeKind: distro.image ? 'container' : 'catalog-only',
  provider: distro.image ? 'container registry' : 'none',
  logo: ['oracle', 'amazonlinux', 'steamos'].includes(distro.id) ? missingMark() : mark(distro.id, DISTRO_DOCS),
  runnerLabels: [],
  baseImage: distro.image || undefined,
  available: Boolean(distro.image),
  status: distro.image ? 'not_tested' : 'unavailable',
  officialWebsite: distro.image ? `https://hub.docker.com/_/${distro.id}` : 'https://store.steampowered.com/steamos',
  limitations: [
    'Not a GitHub-hosted runner image: this runs as a container on a hosted runner, sharing its kernel.',
    `Package manager: ${distro.packageManager}.`,
    ...distro.notes,
  ],
  sources: [DISTRO_DOCS],
}));

const BSD_EXTRA: EnvironmentCatalogItem[] = [
  {
    id: 'dragonflybsd',
    name: 'DragonFly BSD',
    category: 'bsd',
    family: 'bsd',
    architectures: ['x64'],
    runtimeKind: 'vm',
    provider: 'none',
    logo: mark('dragonflybsd', 'https://www.dragonflybsd.org/images/small_logo.png'),
    runnerLabels: [],
    available: false,
    status: 'unavailable',
    officialWebsite: 'https://www.dragonflybsd.org/',
    limitations: ['No hosted image. Would need a VM provider the baseline does not require.'],
    sources: ['https://www.dragonflybsd.org/'],
  },
];

const RUNTIMES: EnvironmentCatalogItem[] = [
  {
    id: 'docker',
    name: 'Docker',
    category: 'runtime',
    family: 'runtime',
    architectures: ['x64', 'arm64'],
    runtimeKind: 'container',
    provider: 'Docker Engine on the runner',
    logo: mark('docker', 'https://www.docker.com/company/newsroom/media-resources/'),
    runnerLabels: [],
    available: true,
    status: 'not_tested',
    officialWebsite: 'https://www.docker.com/',
    limitations: ['Containers share the host kernel; they are not independent virtual machines.'],
    sources: ['https://docs.docker.com/'],
  },
  {
    id: 'podman',
    name: 'Podman',
    category: 'runtime',
    family: 'runtime',
    architectures: ['x64', 'arm64'],
    runtimeKind: 'container',
    provider: 'Podman on the runner',
    logo: mark('podman', 'https://podman.io/'),
    runnerLabels: [],
    available: true,
    status: 'not_tested',
    officialWebsite: 'https://podman.io/',
    limitations: ['Daemonless containers, same kernel-sharing rules as Docker.'],
    sources: ['https://podman.io/'],
  },
  {
    id: 'qemu',
    name: 'QEMU / KVM',
    category: 'runtime',
    family: 'runtime',
    architectures: ['x64', 'arm64'],
    runtimeKind: 'vm',
    provider: 'runner virtualization features',
    logo: mark('qemu', 'https://www.qemu.org/'),
    runnerLabels: [],
    available: false,
    status: 'experimental',
    officialWebsite: 'https://www.qemu.org/',
    limitations: ['Nested virtualization on a hosted runner is not guaranteed; treat as experimental until measured.'],
    sources: ['https://www.qemu.org/'],
  },
  {
    id: 'kubernetes',
    name: 'Kubernetes',
    category: 'runtime',
    family: 'runtime',
    architectures: ['x64', 'arm64'],
    runtimeKind: 'self-hosted',
    provider: 'cluster you supply',
    logo: mark('kubernetes', 'https://kubernetes.io/'),
    runnerLabels: [],
    available: false,
    status: 'unavailable',
    officialWebsite: 'https://kubernetes.io/',
    limitations: ['Needs a cluster, which the baseline must not require.'],
    sources: ['https://kubernetes.io/'],
  },
];

export const ENVIRONMENT_CATALOG: EnvironmentCatalogItem[] = [...FROM_REGISTRY, ...EXTRA_DISTROS, ...BSD_EXTRA, ...RUNTIMES];

export const ENVIRONMENT_CATALOG_IDS = ENVIRONMENT_CATALOG.map((item) => item.id);
