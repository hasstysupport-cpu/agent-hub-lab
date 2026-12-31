/** Agent library: a single searchable catalogue with honest launch readiness.
 * Database rows are inventory metadata only, never a grant to launch. */
import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, RefreshControl, ScrollView, View, Text, StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { Monitor } from 'lucide-react-native';
import { Badge, Button, Card } from '../../src/components/ui';
import { ToolDirectory } from '../../src/catalog/ToolDirectory';
import { catalogSetupRoute, projectSetupRoute } from '../../src/catalog/launch-intent';
import { useI18n } from '../../src/i18n';
import { colors, spacing, typeScale, theme } from '../../src/theme';
import { loadAgents, loadEnvironments, type AgentRow, type EnvironmentRow } from '../../src/services/data';
import { friendlyError } from '../../src/services/friendly-error';
import { AGENT_LIST } from '../../../../packages/agent-registry/src/index';

export default function AgentsTab() {
  const insets=useSafeAreaInsets(), router=useRouter();
  const {t,isRTL}=useI18n();
  const [agents,setAgents]=useState<AgentRow[]>([]),[environments,setEnvironments]=useState<EnvironmentRow[]>([]);
  const [source,setSource]=useState<'database'|'registry'>('registry'),[reason,setReason]=useState('');
  const [loading,setLoading]=useState(true),[refreshing,setRefreshing]=useState(false),[showInventory,setShowInventory]=useState(false);
  const load=useCallback(async (silent=false)=>{
    if(!silent)setLoading(true);
    try{
      const [rows,envs]=await Promise.all([loadAgents(),loadEnvironments()]);
      setAgents(rows);setEnvironments(envs);setSource('database');setReason('');
    }catch(e){
      setAgents(AGENT_LIST.map(a=>({id:a.id,name:a.name,vendor:a.vendor})));
      setEnvironments([]);setSource('registry');setReason(friendlyError(e));
    }finally{setLoading(false);setRefreshing(false)}
  },[]);
  useEffect(()=>{void load()},[load]);
  const choose = (item: Parameters<typeof catalogSetupRoute>[0]) => {const route=catalogSetupRoute(item);if(route)router.push(route)};
  return <ScrollView style={{flex:1,backgroundColor:colors.bg}} contentContainerStyle={{paddingTop:insets.top+spacing.md,paddingBottom:spacing.xxl,paddingHorizontal:spacing.lg,gap:spacing.md}}
    refreshControl={<RefreshControl refreshing={refreshing} onRefresh={()=>{setRefreshing(true);void load(true)}} tintColor={colors.brand}/>} keyboardShouldPersistTaps="handled">
    <Text style={[styles.title,isRTL&&styles.rtl]}>{t('nav_agents')}</Text>
    <Card style={{gap:spacing.sm}}>
      <Text style={[styles.heroTitle,isRTL&&styles.rtl]}>{isRTL?'اختار أداة مشروعك':'Choose a tool for your project'}</Text>
      <Text style={[styles.note,isRTL&&styles.rtl]}>{isRTL?'ثبّت وشغّل الأدوات المتاحة بعد اختيار المستودع والفرع. الأدلة الرسمية للعناصر غير المتصلة منفصلة.':'Set up and launch connected tools after choosing a repository and branch. Other products have separate official guides.'}</Text>
      <Button title={isRTL?'اختار مشروع الأول':'Choose a project first'} onPress={()=>router.push(projectSetupRoute())}/>
      <Button title={isRTL?'بيئات التشغيل':'Browse environments'} variant="secondary" onPress={()=>router.push('/catalog/environments')} icon={<Monitor size={17} color={colors.brand}/>}/>
    </Card>
    <ToolDirectory isRTL={isRTL} initialEvidence="all" launchContext="choose-project" onDetails={item=>router.push({pathname:'/catalog/agents/[id]',params:{id:item.id}})} onLaunch={choose}/>
    <Card style={{gap:spacing.sm}}>
      <View style={{flexDirection:isRTL?'row-reverse':'row',alignItems:'center',gap:spacing.sm}}><Text style={[styles.heroTitle,{flex:1},isRTL&&styles.rtl]}>{isRTL?'جرد السجل والبيانات':'Registry & database inventory'}</Text><Badge text={loading?(isRTL?'جارٍ التحميل':'Loading'):source==='database'?(isRTL?'قاعدة البيانات':'Database'):(isRTL?'السجل المرفق':'Bundled registry')} tone={source==='database'?'brand':'neutral'}/></View>
      {loading?<ActivityIndicator color={colors.brand}/>:<Text style={[styles.note,isRTL&&styles.rtl]}>{agents.length} {isRTL?'وكيل في المصدر':'agent records'} · {environments.length} {isRTL?'بيئة':'environment records'}{source==='registry'&&reason?' · '+reason:''}</Text>}
      <Text style={[styles.note,isRTL&&styles.rtl]}>{isRTL?'الجرد ليس دليلاً على أن جلسة التشغيل متاحة. حالة التشغيل الفعلية موضحة في دليل الأدوات بالأعلى.':'Inventory rows do not establish execution support. Actual launch readiness is in the directory above.'}</Text>
      <Button title={showInventory?(isRTL?'إخفاء السجلات':'Hide records'):(isRTL?'عرض السجلات':'Show records')} variant="secondary" onPress={()=>setShowInventory(v=>!v)}/>
      {showInventory?<View style={{gap:spacing.sm}}>
        {agents.map(agent=><View key={agent.id} style={[styles.inventoryRow,isRTL&&styles.reverse]}><Text style={[styles.cardTitle,{flex:1},isRTL&&styles.rtl]}>{agent.name}</Text><Badge text={agent.vendor} tone="neutral"/></View>)}
        {environments.map(env=><View key={env.id} style={[styles.inventoryRow,isRTL&&styles.reverse]}><Text style={[styles.cardTitle,{flex:1},isRTL&&styles.rtl]}>{env.name}</Text><Badge text={env.family} tone="neutral"/></View>)}
      </View>:null}
    </Card>
  </ScrollView>;
}
const styles=StyleSheet.create({
  title:{fontFamily:theme.fonts.interfaceBold,fontSize:typeScale.h1,color:colors.textPrimary},
  heroTitle:{fontFamily:theme.fonts.interfaceSemiBold,fontSize:typeScale.body,color:colors.textPrimary},
  note:{fontFamily:theme.fonts.interface,fontSize:typeScale.caption,color:colors.textSecondary,lineHeight:18},
  cardTitle:{fontFamily:theme.fonts.interfaceSemiBold,fontSize:typeScale.caption,color:colors.textPrimary},
  inventoryRow:{flexDirection:'row',alignItems:'center',gap:spacing.sm,paddingVertical:spacing.xs,borderTopWidth:StyleSheet.hairlineWidth,borderTopColor:colors.border},
  rtl:{textAlign:'right'},reverse:{flexDirection:'row-reverse'}
});