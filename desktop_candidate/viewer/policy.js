/** Browser-side route lock; the production gateway independently enforces it. */
export function fixedDesktopEndpoint(raw) {
 try {
  const url=new URL(raw);
  if(url.protocol!=='https:'||url.username||url.password||url.search||url.hash)return null;
  const m=/^\/desktop\/([a-f0-9]{16,64})\/(?:index\.html)?$/.exec(url.pathname);
  if(!m)return null;
  return {sid:m[1],wsUrl:'wss://'+url.host+'/desktop/'+m[1]+'/ws'};
 }catch{return null}
}
/** Committed user text -> X11 keysyms for the actual RFB keyboard channel.
 * Explicit Send only; no implicit paste or clipboard. No arbitrary controls.
 */
export function remoteTextKeysyms(text) {
 if(typeof text!=='string'||!text.length)return [];
 const out=[];
 for(const char of [...text].slice(0,256)){
  const cp=char.codePointAt(0);
  if(cp===10){out.push(0xff0d);continue}
  if(cp===9){out.push(0xff09);continue}
  if(cp===13)continue;
  if(cp<32||cp===127||(cp>=128&&cp<160)||cp>0x10ffff||(cp>=0xd800&&cp<=0xdfff))continue;
  // Latin-1 X11 keysyms, then the standard Unicode keysym form.
  out.push(cp<=0xff?cp:(0x01000000|cp));
 }
 return out;
}

