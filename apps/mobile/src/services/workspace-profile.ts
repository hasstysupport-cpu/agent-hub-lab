/** Persistent workspace identity is local and account scoped. PAT never enters any generated file. */
import * as SecureStore from 'expo-secure-store';
import {
  getUser, getRepo, createRepo, getBranchHead, createTree, createCommit, updateBranchRef,
  readFileAtRef, listWorkflows, GithubError, AGENT_HUB_WORKFLOW_PATH,
} from './github';
import { getPat } from './secure-store';
import { AGENT_HUB_CODEX_WORKFLOW_YAML } from '../workflow/agent-hub-codex.workflow';
import { buildWorkspaceTree, validateWorkspace } from '../../../../packages/workspace/src/index';
import { knownIds, workspaceInput } from '../../../../packages/workspace/src/from-registry';
import {
  WorkspaceCoordinator, parseProfile, markerFor, markerMatches, missingSeedFiles, WORKSPACE_MARKER, ACTIVE_HOST, targetBuildHost,
  type WorkspaceProfile, type WorkspaceRepo, type SetupInput, type WorkspaceApi,
} from './workspace-profile-core';
export { DEFAULT_WORKSPACE_NAME, DEFAULT_ENVIRONMENT, WorkspaceSetupError, ACTIVE_HOST, DEVELOPMENT_TARGETS, targetBuildHost } from './workspace-profile-core';
export type { WorkspaceProfile, WorkspaceStep, DevelopmentTarget } from './workspace-profile-core';

const key = (accountId:number) => 'agenthub.workspace.v1.' + accountId;
const store = {
  async get(accountId:number) {
    return parseProfile(await SecureStore.getItemAsync(key(accountId)), accountId);
  },
  async save(p:WorkspaceProfile) { await SecureStore.setItemAsync(key(p.accountId), JSON.stringify(p)); },
};
const api:WorkspaceApi = {
  getAccount: getUser,
  async findRepo(token, repo) {
    try { return await getRepo(token, repo); }
    catch (e) {
      if (e instanceof GithubError && e.code === 'not_found') return null;
      throw e;
    }
  },
  createRepo(token,input) {
    return createRepo(token,{...input, description:'Agent Hub persistent coding workspace', autoInit:true});
  },
  readMarker(token,repo) { return readFileAtRef(token,repo.full_name,WORKSPACE_MARKER,repo.default_branch); },
  async seed(token,repo,p) {
    const input = workspaceInput({
      id:'workspace-' + p.repoId, name:p.name, repoFullName:p.repoFullName,
      defaultBranch:p.branch, environmentId:p.environmentId,
    });
    const compatible = input.agents.filter(a => ['available','experimental'].includes(a.osSupport.linux?.status) && a.install.linux && a.launch.linux).map(a=>a.id);
    if (p.developmentTarget) {
      // Configuration records only agents with a documented Linux install+launch;
      // inclusion is not advertised as a proven session. No native runner is wired.
      input.project.agents=compatible;
      input.environments = input.environments.map(e=>e.id===p.environmentId?{...e,runnerLabel:ACTIVE_HOST,
        notes:[...(e.notes||[]),'The bundled interactive workflow currently uses the moving ubuntu-latest alias.']}:e);
    }
    const built=buildWorkspaceTree(input);
    const validation = validateWorkspace(built, knownIds());
    if (!validation.ok) throw new Error('Workspace configuration failed validation.');
    const desired = built.files.map(f => f.path === 'README.md' ? {...f,path:'.agenthub/README.md'} : f);
    desired.push({path:WORKSPACE_MARKER,content:markerFor(p)});
    if(p.developmentTarget){
      const targetPath='projects/workspace-'+p.repoId+'/development-target.json';
      const targetData=JSON.stringify({ schema_version:1, development_target:p.developmentTarget, actual_session_host:ACTIVE_HOST,
        recommended_build_host:targetBuildHost(p.developmentTarget), native_build_host_connected:false,
        documented_linux_agent_ids:compatible, note:'Target is project metadata, not a provisioned device or host. Install SDKs and arrange a suitable authorized build runner separately.' },null,2)+'\n';
      desired.push({path:targetPath,content:targetData});
      const instructions=desired.find(f=>f.path==='projects/workspace-'+p.repoId+'/instructions.md');
      if(instructions) instructions.content+='\n## Development target\n\nSee `development-target.json`. This is a development target, not a native session host. Do not assume an emulator, device, Xcode, or Windows desktop has been provisioned.\n';
    }
    // Exact bundled, reviewed runner template. It is not user-generated text.
    desired.push({path:AGENT_HUB_WORKFLOW_PATH,content:AGENT_HUB_CODEX_WORKFLOW_YAML});
    const head = await getBranchHead(token,repo.full_name,p.branch);
    const existing:Record<string,string|null> = {};
    for (let i=0;i<desired.length;i+=6) {
      await Promise.all(desired.slice(i,i+6).map(async f => {
        existing[f.path] = await readFileAtRef(token,repo.full_name,f.path,head.commitSha);
      }));
    }
    const files = missingSeedFiles(desired,existing);
    if (!files.length) return;
    const live = await getRepo(token,repo.full_name);
    if (live.id !== p.repoId || live.private !== p.isPrivate || live.default_branch !== p.branch) {
      throw new Error('Workspace changed before committing; no files were written.');
    }
    const treeSha = await createTree(token,repo.full_name,{baseTree:head.treeSha,files});
    const commitSha = await createCommit(token,repo.full_name,{
      treeSha,parentSha:head.commitSha,message:'Agent Hub: initialize persistent workspace',
    });
    // Existing github API never forces the ref. Competing commits cannot be lost.
    await updateBranchRef(token,repo.full_name,p.branch,commitSha);
  },
  async verify(token,repo,p) {
    const current = await getRepo(token,repo.full_name);
    if (current.id !== p.repoId || current.private !== p.isPrivate || current.default_branch !== p.branch) return false;
    const marker = await readFileAtRef(token,repo.full_name,WORKSPACE_MARKER,p.branch);
    if (!markerMatches(marker,p)) return false;
    if(p.developmentTarget){
      const metadata = await readFileAtRef(token,repo.full_name,'projects/workspace-'+p.repoId+'/development-target.json',p.branch);
      if(!metadata)return false;
      try{
        const parsed=JSON.parse(metadata);
        if(parsed.schema_version!==1||parsed.development_target!==p.developmentTarget||parsed.actual_session_host!==ACTIVE_HOST||
          parsed.recommended_build_host!==targetBuildHost(p.developmentTarget)||parsed.native_build_host_connected!==false)return false;
      }catch{return false;}
    }
    const workflow = await readFileAtRef(token,repo.full_name,AGENT_HUB_WORKFLOW_PATH,p.branch);
    if (workflow !== AGENT_HUB_CODEX_WORKFLOW_YAML) return false;
    // A file commit alone isn't proof that Actions registered the workflow.
    for (let i=0;i<3;i++) {
      if(i>0) await new Promise(r=>setTimeout(r,1200));
      const rows = await listWorkflows(token,repo.full_name);
      if(rows.some(w=>w.path === AGENT_HUB_WORKFLOW_PATH && w.state === 'active')) return true;
    }
    return false;
  },
};
const coordinator = new WorkspaceCoordinator(api,store);
export async function getSavedWorkspace(token?:string):Promise<WorkspaceProfile|null> {
  const pat=token || await getPat(); if(!pat) return null;
  return coordinator.saved(pat);
}
export async function provisionWorkspace(token:string,input:SetupInput):Promise<WorkspaceProfile> {
  return coordinator.setup(token,input);
}
export function workspaceRoute(p:WorkspaceProfile|null):string {
  return p?.status === 'ready' ? '/repo/' + encodeURIComponent(p.repoFullName) : '/repo-new';
}
