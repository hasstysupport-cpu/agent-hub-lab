import React, { useCallback, useRef, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Clock, GitBranch, Plus, Search, TerminalSquare, RefreshCw, Settings2, Play, History, List } from 'lucide-react-native';
import { SessionRename } from './SessionRename';
import { Badge, Button, Card, Row, SectionTitle } from './ui';
import { useI18n } from '../i18n';
import { colors, radius, spacing, theme, typeScale } from '../theme';
import { mobileAgentName } from '../catalog/mobile-launch';
import { loadSessions, type SessionRow } from '../services/data';
import { useSessionStore, type SessionRecord } from '../services/session-store';
import { confirmedEndPatch, matchesSession, sessionOpenRoute, stateForRecord, type LiveState } from '../services/session-lifecycle';
import { fetchSessionState } from '../services/session-manager';

type Filter='open'|'history'|'all';
const words: Record<LiveState,[string,string]> = {checking:['Checking…','جاري التحقق…'],online:['Runner online','المشغّل متصل'],waiting:['Starting / queued','قيد البدء / الانتظار'],offline:['Runner offline','المشغّل غير متصل'],unknown:['Status unverified','الحالة غير مؤكدة'],closed:['Ended','منتهية'],expired:['Expired','انتهت صلاحيتها']};
export function liveLabel(s:LiveState,rtl:boolean){return words[s][rtl?1:0];}
export function stateTone(s:LiveState):'success'|'neutral'|'warning' {return s==='online'?'success':s==='closed'||s==='expired'?'neutral':'warning';}
export function SessionsManager({initialFilter='open'}:{initialFilter?:Filter}){
  const { isRTL }=useI18n(); const router=useRouter(); const insets=useSafeAreaInsets();
  const { sessions,hydrated,updateSession }=useSessionStore();
  const [filter,setFilter]=useState<Filter>(initialFilter); const [search,setSearch]=useState('');
  const [observations,setObservations]=useState<Record<string,LiveState>>({});
  const [cloud,setCloud]=useState<SessionRow[]|null>(null); const [cloudError,setCloudError]=useState(false);
  const [refreshing,setRefreshing]=useState(false);
  const generation=useRef(0); const snapshot=useRef(sessions); snapshot.current=sessions;
  const tr=(en:string,ar:string)=>isRTL?ar:en;
  const refresh=useCallback(async (includeCloud=false)=>{
    const epoch=++generation.current;
    const records=snapshot.current.filter(r=>!['closed','expired'].includes(stateForRecord(r)));
    // Network calls are bounded and never open new PTYs or dispatch a workflow.
    for(let i=0;i<records.length;i+=6){
      const batch=records.slice(i,i+6);
      const statuses=await Promise.all(batch.map(fetchSessionState));
      if(epoch!==generation.current)return;
      setObservations(prev=>({...prev,...Object.fromEntries(batch.map((r,j)=>[r.sid,statuses[j]]))}));
      for(let j=0;j<batch.length;j++){const patch=confirmedEndPatch(statuses[j],batch[j],Date.now()); if(patch)await updateSession(batch[j].sid,patch);}
    }
    if(includeCloud){
      try {const rows=await loadSessions(); if(epoch===generation.current){setCloud(rows);setCloudError(false);}}
      catch {if(epoch===generation.current){setCloudError(true);}}
    }
  },[updateSession]);
  useFocusEffect(useCallback(()=>{
    if(!hydrated)return;
    setObservations({});
    let stopped=false; let timer:ReturnType<typeof setTimeout>;
    const tick=async(first=false)=>{await refresh(first);if(!stopped)timer=setTimeout(()=>void tick(),15000);};
    void tick(true);
    return()=>{stopped=true;generation.current++;clearTimeout(timer);};
  },[refresh,hydrated]));
  const state=(r:SessionRecord)=>stateForRecord(r,observations[r.sid]);
  const ended=(r:SessionRecord)=>['closed','expired'].includes(state(r));
  const open=sessions.filter(r=>!ended(r)); const history=sessions.filter(ended);
  const rows=(filter==='open'?open:filter==='history'?history:sessions).filter(r=>matchesSession(r,search)).sort((a,b)=>b.createdAt-a.createdAt);
  const cloudOnly=(cloud??[]).filter(r=>!sessions.some(s=>s.sid===r.id||s.sid===r.gateway_session_id));
  return <ScrollView style={styles.screen} contentContainerStyle={{paddingTop:insets.top+spacing.md,paddingBottom:insets.bottom+spacing.xxl,paddingHorizontal:spacing.lg}} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={async()=>{setRefreshing(true);try{await refresh(true);}finally{setRefreshing(false);}}} tintColor={colors.brand}/>}>
    <View style={[styles.heading,isRTL&&styles.reverse]}><View style={styles.headingText}><Text style={[styles.kicker,isRTL&&styles.alignRight]}>{tr('WORKSPACE CONTROL','إدارة مساحة العمل')}</Text><Text style={[styles.title,isRTL&&styles.alignRight]}>{tr('Sessions','الجلسات')}</Text><Text style={[styles.muted,isRTL&&styles.alignRight]}>{tr('Open, monitor and restart your actual workspaces.','افتح جلساتك الفعلية وراقبها واستأنف العمل.')}</Text></View><Pressable onPress={()=>router.push('/history')} accessibilityRole="button" accessibilityLabel={tr('History','السجل')} style={styles.icon}><Clock size={21} color={colors.brand}/></Pressable></View>
    <Card style={{gap:spacing.md}}><View style={styles.stats}><View style={styles.stat}><Text style={styles.number}>{open.length}</Text><Text style={styles.muted}>{tr('Not ended','غير منتهية')}</Text></View><View style={styles.divider}/><View style={styles.stat}><Text style={styles.number}>{open.filter(r=>state(r)==='online').length}</Text><Text style={styles.muted}>{tr('Online now','متصلة الآن')}</Text></View><View style={styles.divider}/><View style={styles.stat}><Text style={styles.number}>{history.length}</Text><Text style={styles.muted}>{tr('Ended','منتهية')}</Text></View></View>
    <Button title={tr('New session','جلسة جديدة')} icon={<Plus size={17} color={colors.bg}/>} onPress={()=>router.push('/(tabs)/projects')}/></Card>
    <Text style={[styles.muted,{marginTop:spacing.md}]}>{tr('Leaving a display does not stop its runner. Remote work can still expire; there is no pause guarantee.','الخروج من شاشة العرض لا يوقف المشغّل. قد تنتهي الجلسة السحابية؛ لا يوجد ضمان للإيقاف المؤقت.')}</Text>
    <View style={[styles.filterRow,isRTL&&styles.reverse]}>{(['open','history','all'] as const).map((f,i)=>{const Icon=[Play,History,List][i];return <Pressable key={f} accessibilityRole="button" accessibilityState={{selected:filter===f}} onPress={()=>setFilter(f)} style={[styles.filter,filter===f&&styles.selected]}><Icon size={15} color={filter===f?colors.brand:colors.textMuted}/><Text style={[styles.filterText,filter===f&&{color:colors.brand}]}>{[tr('Open','المفتوحة'),tr('History','السجل'),tr('All','الكل')][i]}</Text></Pressable>})}</View>
    <View style={[styles.search,isRTL&&styles.reverse]}><Search size={18} color={colors.textMuted}/><TextInput value={search} onChangeText={setSearch} placeholder={tr('Search name, repo or agent','ابحث باسم الجلسة أو المستودع أو الوكيل')} placeholderTextColor={colors.textMuted} accessibilityLabel={tr('Search sessions','البحث في الجلسات')} style={[styles.input,{textAlign:isRTL?'right':'left'}]}/></View>
    {!hydrated?<Text style={styles.muted}>{tr('Loading local records…','جاري تحميل السجل المحلي…')}</Text>:rows.length===0?<Card><Text style={styles.cardTitle}>{tr('No matching sessions','لا توجد جلسات مطابقة')}</Text><Text style={styles.muted}>{tr('Choose a project to start a session, or switch filters.','اختر مشروعاً لبدء جلسة أو غيّر الفلتر.')}</Text></Card>:rows.map(record=>{const status=state(record),route=sessionOpenRoute(record,status);return <Card key={record.sid} style={{marginBottom:spacing.md,gap:spacing.sm}}>
      <View style={[styles.cardTop,isRTL&&styles.reverse]}><View style={styles.icon}><TerminalSquare size={18} color={colors.brand}/></View><View style={{flex:1,minWidth:0}}><Text style={[styles.cardTitle,isRTL&&styles.alignRight]} numberOfLines={2}>{record.displayName||record.repo}</Text>{record.displayName?<Text style={[styles.mono,{textAlign:isRTL?'right':'left'}]} numberOfLines={1}>{record.repo}</Text>:null}<Text style={[styles.muted,isRTL&&styles.alignRight]}>{mobileAgentName(record.agentId??'codex')}</Text></View><SessionRename record={record}/></View><View style={[styles.cardStatus,isRTL&&styles.reverse]}><Badge tone={stateTone(status)} text={liveLabel(status,isRTL)}/></View>
      <View style={[styles.branch,isRTL&&styles.reverse]}><GitBranch size={15} color={colors.textMuted}/><Text style={styles.mono} numberOfLines={1}>{record.ref}</Text></View>
      <Text style={styles.muted}>{new Date(record.createdAt).toLocaleString(isRTL?'ar-EG':'en-US')}</Text>
      {route&&<Button title={status==='online'?(record.displayMode==='web'?tr('Reopen web workspace','فتح مساحة الويب من جديد'):tr('Reopen terminal','فتح الطرفية من جديد')):status==='waiting'?tr('View startup','متابعة بدء التشغيل'):tr('Try reconnecting','محاولة إعادة الاتصال')} icon={status==='waiting'?<Play size={16} color={colors.bg}/>:status==='online'?<TerminalSquare size={18} color={colors.bg}/>:<RefreshCw size={16} color={colors.bg}/>} onPress={()=>router.push(route as never)}/>}
      <Button title={tr('Manage session','إدارة الجلسة')} variant={route?'secondary':'primary'} icon={<Settings2 size={17} color={route?colors.textPrimary:colors.bg}/>} onPress={()=>router.push(`/session-details/${record.sid}` as never)}/>
    </Card>})}
    <SectionTitle>{tr('Cloud history','السجل السحابي')}</SectionTitle><Card>
      <Text style={styles.muted}>{tr('Cloud records without this device’s session credential cannot be reopened here. This is history, not a live connection.','السجلات السحابية التي لا يوجد لها مفتاح جلسة على هذا الجهاز لا يمكن فتحها هنا. هذا سجل وليس اتصالاً مباشراً.')}</Text>
      {cloudError?<Text style={styles.muted}>{tr('Cloud history unavailable. Pull to refresh.','السجل السحابي غير متاح. اسحب للتحديث.')}</Text>:cloud===null?<Text style={styles.muted}>{tr('Loading cloud history…','تحميل السجل السحابي…')}</Text>:cloudOnly.length===0?<Text style={styles.muted}>{tr('No additional cloud records.','لا توجد سجلات سحابية إضافية.')}</Text>:cloudOnly.map(r=><Row key={r.id} title={`${r.agent_id} · ${r.branch}`} subtitle={`${r.status} · ${new Date(r.created_at).toLocaleString()}`} right={<Badge text={tr('Cloud record','سجل سحابي')}/>}/>)}
    </Card>
  </ScrollView>;
}
const styles=StyleSheet.create({
  screen:{flex:1,backgroundColor:colors.bg},reverse:{flexDirection:'row-reverse'},alignRight:{textAlign:'right'},cardStatus:{flexDirection:'row',alignItems:'center'},heading:{flexDirection:'row',alignItems:'center',justifyContent:'space-between',marginBottom:spacing.lg,gap:spacing.md},headingText:{flex:1},kicker:{color:colors.brand,fontFamily:theme.fonts.mono,fontSize:typeScale.micro,letterSpacing:1},title:{color:colors.textPrimary,fontFamily:theme.fonts.interfaceBold,fontSize:typeScale.h2,marginVertical:spacing.xs},muted:{color:colors.textSecondary,fontSize:typeScale.caption,lineHeight:19},icon:{width:36,height:36,borderRadius:radius.md,backgroundColor:colors.surfaceElevated,justifyContent:'center',alignItems:'center'},stats:{flexDirection:'row',alignItems:'center'},stat:{flex:1,alignItems:'center',gap:4},number:{color:colors.textPrimary,fontSize:typeScale.h2,fontFamily:theme.fonts.monoMedium},divider:{height:34,width:1,backgroundColor:colors.border},filterRow:{flexDirection:'row',gap:spacing.xs,marginTop:spacing.lg,marginBottom:spacing.md},filter:{flex:1,minHeight:44,flexDirection:'row',gap:spacing.xs,borderWidth:1,borderColor:colors.border,borderRadius:radius.md,justifyContent:'center',alignItems:'center'},selected:{borderColor:colors.brand,backgroundColor:colors.surfaceElevated},filterText:{color:colors.textSecondary,fontFamily:theme.fonts.interfaceMedium,fontSize:typeScale.caption},search:{flexDirection:'row',alignItems:'center',gap:spacing.sm,paddingHorizontal:spacing.md,borderRadius:radius.md,backgroundColor:colors.surface,borderWidth:1,borderColor:colors.border,marginBottom:spacing.md},input:{flex:1,minHeight:46,color:colors.textPrimary,fontSize:typeScale.caption},cardTop:{flexDirection:'row',alignItems:'center',gap:spacing.sm},cardTitle:{color:colors.textPrimary,fontFamily:theme.fonts.interfaceSemiBold,fontSize:typeScale.body},branch:{flexDirection:'row',alignItems:'center',gap:spacing.xs},mono:{color:colors.textSecondary,fontFamily:theme.fonts.mono,fontSize:typeScale.caption,flexShrink:1}
});
