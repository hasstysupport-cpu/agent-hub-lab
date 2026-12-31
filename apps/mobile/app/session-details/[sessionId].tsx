import React, { useCallback, useEffect, useState } from 'react';
import { Alert, Linking, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { setStringAsync } from 'expo-clipboard';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { TerminalSquare, Play, RefreshCw, Square, RotateCcw, Trash2, PanelsTopLeft, Activity, Clipboard, Save } from 'lucide-react-native';
import { SessionRename } from '../../src/components/SessionRename';
import { Badge, Button, Card, Row, SectionTitle, TextField } from '../../src/components/ui';
import { workspaceCheckpoints } from '../../src/services/workspace-checkpoint';
import { buildReviewedResumePrompt, type WorkspaceCheckpoint } from '../../src/services/workspace-checkpoint-core';
import { displayMode } from '../../src/services/display-modes';
import { useI18n } from '../../src/i18n';
import { colors, spacing, typeScale, theme } from '../../src/theme';
import { useSessionStore } from '../../src/services/session-store';
import { elapsedSince } from '../../src/components/ui';
import { getPat } from '../../src/services/secure-store';
import { verifiedStoredRunId } from '../../src/services/launch-session-core';
import { getRun } from '../../src/services/github';
import type { WorkflowRun } from '../../src/services/github';
import { mobileAgentName } from '../../src/catalog/mobile-launch';
import { liveLabel, stateTone } from '../../src/components/SessionsManager';
import { confirmedEndPatch, isConfirmedEnded, restartRoute, sessionOpenRoute, stateForRecord, type LiveState } from '../../src/services/session-lifecycle';
import { setSessionStatus } from '../../src/services/data';
import { fetchSessionState, requestSessionStop } from '../../src/services/session-manager';
import {currentFileCapability,subscribeFileCapabilities} from '../../src/services/workspace-file-capability';

export default function SessionDetails() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ sessionId?: string }>();
  const sid = params.sessionId || '';
  const { t, isRTL } = useI18n();
  const { getSession, updateSession, hydrated, deleteEndedSession } = useSessionStore();
  const record = getSession(sid);
  const [fileGrant,setFileGrant]=useState(false);
  useEffect(()=>{const sync=()=>setFileGrant(!!currentFileCapability(sid));const off=subscribeFileCapabilities(sync);sync();return off;},[sid]);
  const exactRunId = verifiedStoredRunId(record);
  const [observation,setObservation]=useState<LiveState>('checking');
  const [busy,setBusy]=useState(false);
  const [actionMessage,setActionMessage]=useState('');
  const tr=(en:string,ar:string)=>isRTL?ar:en;
  const [run, setRun] = useState<WorkflowRun | null>(null);
  const [now, setNow] = useState(Date.now());
  const [checkpoint, setCheckpoint] = useState<WorkspaceCheckpoint | null>(null);
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [checkpointError, setCheckpointError] = useState('');
  const scope = record ? { sessionId: sid, repo: record.repo, ref: record.ref } : null;

  useEffect(() => {
    let cancelled = false;
    setCheckpoint(null); setNote(''); setCheckpointError('');
    if (scope) workspaceCheckpoints.latest(scope).then(c => {
      if (!cancelled && c) { setCheckpoint(c); setNote(c.note); }
    }).catch(e => { if (!cancelled) setCheckpointError(String(e.message || e)); });
    return () => { cancelled = true; };
  }, [sid, record?.repo, record?.ref]);

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    setRun(null);
    if (!exactRunId || !record) return;
    let cancelled=false;
    (async () => {
      const runId = exactRunId;
      if (!runId) return;
      try {
        const pat = await getPat();
        if (!pat) return;
        const r = await getRun(pat, record.repo, runId);
        if (!cancelled && r.id === exactRunId) setRun(r);
        // GitHub run status is separate evidence and does not establish PTY presence.
      } catch {
        /* run may be gone */
      }
    })();
    return () => { cancelled=true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [exactRunId, record?.repo]);

  useFocusEffect(useCallback(()=>{
    if(!record || isConfirmedEnded(record))return;
    let disposed=false;let timer:ReturnType<typeof setTimeout>;
    const tick=async()=>{
      const state=await fetchSessionState(record);
      if(disposed)return;
      setObservation(state);
      const patch=confirmedEndPatch(state,record,Date.now());
      if(patch)await updateSession(sid,patch);
      if(!disposed&&!patch)timer=setTimeout(()=>void tick(),10000);
    };
    void tick();
    return()=>{disposed=true;clearTimeout(timer);};
  },[sid,record?.endedAt,record?.phase,record?.repo,record?.ref,updateSession]));

  if (!record) {
    return (
      <View style={[styles.screen, { paddingTop: insets.top + spacing.md }]}>
        <Text style={styles.muted}>{hydrated?t('history_empty'):t('loading')}</Text>
      </View>
    );
  }

  const state=stateForRecord(record,observation);
  const ended=isConfirmedEnded(record);
  const openRoute=sessionOpenRoute(record,state);
  const confirmedRun = run?.id === exactRunId ? run : null;
  const runUrl = `https://github.com/${record.repo}/actions/runs/${exactRunId || ''}`;

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: colors.bg }}
      contentContainerStyle={{ paddingTop: insets.top + spacing.md, paddingBottom: spacing.xxl, paddingHorizontal: spacing.lg }}
    >
      <View style={[styles.titleRow,isRTL&&styles.reverse]}><View style={{flex:1}}><Text style={[styles.eyebrow,isRTL&&styles.alignRight]}>{t('session_details')}</Text><Text style={[styles.title,isRTL&&styles.alignRight]} numberOfLines={2}>{record.displayName||record.repo}</Text><Text style={[styles.muted,isRTL&&styles.alignRight]}>{mobileAgentName(record.agentId??'codex')}</Text></View><SessionRename record={record}/></View>

      <Card>
        <View style={{ gap: 8 }}>
          <View style={[styles.factRow,isRTL&&styles.reverse]}>
            <Text style={styles.factLabel}>{t('session_repo')}</Text>
            <Text style={styles.mono} numberOfLines={1}>
              {record.repo}
            </Text>
          </View>
          <View style={styles.factRow}>
            <Text style={styles.factLabel}>{t('session_branch')}</Text>
            <Text style={styles.mono}>{record.ref}</Text>
          </View>
          {exactRunId ? (
            <View style={styles.factRow}>
              <Text style={styles.factLabel}>{t('session_run')}</Text>
              <Text style={styles.mono}>#{exactRunId}</Text>
            </View>
          ) : null}
          <View style={styles.factRow}>
            <Text style={styles.factLabel}>{t('session_phase')}</Text>
            <Badge tone={stateTone(state)} text={liveLabel(state,isRTL)} />
          </View>
          <View style={styles.factRow}>
            <Text style={styles.factLabel}>{t('session_elapsed')}</Text>
            <Text style={styles.mono}>{elapsedSince(record.createdAt, record.endedAt ?? now)}</Text>
          </View>
          <View style={styles.factRow}>
            <Text style={styles.factLabel}>{t('display_mode')}</Text>
            <Text style={styles.mono}>{`${displayMode(record.displayMode).letter} · ${t(displayMode(record.displayMode).labelKey)}`}</Text>
          </View>
        </View>
      </Card>

      <SectionTitle>{tr('Session controls','التحكم في الجلسة')}</SectionTitle>
      <Card style={{gap:spacing.sm}}>
        <Text style={[styles.muted,isRTL&&styles.alignRight]}>{tr('Leave the display to keep the existing session running. It can still time out; there is no pause or guaranteed suspension.','يمكنك الخروج من العرض مع استمرار الجلسة الحالية. قد تنتهي صلاحيتها، ولا يوجد إيقاف مؤقت مضمون.')}</Text>
        {openRoute&&!ended?<Button title={state==='online'?tr('Reopen existing terminal','فتح الطرفية الحالية'):state==='waiting'?tr('View startup','متابعة البدء'):tr('Try reconnecting','محاولة الاتصال مجدداً')} icon={state==='online'?<TerminalSquare size={17} color={colors.bg}/>:state==='waiting'?<Play size={16} color={colors.bg}/>:<RefreshCw size={16} color={colors.bg}/>} onPress={()=>router.push(openRoute as never)}/>:null}
        {!ended?<Button title={tr('Stop remote session','إيقاف الجلسة السحابية')} variant="danger" icon={<Square size={16} color={colors.bg}/>} disabled={busy||state==='checking'} loading={busy} onPress={()=>{
          Alert.alert(tr('Stop remote session?','إيقاف الجلسة السحابية؟'),tr('This ends the actual workspace. Unpushed work and the running terminal may be lost. It is not a pause.','سيؤدي هذا لإنهاء مساحة العمل الفعلية. قد تفقد التغييرات غير المرفوعة والطرفية الحالية. هذا ليس إيقافاً مؤقتاً.'),[
            {text:t('cancel'),style:'cancel'},{text:tr('Stop','إيقاف'),style:'destructive',onPress:async()=>{
              setBusy(true);setActionMessage(tr('Requesting stop…','جاري طلب الإيقاف…'));
              try{
                const result=await requestSessionStop(record);
                if(result==='confirmed'){
                  await updateSession(sid,{phase:'closed',endedAt:Date.now()});
                  void setSessionStatus(sid,'completed');
                  setObservation('closed');setActionMessage(tr('Remote session ended.','انتهت الجلسة السحابية.'));
                }else setActionMessage(result==='not-sent'?tr('Could not send stop; remote state is not confirmed.','لم يتم إرسال الإيقاف؛ الحالة غير مؤكدة.'):tr('Stop requested but not confirmed. Check again; do not assume it stopped.','تم طلب الإيقاف دون تأكيد. تحقق مرة أخرى؛ لا تفترض أنها توقفت.'));
              }catch{setActionMessage(tr('Stop could not be confirmed.','تعذر تأكيد الإيقاف.'));}finally{setBusy(false);}
            }}
          ]);
        }}/>:<>
          <Button title={tr('Start new session on same branch','جلسة جديدة على نفس الفرع')} icon={<RotateCcw size={17} color={colors.bg}/>} disabled={busy||!restartRoute(record)} onPress={()=>{
            const route=restartRoute(record);if(!route)return;
            Alert.alert(tr('Start new session?','بدء جلسة جديدة؟'),tr('A new runner will check out the current GitHub branch. Unpushed files and terminal state are not restored. You will review the launch next.','سيتم تجهيز مشغّل جديد من فرع GitHub الحالي. الملفات غير المرفوعة وحالة الطرفية لن تُستعاد. ستراجع الإعدادات قبل البدء.'),[{text:t('cancel'),style:'cancel'},{text:tr('Continue','متابعة'),onPress:()=>router.push(route)}]);
          }}/>
          <Button title={tr('Delete local history record','حذف سجل هذه الجلسة من الجهاز')} variant="secondary" icon={<Trash2 size={17} color={colors.error}/>} disabled={busy} onPress={()=>Alert.alert(tr('Delete local record?','حذف السجل المحلي؟'),tr('Removes this ended session record and its local reconnect credential. Cloud history, GitHub data and separately saved checkpoint are not deleted.','يحذف سجل الجلسة المنتهية ومفتاح إعادة الاتصال المحلي فقط. لا يحذف السجل السحابي أو بيانات GitHub أو نقطة الحفظ المنفصلة.'),[{text:t('cancel'),style:'cancel'},{text:tr('Delete local record','حذف السجل المحلي'),style:'destructive',onPress:async()=>{
            setBusy(true);try{await deleteEndedSession(sid);router.replace('/(tabs)/terminal');}catch{setActionMessage(tr('The local record could not be deleted.','تعذر حذف السجل المحلي.'));}finally{setBusy(false);}
          }}])}/>
        </>}
        {actionMessage?<Text accessibilityLiveRegion="polite" style={styles.muted}>{actionMessage}</Text>:null}
      </Card>
      <Button
        title={t('mode_select_title')}
        icon={<PanelsTopLeft size={17} color={colors.textPrimary}/>}
        variant="secondary"
        disabled={ended}
        onPress={() => router.push(`/display-mode/${sid}`)}
        style={{ marginTop: spacing.sm }}
      />

      <Button
        title={t('monitor_title')}
        icon={<Activity size={17} color={colors.textPrimary}/>}
        variant="ghost"
        onPress={() => router.push(`/monitor/${sid}`)}
        style={{ marginTop: spacing.sm, backgroundColor: colors.surfaceElevated }}
      />

      <SectionTitle>{tr('Project files (experimental)','ملفات المشروع (تجريبي)')}</SectionTitle>
      <Card>{fileGrant&&currentFileCapability(sid)?<Button title={tr('Open file manager','فتح مدير الملفات')} onPress={()=>router.push(`/files/${sid}` as never)}/>:<Text style={styles.muted}>{tr('Available only for an authenticated paired development host. GitHub Actions sessions do not have file access.','متاح فقط لمضيف تطوير مقترن ومصادق عليه. جلسات GitHub Actions لا تدعم الوصول للملفات.')}</Text>}</Card>
      <SectionTitle>{isRTL ? 'حفظ واستكمال مساحة العمل' : 'Workspace checkpoint'}</SectionTitle>
      <Card>
        <Text style={styles.muted}>{isRTL
          ? 'احفظ ملاحظة راجعتها بنفسك في التخزين الآمن الخاص بالجهاز. لا تُحفظ بيانات الطرفية أو تسجيل الدخول. الملفات غير المرفوعة لن تنتقل تلقائيًا.'
          : 'Save a reviewed context note in this device’s secure storage. Terminal output and sign-in data are never saved here. Unpushed files do not transfer automatically.'}</Text>
        {checkpoint ? (
          <>
            <Badge tone="success" text={isRTL ? 'تم التحقق من الفرع' : 'Verified branch checkpoint'} />
            <Text selectable style={styles.mono}>{checkpoint.ref}</Text>
            <Text selectable style={styles.mono}>{checkpoint.commitSha.slice(0, 12)}</Text>
            <Text style={styles.muted}>{new Date(checkpoint.savedAt).toLocaleString()}</Text>
          </>
        ) : null}
        <TextField
          label={isRTL ? 'ملاحظة خاصة راجعتها' : 'Private, reviewed context'}
          value={note}
          onChangeText={setNote}
          multiline
          style={{ minHeight: 90, textAlignVertical: 'top' }}
          placeholder={isRTL ? 'ما الذي تم؟ وما الخطوة التالية؟ بدون مفاتيح أو أكواد.' : 'What was done? What is next? No keys or access codes.'}
        />
        {checkpointError ? <Text style={styles.muted}>{checkpointError}</Text> : null}
        <Button
          title={isRTL ? 'حفظ الملاحظة والفرع الحالي' : 'Save reviewed context'}
          icon={<Save size={17} color={colors.bg}/>}
          style={{ marginTop: spacing.sm }}
          loading={saving}
          disabled={!scope || saving}
          onPress={async () => {
            if (!scope) return;
            setSaving(true); setCheckpointError('');
            try { setCheckpoint(await workspaceCheckpoints.saveReviewedNote(scope, note)); }
            catch (e) { setCheckpointError(e instanceof Error ? e.message : String(e)); }
            finally { setSaving(false); }
          }}
        />
        {checkpoint && scope ? <Button
          title={isRTL ? 'نسخ السياق للاستكمال' : 'Copy verified continuation context'}
          icon={<Clipboard size={17} color={colors.textPrimary}/>}
          variant="ghost" onPress={async () => {
            setCheckpointError('');
            try {
              const ctx = await workspaceCheckpoints.verifyResume(scope);
              if (!ctx) throw new Error('No verified checkpoint.');
              await setStringAsync(buildReviewedResumePrompt(ctx));
              Alert.alert(isRTL ? 'تم النسخ' : 'Copied', isRTL ? 'الصق عندما يصبح الوكيل جاهزًا.' : 'Paste only after the agent is ready.');
            } catch (e) { setCheckpointError(e instanceof Error ? e.message : String(e)); }
          }} /> : null}
        <Button
          title={t('resume_action')}
          icon={<RotateCcw size={17} color={colors.textPrimary}/>}
          style={{ marginTop: spacing.sm }}
          variant="secondary"
          disabled={saving || !scope || !checkpoint || !ended}
          onPress={async () => {
            if (!scope) return;
            setSaving(true); setCheckpointError('');
            try {
              const ctx = await workspaceCheckpoints.verifyResume(scope);
              if (!ctx) { Alert.alert(t('resume_title'), t('resume_none')); return; }
              // The note itself is never put in route params / deep-link state.
              const route=restartRoute(record,ctx); if(!route) throw new Error('Session must have ended and agent must be supported.'); router.push(route);
            } catch (e) { setCheckpointError(e instanceof Error ? e.message : String(e)); }
            finally { setSaving(false); }
          }}
        />
      </Card>

      <SectionTitle>{t('session_view_run')}</SectionTitle>
      <Card>
        <Row
          title={confirmedRun ? `${confirmedRun.name} #${confirmedRun.run_number}` : 'GitHub Actions run'}
          subtitle={confirmedRun ? `${confirmedRun.status}${confirmedRun.conclusion ? ` · ${confirmedRun.conclusion}` : ''}` : ''}
          right={<Badge text="↗" />}
          onPress={exactRunId ? () => Linking.openURL(runUrl).catch(() => undefined) : undefined}
        />
      </Card>

      <SectionTitle>{t('session_view_changes')}</SectionTitle>
      <Button
        title={t('session_view_changes')}
        variant="secondary"
        onPress={() => router.push(`/changes/${sid}`)}
      />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg, padding: spacing.lg },
  titleRow:{flexDirection:'row',alignItems:'center',gap:spacing.md,marginBottom:spacing.md},reverse:{flexDirection:'row-reverse'},alignRight:{textAlign:'right'},eyebrow:{color:colors.brand,fontFamily:theme.fonts.interfaceMedium,fontSize:typeScale.caption},
  title: {
    color: colors.textPrimary,
    fontFamily: theme.fonts.interfaceSemiBold,
    fontSize: typeScale.h2,
    marginVertical: spacing.xs,
  },
  factRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: spacing.md },
  factLabel: {
    color: colors.textSecondary,
    fontFamily: theme.fonts.interfaceMedium,
    fontSize: typeScale.caption,
  },
  mono: {
    color: colors.textPrimary,
    fontFamily: theme.fonts.mono,
    fontSize: typeScale.caption,
    flexShrink: 1,
  },
  muted: {
    color: colors.textSecondary,
    fontFamily: theme.fonts.interface,
    fontSize: typeScale.caption,
  },
});
