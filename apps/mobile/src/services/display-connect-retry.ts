/** Bounded reconnect for the existing Web and Desktop viewer entrypoints.
 * Only retry transient readiness/network outcomes. Never retry a rejected,
 * unsupported or expired capability. Every attempt requests a fresh grant.
 */
export type DisplayConnectResult = {status:string};
export type DisplayConnectOptions<T extends DisplayConnectResult> = {
  request: ()=>Promise<T>;
  transient: ReadonlySet<string>;
  signal: AbortSignal;
  isCurrent: ()=>boolean;
  delays?:readonly number[];
  sleep?:(ms:number,signal:AbortSignal)=>Promise<void>;
};
function pause(ms:number,signal:AbortSignal): Promise<void>{
  return new Promise(resolve=>{
    if(signal.aborted){resolve();return;}
    const done=()=>{clearTimeout(timer);signal.removeEventListener('abort',done);resolve()};
    const timer=setTimeout(done,ms);
    signal.addEventListener('abort',done,{once:true});
  });
}
export async function connectDisplay<T extends DisplayConnectResult>(options:DisplayConnectOptions<T>):Promise<T|null>{
 const {request,transient,signal,isCurrent}=options;
 const delays=options.delays??[800,1800,3800];
 const sleep=options.sleep??pause;
 for(let attempt=0;attempt<=delays.length;attempt++){
  if(signal.aborted||!isCurrent())return null;
  const result=await request();
  if(signal.aborted||!isCurrent())return null;
  if(!transient.has(result.status)||attempt===delays.length)return result;
  await sleep(delays[attempt],signal);
 }
 return null;
}
