/** Regression tests: read-only workflow preflight and exact-revision consent. Node 24. */
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { test } from 'node:test';
const temp = mkdtempSync(join(tmpdir(), 'agenthub-workflow-'));
const code = readFileSync(new URL('../apps/mobile/src/services/github.ts', import.meta.url), 'utf8');
const modulePath = join(temp, 'github.mts');
writeFileSync(modulePath, code.replace("import { AGENT_HUB_CODEX_WORKFLOW_YAML } from '../workflow/agent-hub-codex.workflow';", 'const AGENT_HUB_CODEX_WORKFLOW_YAML = "";'));
const { inspectAgentHubWorkflow, applyReviewedAgentHubWorkflow, dispatchWorkflow } = await import(pathToFileURL(modulePath).href);
const NEW = 'name: New native login\n';
const REPO = 'owner/test', BRANCH = 'feature/native';
function fixture(initial, opt={}) {
  let state=initial, calls=[];
  globalThis.fetch = async (url, init={}) => {
    const method=init.method || 'GET', body=init.body ? JSON.parse(init.body) : undefined;
    calls.push({url,method,body});
    if(method==='GET' && url.includes('/contents/')) {
      if(opt.forbidden) return Response.json({message:'forbidden'}, {status:403});
      assert.equal(new URL(url).searchParams.get('ref'),BRANCH);
      return state ? Response.json({type:'file',sha:state.sha,encoding:'base64',content:Buffer.from(state.text).toString('base64')}) : Response.json({message:'not found'},{status:404});
    }
    if(method==='GET' && url.includes('/git/ref/heads/')) return Response.json({object:{sha:'head'}});
    if(method==='GET' && url.includes('/git/commits/')) return Response.json({sha:'head',tree:{sha:'tree'}});
    if(method==='PUT') {
      assert.equal(body.branch,BRANCH);
      assert.equal(body.sha,state?.sha);
      assert.equal(Buffer.from(body.content,'base64').toString('utf8'),NEW);
      state={sha:'new-sha',text:NEW};
      return Response.json({content:{sha:state.sha}});
    }
    throw new Error('unexpected request');
  };
  return {calls,setState(s){state=s}};
}
test('current workflow does not cause a write', async()=>{
  const f=fixture({sha:'same',text:NEW});
  const current=await inspectAgentHubWorkflow('test',REPO,BRANCH,NEW);
  assert.deepEqual(current,{status:'current',sha:'same'});
  await applyReviewedAgentHubWorkflow('test',REPO,BRANCH,current,NEW);
  assert.equal(f.calls.filter(x=>x.method==='PUT').length,0);
});
test('missing workflow verifies branch and installs only on reviewed ref', async()=>{
  const f=fixture(null);
  const reviewed=await inspectAgentHubWorkflow('test',REPO,BRANCH,NEW);
  assert.deepEqual(reviewed,{status:'missing',sha:null});
  assert.ok(f.calls.some(x=>x.url.includes('/git/ref/heads/')));
  const state=await applyReviewedAgentHubWorkflow('test',REPO,BRANCH,reviewed,NEW);
  assert.equal(state.status,'current');
  assert.equal(f.calls.filter(x=>x.method==='PUT').length,1);
});
test('existing workflow upgrade uses reviewed blob SHA', async()=>{
  const f=fixture({sha:'old-sha',text:'old\n'});
  const reviewed=await inspectAgentHubWorkflow('test',REPO,BRANCH,NEW);
  assert.deepEqual(reviewed,{status:'update',sha:'old-sha'});
  await applyReviewedAgentHubWorkflow('test',REPO,BRANCH,reviewed,NEW);
  assert.equal(f.calls.find(x=>x.method==='PUT').body.sha,'old-sha');
});
test('concurrent workflow edit invalidates review and makes no write', async()=>{
  const f=fixture({sha:'old-sha',text:'old\n'});
  const reviewed=await inspectAgentHubWorkflow('test',REPO,BRANCH,NEW);
  f.setState({sha:'new-user-edit',text:'edited\n'});
  await assert.rejects(()=>applyReviewedAgentHubWorkflow('test',REPO,BRANCH,reviewed,NEW),/changed after review/);
  assert.equal(f.calls.filter(x=>x.method==='PUT').length,0);
});
test('permissions errors do not become install actions', async()=>{
  const f=fixture(null,{forbidden:true});
  await assert.rejects(()=>inspectAgentHubWorkflow('test',REPO,BRANCH,NEW),/permission/);
  assert.equal(f.calls.filter(x=>x.method==='PUT').length,0);
});
test('a new file after missing-state review invalidates consent', async()=>{
  const f=fixture(null);
  const reviewed=await inspectAgentHubWorkflow('test',REPO,BRANCH,NEW);
  f.setState({sha:'someone-created',text:'custom\n'});
  await assert.rejects(()=>applyReviewedAgentHubWorkflow('test',REPO,BRANCH,reviewed,NEW),/changed after review/);
  assert.equal(f.calls.filter(x=>x.method==='PUT').length,0);
});
test('selected native agent arrives unchanged at workflow dispatch, never silently Codex',async()=>{
  const workflow=readFileSync(new URL('../apps/mobile/src/workflow/agent-hub-codex.workflow.ts',import.meta.url),'utf8');
  const yaml=JSON.parse(workflow.match(/AGENT_HUB_CODEX_WORKFLOW_YAML = (.*);/)[1]);
  const expected=['codex','claude','gemini','copilot','opencode','pi','cline','kilo','qwen','crush','amp','cursor','goose','junie'];
  const choices=yaml.slice(yaml.indexOf('      mode:'),yaml.indexOf('      enable_experimental:'));
  for(const mode of expected) {
    assert.ok(new RegExp('(?:^|\\n)\\s*- '+mode+'(?:\\n|$)').test(choices),'workflow offers '+mode);
  }
  const calls=[];
  globalThis.fetch=async(url,init)=>{calls.push({url,body:JSON.parse(init.body)});return new Response(null,{status:204})};
  for(const mode of expected){
    const payload={session_id:'fixture',gateway_url:'https://example.test',mode,enable_experimental:mode!=='codex'};
    await dispatchWorkflow('fixture-token',REPO,'agent-hub-codex.yml',BRANCH,payload);
    const req=calls.at(-1);assert.equal(req.body.ref,BRANCH);assert.equal(req.body.inputs.mode,mode);
    assert.equal(req.body.inputs.enable_experimental,mode==='codex'?undefined:true);
    if(mode!=='codex') await assert.rejects(()=>dispatchWorkflow('fixture-token',REPO,'agent-hub-codex.yml',BRANCH,{...payload,enable_experimental:false}),/opt-in/);
  }
  await assert.rejects(()=>dispatchWorkflow('fixture-token',REPO,'agent-hub-codex.yml',BRANCH,{session_id:'fixture',gateway_url:'https://example.test',mode:'__proto__',enable_experimental:true}),/Unknown/);
  assert.equal(calls.length,expected.length);
});
process.on('exit',()=>rmSync(temp,{recursive:true,force:true}));
