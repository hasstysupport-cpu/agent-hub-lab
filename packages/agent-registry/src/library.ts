/**
 * The agent library record (master prompt §6.2, §6.3, §6.4).
 *
 * `agents.ts` answers "what is this agent and how is it installed on each OS".
 * This file answers the questions the app has to be honest about before it
 * offers a launch: what the agent actually needs at runtime, which interaction
 * modes it really has, how a session is resumed, stopped and checked, what has
 * to be scrubbed out of its output, what it costs, and what has actually been
 * tested and when.
 *
 * Rules applied here:
 *   - A lifecycle status is only as high as the test log behind it. `candidate`
 *     means catalogued and nothing more. `documented` means the vendor's own
 *     setup and requirement pages were read on the date shown.
 *   - No agent gets `smoke-tested`, `interactive-tested` or `production-ready`
 *     without a passing entry in its test log naming the environment and the
 *     evidence.
 *   - A capability the agent has not been seen to have is false, not "probably
 *     true". A null mode means the mode does not exist for that agent.
 */
import { AGENTS } from './agents';
import { MORE_LIBRARY } from './agents-more';
import { BASE_REDACTION_RULES } from './redaction';
export { BASE_REDACTION_RULES } from './redaction';
import type { AgentId, OsId, AgentManifest, RedactionRule } from './types';

export type AgentLifecycle =
  | 'candidate'
  | 'documented'
  | 'installable'
  | 'smoke-tested'
  | 'interactive-tested'
  | 'production-ready'
  | 'experimental'
  | 'unsupported';

/** Ordered so a status can be compared against the one before it. */
export const LIFECYCLE_ORDER: AgentLifecycle[] = [
  'candidate',
  'documented',
  'installable',
  'smoke-tested',
  'interactive-tested',
  'production-ready',
];

/** Statuses that mean the app may offer a launch on a compatible environment. */
export const OFFERABLE_LIFECYCLES: AgentLifecycle[] = [
  'installable',
  'smoke-tested',
  'interactive-tested',
  'production-ready',
  'experimental',
];

export type TestLogKind = 'documentation-review' | 'install' | 'smoke' | 'interactive' | 'acceptance';
export type TestLogResult = 'passed' | 'failed' | 'partial';

export interface AgentTestLogEntry {
  at: string;
  kind: TestLogKind;
  result: TestLogResult;
  /** Environment catalogue id the test ran on, or 'docs' for a docs review. */
  environment: string;
  agentVersion: string | null;
  /** What was actually done, and where the record of it lives. */
  evidence: string;
}

export type RequirementKind = 'python' | 'node' | 'uv' | 'docker' | 'container-runtime' | 'system-package' | 'binary';

export interface RuntimeRequirement {
  kind: RequirementKind;
  name: string;
  versionRange?: string;
  /** False means the agent runs without it, with a stated consequence. */
  required: boolean;
  note?: string;
  sourceUrl: string;
}

export interface EnvVarSpec {
  name: string;
  purpose: string;
  required: boolean;
  /** True when the value must never be logged or shown. */
  secret: boolean;
  /** True when the agent ignores it unless a flag is passed. */
  ignoredUnlessFlag?: string;
}

export interface InteractionModes {
  /** Real TUI attached to a PTY. Mode A. */
  terminal: boolean;
  /** Agent's own web UI. Mode C. */
  webUi: boolean;
  /** App-server / REST + socket API. */
  appServer: boolean;
  /** Agent Client Protocol. */
  acp: boolean;
  headless: boolean;
  note: string;
}

export interface ResumeSpec {
  supported: boolean;
  /** Argv that lists resumable sessions, when the agent has one. */
  listCommand: string[] | null;
  /** Argv template that resumes one session; {id} is replaced. */
  resumeCommand: string[] | null;
  /** Where the agent keeps sessions, when it says so. */
  storage: string | null;
  note: string;
}

export interface StopSpec {
  /** How a running session is asked to stop. */
  signal: 'SIGINT' | 'SIGTERM' | 'http';
  /** What is sent if the first request does not end the process. */
  escalateTo: 'SIGTERM' | 'SIGKILL' | 'none';
  note: string;
}

export type HealthJudge = 'exit-code' | 'stdout-contains' | 'stdout-missing';

export interface HealthCheck {
  name: 'installed' | 'authenticated' | 'reachable';
  command: string[];
  judge: HealthJudge;
  pattern?: string;
  passMeaning: string;
  failMeaning: string;
  /** 'observed' only when a real run produced it in Agent Hub. */
  evidence: 'documented' | 'observed';
  sourceUrl: string;
}

export interface CostSpec {
  description: string;
  sourceUrl: string;
}

export interface AgentLibraryRecord {
  id: AgentId;
  lifecycle: AgentLifecycle;
  /** ISO date of the run or review that earned `lifecycle`, or null. */
  lastVerifiedAt: string | null;
  lifecycleNote: string;
  testLog: AgentTestLogEntry[];
  requirements: Record<OsId, RuntimeRequirement[]>;
  environmentVariables: EnvVarSpec[];
  interaction: InteractionModes;
  resume: ResumeSpec;
  stop: StopSpec;
  health: Record<OsId, HealthCheck[]>;
  redaction: RedactionRule[];
  cost: CostSpec;
  /** Where every claim above can be re-checked. */
  sources: string[];
}

const DOCS = {
  codex: 'https://github.com/openai/codex',
  claude: 'https://code.claude.com/docs/en/overview',
  gemini: 'https://github.com/google-gemini/gemini-cli',
  copilot: 'https://docs.github.com/en/copilot/how-tos/set-up/install-copilot-cli',
  opencode: 'https://opencode.ai/docs/',
  cline: 'https://github.com/cline/cline',
  aider: 'https://aider.chat/docs/',
  goose: 'https://github.com/block/goose',
  pi: 'https://github.com/earendil-works/pi',
  openhands: 'https://docs.openhands.dev/openhands/usage/cli/installation',
};

const node = (sourceUrl: string, required = true): RuntimeRequirement => ({
  kind: 'node',
  name: 'Node.js',
  versionRange: '>=20',
  required,
  note: 'The agent is an npm package and runs on Node.',
  sourceUrl,
});

const uvReq: RuntimeRequirement = {
  kind: 'uv',
  name: 'uv',
  versionRange: '>=0.11.6',
  required: true,
  note: 'OpenHands installs and runs its local agent server through uv.',
  sourceUrl: DOCS.openhands,
};

const pythonReq: RuntimeRequirement = {
  kind: 'python',
  name: 'Python',
  versionRange: '>=3.12,<3.14',
  required: true,
  note: 'The openhands package declares this range on PyPI.',
  sourceUrl: 'https://pypi.org/project/openhands/',
};

const dockerReq: RuntimeRequirement = {
  kind: 'docker',
  name: 'Docker daemon',
  required: false,
  note: 'Default sandbox provider. Without it OpenHands can run the process sandbox, which has no isolation.',
  sourceUrl: 'https://docs.openhands.dev/openhands/usage/sandboxes/overview',
};

const terminalOnly = (note: string): InteractionModes => ({
  terminal: true,
  webUi: false,
  appServer: false,
  acp: false,
  headless: false,
  note,
});

const noResume = (note: string): ResumeSpec => ({ supported: false, listCommand: null, resumeCommand: null, storage: null, note });

const ptyStop: StopSpec = {
  signal: 'SIGINT',
  escalateTo: 'SIGTERM',
  note: 'The bridge writes Ctrl+C to the PTY, then terminates the process group if it is still alive.',
};

const healthPerOs = (check: HealthCheck[]): Record<OsId, HealthCheck[]> => ({
  linux: check,
  macos: check,
  windows: check,
});

const baseEnv: EnvVarSpec[] = [
  {
    name: 'NO_COLOR',
    purpose: 'Keeps ANSI colour out of captured output where the app parses it.',
    required: false,
    secret: false,
  },
];

const CORE_LIBRARY = {
  codex: {
    id: 'codex',
    lifecycle: 'interactive-tested',
    lastVerifiedAt: '2026-12-09',
    lifecycleNote:
      'Installed, logged in with the device-code flow and driven interactively on ubuntu-24.04 through the gateway relay. Not production-ready: the §16 acceptance checks and reconnect/failure paths have not all been run.',
    testLog: [
      {
        at: '2026-12-09',
        kind: 'documentation-review',
        result: 'passed',
        environment: 'docs',
        agentVersion: null,
        evidence: 'Login, resume and flag behaviour taken from the Codex README and `codex login --help`; recorded in docs/runner-lifecycle.md.',
      },
      {
        at: '2026-12-09',
        kind: 'install',
        result: 'passed',
        environment: 'ubuntu-24.04',
        agentVersion: 'pinned by CODEX_CLI_VERSION in the workflow',
        evidence: 'npm install -g @openai/codex ran in the session workflow and the binary answered --version.',
      },
      {
        at: '2026-12-09',
        kind: 'interactive',
        result: 'passed',
        environment: 'ubuntu-24.04',
        agentVersion: 'same pinned version',
        evidence: 'PTY session opened, device-code login completed, TUI output streamed to the phone client; docs/runner-lifecycle.md and the session screenshot.',
      },
    ],
    requirements: {
      linux: [node(DOCS.codex)],
      macos: [node(DOCS.codex)],
      windows: [node(DOCS.codex)],
    },
    environmentVariables: baseEnv,
    interaction: {
      terminal: true,
      webUi: false,
      appServer: false,
      acp: false,
      headless: false,
      note: 'Interactive TUI only. App Server mode is listed in the manifest but is not wired into the app, so it stays false here.',
    },
    resume: noResume('The manifest does not claim a resume flag, and none has been exercised. Sessions are not resumable in Agent Hub yet.'),
    stop: ptyStop,
    health: healthPerOs([
      {
        name: 'installed',
        command: ['codex', '--version'],
        judge: 'exit-code',
        passMeaning: 'The binary is on PATH and answers.',
        failMeaning: 'The binary is missing or broken.',
        evidence: 'observed',
        sourceUrl: DOCS.codex,
      },
      {
        name: 'authenticated',
        command: ['codex', 'login', 'status'],
        judge: 'exit-code',
        passMeaning: 'Logged in; the session can start.',
        failMeaning: 'Logged out; the bridge runs the device-code login before the TUI starts.',
        evidence: 'observed',
        sourceUrl: DOCS.codex,
      },
    ]),
    redaction: BASE_REDACTION_RULES,
    cost: {
      description: 'The CLI itself is free; usage is billed by the model provider against the account the user logs in with. Agent Hub adds Actions minutes for the runner.',
      sourceUrl: 'https://github.com/openai/codex',
    },
    sources: [DOCS.codex, 'https://docs.github.com/en/actions/reference/runners/github-hosted-runners'],
  },

  claude: {
    id: 'claude',
    lifecycle: 'documented',
    lastVerifiedAt: '2026-12-09',
    lifecycleNote: 'Official docs reviewed; experimental mobile native startup tested separately on Linux (native welcome then local DNS failure). No provider authentication or inference tested; registry authenticated display modes remain unverified.',
    testLog: [
      {at:'2026-12-31',kind:'smoke',result:'passed',environment:'linux-local',agentVersion:'2.1.358',evidence:'Actual isolated startup: native welcome then local DNS failure; no model calls or authenticated session.'},
      {
        at: '2026-12-09',
        kind: 'documentation-review',
        result: 'passed',
        environment: 'docs',
        agentVersion: null,
        evidence: 'npm registry entry for @anthropic-ai/claude-code and the vendor docs; install and launch commands in agents.ts.',
      },
    ],
    requirements: { linux: [node(DOCS.claude)], macos: [node(DOCS.claude)], windows: [node(DOCS.claude)] },
    environmentVariables: baseEnv,
    interaction: terminalOnly('Interactive terminal agent. No ACP, app-server or web UI is offered for it here.'),
    resume: noResume('Resume has not been verified for this agent, so the app does not offer it.'),
    stop: ptyStop,
    health: healthPerOs([
      {
        name: 'installed',
        command: ['claude', '--version'],
        judge: 'exit-code',
        passMeaning: 'The binary is on PATH and answers.',
        failMeaning: 'The binary is missing or broken.',
        evidence: 'documented',
        sourceUrl: DOCS.claude,
      },
    ]),
    redaction: BASE_REDACTION_RULES,
    cost: {
      description: 'Billed by the account the user signs in with. The vendor\'s subscription rules apply and are not changed by Agent Hub.',
      sourceUrl: DOCS.claude,
    },
    sources: [DOCS.claude],
  },

  gemini: {
    id: 'gemini',
    lifecycle: 'documented',
    lastVerifiedAt: '2026-12-09',
    lifecycleNote: 'Official docs reviewed; experimental mobile native startup tested separately on Linux (native folder trust and sign-in prompt). No provider authentication or inference tested; registry authenticated display modes remain unverified.',
    testLog: [
      {at:'2026-12-31',kind:'smoke',result:'passed',environment:'linux-local',agentVersion:'0.74.1',evidence:'Actual isolated startup: native folder trust and sign-in prompt; no model calls or authenticated session.'},
      {
        at: '2026-12-09',
        kind: 'documentation-review',
        result: 'passed',
        environment: 'docs',
        agentVersion: null,
        evidence: 'npm registry entry for @google/gemini-cli and the repository README; Node requirement recorded.',
      },
    ],
    requirements: {
      linux: [{ ...node(DOCS.gemini), versionRange: '>=20' }],
      macos: [{ ...node(DOCS.gemini), versionRange: '>=20' }],
      windows: [{ ...node(DOCS.gemini), versionRange: '>=20' }],
    },
    environmentVariables: baseEnv,
    interaction: terminalOnly('Interactive terminal agent.'),
    resume: noResume('Resume has not been verified for this agent.'),
    stop: ptyStop,
    health: healthPerOs([
      {
        name: 'installed',
        command: ['gemini', '--version'],
        judge: 'exit-code',
        passMeaning: 'The binary is on PATH and answers.',
        failMeaning: 'The binary is missing or broken.',
        evidence: 'documented',
        sourceUrl: DOCS.gemini,
      },
    ]),
    redaction: BASE_REDACTION_RULES,
    cost: { description: 'Model usage is billed to the Google account or key the user signs in with.', sourceUrl: DOCS.gemini },
    sources: [DOCS.gemini],
  },

  copilot: {
    id: 'copilot',
    lifecycle: 'documented',
    lastVerifiedAt: '2026-12-09',
    lifecycleNote: 'Official docs reviewed; experimental mobile native startup tested separately on Linux (native terminal trust prompt). No provider authentication or inference tested; registry authenticated display modes remain unverified.',
    testLog: [
      {at:'2026-12-31',kind:'smoke',result:'passed',environment:'linux-local',agentVersion:'1.0.129',evidence:'Actual isolated startup: native terminal trust prompt; no model calls or authenticated session.'},
      {
        at: '2026-12-09',
        kind: 'documentation-review',
        result: 'passed',
        environment: 'docs',
        agentVersion: null,
        evidence: 'npm registry entry for @github/copilot and the GitHub CLI install docs.',
      },
    ],
    requirements: { linux: [node(DOCS.copilot)], macos: [node(DOCS.copilot)], windows: [node(DOCS.copilot)] },
    environmentVariables: baseEnv,
    interaction: terminalOnly('Interactive terminal agent that authenticates against a GitHub account.'),
    resume: noResume('Resume has not been verified for this agent.'),
    stop: ptyStop,
    health: healthPerOs([
      {
        name: 'installed',
        command: ['copilot', '--version'],
        judge: 'exit-code',
        passMeaning: 'The binary is on PATH and answers.',
        failMeaning: 'The binary is missing or broken.',
        evidence: 'documented',
        sourceUrl: DOCS.copilot,
      },
    ]),
    redaction: BASE_REDACTION_RULES,
    cost: { description: 'Requires a GitHub Copilot subscription on the account that signs in.', sourceUrl: DOCS.copilot },
    sources: [DOCS.copilot],
  },

  opencode: {
    id: 'opencode',
    lifecycle: 'smoke-tested',
    lastVerifiedAt: '2026-12-09',
    lifecycleNote:
      'Installed on ubuntu-24.04 and its own web UI was served through the gateway relay (page, CSS and JS all 200). No interactive input was driven through it, so it is not interactive-tested.',
    testLog: [
      {
        at: '2026-12-09',
        kind: 'documentation-review',
        result: 'passed',
        environment: 'docs',
        agentVersion: null,
        evidence: 'opencode.ai docs and the npm registry entry for opencode-ai.',
      },
      {
        at: '2026-12-09',
        kind: 'install',
        result: 'passed',
        environment: 'ubuntu-24.04',
        agentVersion: 'latest at run time',
        evidence: 'npm install -g opencode-ai@latest ran in the session workflow.',
      },
      {
        at: '2026-12-09',
        kind: 'smoke',
        result: 'passed',
        environment: 'ubuntu-24.04',
        agentVersion: 'latest at run time',
        evidence: 'The web UI answered through the relay: page 200/3195 bytes, CSS 200/485331, JS 200/2746315, health 200/35.',
      },
    ],
    requirements: { linux: [node(DOCS.opencode)], macos: [node(DOCS.opencode)], windows: [node(DOCS.opencode)] },
    environmentVariables: baseEnv,
    interaction: {
      terminal: true,
      webUi: true,
      appServer: false,
      acp: false,
      headless: false,
      note: 'Its own web UI is the mode that has actually been exercised; the TUI is listed in the manifest but has not been driven.',
    },
    resume: noResume('Resume has not been verified for this agent.'),
    stop: {
      signal: 'SIGINT',
      escalateTo: 'SIGTERM',
      note: 'The web UI process is stopped with Ctrl+C in its PTY, then terminated if it does not exit.',
    },
    health: healthPerOs([
      {
        name: 'installed',
        command: ['opencode', '--version'],
        judge: 'exit-code',
        passMeaning: 'The binary is on PATH and answers.',
        failMeaning: 'The binary is missing or broken.',
        evidence: 'documented',
        sourceUrl: DOCS.opencode,
      },
      {
        name: 'reachable',
        command: ['curl', '-fsS', '-o', '/dev/null', '-w', '%{http_code}', 'http://127.0.0.1:4096/'],
        judge: 'stdout-contains',
        pattern: '^200$',
        passMeaning: 'The local web UI is answering on loopback.',
        failMeaning: 'Nothing is listening yet, or the server refused.',
        evidence: 'observed',
        sourceUrl: DOCS.opencode,
      },
    ]),
    redaction: BASE_REDACTION_RULES,
    cost: { description: 'Free CLI; model usage is billed to the provider key the user configures inside it.', sourceUrl: DOCS.opencode },
    sources: [DOCS.opencode],
  },

  cline: {
    id: 'cline',
    lifecycle: 'documented',
    lastVerifiedAt: '2026-12-09',
    lifecycleNote: 'Official docs reviewed; experimental mobile native startup tested separately on Linux (native terminal workspace trust prompt). No provider authentication or inference tested; registry authenticated display modes remain unverified.',
    testLog: [
      {at:'2026-12-31',kind:'smoke',result:'passed',environment:'linux-local',agentVersion:'3.0.77',evidence:'Actual isolated startup: native terminal workspace trust prompt; no model calls or authenticated session.'},
      {
        at: '2026-12-09',
        kind: 'documentation-review',
        result: 'passed',
        environment: 'docs',
        agentVersion: null,
        evidence: 'npm registry entry for cline and the repository README.',
      },
    ],
    requirements: { linux: [node(DOCS.cline)], macos: [node(DOCS.cline)], windows: [node(DOCS.cline)] },
    environmentVariables: baseEnv,
    interaction: terminalOnly('Terminal-first agent; its editor extension is a separate product and is not offered here.'),
    resume: noResume('Resume has not been verified for this agent.'),
    stop: ptyStop,
    health: healthPerOs([
      {
        name: 'installed',
        command: ['cline', '--version'],
        judge: 'exit-code',
        passMeaning: 'The binary is on PATH and answers.',
        failMeaning: 'The binary is missing or broken.',
        evidence: 'documented',
        sourceUrl: DOCS.cline,
      },
    ]),
    redaction: BASE_REDACTION_RULES,
    cost: { description: 'Free tool; model usage is billed to the provider the user configures.', sourceUrl: DOCS.cline },
    sources: [DOCS.cline],
  },

  aider: {
    id: 'aider',
    lifecycle: 'documented',
    lastVerifiedAt: '2026-12-09',
    lifecycleNote: 'PyPI entry and the vendor docs read. Nothing installed or run.',
    testLog: [
      {
        at: '2026-12-09',
        kind: 'documentation-review',
        result: 'passed',
        environment: 'docs',
        agentVersion: null,
        evidence: 'PyPI entry for aider-chat and aider.chat docs; install and launch commands in agents.ts.',
      },
    ],
    requirements: {
      linux: [
        { kind: 'python', name: 'Python', versionRange: '>=3.9', required: true, note: 'aider-chat is a Python package.', sourceUrl: 'https://pypi.org/project/aider-chat/' },
      ],
      macos: [
        { kind: 'python', name: 'Python', versionRange: '>=3.9', required: true, note: 'aider-chat is a Python package.', sourceUrl: 'https://pypi.org/project/aider-chat/' },
      ],
      windows: [
        { kind: 'python', name: 'Python', versionRange: '>=3.9', required: true, note: 'aider-chat is a Python package.', sourceUrl: 'https://pypi.org/project/aider-chat/' },
      ],
    },
    environmentVariables: [
      ...baseEnv,
      {
        name: 'OPENAI_API_KEY',
        purpose: 'Provider key the agent uses unless another provider is configured.',
        required: false,
        secret: true,
      },
    ],
    interaction: terminalOnly('Interactive terminal agent; it edits files in the working tree.'),
    resume: noResume('Aider has session history, but nothing about resuming one has been verified here.'),
    stop: ptyStop,
    health: healthPerOs([
      {
        name: 'installed',
        command: ['aider', '--version'],
        judge: 'exit-code',
        passMeaning: 'The binary is on PATH and answers.',
        failMeaning: 'The binary is missing or broken.',
        evidence: 'documented',
        sourceUrl: DOCS.aider,
      },
    ]),
    redaction: BASE_REDACTION_RULES,
    cost: { description: 'Free tool; every request is billed to the provider key in use, so cost depends on the configured model.', sourceUrl: DOCS.aider },
    sources: [DOCS.aider],
  },

  goose: {
    id: 'goose',
    lifecycle: 'experimental',
    lastVerifiedAt: '2026-12-31',
    lifecycleNote:
      'Pinned 1.64.0 archive installed, version checked and native configure reached in bundled CI run 52927095286. Explicit opt-in only; no account/consent/inference proven.',
    testLog: [ { at: '2026-12-31', kind: 'install', result: 'passed', environment: 'ubuntu-24.04', agentVersion: '1.64.0', evidence: 'CI 52927095286: bundled pinned archive install and check passed.' }, { at: '2026-12-31', kind: 'smoke', result: 'passed', environment: 'ubuntu-24.04', agentVersion: '1.64.0', evidence: 'CI 52927095286: genuine native configure/telemetry prompt, no input or model.' } ],
    requirements: { linux: [], macos: [], windows: [] },
    environmentVariables: baseEnv,
    interaction: terminalOnly('Native configure first; explicit user confirmation required after successful configuration before session. No authentication or inference verified.'),
    resume: noResume('Resume has not been verified for this agent.'),
    stop: ptyStop,
    health: { linux: [{ name: 'installed', command: ['node','agent-runtime.mjs','check','goose','--experimental'], judge: 'exit-code', passMeaning: 'Pinned verified binary answers version check; no authentication implied.', failMeaning: 'Pinned install missing or invalid.', evidence: 'observed', sourceUrl: DOCS.goose }], macos: [], windows: [] },
    redaction: BASE_REDACTION_RULES,
    cost: { description: 'Open-source tool; selected model provider controls eligibility and possible charges. No provider configured.', sourceUrl: 'https://goose-docs.ai/docs/getting-started/providers/' },
    sources: [DOCS.goose],
  },

  pi: {
    id: 'pi',
    lifecycle: 'smoke-tested',
    lastVerifiedAt: '2026-12-31',
    lifecycleNote: 'Pinned official package installed and native terminal startup verified on Linux; no auth or inference.',
    testLog: [
      {
        at: '2026-12-31',
        kind: 'smoke',
        result: 'passed',
        environment: 'linux-local-node24',
        agentVersion: '1.12.0',
        evidence: 'Official @earendil-works/pi-coding-agent pinned package; native PTY opened /login prompt, no auth/model calls; fd/ripgrep warnings observed.',
      },
    ],
    requirements: { linux: [{ ...node(DOCS.pi), versionRange: '>=22.19' }], macos: [{ ...node(DOCS.pi), versionRange: '>=22.19' }], windows: [{ ...node(DOCS.pi), versionRange: '>=22.19' }] },
    environmentVariables: baseEnv,
    interaction: {
      terminal: true,
      webUi: false,
      appServer: false,
      acp: true,
      headless: false,
      note: 'ACP is advertised in the manifest but has not been exercised, so nothing may offer it yet.',
    },
    resume: noResume('Resume has not been verified for this agent.'),
    stop: ptyStop,
    health: healthPerOs([
      {
        name: 'installed',
        command: ['pi', '--version'],
        judge: 'exit-code',
        passMeaning: 'The binary is on PATH and answers.',
        failMeaning: 'The binary is missing or broken.',
        evidence: 'documented',
        sourceUrl: DOCS.pi,
      },
    ]),
    redaction: BASE_REDACTION_RULES,
    cost: { description: 'Free tool; model usage is billed to the provider the user configures.', sourceUrl: DOCS.pi },
    sources: [DOCS.pi],
  },

  openhands: {
    id: 'openhands',
    lifecycle: 'documented',
    lastVerifiedAt: '2026-12-09',
    lifecycleNote:
      'Legacy CLI remains documented-only. Separate maintained Agent Canvas 1.60.0 native local Web startup, Agent Server 1.73.1, Automation 2.4.0, and one-use public-mode pairing API/replay rejection were observed. No authorized mobile host, provider sign-in, inference or desktop proof; no launch mode added.',
    testLog: [
      {
        at: '2026-12-09',
        kind: 'documentation-review',
        result: 'passed',
        environment: 'docs',
        agentVersion: 'openhands 1.16.0 (PyPI), @openhands/agent-canvas 1.51.0 (npm)',
        evidence:
          'docs.openhands.dev pages for CLI installation, terminal mode, resume and command reference; the Agent Canvas install page; the sandbox overview; PyPI and npm registry entries. All read 2026-12-09.',
      },
    ],
    requirements: {
      linux: [pythonReq, uvReq, dockerReq],
      macos: [pythonReq, uvReq, dockerReq],
      windows: [pythonReq, uvReq, dockerReq],
    },
    environmentVariables: [
      ...baseEnv,
      {
        name: 'LLM_MODEL',
        purpose: 'Model the agent uses. Ignored unless the CLI is started with --override-with-envs.',
        required: false,
        secret: false,
        ignoredUnlessFlag: '--override-with-envs',
      },
      {
        name: 'LLM_API_KEY',
        purpose: 'Provider key for that model.',
        required: false,
        secret: true,
        ignoredUnlessFlag: '--override-with-envs',
      },
      {
        name: 'LLM_BASE_URL',
        purpose: 'Custom model endpoint.',
        required: false,
        secret: false,
        ignoredUnlessFlag: '--override-with-envs',
      },
      {
        name: 'RUNTIME',
        purpose: 'Sandbox provider: docker (default), process/local (no isolation) or remote.',
        required: false,
        secret: false,
      },
      {
        name: 'OH_CONVERSATION_RUNTIME',
        purpose: 'Agent Canvas only: run each conversation on the host or in its own container.',
        required: false,
        secret: false,
      },
    ],
    interaction: {
      terminal: true,
      webUi: true,
      appServer: true,
      acp: true,
      headless: true,
      note:
        'The legacy CLI has all five: `openhands` TUI, `openhands web`, `openhands serve`, `openhands acp`, `openhands --headless`. The maintained route is Agent Canvas in a browser over an Agent Server REST/WebSocket API. The legacy CLI has not run here. The separate Canvas Web stack has been exercised locally, but no authorized mobile host or full revocation path is verified, so no route may be offered yet.',
    },
    resume: {
      supported: true,
      listCommand: ['openhands', '--resume'],
      resumeCommand: ['openhands', '--resume', '{id}'],
      storage: '~/.openhands/conversations/<conversation-id>/conversation.json',
      note: 'Documented for the legacy CLI, which the vendor marks as no longer actively maintained. `--resume --last` reopens the newest conversation.',
    },
    stop: {
      signal: 'SIGINT',
      escalateTo: 'SIGTERM',
      note: 'The TUI exits on Ctrl+Q or /exit; Ctrl+C is the bridge-level stop. Agent Server conversations are stopped over its HTTP API instead of a signal.',
    },
    health: healthPerOs([
      {
        name: 'installed',
        command: ['openhands', '--version'],
        judge: 'exit-code',
        passMeaning: 'The CLI is on PATH and answers.',
        failMeaning: 'The CLI is missing or broken.',
        evidence: 'documented',
        sourceUrl: DOCS.openhands,
      },
    ]),
    redaction: [
      ...BASE_REDACTION_RULES,
      { label: 'openhands-secret', ignoreCase: true, pattern: '\\bOH_SECRET_KEY\\s*=\\s*\\S+', replacement: 'OH_SECRET_KEY=[redacted]' },
    ],
    cost: {
      description:
        'Open source. Model usage is billed to the provider key configured inside it, or to OpenHands Cloud on the managed route. Docker and Actions minutes are extra.',
      sourceUrl: 'https://docs.openhands.dev/openhands/usage/agent-canvas/overview',
    },
    sources: [
      DOCS.openhands,
      'https://docs.openhands.dev/openhands/usage/cli/command-reference',
      'https://docs.openhands.dev/openhands/usage/cli/resume',
      'https://docs.openhands.dev/openhands/usage/agent-canvas/setup',
      'https://docs.openhands.dev/openhands/usage/sandboxes/overview',
      'https://pypi.org/project/openhands/',
      'https://www.npmjs.com/package/@openhands/agent-canvas',
    ],
  },
} satisfies Record<string, AgentLibraryRecord>;

/** The core records above, merged with the wider catalogue. */
export const AGENT_LIBRARY: Record<AgentId, AgentLibraryRecord> = { ...CORE_LIBRARY, ...MORE_LIBRARY };

/** The full record: the manifest plus everything the library adds. */
export interface AgentRecord extends AgentManifest {
  library: AgentLibraryRecord;
}

export function agentRecord(id: AgentId): AgentRecord {
  return { ...AGENTS[id], library: AGENT_LIBRARY[id] };
}

export function lifecycleRank(status: AgentLifecycle): number {
  const index = LIFECYCLE_ORDER.indexOf(status);
  return index === -1 ? -1 : index;
}

/** Whether the app may offer this agent at all, and why not when it may not. */
export function lifecycleOffers(status: AgentLifecycle): { offers: boolean; reason: string } {
  if (OFFERABLE_LIFECYCLES.includes(status)) return { offers: true, reason: 'Earned by a test log.' };
  if (status === 'candidate') {
    return { offers: false, reason: 'Catalogued only: no official install has been reviewed and nothing has been tested.' };
  }
  if (status === 'documented') {
    return { offers: false, reason: 'Documentation reviewed, but nothing has been installed or run in Agent Hub yet.' };
  }
  return { offers: false, reason: 'No tested route for this agent here.' };
}
