/** Only a scoped gateway credential, never the original client token, reaches
 * the Android native isolated profile. Unsupported devices fail closed. */
import {NativeModules,Platform,UIManager,requireNativeComponent,type ViewProps} from 'react-native';
import type {NativeSyntheticEvent} from 'react-native';
import {embeddedDisplayTarget,validDisplaySessionId} from './embedded-display';
type NativeSource={url:string;token:string;sid:string};
type NativeState={state:'loading'|'loaded'|'blocked'|'denied'|'unsupported'|'httpError'|'networkError';status:number;progress:number};
type NativeProps=ViewProps & {source:NativeSource;onPreviewState:(event:NativeSyntheticEvent<NativeState>)=>void};
export function nativePreviewSupported():boolean{
 try{return Platform.OS==='android'&&NativeModules.AgentHubWebPreviewStatus?.available===true&&!!UIManager.getViewManagerConfig('AgentHubIsolatedPreview')}catch{return false}
}
export const IsolatedPreview = nativePreviewSupported()?requireNativeComponent<NativeProps>('AgentHubIsolatedPreview'):null;
export type PreviewCapability={status:'ready';source:NativeSource;expiresAt:number;version:string}|{status:'waiting'|'authorization'|'invalid'|'network'|'unsupported'};
export async function requestIsolatedPreview(gateway:string,sid:string,clientToken:string,fetcher:typeof fetch=fetch):Promise<PreviewCapability>{
 const target=embeddedDisplayTarget(gateway,sid);
 if(!target||!validDisplaySessionId(sid)||!clientToken||/[\r\n]/.test(clientToken))return {status:'invalid'};
 const url=target.origin+'/api/sessions/'+sid+'/web-preview';
 const controller=new AbortController();const timer=setTimeout(()=>controller.abort(),16000);
 try{
  const res=await fetcher(url,{method:'POST',headers:{Authorization:'Bearer '+clientToken,Accept:'application/json'},redirect:'error',cache:'no-store',signal:controller.signal});
  if(res.redirected||(res.url&&res.url!==url))return {status:'authorization'};
  if(res.status===401||res.status===403)return {status:'authorization'};
  if([404,501,503].includes(res.status))return {status:'waiting'};
  if(!res.ok)return {status:'network'};
  const body=await res.text();if(body.length>16384)return {status:'invalid'};
  const data=JSON.parse(body) as Record<string,unknown>,expiry=data.expires_at;
  if(data.schema!==1||data.session_id!==sid||data.status!=='ready'||data.provider!=='opencode'||typeof data.version!=='string'||!/^\d+\.\d+\.\d+$/.test(data.version)||typeof expiry!=='number'||!Number.isSafeInteger(expiry)||expiry<=Date.now()||expiry>Date.now()+15*60_000||typeof data.viewer_token!=='string'||data.viewer_token===clientToken||data.viewer_token.length<32||data.viewer_token.length>8192||!/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(data.viewer_token))return {status:'invalid'};
  return {status:'ready',source:{url:target.url,token:data.viewer_token,sid},expiresAt:expiry,version:data.version};
 }catch{return {status:'network'}}finally{clearTimeout(timer)}
}
export async function isolatedGatewayEnabled(gateway:string):Promise<boolean>{
 try{const u=new URL(gateway);if(u.protocol!=='https:'||u.username||u.password||u.search||u.hash||(u.pathname!=='/'&&u.pathname!==''))return false;
 const res=await fetch(u.origin+'/health',{redirect:'error',cache:'no-store'});if(!res.ok||res.redirected)return false;
 const data=await res.json();return data?.isolated_web_preview===true;}catch{return false}
}

