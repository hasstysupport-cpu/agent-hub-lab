import React, { useEffect, useState } from 'react';
import { Alert, Linking, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { setStringAsync } from 'expo-clipboard';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button, Card, TextField } from '../src/components/ui';
import { useI18n } from '../src/i18n';
import { colors, spacing, typeScale, theme } from '../src/theme';
import { createSession, GatewayError } from '../src/services/gateway';
import { dispatchWorkflow, AGENT_HUB_WORKFLOW_FILE, AGENT_HUB_WORKFLOW_PATH, inspectAgentHubWorkflow, applyReviewedAgentHubWorkflow, type AgentHubWorkflowState } from '../src/services/github';
import { getPat, getGatewayUrl, saveSessionCredential, getAccountScope, isAccountCurrent } from '../src/services/secure-store';
import { useSessionStore, type SessionRecord } from '../src/services/session-store';
import { launchDispatchOnce } from '../src/services/launch-session-core';
import { workspaceCheckpoints } from '../src/services/workspace-checkpoint';
import { launchableAgent, agentReadiness } from '../src/catalog/readiness';
import { agentDispatchFields, readSelectedAgent, startupEvidenceFor } from '../src/catalog/mobile-launch';
import { loginForLaunch } from '../src/catalog/launch-intent';
import { CostBadge } from '../src/catalog/ToolDirectory';
import { costAccessFor } from '../src/catalog/cost-access';
import {nativePreviewSupported,isolatedGatewayEnabled} from '../src/services/isolated-web-preview';
import { buildReviewedResumePrompt } from '../src/services/workspace-checkpoint-core';

export default function TaskConfig() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ repo?: string; ref?: string; resumeSessionId?: string; agentId?: string }>();
  const repo = (() => { try { return typeof params.repo === 'string' ? decodeURIComponent(params.repo) : ''; } catch { return ''; } })();
  // Private context is loaded from secure storage, never from a route payload.
  const resumeSessionId = typeof params.resumeSessionId === 'string' ? params.resumeSessionId : '';
  const ref = typeof params.ref === 'string' ? params.ref : '';
  const selectedAgent = launchableAgent(params.agentId);
  const selectedMode = selectedAgent ? agentReadiness(selectedAgent).mode : undefined;
  const selectedName = selectedAgent?.name ?? 'Unknown agent';
  const proof = startupEvidenceFor(selectedMode);
  const experimental = !!selectedMode && selectedMode !== 'codex';
  const validSelection = !!selectedMode && /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(repo) && !!ref.trim();
  const { t, isRTL } = useI18n();
  const { persistLaunchRecord, getSession } = useSessionStore();
  const [task, setTask] = useState('');
  const [consentFor, setConsentFor] = useState('');
  const [webConsent,setWebConsent]=useState('');
  const [webAvailable,setWebAvailable]=useState(false);
  const consentKey = JSON.stringify([selectedMode, repo, ref]);
  const experimentalConsent = consentFor === consentKey;
  const requestWeb = selectedMode==='opencode' && webAvailable && webConsent===consentKey;
  useEffect(()=>{let active=true;setWebAvailable(false);if(selectedMode==='opencode'&&nativePreviewSupported())void getGatewayUrl().then(isolatedGatewayEnabled).then(ok=>{if(active)setWebAvailable(ok)}).catch(()=>{});return()=>{active=false}},[selectedMode,repo,ref]);
  const [resumeReady, setResumeReady] = useState(!resumeSessionId);
  const sourceSession = resumeSessionId ? getSession(resumeSessionId) : undefined;
  async function verifySource() {
    if (!resumeSessionId || !sourceSession || readSelectedAgent(sourceSession.agentId) !== selectedMode) throw new Error('Saved session or selected agent does not match the checkpoint.');
    const ctx = await workspaceCheckpoints.verifyResume({ sessionId: resumeSessionId, repo: sourceSession.repo, ref: sourceSession.ref });
    if (!ctx || ctx.repo.toLowerCase() !== repo.toLowerCase() || ctx.ref !== ref)
      throw new Error('Checkpoint does not match the selected repository and branch.');
    return ctx;
  }
  const [busy, setBusy] = useState(false);
  const launching = React.useRef(false);
  const [error, setError] = useState('');
  const [workflow, setWorkflow] = useState<AgentHubWorkflowState | null>(null);
  const [workflowChecking, setWorkflowChecking] = useState(true);
  const [workflowError, setWorkflowError] = useState('');
  const [needsGitHub,setNeedsGitHub]=useState(false);
  const repoRef = React.useRef({ repo, ref, selectedMode });
  repoRef.current = { repo, ref, selectedMode };
  const sameTarget = (targetRepo: string, targetRef: string) => repoRef.current.repo === targetRepo && repoRef.current.ref === targetRef;

  const checkWorkflow = async () => {
    const targetRepo = repo, targetRef = ref;
    setWorkflow(null);
    if (!validSelection) { setWorkflowChecking(false); return; }
    setWorkflowChecking(true);
    setWorkflowError('');setNeedsGitHub(false);
    try {
      const pat = await getPat();
      if (!pat) {if(sameTarget(targetRepo,targetRef))setNeedsGitHub(true);throw new Error(isRTL ? 'سجّل الدخول على GitHub أولًا.' : 'Sign in to GitHub first.');}
      const state = await inspectAgentHubWorkflow(pat, targetRepo, targetRef);
      if (sameTarget(targetRepo, targetRef)) setWorkflow(state);
    } catch (e) {
      if (sameTarget(targetRepo, targetRef)) setWorkflowError(e instanceof Error ? e.message : String(e));
    } finally {
      if (sameTarget(targetRepo, targetRef)) setWorkflowChecking(false);
    }
  };
  useEffect(() => { void checkWorkflow(); }, [repo, ref, selectedMode]);

  const reviewWorkflow = () => {
    if (!validSelection || !workflow || workflow.status === 'current' || busy || workflowChecking) return;
    const reviewed = workflow, targetRepo = repo, targetRef = ref;
    const upgrade = reviewed.status === 'update';
    Alert.alert(
      isRTL ? (upgrade ? 'تحديث ملف التشغيل؟' : 'تثبيت ملف التشغيل؟') : (upgrade ? 'Upgrade runner workflow?' : 'Install runner workflow?'),
      isRTL
        ? `سيتم ${upgrade ? 'استبدال' : 'إضافة'} الملف ${AGENT_HUB_WORKFLOW_PATH} فقط في ${targetRepo} على الفرع ${targetRef}. لن تُغيّر ملفات مشروعك الأخرى، ولن تبدأ جلسة تلقائيًا.`
        : `Only ${AGENT_HUB_WORKFLOW_PATH} will be ${upgrade ? 'replaced' : 'added'} in ${targetRepo} on ${targetRef}. No other project files change, and no session starts automatically.`,
      [{ text: isRTL ? 'إلغاء' : 'Cancel', style: 'cancel' }, {
        text: isRTL ? 'تأكيد' : 'Confirm',
        onPress: async () => {
          if (!sameTarget(targetRepo, targetRef)) return;
          setWorkflowChecking(true);
          setWorkflowError('');
          try {
            const pat = await getPat();
            if (!pat) throw new Error('GitHub sign-in required.');
            const state = await applyReviewedAgentHubWorkflow(pat, targetRepo, targetRef, reviewed);
            if (sameTarget(targetRepo, targetRef)) setWorkflow(state);
          } catch (e) {
            if (sameTarget(targetRepo, targetRef)) {
              setWorkflow(null);
              setWorkflowError(e instanceof Error ? e.message : String(e));
            }
          } finally {
            if (sameTarget(targetRepo, targetRef)) setWorkflowChecking(false);
          }
        },
      }],
    );
  };
  useEffect(() => {
    if (!resumeSessionId) return;
    let cancelled = false;
    setResumeReady(false);
    verifySource().then(ctx => {
      if (!cancelled) { setTask(buildReviewedResumePrompt(ctx)); setResumeReady(true); }
    }).catch(e => { if (!cancelled) setError(e instanceof Error ? e.message : String(e)); });
    return () => { cancelled = true; };
  }, [resumeSessionId, sourceSession?.sid, sourceSession?.repo, sourceSession?.ref, sourceSession?.agentId, selectedMode, repo, ref]);

  const launch = async () => {
    const fields = agentDispatchFields(selectedMode, experimentalConsent);
    if (!validSelection || !fields || busy || launching.current) {
      setError(isRTL ? 'اختيار الوكيل أو المشروع غير صالح، أو يلزم تأكيد التشغيل التجريبي.' : 'Choose a supported agent and project, and confirm experimental launch if required.');
      return;
    }
    launching.current = true;
    setBusy(true);
    setError('');
    let created = false;
    let dispatchMayHaveBeenSent = false;
    try {
      const scope = await getAccountScope();
      if (!scope) { router.replace(loginForLaunch(selectedMode)); return; }
      if (!isAccountCurrent(scope)) return;
      const pat = await getPat();
      if (!isAccountCurrent(scope)) return;
      if (!pat) {
        router.replace(loginForLaunch(selectedMode));
        return;
      }
      // Re-check before creating a session. Do not silently replace a workflow.
      const preflight = await inspectAgentHubWorkflow(pat, repo, ref);
      const canContinue = () => isAccountCurrent(scope) && sameTarget(repo, ref) && repoRef.current.selectedMode === fields.mode;
      if (!canContinue()) return;
      setWorkflow(preflight);
      if (preflight.status !== 'current') {
        setError(isRTL ? 'ثبّت أو حدّث ملف التشغيل أولًا.' : 'Install or upgrade the runner workflow before launching.');
        return;
      }
      // The branch may have changed while the user reviewed the prompt.
      if (resumeSessionId) await verifySource();
      const gateway = await getGatewayUrl();
      if (!canContinue()) return;

      // Gateway identity first; no Actions request until the non-secret
      // recovery record is durably written in the captured account's store.
      const session = await createSession(gateway, pat, repo, ref);
      created = true;
      if (!isAccountCurrent(scope)) return; // never bind old SID to new account
      const record: SessionRecord = {
        sid: session.session_id, repo, ref, agentId: fields.mode,
        createdAt: Date.now(), phase: 'pending',
        ...(requestWeb ? {displayMode:'web' as const} : {}),
        initialTask: resumeSessionId ? undefined : task.trim() || undefined,
      };
      const result = await launchDispatchOnce({
        persist: dispatchState => {
          if (!isAccountCurrent(scope)) throw new Error('Account changed.');
          return persistLaunchRecord({ ...record, dispatchState });
        },
        saveCredential: () => saveSessionCredential(session.session_id, session.client_token, scope),
        canContinue,
        dispatch: () => {
          dispatchMayHaveBeenSent = true;
          return dispatchWorkflow(pat, repo, AGENT_HUB_WORKFLOW_FILE, ref, {
            session_id: session.session_id,
            gateway_url: gateway,
            ...fields,
            ...(requestWeb ? {web_ui:'opencode'} : {}),
          });
        },
      });
      // A timed-out dispatch may have been accepted. Reopen the same SID's
      // monitor rather than auto-dispatch a duplicate Actions run.
      if (canContinue() && result.state !== 'not_dispatched') {
        router.replace({ pathname: `/launch/${session.session_id}` });
      } else if (isAccountCurrent(scope) && result.state === 'not_dispatched') {
        setError(isRTL ? 'لم يتم إرسال طلب التشغيل؛ افتح الجلسات لمراجعة السجل.' : 'Dispatch was not sent; review the saved session in Sessions.');
      }
    } catch (e) {
      const msg =
        e instanceof GatewayError
          ? e.message
          : e instanceof Error && /Actions|dispatch|not found/i.test(e.message)
            ? t('launch_dispatch_error')
            : e instanceof Error
              ? e.message
              : String(e);
      setError(dispatchMayHaveBeenSent
        ? (isRTL ? 'قد يكون طلب التشغيل تم إرساله. افتح الجلسات قبل إعادة المحاولة.' : 'Dispatch may have been sent. Review Sessions before retrying.')
        : created
        ? (isRTL ? 'لم يتم إرسال طلب التشغيل. قد تنتهي جلسة التجهيز تلقائيًا. ' : 'Dispatch was not sent. The prepared gateway session may expire automatically. ') + msg
        : msg);
    } finally {
      launching.current = false;
      setBusy(false);
    }
  };

  return (
    <ScrollView style={styles.screen} contentContainerStyle={{ paddingTop: insets.top + spacing.md, paddingBottom: insets.bottom + spacing.xxl }} keyboardShouldPersistTaps="handled">
      <View style={{ paddingHorizontal: spacing.lg }}>
        <Text style={styles.title}>{t('task_title')}</Text>

        <Card>
          <View style={{ gap: 8 }}>
            <View style={styles.factRow}>
              <Text style={styles.factLabel}>{t('task_repository')}</Text>
              <Text style={styles.mono} numberOfLines={1}>
                {repo}
              </Text>
            </View>
            <View style={styles.factRow}>
              <Text style={styles.factLabel}>{t('task_branch')}</Text>
              <Text style={styles.mono}>{ref}</Text>
            </View>
            <View style={styles.factRow}>
              <Text style={styles.factLabel}>{t('task_agent')}</Text>
              <Text style={styles.mono}>{selectedName}</Text>
            </View>
            <View style={styles.factRow}>
              <Text style={styles.factLabel}>{t('task_environment')}</Text>
              <Text style={styles.muted}>{t('agent_env_value')}</Text>
            </View>
          </View>
        </Card>

        {!validSelection ? <Card style={{ marginTop: spacing.md }}><Text style={styles.error}>{isRTL ? 'لا يتوفر مسار تشغيل لهذا الوكيل أو لم يتم تحديد المشروع والفرع.' : 'This agent is not supported for launch, or the project and branch are missing.'}</Text><Button title={isRTL ? 'اختر وكيلاً' : 'Choose an agent'} variant="secondary" onPress={() => router.push({pathname: '/agent-select', params: {repo, ref}})}/></Card> : null}
        {selectedAgent ? <Card style={{ marginTop: spacing.md }}>
          <CostBadge kind={costAccessFor(selectedAgent.id).kind} isRTL={isRTL}/>
          <Text style={styles.note}>{isRTL ? costAccessFor(selectedAgent.id).detailAr : costAccessFor(selectedAgent.id).detail}</Text>
          {selectedMode==='opencode'&&webAvailable ? <Pressable accessibilityRole="checkbox" accessibilityState={{checked:requestWeb}} onPress={()=>setWebConsent(v=>v===consentKey?'':consentKey)} style={styles.optIn}>
            <View style={[styles.checkBox,requestWeb&&{backgroundColor:colors.brand}]}><Text style={{color:colors.bg}}>{requestWeb?'✓':''}</Text></View>
            <Text style={[styles.muted,{flex:1}]}>{isRTL?'ابدأ خدمة OpenCode Web المعزولة بجانب الطرفية (يستخدم وقت المشغّل)':'Start isolated OpenCode Web alongside terminal (uses runner time)'}</Text>
          </Pressable> : null}
          {selectedMode==='opencode'&&!webAvailable ? <Text style={styles.note}>{isRTL?'تشغيل الويب المعزول يحتاج دعم WebView والبوابة. ستعمل الطرفية الأصلية فقط.':'Isolated web needs supported WebView and gateway. Native terminal remains available.'}</Text>:null}
          {proof ? <Text style={styles.note}>{proof.version} · {isRTL ? proof.ar : proof.en}</Text> : null}
          {experimental ? <><Text style={styles.note}>{isRTL ? 'التشغيل الأصلي تجريبي. لا توجد نتيجة تحقق كاملة من تسجيل الدخول أو جودة الإجابات. قد يطلب المزوّد اشتراكاً أو ربطاً منفصلاً. لا تدخل مفاتيح API أو الأسرار في الطرفية القابلة لإعادة العرض. لا تسجّل الدخول إلا إذا كنت مؤهلاً حسب شروط المزوّد، ولا تبدأ استخداماً مدفوعاً دون مراجعة التكلفة.' : 'Experimental native startup. Full sign-in and inference are not verified. The provider may require a subscription or separate configuration. Never type API keys or secrets into the replayed terminal. Only authenticate if eligible under the applicable provider terms, and review charges before use.'}</Text>
          <Pressable accessibilityRole="checkbox" accessibilityState={{checked: experimentalConsent}} onPress={() => setConsentFor(value => value === consentKey ? '' : consentKey)} style={styles.optIn}>
            <View style={[styles.checkBox, experimentalConsent && {backgroundColor: colors.brand}]}><Text style={{color: colors.bg}}>{experimentalConsent ? '✓' : ''}</Text></View>
            <Text style={[styles.muted, {flex: 1}]}>{isRTL ? 'أوافق على تشغيل هذا الوكيل تجريبياً' : 'I opt in to launching this experimental agent'}</Text>
          </Pressable></> : null}
        </Card> : null}
        <Card style={{ marginTop: spacing.md }}>
          <View style={{ gap: spacing.sm }}>
            <Text style={styles.title}>{isRTL ? 'ملف تشغيل الوكيل' : 'Runner workflow'}</Text>
            <Text style={styles.muted}>{workflowChecking ? (isRTL ? 'جاري الفحص...' : 'Checking selected branch...') : workflow?.status === 'current' ? (isRTL ? 'جاهز · الإصدار الحالي مثبت' : 'Ready · current version installed') : workflow?.status === 'missing' ? (isRTL ? 'ملف التشغيل غير مثبت' : 'Runner workflow not installed') : workflow?.status === 'update' ? (isRTL ? 'يلزم تحديث ملف التشغيل' : 'Runner workflow needs an update') : (isRTL ? 'تعذّر التحقق' : 'Not verified')}</Text>
            <Text style={styles.note}>{isRTL ? 'الخطوة 1: جهّز ملف التشغيل. الخطوة 2: ابدأ الجلسة وسيتولى المشغّل تثبيت الوكيل المختار. الخطوة 3: افتح واجهة الوكيل الأصلية واختر تسجيل الدخول بنفسك.' : '1. Prepare the runner workflow. 2. Launch and the runner installs the selected agent. 3. Open its original interface and choose how to sign in.'}</Text>
            {workflow?.status === 'update' ? <Button title={isRTL ? 'مراجعة الملف على GitHub' : 'Review existing file on GitHub'} variant="secondary" onPress={() => {
              if (/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(repo)) void Linking.openURL(`https://github.com/${repo}/blob/${encodeURIComponent(ref)}/${AGENT_HUB_WORKFLOW_PATH}`).catch(() => setWorkflowError('Could not open GitHub.'));
            }} /> : null}
            {workflow && workflow.status !== 'current' ? <Button title={workflow.status === 'missing' ? (isRTL ? 'تثبيت ملف التشغيل' : 'Install runner workflow') : (isRTL ? 'تحديث ملف التشغيل' : 'Upgrade runner workflow')} onPress={reviewWorkflow} disabled={!validSelection || busy || workflowChecking} /> : null}
            {!workflow && !workflowChecking ? (needsGitHub ? <Button title={isRTL?'اربط GitHub':'Connect GitHub'} onPress={()=>router.push(loginForLaunch(selectedMode))}/> : <Button title={isRTL ? 'إعادة الفحص' : 'Check again'} variant="secondary" onPress={checkWorkflow} />) : null}
            {workflowError ? <Text style={styles.error}>{workflowError}</Text> : null}
          </View>
        </Card>
        <View style={{ marginTop: spacing.lg }}>
          <TextField
            label={`${t('task_prompt_label')}`}
            value={task}
            onChangeText={setTask}
            placeholder={t('task_prompt_hint')}
            placeholderTextColor={colors.textMuted}
            multiline
            style={{ minHeight: 96, textAlignVertical: 'top' }}
          />
          <Text style={[styles.note, { textAlign: isRTL ? 'right' : 'left' }]}>{isRTL ? 'لن تُرسل هذه المهمة تلقائياً. انسخها والصقها بنفسك بعد تسجيل الدخول إلى الوكيل.' : 'This task is never automatically submitted. Copy it and paste it yourself once the agent is signed in.'}</Text>
          {!resumeSessionId && task.trim() ? <Button title={isRTL ? 'نسخ المهمة' : 'Copy task'} variant="secondary" onPress={async () => { try { await setStringAsync(task); } catch (e) { setError(e instanceof Error ? e.message : String(e)); } }} style={{marginTop: spacing.sm}}/> : null}
        </View>

        {error ? <Text style={styles.error}>{error}</Text> : null}

        {resumeSessionId ? <Text style={styles.note}>{isRTL
          ? 'راجع الملاحظة وانسخها ثم الصقها بنفسك بعد فتح الطرفية وتسجيل دخول الوكيل. تسجيل الدخول والعمليات القديمة لا تنتقل إلى المشغّل الجديد.'
          : 'Review and copy this context, then paste it yourself after opening the agent terminal and signing in. Old processes and provider sign-in do not transfer.'}</Text> : null}
        {resumeSessionId && resumeReady ? <Button title={isRTL ? 'نسخ السياق للاستكمال' : 'Copy reviewed continuation context'}
          variant="secondary" onPress={async () => {
            try {
              await verifySource();
              await setStringAsync(task);
              Alert.alert(isRTL ? 'تم النسخ' : 'Copied', isRTL ? 'الصق عند جاهزية الوكيل، وليس في شاشة تسجيل الدخول.' : 'Paste when the agent is ready, not in its sign-in prompt.');
            } catch (e) { setError(e instanceof Error ? e.message : String(e)); }
          }} style={{ marginTop: spacing.sm }} /> : null}
        <Button title={isRTL ? `تشغيل ${selectedName}` : `Launch ${selectedName}`} onPress={launch} disabled={!validSelection || (experimental && !experimentalConsent) || !resumeReady || busy || workflowChecking || workflow?.status !== 'current'} loading={busy} style={{ marginTop: spacing.xl }} />
        <Text style={styles.limitNote}>{t('task_limit_note')}</Text>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg, paddingBottom: spacing.xxl },
  title: {
    color: colors.textPrimary,
    fontFamily: theme.fonts.interfaceSemiBold,
    fontSize: typeScale.h2,
    marginBottom: spacing.md,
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
  note: {
    color: colors.textMuted,
    fontFamily: theme.fonts.interface,
    fontSize: typeScale.micro,
    marginTop: spacing.sm,
    lineHeight: 15,
  },
  error: {
    color: colors.error,
    fontFamily: theme.fonts.interface,
    fontSize: typeScale.caption,
    marginTop: spacing.lg,
    lineHeight: 18,
  },
  optIn: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  checkBox: { width: 24, height: 24, borderWidth: 1, borderColor: colors.brand, borderRadius: 6, alignItems: 'center', justifyContent: 'center' },
  limitNote: {
    color: colors.textMuted,
    fontFamily: theme.fonts.interface,
    fontSize: typeScale.micro,
    textAlign: 'center',
    marginTop: spacing.md,
  },
});

