/** Real authorized host test; differs from synthetic fixture. Not yet executed in
 * the cloud environment, whose AF_UNIX restriction prevents X startup. */
import {createSelfHostedDesktopServer,mintDesktopViewerToken,validDesktopProof} from '../backend/desktop-server.mjs';
import {chromium} from 'playwright';
import {request} from 'node:https';import {readFile,writeFile} from 'node:fs/promises';import {join} from 'node:path';import {randomBytes} from 'node:crypto';import assert from 'node:assert/strict';
const workspace=process.env.DESKTOP_SMOKE_WORKSPACE,tlsDir=process.env.DESKTOP_SMOKE_TLS,out=process.env.DESKTOP_SMOKE_OUTPUT;
const vncPort=Number(process.env.DESKTOP_SMOKE_VNC_PORT),httpsPort=Number(process.env.DESKTOP_SMOKE_HTTPS_PORT),backendPid=Number(process.env.DESKTOP_SMOKE_XVNC_PID);
if(!workspace||!tlsDir||!out||!Number.isInteger(vncPort)||!Number.isInteger(httpsPort)||!Number.isInteger(backendPid))throw new Error('Missing local smoke environment');
const sid=randomBytes(16).toString('hex'),origin='https://127.0.0.1:'+httpsPort,prefix='/desktop/'+sid+'/',api='/api/sessions/'+sid+'/desktop';
const sessionToken=randomBytes(32).toString('hex'),signingKey=randomBytes(32);let proof=null;
const server=await createSelfHostedDesktopServer({origin,sessionId:sid,vncPort,sessionToken,signingKey,viewerDir:new URL('../viewer',import.meta.url).pathname,tls:{cert:await readFile(join(tlsDir,'cert.pem')),key:await readFile(join(tlsDir,'key.pem'))},readiness:async()=>proof});
await server.listen(httpsPort);
let browser;let result={actualDesktop:false,framebufferVerified:false,pointerRoundTripVerified:false,keyboardRoundTripVerified:false,loopbackOnly:true,productionDeployment:false};
const cap=()=>new Promise((resolve,reject)=>{const r=request(origin+api,{headers:{Authorization:'Bearer '+sessionToken},rejectUnauthorized:false},res=>{let body='';res.on('data',x=>body+=x);res.on('end',()=>resolve(JSON.parse(body)))});r.on('error',reject);r.end()});
try{
 assert.equal((await cap()).status,'unsupported','Never ready before real test');
 // Internal CI-only token tests the transport before real readiness evidence.
 // It is not handed to the app/API or logged.
 const token=mintDesktopViewerToken(signingKey,sid,Date.now()+90_000);
 browser=await chromium.launch({headless:true,executablePath:process.env.PLAYWRIGHT_EXECUTABLE_PATH||undefined,args:['--no-sandbox','--disable-dev-shm-usage','--disable-background-networking','--no-proxy-server']});
 const page=await browser.newPage({viewport:{width:1200,height:850},deviceScaleFactor:1,hasTouch:true,ignoreHTTPSErrors:true});
 await page.route('**/*',route=>{const u=new URL(route.request().url());if(u.origin!==origin&&!['data:','blob:'].includes(u.protocol))return route.abort();if(u.href===origin+prefix&&route.request().isNavigationRequest())return route.continue({headers:{...route.request().headers(),Authorization:'Bearer '+token}});return route.continue()});
 await page.goto(origin+prefix,{waitUntil:'domcontentloaded',timeout:20000});
 await page.getByText('VNC connected · input enabled',{exact:true}).waitFor({timeout:20000});
 const canvas=page.locator('#viewer canvas');await canvas.waitFor({timeout:10000});
 const dims=await canvas.evaluate(c=>({width:c.width,height:c.height}));
 assert.deepEqual(dims,{width:1024,height:650});
 // Require actual graphical pixel diversity, not only a handshake/dimensions.
 await page.waitForFunction(()=>{const c=document.querySelector('#viewer canvas');if(!c||c.width!==1024)return false;const d=c.getContext('2d').getImageData(0,0,c.width,c.height).data;const colors=new Set();for(let i=0;i<d.length;i+=1024)colors.add([d[i],d[i+1],d[i+2]].join(','));return colors.size>8},{},{timeout:16000});
 result.framebufferVerified=true;
 const coords=JSON.parse(await readFile(join(workspace,'coords.json'),'utf8'));
 const clickRemote=async(rect,touch=false)=>{const box=await canvas.boundingBox();const x=box.x+(rect.x+rect.width/2)*box.width/dims.width,y=box.y+(rect.y+rect.height/2)*box.height/dims.height;if(touch)await page.touchscreen.tap(x,y);else await page.mouse.click(x,y)};
 const note='Actual GUI keyboard '+randomBytes(4).toString('hex');
 await clickRemote(coords.entry);await page.keyboard.type(note);await clickRemote(coords.button);
 let actual='';for(let i=0;i<40;i++){try{actual=await readFile(join(workspace,'input-proof.txt'),'utf8')}catch{}if(actual===note)break;await new Promise(r=>setTimeout(r,100))}
 assert.equal(actual,note,'Actual Tk GUI did not receive pointer + keyboard and save');
 result.actualDesktop=true;result.pointerRoundTripVerified=true;result.keyboardRoundTripVerified=true;
 await page.screenshot({path:join(out,'actual-desktop-smoke.png')});
 proof={session_id:sid,protocol:'rfb',actual_desktop:true,synthetic:false,target_port:vncPort,backend_pid:backendPid,verified_at:Date.now(),width:dims.width,height:dims.height,framebuffer_verified:true,pointer_round_trip_verified:true,keyboard_round_trip_verified:true};
 assert.ok(validDesktopProof(proof,sid,vncPort));
 const ready=await cap();assert.equal(ready.status,'ready');assert.ok(ready.viewer_token);
 await writeFile(join(out,'real-host-proof-evidence.json'),JSON.stringify(proof,null,2));
 // The proof above is ephemeral CI evidence; do not reuse it for production.
 proof=null;assert.equal((await cap()).status,'unsupported');
 result.gatedReadinessVerified=true;console.log('PASS actual authorized Linux desktop framebuffer + RFB pointer/keyboard round-trip and readiness gate');
}catch(e){result.failure=String(e);console.error(String(e));process.exitCode=1}
finally{if(browser)await browser.close();await server.close();await writeFile(join(out,'real-desktop-smoke-result.json'),JSON.stringify(result,null,2))}

