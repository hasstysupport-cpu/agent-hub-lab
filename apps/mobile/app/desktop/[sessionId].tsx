/**
 * Candidate native surface, NOT registered as an openable main display mode.
 * A real trusted desktop capability is mandatory before mounting WebView.
 */
import React,{useCallback,useEffect,useMemo,useRef,useState} from 'react';
import {ActivityIndicator,AppState,Pressable,StyleSheet,Text,View} from 'react-native';
import {useFocusEffect,useLocalSearchParams,useRouter} from 'expo-router';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import {ArrowLeft,Maximize2,Minimize2,Monitor,RefreshCw,ShieldCheck} from 'lucide-react-native';
import RnWebView from 'react-native-webview';
import {Badge,Button,Card} from '../../src/components/ui';
import {useI18n} from '../../src/i18n';
import {colors,radius,spacing,typeScale,theme} from '../../src/theme';
import {useSessionStore} from '../../src/services/session-store';
import {getGatewayUrl,getSessionCredential,getAccountScope,isAccountCurrent,subscribeAccountScope} from '../../src/services/secure-store';
import {connectDisplay} from '../../src/services/display-connect-retry';
import {desktopViewerEvent,desktopSessionViewerSource,permitsDesktopSessionNavigation,requestDesktopCapability,type DesktopCapability,type DesktopViewerEvent} from '../../src/services/desktop-capability';
import {DESKTOP_PEER_BASE,parseDesktopPeerEvent} from '../../src/services/desktop-peer';
const WebView=RnWebView as unknown as React.ComponentType<any>;
export default function DesktopScreen(){
 const {sessionId}=useLocalSearchParams<{sessionId?:string}>();const sid=String(sessionId||'');
 const {isRTL:ar,t}=useI18n();const label=(a:string,e:string)=>ar?a:e;
 const {getSession}=useSessionStore();const record=getSession(sid);
 const finished=record?.phase==='closed'||record?.phase==='expired';
 const insets=useSafeAreaInsets(),router=useRouter();
 const viewerRef=useRef<any>(null);
 const [focused,setFocused]=useState(false);
 const [foreground,setForeground]=useState(AppState.currentState==='active');
 const observedAgent=useRef({sid,agentId:record?.agentId});
 const reconnectRequired=useRef<string|null>(null);
 const activeRequest=useRef<AbortController|null>(null);
 const protocolRef=useRef<'rfb'|'webrtc'|null>(null);
 const activeViewer=useRef<string|null>(null);
 const [capability,setCapability]=useState<DesktopCapability|null>(null);
 const [attempt,setAttempt]=useState(0);const [full,setFull]=useState(false);
 const [event,setEvent]=useState<DesktopViewerEvent|'view-only'|'control'>('connecting');const [blocked,setBlocked]=useState(false);
 const stopPeer=useCallback(()=>{if(protocolRef.current==='webrtc')viewerRef.current?.injectJavaScript?.("window.dispatchEvent(new Event('pagehide')); true;")},[]);
 const revoke=useCallback((reason:string,status:'closed'|'denied'='closed')=>{
   reconnectRequired.current=sid;activeRequest.current?.abort();stopPeer();activeViewer.current=null;
   setCapability({status,reason});setEvent(status==='denied'?'denied':'disconnected');
 },[sid,stopPeer]);
 useFocusEffect(useCallback(()=>{setFocused(true);return()=>{revoke('Desktop closed when leaving its screen.');setFocused(false)}},[revoke]));
 useEffect(()=>{
   const sub=AppState.addEventListener('change',next=>{if(next!=='active')revoke('Desktop closed when leaving the foreground.');setForeground(next==='active')});
   return()=>sub.remove();
 },[revoke]);
 useEffect(()=>{
   const prev=observedAgent.current;observedAgent.current={sid,agentId:record?.agentId};
   if(prev.sid===sid&&prev.agentId&&prev.agentId!==record?.agentId)revoke('Selected agent changed.','denied');
 },[sid,record?.agentId,revoke]);
 const retry=()=>{if(!focused||!foreground)return;stopPeer();activeViewer.current=null;reconnectRequired.current=null;setCapability(null);setEvent('connecting');setBlocked(false);setAttempt(v=>v+1)};
 useEffect(()=>{
   if(!focused||!foreground||reconnectRequired.current===sid)return;
   let active=true; const abort=new AbortController();activeRequest.current=abort; let unsubscribe:(()=>void)|undefined;setCapability(null);setEvent('connecting');setBlocked(false);
   if(finished||!record?.agentId){setCapability({status:finished?'closed':'denied',reason:finished?'Session is closed.':'No selected agent for Desktop.'});return()=>{active=false;abort.abort();if(activeRequest.current===abort)activeRequest.current=null}};
   (async()=>{try{
     const scope=await getAccountScope();
     if(!active||abort.signal.aborted)return;
     if(!scope){setCapability({status:'denied',reason:'Account unavailable.'});return;}
     unsubscribe=subscribeAccountScope(next=>{if(!next||next.epoch!==scope.epoch||next.id!==scope.id){abort.abort();revoke('Account changed.','denied')}});
     const [gateway,token]=await Promise.all([getGatewayUrl(),getSessionCredential(sid)]);
     if(!active||abort.signal.aborted||!isAccountCurrent(scope))return;
     const result=token?await connectDisplay({request:()=>requestDesktopCapability(gateway,sid,token,fetch,record.agentId),transient:new Set(['starting','unreachable']),signal:abort.signal,isCurrent:()=>active&&isAccountCurrent(scope)}):{status:'denied',reason:'Session credential missing.'} as const;
     if(active&&!abort.signal.aborted&&result&&isAccountCurrent(scope))setCapability(result);
   }catch{if(active&&!abort.signal.aborted)setCapability({status:'unreachable',reason:'Desktop capability unavailable.'})}})();
   return()=>{active=false;abort.abort();unsubscribe?.();if(activeRequest.current===abort)activeRequest.current=null};
 },[sid,attempt,finished,focused,foreground,record?.agentId,revoke]);
 const ready=capability?.status==='ready'&&capability.sessionId===sid&&capability.agentId===record?.agentId&&!finished&&focused&&foreground&&reconnectRequired.current!==sid?capability:null;
 const viewerKey=ready?`${sid}:${attempt}:${ready.windowLease}:${ready.protocol==='webrtc'?ready.pair.nonce:'rfb'}`:null;
 protocolRef.current=ready?.protocol||null;activeViewer.current=viewerKey;
 const source=useMemo(()=>ready?desktopSessionViewerSource(ready,ar):null,[ready]);
 useEffect(()=>{
   if(!ready)return;
   const duration=ready.expiresAt-Date.now();
   const timer=setTimeout(()=>revoke('Desktop viewer authorization expired.','denied'),Math.max(0,duration));
   return()=>clearTimeout(timer);
 },[ready,revoke]);
 const unavailable=capability&&capability.status!=='ready';
 const status=event==='control'&&ready?label('تحكم بالنافذة','Window control'):event==='view-only'&&ready?label('صورة النافذة فقط','Window video only'):event==='connected'&&ready?label('متصل عبر VNC','VNC connected'):unavailable?label('غير متاح','Unavailable'):event==='disconnected'?label('انقطع الاتصال','Disconnected'):event==='denied'||event==='error'?label('الاتصال فشل','Connection failed'):label('جاري التحقق','Checking');
 const failureText=capability?.status==='unsupported'?label('محرك سطح المكتب الحقيقي غير متاح لهذه الجلسة.','No authorized graphical backend for this session.'):
 capability?.status==='starting'?label('في انتظار إثبات الصورة وإدخال الماوس ولوحة المفاتيح.','Awaiting verified framebuffer and pointer/keyboard input.'):
 capability?.status==='closed'?(finished?label('الجلسة انتهت.','Session is closed.'):label('اتوقف عرض النافذة. اتصل من جديد.','Window sharing stopped. Reconnect to start a fresh view.')):
 label('لا يمكن فتح سطح المكتب الموثق. يمكن استخدام الطرفية.','Authenticated Desktop cannot be opened. Terminal remains available.');
 return <View style={[styles.screen,{paddingTop:insets.top,paddingBottom:insets.bottom}]}>
   <View style={styles.header}>
    <Pressable accessibilityRole="button" accessibilityLabel={t('back')} style={styles.icon} onPress={()=>{revoke('Desktop closed by viewer.');router.canGoBack()?router.back():router.replace(`/display-mode/${sid}`)}}><ArrowLeft size={20} color={colors.textPrimary}/></Pressable>
    <View style={{flex:1}}><Text style={styles.title}>{label('سطح المكتب','Desktop')}</Text>{!full&&<Text numberOfLines={1} style={styles.meta}>{record?`${record.repo} · ${record.ref}`:sid.slice(0,8)}</Text>}</View>
    <Badge text={status} tone={(event==='connected'||event==='control'||event==='view-only')&&ready?'success':unavailable?'neutral':'warning'}/>
    <Pressable accessibilityRole="button" accessibilityLabel={label('إعادة الاتصال','Reconnect desktop')} style={styles.icon} onPress={retry}><RefreshCw size={18} color={colors.textPrimary}/></Pressable>
    <Pressable accessibilityRole="button" accessibilityLabel={full?label('إلغاء ملء الشاشة','Exit full screen'):label('ملء الشاشة','Full screen')} style={styles.icon} onPress={()=>setFull(v=>!v)}>{full?<Minimize2 size={18} color={colors.textPrimary}/>:<Maximize2 size={18} color={colors.textPrimary}/>}</Pressable>
   </View>
   {!full&&<View style={styles.notice}><ShieldCheck size={14} color={colors.accent}/><Text style={styles.meta}>{label('عرض جلسة موثقة فقط · لا نفق عام','Authenticated session only · no public tunnel')}</Text></View>}
   {blocked&&<Text style={styles.noticeText}>{label('تم منع رابط خارج الجلسة.','Navigation outside the session was blocked.')}</Text>}
   {source&&ready&&event!=='denied'&&event!=='error'&&event!=='disconnected'&&!finished?(
    <WebView ref={viewerRef} key={viewerKey||sid} source={source} style={{flex:1,backgroundColor:colors.bg}} originWhitelist={['*']}
      onShouldStartLoadWithRequest={(e:{url:string})=>{if(activeViewer.current!==viewerKey)return false;const ok=permitsDesktopSessionNavigation(ready,e.url);if(!ok){setBlocked(true);revoke('Blocked unexpected Desktop navigation.','denied')}return ok}}
      onNavigationStateChange={(e:{url:string})=>{if(activeViewer.current!==viewerKey)return;if(e.url!=='about:blank'&&!permitsDesktopSessionNavigation(ready,e.url)){viewerRef.current?.stopLoading();setBlocked(true);revoke('Blocked unexpected Desktop navigation.','denied')}}}
      onOpenWindow={()=>{if(activeViewer.current!==viewerKey)return;setBlocked(true);revoke('Blocked unexpected Desktop popup.','denied')}} setSupportMultipleWindows={false} javaScriptCanOpenWindowsAutomatically={false}
      allowFileAccess={false} allowFileAccessFromFileURLs={false} allowUniversalAccessFromFileURLs={false}
      mixedContentMode="never" sharedCookiesEnabled={false} thirdPartyCookiesEnabled={false}
      javaScriptEnabled domStorageEnabled={ready.protocol==='rfb'} cacheEnabled={ready.protocol==='rfb'} allowsInlineMediaPlayback mediaPlaybackRequiresUserAction={false}
      onHttpError={()=>{if(activeViewer.current===viewerKey)revoke('Desktop HTTP error.','denied')}} onError={()=>{if(activeViewer.current===viewerKey)revoke('Desktop transport error.','denied')}}
      onMessage={(e:{nativeEvent:{data:string;url?:string}})=>{if(activeViewer.current!==viewerKey)return;const url=e.nativeEvent.url;if(typeof url!=='string'||!permitsDesktopSessionNavigation(ready,url)){setBlocked(true);revoke('Blocked unexpected Desktop message origin.','denied');return}if(ready.protocol==='webrtc'){
         if(url!==DESKTOP_PEER_BASE)return;
         const next=parseDesktopPeerEvent(ready.pair,e.nativeEvent.data);
         if(next==='control')setEvent('control');
         else if(next==='view')setEvent(prev=>prev==='control'?prev:'view-only');
         else if(next==='closed'||next==='denied'||next==='failed'){revoke('Window peer ended.',next==='denied'?'denied':'closed')}
         return;
       }const next=desktopViewerEvent(sid,e.nativeEvent.data);if(next==='disconnected'||next==='denied'||next==='error')revoke('Desktop viewer ended.',next==='denied'?'denied':'closed');else if(next)setEvent(next)}}
    />
   ):!capability?<View style={styles.center}><ActivityIndicator color={colors.brand}/><Text style={styles.meta}>{label('التحقق من محرك العرض...','Verifying desktop backend…')}</Text></View>:
   <View style={styles.center}><Card><View style={styles.mark}><Monitor size={26} color={colors.accent}/></View><Text style={styles.title}>{ready?label('انقطع العرض','Desktop disconnected'):label('سطح المكتب غير متاح','Desktop unavailable')}</Text><Text style={styles.meta}>{ready?label('اضغط إعادة الاتصال للتحقق من الجلسة.','Reconnect to verify this session.'):failureText}</Text><Button title={label('تحقق من جديد','Check again')} onPress={retry} style={{marginTop:spacing.md}}/><Button title={label('اختيار عرض آخر','Choose another view')} variant="secondary" onPress={()=>router.replace(`/display-mode/${sid}`)} style={{marginTop:spacing.sm}}/></Card></View>}
 </View>
}
const styles=StyleSheet.create({
 screen:{flex:1,backgroundColor:colors.bg},header:{flexDirection:'row',alignItems:'center',gap:spacing.xs,padding:spacing.sm,borderBottomWidth:1,borderColor:colors.border},
 icon:{width:44,height:44,alignItems:'center',justifyContent:'center',borderRadius:radius.md,backgroundColor:colors.surface},
 title:{fontFamily:theme.fonts.interfaceBold,color:colors.textPrimary,fontSize:typeScale.h3},meta:{fontFamily:theme.fonts.interface,color:colors.textSecondary,fontSize:typeScale.micro,lineHeight:18},
 notice:{flexDirection:'row',alignItems:'center',gap:spacing.xs,padding:spacing.sm},noticeText:{color:colors.warning,padding:spacing.sm,fontSize:typeScale.caption},
 center:{flex:1,justifyContent:'center',padding:spacing.lg,gap:spacing.sm},mark:{backgroundColor:colors.surfaceElevated,borderRadius:radius.md,padding:spacing.md,alignSelf:'flex-start',marginBottom:spacing.sm},
});

