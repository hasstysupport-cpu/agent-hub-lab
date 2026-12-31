/** Executes actual React component functions and presses produced handlers with native/navigation/API mocks.
 * It is not an emulator/PAT integration test. No GitHub writes or dispatch. */
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFileSync,existsSync,statSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const root=path.resolve(process.argv[2]||path.join(path.dirname(fileURLToPath(import.meta.url)),'..'));
const req=createRequire(import.meta.url), ts=req(path.join(root,'node_modules/typescript'));
const mobile=path.join(root,'apps/mobile'), cache=new Map();
let params={}, calls=[], overrides=[], stateIndex=0, workspaceLookups=0;
const router={push:x=>calls.push(['push',x]),replace:x=>calls.push(['replace',x]),back:()=>calls.push(['back'])};
const React={createElement:(type,props,...children)=>({type,props:props||{},children}),Fragment:'Fragment',
  useState:init=>[stateIndex<overrides.length?overrides[stateIndex++]:((stateIndex++),typeof init==='function'?init():init),()=>{}],
  useEffect:()=>{},useMemo:fn=>fn(),useCallback:fn=>fn,useRef:value=>({current:value})};
const native=new Proxy({StyleSheet:{create:x=>x,hairlineWidth:1},Linking:{openURL:async()=>{}},Alert:{alert:()=>{}}},{get:(o,k)=>k in o?o[k]:String(k)});
const icons=new Proxy({},{get:(_,k)=>String(k)});
const servicesUI=new Proxy({relativeTime:()=> 'now'},{get:(o,k)=>k in o?o[k]:String(k)});
const github={getUser:async()=>({login:'fixture',id:1,name:'Fixture'}),listRepos:async()=>({items:[],nextPage:null}),GithubError:class extends Error{},errorMessage:e=>String(e),AGENT_HUB_WORKFLOW_FILE:'agent-hub-codex.yml'};
const secure={getPat:async()=> 'fixture-token',saveVerifiedAccount:async()=>{},getAccountScope:async()=>({id:1,epoch:1,login:'fixture'}),isAccountCurrent:()=>true,saveIdentityState:async()=>{}};
const data={loadAgents:async()=>[],loadEnvironments:async()=>[],accessToken:async()=>null,provisionAppUser:async()=> 'unavailable'};
const workspace={getSavedWorkspace:async()=>{workspaceLookups++;throw Error('must not provision for explicit launch intent')},workspaceRoute:()=>'/repo-new',WorkspaceSetupError:class extends Error{}};
function locate(file,spec){const x=path.resolve(path.dirname(file),spec);for(const p of [x,x+'.ts',x+'.tsx',x+'.js',path.join(x,'index.ts'),path.join(x,'index.tsx')])if(existsSync(p)&&statSync(p).isFile())return p;throw Error('unresolved '+spec+' from '+file)}
function load(file){
  if(cache.has(file))return cache.get(file).exports;
  if(/\.(png|jpg|svg|woff2)$/.test(file))return file;
  if(file.endsWith('.json'))return JSON.parse(readFileSync(file,'utf8'));
  const m={exports:{}};cache.set(file,m);
  const code=ts.transpileModule(readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.React,esModuleInterop:true,target:ts.ScriptTarget.ES2022}}).outputText;
  const use=spec=>{
    if(spec==='react')return React;
    if(spec==='react-native')return native;
    if(spec==='lucide-react-native')return icons;
    if(spec==='expo-router')return {useRouter:()=>router,useLocalSearchParams:()=>params,useFocusEffect:()=>{}};
    if(spec==='react-native-safe-area-context')return {useSafeAreaInsets:()=>({top:0,bottom:0,left:0,right:0}),SafeAreaView:'SafeAreaView'};
    if(spec==='expo-clipboard')return {getStringAsync:async()=>''};
    if(spec.startsWith('@agenthub/'))return load(path.join(root,'packages',spec.slice('@agenthub/'.length),'src/index.ts'));
    if(spec.endsWith('/components/ui'))return servicesUI;
    if(spec.endsWith('/i18n'))return {useI18n:()=>({t:x=>x,isRTL:false})};
    if(spec.endsWith('/services/github'))return github;
    if(spec.endsWith('/services/secure-store'))return secure;
    if(spec.endsWith('/services/data'))return data;
    if(spec.endsWith('/services/workspace-profile'))return workspace;
    if(spec.endsWith('/services/friendly-error'))return {friendlyError:e=>String(e)};
    if(spec.endsWith('/components/mark'))return {EnvironmentMark:'EnvironmentMark'};
    if(spec.startsWith('.'))return load(locate(file,spec));
    return req(spec);
  };
  new Function('require','module','exports',code)(use,m,m.exports);return m.exports;
}
function render(rel, p={}, states=[]){params=p;overrides=states;stateIndex=0;calls=[];return load(path.join(mobile,rel)).default();}
function renderNamed(rel,name,props){overrides=[];stateIndex=0;calls=[];return load(path.join(mobile,rel))[name](props);}
function flatten(node){if(Array.isArray(node))return node.flatMap(flatten);if(!node||typeof node!=='object'||!node.props)return [];return [node,...flatten(node.children)];}
const named=(tree,name)=>flatten(tree).find(x=>x.type===name||x.type?.name===name);
const press=(tree,title)=>{const hit=flatten(tree).find(x=>x.props.title===title||x.props.accessibilityLabel===title);assert.ok(hit,'button not rendered: '+title);return hit.props.onPress();};
const catalog=load(path.join(root,'packages/catalog/src/index.ts')).AGENT_CATALOG;
const {agentReadiness}=load(path.join(mobile,'src/catalog/readiness.ts'));
const {catalogSetupRoute,projectSetupRoute,explicitLaunchAgent}=load(path.join(mobile,'src/catalog/launch-intent.ts'));
const ready=catalog.filter(x=>agentReadiness(x).launchHere), unsupported=catalog.filter(x=>!agentReadiness(x).launchHere);
let n=0;const pass=s=>{n++;console.log('PASS '+s)};
for(const item of ready){
 const tree=render('app/catalog/index.tsx');
 const dir=named(tree,'ToolDirectory');assert.ok(dir);
 dir.props.onLaunch(item);assert.deepEqual(calls,[['push',projectSetupRoute(item.registryAgentId)]]);
}
pass('actual catalog entry launches project setup for every connected ID');
const tab=render('app/(tabs)/agents.tsx');const tabdir=named(tab,'ToolDirectory');assert.ok(tabdir);
tabdir.props.onLaunch(ready.find(x=>x.registryAgentId==='opencode'));assert.deepEqual(calls,[['push',projectSetupRoute('opencode')]]);pass('actual Agents tab directory direct setup action');
const example=ready.find(x=>x.registryAgentId==='opencode');
let launched=[],details=[];
const directory=renderNamed('src/catalog/ToolDirectory.tsx','ToolDirectory',{isRTL:false,initialEvidence:'all',launchContext:'choose-project',onLaunch:x=>launched.push(x.id),onDetails:x=>details.push(x.id)});
for(const item of ready)press(directory,item.name+', Set up & launch');
assert.deepEqual(launched,ready.map(x=>x.id));for(const item of unsupported)assert.ok(!flatten(directory).some(x=>x.props.accessibilityLabel===item.name+', Set up & launch'));
press(directory,example.name+', install and launch guide');assert.deepEqual(details,[example.id]);pass('actual directory buttons separate setup from guide; unsupported has no launch');
const guide=renderNamed('src/catalog/LaunchGuide.tsx','LaunchGuide',{item:example,isRTL:false,repo:'fixture/project',ref:'feature/x'});
press(guide,'Review & launch');assert.deepEqual(calls,[['push',{pathname:'/task-config',params:{repo:'fixture/project',ref:'feature/x',agentId:'opencode'}}]]);
const guideNoRepo=renderNamed('src/catalog/LaunchGuide.tsx','LaunchGuide',{item:example,isRTL:false});press(guideNoRepo,'Set up & launch');assert.deepEqual(calls,[['push',projectSetupRoute('opencode')]]);pass('actual guide preserves exact repo/ref or routes to selection');
const projects=render('app/(tabs)/projects.tsx',{agentId:'opencode'},[[], '', null, false, false, false, '', true]);
const flat=named(projects,'FlatList');assert.ok(flat);press(flat.props.ListEmptyComponent.props.action,'welcome_connect');
assert.deepEqual(calls,[['push',{pathname:'/login',params:{agentId:'opencode'}}]]);
calls=[];const row=flat.props.renderItem({item:{id:1,full_name:'fixture/project',private:true,default_branch:'main',updated_at:0}});row.props.onPress();
assert.deepEqual(calls,[['push',{pathname:'/repo/[repo]',params:{repo:'fixture%2Fproject',agentId:'opencode'}}]]);pass('actual project empty-state login and repo selection retain mode');
const login=render('app/login.tsx',{agentId:'opencode'},['fixture-token',false,false,'']);await press(login,'login_connect');
assert.deepEqual(calls,[['replace',{pathname:'/connecting',params:{login:'fixture',agentId:'opencode'}}]]);pass('actual login completion preserves exact agent intent');
const connecting=render('app/connecting.tsx',{agentId:'opencode',login:'fixture'},[[], 'retry', false]);await press(connecting,'retry');
assert.deepEqual(calls,[['replace',projectSetupRoute('opencode')]]);assert.equal(workspaceLookups,0);pass('actual connection retry returns to project selection without provisioning');
const repo={full_name:'fixture/project',private:true,default_branch:'main',updated_at:0,html_url:'https://github.com/fixture/project'};
const detailsTree=render('app/repo/[repo].tsx',{repo:'fixture%2Fproject',agentId:'opencode'},[repo,['main','feature/x'],'','feature/x',true,false,false,'']);
press(detailsTree,'Review OpenCode setup');assert.deepEqual(calls,[['push',{pathname:'/task-config',params:{repo:'fixture/project',ref:'feature/x',agentId:'opencode'}}]]);
calls=[];press(detailsTree,'Choose another agent');assert.deepEqual(calls,[['push',{pathname:'/agent-select',params:{repo:'fixture/project',ref:'feature/x'}}]]);
const stale=render('app/repo/[repo].tsx',{repo:'fixture%2Fother',agentId:'opencode'},[repo,['main'],'','feature/x',true,false,false,'']);
assert.ok(!flatten(stale).some(x=>x.props.title==='Review OpenCode setup'));pass('actual repo screen direct review, alternative agent and stale repo guard');
for(const bad of [undefined,null,'aider','droid','__proto__',['opencode'],'unknown'])assert.equal(explicitLaunchAgent(bad),undefined);
for(const item of unsupported)assert.equal(catalogSetupRoute(item,'fixture/project','main'),null);
assert.deepEqual(catalogSetupRoute(example,'not-a-repo','main'),projectSetupRoute('opencode'));pass('invalid and unsupported IDs fail closed; no hidden fallback');
const mark=renderNamed('src/catalog/ui.tsx','CatalogMark',{logoId:null,size:48});assert.ok(flatten(mark).some(x=>x.type==='Box'));assert.equal(mark.props.accessibilityLabel,'Generic tool icon; no verified brand mark');pass('missing brand mark uses accessible neutral glyph, not fabricated logo');
console.log(n+' actual component/route groups passed ('+catalog.length+' catalog entries; '+ready.length+' connected routes).');
