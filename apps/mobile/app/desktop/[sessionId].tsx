/**
 * Candidate native surface, NOT registered as an openable main display mode.
 * A real trusted desktop capability is mandatory before mounting WebView.
 */
import React,{useEffect,useMemo,useRef,useState} from 'react';
import {ActivityIndicator,Pressable,StyleSheet,Text,View} from 'react-native';
import {useLocalSearchParams,useRouter} from 'expo-router';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import {ArrowLeft,Maximize2,Minimize2,Monitor,RefreshCw,ShieldCheck} from 'lucide-react-native';
import RnWebView from 'react-native-webview';
import {Badge,Button,Card} from '../../src/components/ui';
import {useI18n} from '../../src/i18n';
import {colors,radius,spacing,typeScale,theme} from '../../src/theme';
import {useSessionStore} from '../../src/services/session-store';
import {getGatewayUrl,getSessionCredential} from '../../src/services/secure-store';
import {desktopViewerEvent,desktopViewerSource,permitsDesktopNavigation,requestDesktopCapability,type DesktopCapability,type DesktopViewerEvent} from '../../src/services/desktop-capability';
const WebView=RnWebView as unknown as React.ComponentType<any>;
export default function DesktopScreen(){
 const {sessionId}=useLocalSearchParams<{sessionId?:string}>();const sid=String(sessionId||'');
 const {isRTL:ar,t}=useI18n();const label=(a:string,e:string)=>ar?a:e;
 const {getSession}=useSessionStore();const record=getSession(sid);
 const finished=record?.phase==='closed'||record?.phase==='expired';
 const insets=useSafeAreaInsets(),router=useRouter();
 const viewerRef=useRef<any>(null);
 const [capability,setCapability]=useState<DesktopCapability|null>(null);
 const [attempt,setAttempt]=useState(0);const [full,setFull]=useState(false);
 const [event,setEvent]=useState<DesktopViewerEvent>('connecting');const [blocked,setBlocked]=useState(false);
 const retry=()=>{setCapability(null);setEvent('connecting');setBlocked(false);setAttempt(v=>v+1)};
 useEffect(()=>{
   let active=true;setCapability(null);setEvent('connecting');setBlocked(false);
   if(finished){setCapability({status:'closed',reason:'Session is closed.'});return()=>{active=false}};
   (async()=>{try{
     const [gateway,token]=await Promise.all([getGatewayUrl(),getSessionCredential(sid)]);
     const result=token?await requestDesktopCapability(gateway,sid,token):{status:'denied',reason:'Session credential missing.'} as const;
     if(active)setCapability(result);
   }catch{if(active)setCapability({status:'unreachable',reason:'Desktop capability unavailable.'})}})();
   return()=>{active=false};
 },[sid,attempt,finished]);
 const ready=capability?.status==='ready'&&capability.sessionId===sid&&!finished?capability:null;
 const source=useMemo(()=>ready?desktopViewerSource(ready):null,[ready]);
 useEffect(()=>{
   if(!ready)return;
   const duration=ready.expiresAt-Date.now();
   const timer=setTimeout(()=>{setCapability({status:'denied',reason:'Desktop viewer authorization expired.'});setEvent('denied')},Math.max(0,duration));
   return()=>clearTimeout(timer);
 },[ready]);
 const unavailable=capability&&capability.status!=='ready';
 const status=event==='connected'&&ready?label('متصل عبر VNC','VNC connected'):unavailable?label('غير متاح','Unavailable'):event==='disconnected'?label('انقطع الاتصال','Disconnected'):event==='denied'||event==='error'?label('الاتصال فشل','Connection failed'):label('جاري التحقق','Checking');
 const failureText=capability?.status==='unsupported'?label('محرك سطح المكتب الحقيقي غير متاح لهذه الجلسة.','No authorized graphical backend for this session.'):
 capability?.status==='starting'?label('في انتظار إثبات الصورة وإدخال الماوس ولوحة المفاتيح.','Awaiting verified framebuffer and pointer/keyboard input.'):
 capability?.status==='closed'?label('الجلسة انتهت.','Session is closed.'):
 label('لا يمكن فتح سطح المكتب الموثق. يمكن استخدام الطرفية.','Authenticated Desktop cannot be opened. Terminal remains available.');
 return <View style={[styles.screen,{paddingTop:insets.top,paddingBottom:insets.bottom}]}>
   <View style={styles.header}>
    <Pressable accessibilityRole="button" accessibilityLabel={t('back')} style={styles.icon} onPress={()=>router.canGoBack()?router.back():router.replace(`/display-mode/${sid}`)}><ArrowLeft size={20} color={colors.textPrimary}/></Pressable>
    <View style={{flex:1}}><Text style={styles.title}>{label('سطح المكتب','Desktop · VPS viewer')}</Text>{!full&&<Text numberOfLines={1} style={styles.meta}>{record?`${record.repo} · ${record.ref}`:sid.slice(0,8)}</Text>}</View>
    <Badge text={status} tone={event==='connected'&&ready?'success':unavailable?'neutral':'warning'}/>
    <Pressable accessibilityRole="button" accessibilityLabel={label('إعادة الاتصال','Reconnect desktop')} style={styles.icon} onPress={retry}><RefreshCw size={18} color={colors.textPrimary}/></Pressable>
    <Pressable accessibilityRole="button" accessibilityLabel={full?label('إلغاء ملء الشاشة','Exit full screen'):label('ملء الشاشة','Full screen')} style={styles.icon} onPress={()=>setFull(v=>!v)}>{full?<Minimize2 size={18} color={colors.textPrimary}/>:<Maximize2 size={18} color={colors.textPrimary}/>}</Pressable>
   </View>
   {!full&&<View style={styles.notice}><ShieldCheck size={14} color={colors.accent}/><Text style={styles.meta}>{label('عرض جلسة موثقة فقط · لا نفق عام','Authenticated session only · no public tunnel')}</Text></View>}
   {blocked&&<Text style={styles.noticeText}>{label('تم منع رابط خارج الجلسة.','Navigation outside the session was blocked.')}</Text>}
   {source&&ready&&event!=='denied'&&event!=='error'&&event!=='disconnected'&&!finished?(
    <WebView ref={viewerRef} key={`${sid}:${attempt}`} source={source} style={{flex:1,backgroundColor:colors.bg}} originWhitelist={['*']}
      onShouldStartLoadWithRequest={(e:{url:string})=>{const ok=permitsDesktopNavigation(ready,e.url);if(!ok)setBlocked(true);return ok}}
      onNavigationStateChange={(e:{url:string})=>{if(e.url!=='about:blank'&&!permitsDesktopNavigation(ready,e.url)){viewerRef.current?.stopLoading();setBlocked(true);setEvent('denied')}}}
      onOpenWindow={()=>setBlocked(true)} setSupportMultipleWindows={true} javaScriptCanOpenWindowsAutomatically={false}
      allowFileAccess={false} allowFileAccessFromFileURLs={false} allowUniversalAccessFromFileURLs={false}
      mixedContentMode="never" sharedCookiesEnabled={false} thirdPartyCookiesEnabled={false}
      javaScriptEnabled domStorageEnabled
      onHttpError={()=>setEvent('error')} onError={()=>setEvent('error')}
      onMessage={(e:{nativeEvent:{data:string;url?:string}})=>{const url=e.nativeEvent.url;if(typeof url!=='string'||!permitsDesktopNavigation(ready,url)){setBlocked(true);return}const next=desktopViewerEvent(sid,e.nativeEvent.data);if(next)setEvent(next)}}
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

