/**
 * Validation for the workspace tree (section 12: "provide a schema/validation
 * step for YAML/JSON definitions").
 *
 * Validation runs on the files, not on the objects that produced them, so a
 * hand-edited repository is checked the same way a generated one is. Errors block
 * the commit; warnings are reported and do not.
 */
import { findSecret, isForbiddenPath } from './secrets';
import { parseYaml, UnsupportedYaml, type YamlValue } from './yaml';
import type { WorkspaceTree } from './build';

export interface Finding {
  path: string;
  message: string;
}

export interface ValidationResult {
  ok: boolean;
  errors: Finding[];
  warnings: Finding[];
}

export interface ValidateOptions {
  /** Agent ids the registry knows. A manifest naming anything else is rejected. */
  knownAgentIds: string[];
  /** Environment ids the registry knows. */
  knownEnvironmentIds: string[];
}

const AGENT_STATUS = ['available', 'experimental', 'coming_soon'];

const REQUIRED = [
  'README.md',
  'manifest.yaml',
  '.gitignore',
  'schemas/manifest.schema.json',
];

function isRecord(value: YamlValue | undefined): value is { [key: string]: YamlValue } {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Validate a built or on-disk tree. */
export function validateWorkspace(tree: WorkspaceTree, options: ValidateOptions): ValidationResult {
  const errors: Finding[] = [];
  const warnings: Finding[] = [];
  const byPath = new Map(tree.files.map((file) => [file.path, file.content]));
  const err = (path: string, message: string) => errors.push({ path, message });
  const warn = (path: string, message: string) => warnings.push({ path, message });

  // ---- paths and content
  for (const file of tree.files) {
    if (file.path.startsWith('/') || file.path.includes('..') || file.path.includes('\\')) {
      err(file.path, 'path must be relative, with no traversal and no backslashes');
    }
    if (isForbiddenPath(file.path)) {
      err(file.path, 'this file type must never be committed to the workspace');
    }
    const secret = findSecret(file.content);
    if (secret) err(file.path, `contains what looks like a ${secret}`);
  }

  for (const required of REQUIRED) {
    if (!byPath.has(required)) err(required, 'required file is missing');
  }

  // ---- parse every definition
  const parsed = new Map<string, { [key: string]: YamlValue }>();
  for (const [path, content] of byPath) {
    if (path.endsWith('.yaml') || path.endsWith('.yml')) {
      try {
        parsed.set(path, parseYaml(content));
      } catch (e) {
        err(path, e instanceof UnsupportedYaml ? e.message : 'not valid in the supported YAML subset');
      }
    } else if (path.endsWith('.json')) {
      try {
        JSON.parse(content);
      } catch {
        err(path, 'invalid JSON');
      }
    }
  }

  // ---- manifest
  const manifest = parsed.get('manifest.yaml');
  const manifestAgents = new Set<string>();
  const manifestEnvironments = new Set<string>();

  if (manifest) {
    if (manifest.schema_version !== 1) err('manifest.yaml', 'schema_version must be 1');
    const workspace = manifest.workspace;
    if (!isRecord(workspace)) {
      err('manifest.yaml', 'workspace block is missing');
    } else {
      for (const key of ['name', 'project_id', 'repository', 'default_branch']) {
        if (typeof workspace[key] !== 'string' || (workspace[key] as string).length === 0) {
          err('manifest.yaml', `workspace.${key} must be a non-empty string`);
        }
      }
      const repo = workspace.repository;
      if (typeof repo === 'string' && !/^[^/]+\/[^/]+$/.test(repo)) {
        err('manifest.yaml', 'workspace.repository must be owner/name');
      }
    }

    if (!Array.isArray(manifest.agents) || manifest.agents.length === 0) {
      err('manifest.yaml', 'agents must be a non-empty list');
    } else {
      for (const entry of manifest.agents) {
        if (!isRecord(entry) || typeof entry.id !== 'string') {
          err('manifest.yaml', 'every agent needs an id');
          continue;
        }
        manifestAgents.add(entry.id);
        if (!options.knownAgentIds.includes(entry.id)) {
          err('manifest.yaml', `unknown agent "${entry.id}"`);
        }
        if (typeof entry.status !== 'string' || !AGENT_STATUS.includes(entry.status)) {
          err('manifest.yaml', `agent "${entry.id}" has an unknown status`);
        }
      }
    }

    if (!Array.isArray(manifest.environments) || manifest.environments.length === 0) {
      err('manifest.yaml', 'environments must be a non-empty list');
    } else {
      for (const entry of manifest.environments) {
        if (!isRecord(entry) || typeof entry.id !== 'string') {
          err('manifest.yaml', 'every environment needs an id');
          continue;
        }
        manifestEnvironments.add(entry.id);
        if (!options.knownEnvironmentIds.includes(entry.id)) {
          err('manifest.yaml', `unknown environment "${entry.id}"`);
        }
      }
    }
  }

  // ---- per-agent definitions
  for (const agentId of manifestAgents) {
    const base = `agents/${agentId}`;
    const agentPath = `${base}/agent.yaml`;
    const agent = parsed.get(agentPath);

    if (!agent) {
      if (!byPath.has(agentPath)) err(agentPath, 'agent listed in the manifest has no definition');
      continue;
    }
    if (agent.id !== agentId) err(agentPath, `id does not match its directory (${agentId})`);
    if (typeof agent.status !== 'string' || !AGENT_STATUS.includes(agent.status)) {
      err(agentPath, 'status must be available, experimental or coming_soon');
    }

    const install = isRecord(agent.install) ? agent.install : {};
    const launch = isRecord(agent.launch) ? agent.launch : {};
    const installTargets = Object.keys(install);
    const launchTargets = Object.keys(launch);

    if (agent.status === 'available') {
      if (installTargets.length === 0) err(agentPath, 'an available agent needs at least one install target');
      if (launchTargets.length === 0) err(agentPath, 'an available agent needs at least one launch target');
    }
    if (agent.status === 'coming_soon' && installTargets.length > 0) {
      err(agentPath, 'coming_soon means no trusted automated install; remove the install commands');
    }
    if (agent.status === 'coming_soon' && launchTargets.length > 0) {
      err(agentPath, 'coming_soon must not advertise a launch command');
    }
    for (const os of installTargets) {
      if (!launchTargets.includes(os)) warn(agentPath, `install exists for ${os} but no launch`);
    }

    const auth = agent.auth;
    if (!isRecord(auth) || typeof auth.kind !== 'string' || typeof auth.label !== 'string') {
      err(agentPath, 'auth needs a kind and a label');
    }

    for (const sibling of ['instructions.md', 'memory-config.json']) {
      if (!byPath.has(`${base}/${sibling}`)) err(`${base}/${sibling}`, 'missing for a listed agent');
    }
  }

  // ---- projects
  for (const [path, content] of parsed) {
    if (!path.startsWith('projects/') || !path.endsWith('/project.yaml')) continue;
    const project = content;
    if (typeof project.environment !== 'string' || !manifestEnvironments.has(project.environment)) {
      err(path, 'environment must reference an environment in the manifest');
    }
    if (Array.isArray(project.agents)) {
      for (const id of project.agents) {
        if (typeof id !== 'string' || !manifestAgents.has(id)) {
          err(path, `project lists agent "${String(id)}" which the manifest does not enable`);
        }
      }
    }
    if (typeof project.repository !== 'string' || !/^[^/]+\/[^/]+$/.test(project.repository)) {
      err(path, 'repository must be owner/name');
    }
  }

  return { ok: errors.length === 0, errors, warnings };
}
