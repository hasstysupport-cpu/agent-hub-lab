/** Independent pairing for an owner-authorized graphical OpenCode page. */
import React,{useEffect,useMemo,useRef,useState} from 'react';
import {AppState,Alert,Pressable,ScrollView,StyleSheet,Text,TextInput,View} from 'react-native';
import {useRouter} from 'expo-router';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import {ArrowLeft,Monitor,ShieldCheck,Unplug} from 'lucide-react-native';
import RnWebView from 'react-native-webview';
import {Badge,Button,Card} from '../src/components/ui';
import {useI18n} from '../src/i18n';
import {colors,radius,spacing,typeScale,theme} from '../src/theme';
import {WEB_PEER_BASE,webPeerDocument,parseWebPair,parseWebPeerEvent,permitsWebPeerNavigation,type WebPair,type PeerState} from '../src/services/web-peer';
const WebView=RnWebView as unknown as React.ComponentType<any>;
export default function WebPeerScreen(){
 const router=useRouter(),insets=useSafeAreaInsets(),{isRTL:ar,t}=useI18n();
 const label=(arabic:string,english:string)=>ar?arabic:english;
 const [address,setAddress]=useState(''),[credential,setCredential]=useState('');
 const [pair,setPair]=useState<WebPair|null>(null),[state,setState]=useState<PeerState>('closed'),[error,setError]=useState('');
 const ref=useRef<any>(null);
 const close=(reason:PeerState='closed')=>{ref.current?.stopLoading?.();setPair(null);setCredential('');setState(reason)};
 useEffect(()=>{if(!pair)return;const timer=setTimeout(()=>close('closed'),Math.max(0,pair.expiresAt-Date.now()));return()=>clearTimeout(timer)},[pair]);
 useEffect(()=>{if(!pair)return;const sub=AppState.addEventListener("change",s=>{if(s!=="active")close()});return()=>sub.remove()},[pair]);
 const document=useMemo(()=>pair?{html:webPeerDocument(pair,ar),baseUrl:WEB_PEER_BASE}:null,[pair]);
 const begin=()=>{
  const candidate=parseWebPair(address,credential);
  if(!candidate){setError(label('العنوان أو كود المشاهدة غير صالح. استخدم WSS ونفس الكود القصير من المضيف.','Invalid WSS address or short-lived viewer pairing token.'));return;}
  Alert.alert(label('هل هذا مضيفك المصرح به؟','Is this your authorized host?'),
   label('سيتم الاتصال بعنوان الإشارة التالي فقط. لن تُرسل بيانات GitHub أو جلسة Agent Hub. تأكد أنك اخترت صفحة OpenCode على الجهاز المضيف.','Only the following signaling address will be contacted. GitHub and Agent Hub session credentials are not sent. Confirm that you selected the OpenCode page on your authorized host.')+'\n'+candidate.endpoint,
   [{text:label('إلغاء','Cancel'),style:'cancel'},{text:label('اتصال','Connect'),onPress:()=>{
    if(Date.now()>=candidate.expiresAt){setError(label('انتهت صلاحية الكود.','Pairing token expired.'));return;}
    setError('');setCredential('');setState('connecting');setPair(candidate);
   }}]);
 };
 const status=state==='control'?label('لمس وتمرير محدود','Restricted tap/scroll channel'):state==='view'?label('صورة الصفحة وصلت','Page video received'):state==='waiting'?label('في انتظار المضيف','Waiting for host'):state==='authenticated'||state==='negotiating'||state==='connecting'?label('جاري الاتصال','Connecting'):state==='denied'?label('تم رفض الاتصال','Connection denied'):state==='failed'?label('تعذر الاتصال','Connection failed'):label('غير متصل','Disconnected');
 return <View style={[styles.screen,{paddingTop:insets.top,paddingBottom:insets.bottom}]}>
  <View style={styles.header}>
   <Pressable accessibilityRole="button" accessibilityLabel={t('back')} style={styles.icon} onPress={()=>{close();router.canGoBack()?router.back():router.replace('/')}}><ArrowLeft size={20} color={colors.textPrimary}/></Pressable>
   <View style={{flex:1}}><Text style={styles.title}>{label('Web Peer β','Web Peer β')}</Text><Text style={styles.meta}>{label('صفحة OpenCode مصرح بها','Authorized OpenCode page')}</Text></View>
   <Badge text={status} tone={state==='control'||state==='view'?'success':pair?'warning':'neutral'}/>
   {pair&&<Pressable accessibilityRole="button" accessibilityLabel={label('قطع الاتصال','Disconnect')} style={styles.icon} onPress={()=>close()}><Unplug size={20} color={colors.textPrimary}/></Pressable>}
  </View>
  {pair&&document?<View style={{flex:1}}>
   <WebView ref={ref} key={pair.nonce} source={document} style={{flex:1,backgroundColor:colors.bg}}
    originWhitelist={['*']} onShouldStartLoadWithRequest={(e:{url:string})=>{const ok=permitsWebPeerNavigation(e.url);if(!ok)close('denied');return ok}}
    onNavigationStateChange={(e:{url:string})=>{if(!permitsWebPeerNavigation(e.url))close('denied')}}
    onOpenWindow={()=>close('denied')} javaScriptCanOpenWindowsAutomatically={false} setSupportMultipleWindows={false}
    allowFileAccess={false} allowFileAccessFromFileURLs={false} allowUniversalAccessFromFileURLs={false} mixedContentMode="never"
    sharedCookiesEnabled={false} thirdPartyCookiesEnabled={false} cacheEnabled={false} domStorageEnabled={false}
    javaScriptEnabled allowsInlineMediaPlayback mediaPlaybackRequiresUserAction={false}
    onMessage={(e:{nativeEvent:{url?:string;data:string}})=>{
      if(e.nativeEvent.url!==WEB_PEER_BASE)return;
      const next=parseWebPeerEvent(pair,e.nativeEvent.data);
      if(next==='closed'||next==='denied'||next==='failed'){close(next);return;}if(next)setState(next);
    }} onError={()=>close('failed')} onHttpError={()=>close('failed')}/>
  </View>:<ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
   <Card><View style={styles.marker}><Monitor size={27} color={colors.accent}/></View>
    <Text style={styles.title}>{label('اتصل بصفحة OpenCode على جهازك','Connect to an OpenCode page on your host')}</Text>
    <Text style={styles.meta}>{label('شغّل مضيف Web OpenCode المتوافق على جهاز تملكه ووافق على مشاركة صفحة OpenCode واحدة. أدخل عنوان الإشارة الآمن وكود المشاهدة القصير. لا يعمل هذا المسار على مشغلات GitHub Actions.','Run the compatible Web OpenCode host on a computer you own and approve sharing one OpenCode page. Enter its secure signaling address and short-lived viewer token. This mode is not for GitHub Actions runners.')}</Text>
    <View style={styles.notice}><ShieldCheck size={17} color={colors.accent}/><Text style={[styles.meta,{flex:1}]}>{label('الكود لا يُحفظ. التحكم مقيد باللمس والتمرير فقط. لا إدخال نص أو أسرار.','Token is not saved. Tap and scroll only. No typing, submitting tasks or secrets.')}</Text></View>
    <Text style={styles.label}>{label('عنوان الإشارة WSS','WSS signaling endpoint')}</Text>
    <TextInput value={address} onChangeText={setAddress} autoCapitalize="none" autoCorrect={false} placeholder="wss://your-host.example/signal" placeholderTextColor={colors.textMuted} style={styles.input}/>
    <Text style={styles.label}>{label('كود المشاهدة المؤقت','Temporary viewer token')}</Text>
    <TextInput value={credential} onChangeText={setCredential} secureTextEntry autoCapitalize="none" autoCorrect={false} placeholder={label('Viewer token','Viewer token')} placeholderTextColor={colors.textMuted} style={styles.input}/>
    {error?<Text style={styles.error}>{error}</Text>:null}
    {(state==='failed'||state==='denied')?<Text style={styles.error}>{status}. {label('راجع عنوان المضيف وصلاحية الكود وتوافق WebRTC.','Check host address, token lifetime and WebRTC compatibility.')}</Text>:null}
    <Button title={label('اتصال آمن','Connect securely')} onPress={begin} disabled={!address.trim()||!credential.trim()} style={{marginTop:spacing.md}}/>
   </Card><Text style={styles.meta}>{label('نسخة تجريبية غير مختبرة على Android. المضيف المحلي المثبت يدعم loopback فقط حاليا؛ يلزم مضيف متوافق يدعم اتصال ICE. تحتاج كودين جديدين بعد كل قطع اتصال.','Experimental; Android not verified. The tested local host supports loopback ICE only, so a compatible authorized remote host is still required. Both peers need fresh tickets after disconnect.')}</Text>
  </ScrollView>}
 </View>
}
const styles=StyleSheet.create({screen:{flex:1,backgroundColor:colors.bg},header:{flexDirection:'row',alignItems:'center',gap:spacing.xs,padding:spacing.sm,borderBottomWidth:1,borderColor:colors.border},icon:{width:44,height:44,alignItems:'center',justifyContent:'center',borderRadius:radius.md,backgroundColor:colors.surface},title:{fontFamily:theme.fonts.interfaceBold,color:colors.textPrimary,fontSize:typeScale.h3},meta:{fontFamily:theme.fonts.interface,color:colors.textSecondary,fontSize:typeScale.caption,lineHeight:20,marginTop:spacing.xs},scroll:{padding:spacing.lg,gap:spacing.md},marker:{backgroundColor:colors.surfaceElevated,padding:spacing.md,alignSelf:'flex-start',borderRadius:radius.md,marginBottom:spacing.sm},notice:{flexDirection:'row',gap:spacing.sm,alignItems:'center',marginTop:spacing.md},label:{fontFamily:theme.fonts.interfaceSemiBold,color:colors.textPrimary,fontSize:typeScale.caption,marginTop:spacing.md},input:{color:colors.textPrimary,backgroundColor:colors.bgSecondary,borderWidth:1,borderColor:colors.border,borderRadius:radius.md,padding:spacing.md,marginTop:spacing.xs,fontSize:typeScale.caption},error:{color:colors.error,fontSize:typeScale.caption,marginTop:spacing.sm}});

