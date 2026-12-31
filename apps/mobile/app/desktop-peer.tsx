/** Independent pairing for an owner-authorized graphical application window. */
import React,{useEffect,useMemo,useRef,useState} from 'react';
import {Alert,Pressable,ScrollView,StyleSheet,Text,TextInput,View} from 'react-native';
import {useRouter} from 'expo-router';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import {ArrowLeft,Monitor,ShieldCheck,Unplug} from 'lucide-react-native';
import RnWebView from 'react-native-webview';
import {Badge,Button,Card} from '../src/components/ui';
import {useI18n} from '../src/i18n';
import {colors,radius,spacing,typeScale,theme} from '../src/theme';
import {DESKTOP_PEER_BASE,desktopPeerDocument,parseDesktopPair,parseDesktopPeerEvent,permitsDesktopPeerNavigation,type DesktopPair,type PeerState} from '../src/services/desktop-peer';
const WebView=RnWebView as unknown as React.ComponentType<any>;
export default function DesktopPeerScreen(){
 const router=useRouter(),insets=useSafeAreaInsets(),{isRTL:ar,t}=useI18n();
 const label=(arabic:string,english:string)=>ar?arabic:english;
 const [address,setAddress]=useState(''),[credential,setCredential]=useState('');
 const [pair,setPair]=useState<DesktopPair|null>(null),[state,setState]=useState<PeerState>('closed'),[error,setError]=useState('');
 const ref=useRef<any>(null);
 const close=(reason:PeerState='closed')=>{ref.current?.stopLoading?.();setPair(null);setCredential('');setState(reason)};
 useEffect(()=>{if(!pair)return;const timer=setTimeout(()=>close('closed'),Math.max(0,pair.expiresAt-Date.now()));return()=>clearTimeout(timer)},[pair]);
 const document=useMemo(()=>pair?{html:desktopPeerDocument(pair,ar),baseUrl:DESKTOP_PEER_BASE}:null,[pair,ar]);
 const begin=()=>{
  const candidate=parseDesktopPair(address,credential);
  if(!candidate){setError(label('العنوان أو كود المشاهدة غير صالح. استخدم WSS ونفس الكود القصير من المضيف.','Invalid WSS address or short-lived viewer pairing token.'));return;}
  Alert.alert(label('هل هذا مضيفك المصرح به؟','Is this your authorized host?'),
   label('سيتم الاتصال بعنوان الإشارة التالي فقط. لن تُرسل بيانات GitHub أو جلسة Agent Hub. تأكد أنك اخترت نافذة التطبيق على الجهاز المضيف.','Only the following signaling address will be contacted. GitHub and Agent Hub session credentials are not sent. Confirm that you selected the application window on your authorized host.')+'\n'+candidate.endpoint,
   [{text:label('إلغاء','Cancel'),style:'cancel'},{text:label('اتصال','Connect'),onPress:()=>{
    if(Date.now()>=candidate.expiresAt){setError(label('انتهت صلاحية الكود.','Pairing token expired.'));return;}
    setError('');setCredential('');setState('connecting');setPair(candidate);
   }}]);
 };
 const status=state==='control'?label('تحكم بالنافذة','Window control channel'):state==='view'?label('صورة النافذة وصلت','Window video received'):state==='waiting'?label('في انتظار المضيف','Waiting for host'):state==='authenticated'||state==='negotiating'||state==='connecting'?label('جاري الاتصال','Connecting'):state==='denied'?label('تم رفض الاتصال','Connection denied'):state==='failed'?label('تعذر الاتصال','Connection failed'):label('غير متصل','Disconnected');
 return <View style={[styles.screen,{paddingTop:insets.top,paddingBottom:insets.bottom}]}>
  <View style={styles.header}>
   <Pressable accessibilityRole="button" accessibilityLabel={t('back')} style={styles.icon} onPress={()=>{close();router.canGoBack()?router.back():router.replace('/')}}><ArrowLeft size={20} color={colors.textPrimary}/></Pressable>
   <View style={{flex:1}}><Text style={styles.title}>{label('Desktop Peer','Desktop Peer')}</Text><Text style={styles.meta}>{label('نافذة تطبيق مصرح بها','Authorized application window')}</Text></View>
   <Badge text={status} tone={state==='control'||state==='view'?'success':pair?'warning':'neutral'}/>
   {pair&&<Pressable accessibilityRole="button" accessibilityLabel={label('قطع الاتصال','Disconnect')} style={styles.icon} onPress={()=>close()}><Unplug size={20} color={colors.textPrimary}/></Pressable>}
  </View>
  {pair&&document?<View style={{flex:1}}>
   <WebView ref={ref} key={pair.nonce} source={document} style={{flex:1,backgroundColor:colors.bg}}
    originWhitelist={['*']} onShouldStartLoadWithRequest={(e:{url:string})=>{const ok=permitsDesktopPeerNavigation(e.url);if(!ok)close('denied');return ok}}
    onNavigationStateChange={(e:{url:string})=>{if(!permitsDesktopPeerNavigation(e.url))close('denied')}}
    onOpenWindow={()=>close('denied')} javaScriptCanOpenWindowsAutomatically={false} setSupportMultipleWindows={false}
    allowFileAccess={false} allowFileAccessFromFileURLs={false} allowUniversalAccessFromFileURLs={false} mixedContentMode="never"
    sharedCookiesEnabled={false} thirdPartyCookiesEnabled={false} cacheEnabled={false} domStorageEnabled={false}
    javaScriptEnabled allowsInlineMediaPlayback mediaPlaybackRequiresUserAction={false}
    onMessage={(e:{nativeEvent:{url?:string;data:string}})=>{
      if(e.nativeEvent.url!==DESKTOP_PEER_BASE)return;
      const next=parseDesktopPeerEvent(pair,e.nativeEvent.data);
      if(next==='closed'||next==='denied'||next==='failed'){close(next);return;}if(next)setState(next);
    }} onError={()=>close('failed')} onHttpError={()=>close('failed')}/>
  </View>:<ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
   <Card><View style={styles.marker}><Monitor size={27} color={colors.accent}/></View>
    <Text style={styles.title}>{label('اتصل بنافذة وكيل على جهازك','Connect to an agent window on your host')}</Text>
    <Text style={styles.meta}>{label('شغّل مضيف Desktop المتوافق على جهاز تملكه ووافق على مشاركة نافذة واحدة. أدخل عنوان الإشارة الآمن وكود المشاهدة القصير. لا يعمل هذا المسار على مشغلات GitHub Actions.','Run the compatible Desktop host on a computer you own and approve sharing one application window. Enter its secure signaling address and short-lived viewer token. This mode is not for GitHub Actions runners.')}</Text>
    <View style={styles.notice}><ShieldCheck size={17} color={colors.accent}/><Text style={[styles.meta,{flex:1}]}>{label('الكود لا يُحفظ. التحكم متاح فقط لو المضيف يطبق تحكمًا مقيدًا بالنافذة المختارة.','Token is not saved. Control is enabled only when the host declares a window-scoped input adapter and the control channel responds.')}</Text></View>
    <Text style={styles.label}>{label('عنوان الإشارة WSS','WSS signaling endpoint')}</Text>
    <TextInput value={address} onChangeText={setAddress} autoCapitalize="none" autoCorrect={false} placeholder="wss://your-host.example/signal" placeholderTextColor={colors.textMuted} style={styles.input}/>
    <Text style={styles.label}>{label('كود المشاهدة المؤقت','Temporary viewer token')}</Text>
    <TextInput value={credential} onChangeText={setCredential} secureTextEntry autoCapitalize="none" autoCorrect={false} placeholder={label('Viewer token','Viewer token')} placeholderTextColor={colors.textMuted} style={styles.input}/>
    {error?<Text style={styles.error}>{error}</Text>:null}
    {(state==='failed'||state==='denied')?<Text style={styles.error}>{status}. {label('راجع عنوان المضيف وصلاحية الكود وتوافق WebRTC.','Check host address, token lifetime and WebRTC compatibility.')}</Text>:null}
    <Button title={label('اتصال آمن','Connect securely')} onPress={begin} disabled={!address.trim()||!credential.trim()} style={{marginTop:spacing.md}}/>
   </Card><Text style={styles.meta}>{label('يتطلب مضيفًا حقيقيًا معتمدًا واتصال ICE متاحًا. ليس جهازًا افتراضيًا أو محاكاة سطح مكتب، ولا يطلب إذن الكاميرا أو الميكروفون.','Requires a real authorized host and available ICE route. This does not create a VM or simulate a desktop; it never requests camera or microphone access.')}</Text>
  </ScrollView>}
 </View>
}
const styles=StyleSheet.create({screen:{flex:1,backgroundColor:colors.bg},header:{flexDirection:'row',alignItems:'center',gap:spacing.xs,padding:spacing.sm,borderBottomWidth:1,borderColor:colors.border},icon:{width:44,height:44,alignItems:'center',justifyContent:'center',borderRadius:radius.md,backgroundColor:colors.surface},title:{fontFamily:theme.fonts.interfaceBold,color:colors.textPrimary,fontSize:typeScale.h3},meta:{fontFamily:theme.fonts.interface,color:colors.textSecondary,fontSize:typeScale.caption,lineHeight:20,marginTop:spacing.xs},scroll:{padding:spacing.lg,gap:spacing.md},marker:{backgroundColor:colors.surfaceElevated,padding:spacing.md,alignSelf:'flex-start',borderRadius:radius.md,marginBottom:spacing.sm},notice:{flexDirection:'row',gap:spacing.sm,alignItems:'center',marginTop:spacing.md},label:{fontFamily:theme.fonts.interfaceSemiBold,color:colors.textPrimary,fontSize:typeScale.caption,marginTop:spacing.md},input:{color:colors.textPrimary,backgroundColor:colors.bgSecondary,borderWidth:1,borderColor:colors.border,borderRadius:radius.md,padding:spacing.md,marginTop:spacing.xs,fontSize:typeScale.caption},error:{color:colors.error,fontSize:typeScale.caption,marginTop:spacing.sm}});
