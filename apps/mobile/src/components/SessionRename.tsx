import React, { useEffect, useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Check, Pencil, X } from 'lucide-react-native';
import { Button, Card } from './ui';
import { useI18n } from '../i18n';
import { colors, radius, spacing, theme, typeScale } from '../theme';
import { MAX_SESSION_NAME, normalizeSessionDisplayName } from '../services/session-display-name';
import { useSessionStore, type SessionRecord } from '../services/session-store';

export function SessionRename({record}:{record:SessionRecord}) {
  const {isRTL}=useI18n();
  const {renameSession}=useSessionStore();
  const [visible,setVisible]=useState(false);const [draft,setDraft]=useState(record.displayName??'');
  const [busy,setBusy]=useState(false);const [error,setError]=useState('');
  const tr=(en:string,ar:string)=>isRTL?ar:en;
  useEffect(()=>{if(!visible)setDraft(record.displayName??'');},[record.displayName,visible]);
  const close=()=>{if(!busy){setVisible(false);setError('');}};
  const save=async(value:string)=>{
    if(!record||busy)return;
    const name=normalizeSessionDisplayName(value);
    if(name===null){setError(tr('Use up to 48 letters, numbers, spaces or simple punctuation. Do not include credentials.','استخدم حتى 48 حرفاً أو رقماً أو مسافة أو رمزاً بسيطاً، دون بيانات دخول.'));return;}
    setBusy(true);setError('');
    try{await renameSession(record.sid,name);setVisible(false);}
    catch{setError(tr('Could not save the name on this device.','تعذر حفظ الاسم على هذا الجهاز.'));}
    finally{setBusy(false);}
  };
  return <>
    <Pressable accessibilityRole="button" accessibilityLabel={tr('Rename session','تغيير اسم الجلسة')} hitSlop={3} onPress={()=>{setDraft(record.displayName??'');setError('');setVisible(true);}} style={styles.icon}><Pencil size={17} color={colors.brand}/></Pressable>
    <Modal visible={visible} transparent animationType="fade" presentationStyle="overFullScreen" onRequestClose={close}>
      <View style={styles.backdrop}><Card style={styles.dialog}>
        <View style={[styles.row,isRTL&&styles.reverse]}><Text accessibilityRole="header" style={[styles.title,{textAlign:isRTL?'right':'left'}]}>{tr('Session name','اسم الجلسة')}</Text><Pressable onPress={close} disabled={busy} accessibilityRole="button" accessibilityLabel={tr('Close','إغلاق')} style={styles.icon}><X size={20} color={colors.textSecondary}/></Pressable></View>
        <Text style={[styles.text,{textAlign:isRTL?'right':'left'}]}>{tr('A local label only. Your repository, branch and running session stay unchanged.','اسم محلي فقط. لا يتغير المستودع أو الفرع أو الجلسة قيد التشغيل.')}</Text>
        <TextInput value={draft} onChangeText={setDraft} maxLength={MAX_SESSION_NAME*2} autoFocus editable={!busy} accessibilityLabel={tr('Session display name','اسم عرض الجلسة')} placeholder={record.repo.split('/').pop()} placeholderTextColor={colors.textMuted} style={[styles.input,{textAlign:isRTL?'right':'left'}]}/>
        <Text style={styles.text}>{[...draft].length}/{MAX_SESSION_NAME}</Text>
        {error?<Text accessibilityLiveRegion="polite" style={styles.error}>{error}</Text>:null}
        <Button title={tr('Save name','حفظ الاسم')} icon={<Check size={17} color={colors.bg}/>} loading={busy} disabled={busy} onPress={()=>void save(draft)}/>
        <Button title={tr('Reset to repository name','إعادة اسم المستودع')} variant="ghost" disabled={busy} onPress={()=>void save('')}/>
      </Card></View>
    </Modal>
  </>;
}
const styles=StyleSheet.create({
 icon:{width:44,height:44,borderRadius:radius.md,backgroundColor:colors.surfaceElevated,justifyContent:'center',alignItems:'center'},
 backdrop:{flex:1,backgroundColor:'rgba(0,0,0,0.65)',alignItems:'center',justifyContent:'center',padding:spacing.lg},
 dialog:{width:'100%',maxWidth:420,gap:spacing.md},
 row:{flexDirection:'row',alignItems:'center',gap:spacing.sm},reverse:{flexDirection:'row-reverse'},
 title:{color:colors.textPrimary,fontFamily:theme.fonts.interfaceBold,fontSize:typeScale.h2,flex:1},
 text:{color:colors.textSecondary,fontSize:typeScale.caption,lineHeight:19},
 input:{minHeight:48,borderWidth:1,borderColor:colors.brand,borderRadius:radius.md,paddingHorizontal:spacing.md,color:colors.textPrimary,backgroundColor:colors.bgSecondary,fontSize:typeScale.body},
 error:{color:colors.error,fontSize:typeScale.caption}
});
