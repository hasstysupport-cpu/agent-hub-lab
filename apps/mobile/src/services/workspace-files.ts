import type {WorkspaceFilesTransport,WorkspaceEntry} from '../components/WorkspaceFilesPanel';
const MAX=16*1024*1024;
const pathRE=/^[A-Za-z0-9][A-Za-z0-9._-]{0,79}(\/[A-Za-z0-9][A-Za-z0-9._-]{0,79}){0,4}$/;
/** Caller must obtain endpoint from an authenticated development-host grant.
 * Never construct this transport from a user-entered or provider-supplied URL.
 * getCredential must check current account/session ownership on every request. */
export function workspaceFilesTransport({endpoint,sessionId,getCredential,isCurrent}:{endpoint:string;sessionId:string;getCredential:()=>Promise<string|null>;isCurrent:()=>boolean}):WorkspaceFilesTransport {
 const base=new URL(endpoint);
 if(base.protocol!=='https:'||base.username||base.password||base.hash||base.search||!(/^[a-f0-9]{16,64}$/.test(sessionId))||!base.pathname.endsWith('/'+sessionId+'/files'))throw new Error('Invalid file capability.');
 async function request(op:string,path:string,method:string,body?:Uint8Array<ArrayBuffer>){
  if(!(op==='list'&&path==='')&&!pathRE.test(path))throw new Error('Invalid file path.');
  if(!isCurrent())throw new Error('Session unavailable.');
  const token=await getCredential();
  if(!token||!isCurrent())throw new Error('Session unavailable.');
  const url=new URL(base);url.searchParams.set('op',op);url.searchParams.set('path',path);
  const abort=new AbortController();const timeout=setTimeout(()=>abort.abort(),35000);
  try {
   const r=await fetch(url.toString(),{method,headers:{Authorization:'Bearer '+token,...(body?{'Content-Type':'application/octet-stream'}:{})},...(body?{body:body.buffer.slice(body.byteOffset,body.byteOffset+body.byteLength)}:{}),signal:abort.signal,redirect:'error'});
   if(!isCurrent()||!r.ok||r.redirected)throw new Error('File operation unavailable.');
   return r;
  }finally{clearTimeout(timeout);}
 }
 const checkedRemote=(p:unknown)=>{if(typeof p!=='string'||!p.startsWith('/')||p.includes('\n')||p.includes('\r')||!p.includes('/.agenthub-uploads/'+sessionId+'/'))throw new Error('Invalid remote path.');return p;};
 return {
  async list(path){
   const r=await request('list',path,'GET');const data=await r.json();
   if(!isCurrent()||!Array.isArray(data.entries)||data.entries.length>128||typeof data.root!=='string'||!data.root.endsWith('/.agenthub-uploads/'+sessionId))throw new Error('Invalid directory.');
   const entries:WorkspaceEntry[]=data.entries.map((e:WorkspaceEntry)=>{
    if(!pathRE.test(e.path)||!['file','directory'].includes(e.kind)||typeof e.name!=='string'||e.name!==e.path.split('/').at(-1)||e.remotePath!==data.root+'/'+e.path||!Number.isSafeInteger(e.size)||e.size<0)throw new Error('Invalid entry.');
    checkedRemote(e.remotePath);return e;
   });
   return {entries,root:data.root,maxFileBytes:MAX};
  },
  async mkdir(path){await request('mkdir',path,'POST');},
  async upload(path,bytes){if(bytes.byteLength>MAX)throw new Error('File too large.');const response=await request('upload',path,'PUT',bytes);const result=await response.json();if(!isCurrent())throw new Error('Session changed.');return {remotePath:checkedRemote(result.remotePath)};},
  async download(path){const r=await request('download',path,'GET');const length=Number(r.headers.get('content-length'));if(!Number.isSafeInteger(length)||length<0||length>MAX||r.headers.get('content-length')===null)throw new Error('File size unavailable.');const b=new Uint8Array(await r.arrayBuffer());if(!isCurrent()||b.byteLength!==length)throw new Error('File changed.');return b;},
 };
}
