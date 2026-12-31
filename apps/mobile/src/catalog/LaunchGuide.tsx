import React, { useState } from 'react';
import { Linking, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { BookOpen, ExternalLink, FolderGit2, TerminalSquare } from 'lucide-react-native';
import type { AgentCatalogItem } from '@agenthub/catalog';
import { Button } from '../components/ui';
import { colors, fonts, spacing, radius, typeScale } from '../theme';
import { catalogSetupRoute } from './launch-intent';
import { agentGuide } from './launch-guide';

export function LaunchGuide({ item, isRTL, repo, ref }: { item: AgentCatalogItem; isRTL: boolean; repo?: string; ref?: string }) {
  const router = useRouter();
  const [error, setError] = useState('');
  const plan = agentGuide(item, repo, ref);
  const ready = plan.readiness.launchHere;
  const route = catalogSetupRoute(item,repo,ref);
  const selectedProject = route?.pathname === '/task-config';
  const rtlText = { textAlign: isRTL ? 'right' as const : 'left' as const };
  const rowDirection = isRTL ? styles.reverse : undefined;
  const copy = (en: string, ar: string) => isRTL ? ar : en;
  const open = async (url?: string) => {
    if (!url) return;
    setError('');
    try { await Linking.openURL(url); }
    catch { setError(copy('Could not open the link. Try again in your browser.', 'تعذر فتح الرابط. حاول مرة أخرى في المتصفح.')); }
  };
  const steps = ready ? [
    [copy('Connect your GitHub account', 'اربط حساب GitHub'), copy('Choose a repository and its actual branch. You need access and permission to dispatch Actions.', 'اختر مستودعاً وفرعه الفعلي. تحتاج صلاحية الوصول وتشغيل Actions.')],
    [copy('Install the runner workflow', 'ثبّت ملف تشغيل الجلسة'), copy('On the next screen, check the selected branch and tap Install or Upgrade runner workflow when needed. You approve any file change before launch. Actions must be enabled.', 'في الشاشة التالية افحص الفرع المختار واضغط تثبيت أو تحديث ملف التشغيل عند الحاجة. توافق على أي تغيير قبل البدء. يجب تفعيل Actions.')],
    [copy(`Review and launch ${item.name}`, `راجع وشغّل ${item.name}`), copy(`Review your task before starting the job. The runner installs ${item.name} on Ubuntu and opens its original terminal. Choose a supported sign-in method there; any provider account or usage requirements still apply.`, `راجع مهمتك قبل بدء التشغيل. يثبّت المشغّل ${item.name} على Ubuntu ويفتح طرفيته الأصلية. اختر طريقة تسجيل الدخول المتاحة، مع مراعاة شروط الحساب والاستخدام.`)],
  ] : [
    [copy('Read the official setup instructions', 'اقرأ تعليمات التثبيت الرسمية'), copy('Check supported operating systems, requirements, account eligibility and provider charges.', 'راجع أنظمة التشغيل المدعومة والمتطلبات وأهلية الحساب وتكاليف المزوّد.')],
    [copy('Use the supported provider environment', 'استخدم بيئة المزوّد المدعومة'), copy('Follow the vendor instructions outside Agent Hub. Do not paste credentials or install commands into an unrelated Codex session.', 'اتبع تعليمات المزوّد خارج Agent Hub. لا تضع بيانات الدخول أو أوامر التثبيت في جلسة Codex غير مرتبطة.')],
  ];
  const reference = plan.action === 'reference-only';
  const workspace = plan.workspace;
  return <View style={[styles.card, ready && styles.ready]} accessibilityLabel={copy('Install and launch guide', 'دليل التثبيت والتشغيل')}>
    <View style={[styles.heading, rowDirection]}>
      <View style={styles.icon}><BookOpen size={22} color={colors.brand}/></View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={[styles.title, rtlText]}>{ready ? copy('Install & launch', 'التثبيت والتشغيل') : copy('Official setup guide', 'دليل الإعداد الرسمي')}</Text>
        <Text style={[styles.subtitle, rtlText]}>{ready ? (plan.readiness.reason === 'codex' ? copy('Connected Codex workflow', 'مسار Codex المتصل') : copy('Experimental native launch · explicit opt-in', 'تشغيل أصلي تجريبي · يحتاج موافقتك')) : reference ? copy('Reference only · retired or unavailable', 'مرجع فقط · متوقف أو غير متاح') : workspace ? copy('Separate provider-hosted workspace', 'مساحة عمل خارجية لدى المزوّد') : copy('Not launchable in this app yet', 'لا يمكن تشغيله من التطبيق حالياً')}</Text>
      </View>
    </View>
    {ready ? <>
      {selectedProject ? <View style={styles.context}>
        <Text style={[styles.description, rtlText]}>{copy('Selected project & branch', 'المشروع والفرع المختاران')}</Text>
        <Text style={styles.code}>{repo} · {ref}</Text>
      </View> : null}
      <Button title={selectedProject ? copy('Review & launch', 'راجع وشغّل') : copy('Set up & launch', 'التثبيت والتشغيل')} onPress={() => {
        if (route) router.push(route);
      }} icon={selectedProject ? <TerminalSquare size={18} color={colors.bg}/> : <FolderGit2 size={18} color={colors.bg}/>}/>
    </> : null}
    {workspace ? <>
      <Button title={copy('Open official workspace', 'افتح مساحة العمل الرسمية')} variant="secondary" onPress={() => void open(workspace.url)} icon={<ExternalLink size={17} color={colors.brand}/>}/>
      <Text style={[styles.description, rtlText]}>{copy('Opens the vendor in your browser. Agent Hub does not send this repository, branch, task or account credentials. Review any login, import, authorization and charges there yourself.', 'يفتح موقع المزوّد في المتصفح. لن يرسل Agent Hub مستودعك أو فرعك أو مهمتك أو بيانات دخولك. راجع تسجيل الدخول والاستيراد والأذونات والتكلفة بنفسك.')}</Text>
      <Button title={copy('Workspace help', 'دليل مساحة العمل')} variant="secondary" onPress={() => void open(workspace.source)}/>
    </> : null}
    {ready && plan.readiness.reason !== 'codex' ? <Text style={[styles.blocked, rtlText]}>{copy('This runner supports an experimental native startup path. Sign-in and inference are not verified here; provider plans or API costs may apply.', 'المشغّل يدعم مسار بدء أصلي تجريبي. لم يُتحقق من تسجيل الدخول أو توليد النتائج هنا؛ قد تحتاج خطة اشتراك أو رسوم API.')}</Text> : null}
    {!reference && steps.map(([title, description], index) => <View key={index} style={[styles.step, rowDirection]}>
      <View style={styles.number}><Text style={styles.numberText}>{index + 1}</Text></View>
      <View style={{ flex: 1, minWidth: 0, gap: spacing.xs }}>
        <Text style={[styles.stepTitle, rtlText]}>{title}</Text>
        <Text style={[styles.description, rtlText]}>{description}</Text>
      </View>
    </View>)}
    {!ready && <Text style={[styles.blocked, rtlText]}>{reference ? copy('This listing is retained for reference. No install or launch is offered here.', 'هذا العنصر للمرجع فقط؛ لا تتوفر إمكانية تثبيت أو تشغيل هنا.') : copy('No verified launch route. Opening these instructions will not start or install anything in Agent Hub.', 'لا يوجد مسار تشغيل متحقق. فتح التعليمات لن يبدأ جلسة أو يثبت شيئاً في Agent Hub.')}</Text>}
    {ready ? <>
      <Text style={[styles.description, rtlText]}>{copy('This guide does not start a job. Confirming launch on the next screen may use GitHub Actions quota and provider allowances.', 'هذا الدليل لا يبدأ أي جلسة. تأكيد التشغيل في الشاشة التالية قد يستهلك حصة GitHub Actions وحصص المزوّد.')}</Text>
    </> : null}
    {plan.docs ? <Button title={reference ? copy('Official reference', 'المرجع الرسمي') : copy('Open official instructions', 'افتح التعليمات الرسمية')} variant="secondary" onPress={() => void open(plan.docs)} icon={<ExternalLink size={17} color={colors.textPrimary}/>}/> : null}
    {error ? <Text accessibilityLiveRegion="polite" style={[styles.blocked, rtlText]}>{error}</Text> : null}
  </View>;
}

const styles = StyleSheet.create({
  card: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: radius.xl, padding: spacing.md, gap: spacing.md, marginBottom: spacing.md },
  ready: { borderColor: colors.brandDeep },
  heading: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  reverse: { flexDirection: 'row-reverse' },
  icon: { width: 44, height: 44, borderRadius: radius.md, backgroundColor: colors.bgSecondary, alignItems: 'center', justifyContent: 'center' },
  title: { color: colors.textPrimary, fontFamily: fonts.interfaceSemiBold, fontSize: typeScale.h3 },
  subtitle: { color: colors.brand, fontSize: typeScale.caption, lineHeight: 19, marginTop: spacing.xs },
  step: { flexDirection: 'row', gap: spacing.sm, alignItems: 'flex-start', paddingTop: spacing.md, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  number: { width: 26, height: 26, backgroundColor: colors.bgSecondary, borderRadius: radius.sm, borderWidth: 1, borderColor: colors.border, alignItems: 'center', justifyContent: 'center' },
  numberText: { color: colors.brand, fontFamily: fonts.mono, fontSize: typeScale.caption },
  stepTitle: { color: colors.textPrimary, fontFamily: fonts.interfaceSemiBold, fontSize: typeScale.caption },
  description: { color: colors.textSecondary, fontSize: typeScale.caption, lineHeight: 20 },
  blocked: { color: colors.warning, fontSize: typeScale.caption, lineHeight: 20 },
  context: { backgroundColor: colors.bgSecondary, borderRadius: radius.md, padding: spacing.md, gap: spacing.xs },
  code: { color: colors.textPrimary, fontFamily: fonts.mono, fontSize: typeScale.caption, textAlign: 'left' },
});
