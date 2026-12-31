import React,{useEffect,useState} from 'react';
import {View,Text,Pressable,TextInput,StyleSheet} from 'react-native';
import {useLocalSearchParams,useRouter} from 'expo-router';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import {setStringAsync} from 'expo-clipboard';
import {useI18n} from '../../src/i18n';
import {colors,spacing,radius} from '../../src/theme';
import {WorkspaceFilesPanel, type WorkspaceFilesTransport} from '../../src/components/WorkspaceFilesPanel';
import {currentFileCapability,subscribeFileCapabilities} from '../../src/services/workspace-file-capability';
export default function Files(){
 const router=useRouter(),insets=useSafeAreaInsets(),{isRTL}=useI18n();
 const params=useLocalSearchParams<{sessionId?:string}>();
 const sid=typeof params.sessionId==='string'?params.sessionId:'';
 const tr=(en:string,ar:string)=>isRTL?ar:en;
 const [transport,setTransport]=useState<WorkspaceFilesTransport|null>(null),[draft,setDraft]=useState('');
 useEffect(()=>{
  const refresh=()=>{const current=currentFileCapability(sid);setTransport(current);if(!current)setDraft('');};
  const off=subscribeFileCapabilities(refresh);refresh();return off;
 },[sid]);
 // Synchronous lookup prevents rendering a stale previous route capability.
 const live=transport&&currentFileCapability(sid)===transport?transport:null;
 return <View style={[styles.screen,{paddingTop:insets.top+spacing.md,paddingBottom:insets.bottom+spacing.md}]}>
  <Pressable accessibilityRole="button" onPress={()=>router.back()}><Text style={styles.back}>{tr('‹ Back','‹ رجوع')}</Text></Pressable>
  {!live?<View style={styles.card}>
   <Text style={styles.title}>{tr('Project file manager unavailable','مدير ملفات المشروع غير متاح')}</Text>
   <Text style={styles.note}>{tr('Requires an authenticated, paired development host with file access. Normal GitHub Actions sessions do not provide this feature.','يتطلب مضيف تطوير مقترن ومصادق عليه مع صلاحية الملفات. جلسات GitHub Actions العادية لا تدعم الميزة.')}</Text>
   <Text style={styles.note}>{tr('No GitHub token, arbitrary URL or agent credentials can enable file access.','لا يمكن تفعيل الوصول للملفات باستخدام توكن GitHub أو رابط عشوائي أو بيانات دخول الوكيل.')}</Text>
  </View>:<>
   <Text style={styles.note}>{tr('Experimental · File names currently support ASCII letters, digits, dots, dashes and underscores only.','تجريبي · أسماء الملفات تدعم حاليًا الحروف الإنجليزية والأرقام والنقطة والشرطة والشرطة السفلية فقط.')}</Text>
   <WorkspaceFilesPanel key={sid} transport={live} rtl={isRTL} onInsertPath={literal=>setDraft(v=>v?v+'\n'+literal:literal)}/>
   {draft?<View style={styles.card}><Text style={styles.note}>{tr('Review selected paths. Copy to your agent manually; nothing is sent automatically.','راجع المسارات المختارة وانسخها إلى الوكيل يدويًا؛ لا يتم إرسال أي شيء تلقائيًا.')}</Text><TextInput value={draft} onChangeText={setDraft} multiline style={styles.input}/><Pressable accessibilityRole="button" onPress={()=>void setStringAsync(draft)}><Text style={styles.back}>{tr('Copy paths','نسخ المسارات')}</Text></Pressable></View>:null}
  </>}
 </View>;
}
const styles=StyleSheet.create({
 screen:{flex:1,backgroundColor:colors.bg,paddingHorizontal:spacing.md},
 back:{color:colors.brand,fontSize:16,paddingVertical:spacing.sm},
 card:{backgroundColor:colors.surface,borderRadius:radius.md,padding:spacing.md,marginVertical:spacing.sm},
 title:{color:colors.textPrimary,fontSize:20,fontWeight:'600'},
 note:{color:colors.textSecondary,fontSize:13,lineHeight:20,marginVertical:spacing.xs},
 input:{color:colors.textPrimary,borderColor:colors.border,borderWidth:1,padding:spacing.sm,borderRadius:radius.sm},
});
