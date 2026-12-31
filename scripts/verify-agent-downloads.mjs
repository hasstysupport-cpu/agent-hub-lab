// Public test-only: no project files, account, provider credentials, or model calls.
import fs from 'node:fs/promises';
import {createReadStream,createWriteStream} from 'node:fs';
import {createHash} from 'node:crypto';
import {pipeline} from 'node:stream/promises';
import {Transform,Readable} from 'node:stream';
import {spawnSync} from 'node:child_process';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
const specs=Object.freeze({
 amp:Object.freeze({url:'https://static.ampcode.com/cli/0.0.1798689656-g46c18b/amp-linux-x64',sha:'286500a9c80e4091b0b006803973334c3b932d3ed75140240266b70ee97fd441',method:'curl'}),
 cursor:Object.freeze({url:'https://x.ai/cli/unified/agent-host-2.0.31-linux-x86_64',sha:'096dcc26c625c745dc045761b5ca3025c2c95b954f049af1de4b4af6ec6287fc',method:'curl'}),
 goose:Object.freeze({url:'https://github.com/aaif-goose/goose/releases/download/v1.64.0/goose-x86_64-unknown-linux-gnu.tar.bz2',sha:'60d18abe7a93a38b4986192e317e11346761c4d25a5bd6faf831a1fc3246f4ad',bytes:56887518,method:'fetch'}),
 junie:Object.freeze({url:'https://github.com/JetBrains/junie/releases/download/4327.12/junie-release-4327.12-linux-amd64.zip',sha:'7c6ff49a85430448232d230a1d2115e1fdacf2767afbfe2a02196adedfa3a4c1',bytes:135502301,method:'fetch'}),
 interpreter:Object.freeze({url:'https://github.com/openinterpreter/openinterpreter/releases/download/rust-v0.0.71/open-interpreter-package-x86_64-unknown-linux-musl.tar.gz',sha:'f0069b7f644cdbefab8a31913a5848da802c875a4369db3f766fe2475d7319f2',bytes:252312724,method:'fetch'}),
});
const id=process.argv[2];if(!Object.hasOwn(specs,id))throw Error('Unsupported probe');
const spec=specs[id],limit=512*1024*1024;
const root=await fs.mkdtemp(join(tmpdir(),'agent-pinned-smoke-'));const target=join(root,'artifact');
try{
 if(spec.method==='curl'){
  const r=spawnSync('curl',['-q','--fail','--silent','--show-error','--location','--max-redirs','4','--proto','=https','--proto-redir','=https','--connect-timeout','20','--max-time','240','--max-filesize',String(limit),'--output',target,spec.url],{env:{PATH:process.env.PATH,HOME:root,LANG:'C'},timeout:250000,stdio:'inherit'});
  if(r.status!==0)throw Error('curl did not download verified distribution');
 }else{
  const allowed=new Set(['github.com','release-assets.githubusercontent.com','objects.githubusercontent.com']);
  let url=spec.url,resp=null;const signal=AbortSignal.timeout(240000);
  for(let i=0;i<5;i++){const u=new URL(url);if(u.protocol!=='https:'||!allowed.has(u.hostname)||u.username||u.password)throw Error('Redirect rejected');resp=await fetch(url,{redirect:'manual',signal});if(resp.status>=300&&resp.status<400){const loc=resp.headers.get('location');if(!loc)throw Error('Missing location');await resp.body?.cancel();url=new URL(loc,url).href;continue;}break;}
  if(!resp?.ok||!resp.body)throw Error('Official distribution unavailable');
  let n=0;await pipeline(Readable.fromWeb(resp.body),new Transform({transform(buf,enc,cb){n+=buf.length;if(n>limit)return cb(Error('Oversize'));cb(null,buf)}}),createWriteStream(target,{flags:'wx',mode:0o600}),{signal});
 }
 const n=(await fs.stat(target)).size;if(n<1||n>limit||spec.bytes&&n!==spec.bytes)throw Error('Size mismatch');
 const h=createHash('sha256');for await(const c of createReadStream(target))h.update(c);const found=h.digest('hex');if(found!==spec.sha)throw Error('SHA256 mismatch');
 console.log('OFFICIAL_DOWNLOAD_PASS',id,n,found);
}finally{await fs.rm(root,{recursive:true,force:true});}

// Run one clean pinned distribution probe per matrix job.
