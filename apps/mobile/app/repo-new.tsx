import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Check, Globe, Lock, GitBranch, ShieldCheck } from 'lucide-react-native';
import { explicitLaunchAgent,loginForLaunch,projectSetupRoute } from '../src/catalog/launch-intent';
import { CatalogMark } from '../src/catalog/ui';
import { EnvironmentMark } from '../src/components/mark';
import { Button, Card, StepList, TextField, type StepItem } from '../src/components/ui';
import { useI18n } from '../src/i18n';
import { colors, spacing, radius, typeScale, theme } from '../src/theme';
import { getPat } from '../src/services/secure-store';
import { GithubError } from '../src/services/github';
import { DEFAULT_WORKSPACE_NAME, getSavedWorkspace, provisionWorkspace, WorkspaceSetupError,
  workspaceRoute, ACTIVE_HOST, DEVELOPMENT_TARGETS, type DevelopmentTarget, type WorkspaceProfile, type WorkspaceStep } from '../src/services/workspace-profile';

const TARGET_INFO: Record<DevelopmentTarget,{title:string;logo:string|null;en:string;ar:string}> = {
  linux:{title:'Linux',logo:'linux',en:'Linux applications and CLI',ar:'تطبيقات وأدوات Linux'},
  android:{title:'Android',logo:'android',en:'Android SDK / Gradle; no device connected',ar:'Android SDK وGradle؛ مفيش جهاز متصل'},
  ios:{title:'iPhone / iOS',logo:'apple',en:'Code here; native Xcode build needs macOS',ar:'كتابة الكود هنا، والبناء بـXcode محتاج macOS'},
  macos:{title:'macOS',logo:'macos',en:'Native Apple build needs macOS',ar:'البناء الأصلي محتاج macOS'},
  windows:{title:'Windows',logo:null,en:'Native tooling needs Windows host',ar:'بناء أصلي يحتاج بيئة Windows'},
  windows11:{title:'Windows 11',logo:null,en:'ARM64 hosted image documented; x64 needs own host',ar:'GitHub يوفر ARM64؛ نسخة x64 تحتاج جهاز خاص'},
  web:{title:'Web',logo:null,en:'Web apps and browser tools',ar:'تطبيقات وأدوات الويب'},
  'cross-platform':{title:'Cross-platform',logo:null,en:'Multiple development targets',ar:'تطوير لأكتر من منصة'},
};
const HOST_OPTIONS=[
 {id:'ubuntu-latest',name:'Ubuntu Linux · x64',logo:'ubuntu',en:'Bundled runner · selectable',ar:'مشغّل التطبيق الحالي'},
 {id:'windows-2025',name:'Windows Server 2025 · x64',logo:null,en:'Documented, not integrated',ar:'متاح من GitHub، الربط لسه مش جاهز'},
 {id:'windows-11-arm',name:'Windows 11 · ARM64',logo:null,en:'Documented, not integrated',ar:'متاح من GitHub، الربط لسه مش جاهز'},
 {id:'windows-11-x64',name:'Windows 11 · x64',logo:null,en:'Own machine required',ar:'يحتاج جهاز خاص'},
 {id:'macos-15',name:'macOS 15 · ARM64',logo:'macos',en:'Documented, not integrated',ar:'متاح من GitHub، الربط لسه مش جاهز'},
 {id:'android-emulator',name:'Android emulator',logo:'android',en:'A virtual device on Linux, not a host',ar:'جهاز افتراضي فوق Linux، مش نظام تشغيل جلسة'},
 {id:'ios-simulator',name:'iOS Simulator',logo:'apple',en:'A simulated device on macOS, not a host',ar:'جهاز محاكى فوق macOS، مش نظام تشغيل جلسة'}, 
];
function PlatformMark({logo,windows,size=38}:{logo:string|null;windows?:boolean;size?:number}){
 if(logo==='linux')return <View style={styles.platformGlyph}><EnvironmentMark id="linux" size={24} tint={colors.textPrimary}/></View>;
 if(logo)return <CatalogMark logoId={logo} size={size}/>;
 if(windows)return <View style={styles.platformGlyph}><EnvironmentMark id="windows" size={22}/></View>;
 return <View style={styles.platformGlyph}><Globe size={20} color={colors.textMuted}/></View>;
}
const STEPS: WorkspaceStep[] = ['checking','creating_repo','seeding','verifying','ready'];
const labels = {
 en: {
  eyebrow:'WORKSPACE / SETUP', title:'Set up your workspace', sub:'One repository. Reuse its files and branch in your next coding session.',
  name:'Repository name', hint:'Leave empty to use AgentLab.', visibility:'Who can see this repository?',
  private:'Private', recommended:'Recommended', privateBody:'Only you and collaborators you authorize can access it.',
  privateSpecs:'2 CPU · 8 GB RAM · 14 GB SSD', privateCosts:'GitHub Free: $12 monthly compute allowance (≈2,000 standard Linux minutes). Extra use may be billed.',
  publicSpecs:'4 CPU · 16 GB RAM · 14 GB SSD', publicCosts:'Standard public runners: no compute charge; GitHub limits and terms apply.',
  runLimit:'Temporary x64 Linux job · up to 6 hours · subject to availability.',
  public:'Public', publicBody:'Anyone can view its repository files, commits and public Actions logs.',
  consent:'I understand the repository will be public. Do not put private work or credentials here.',
  protected:'Credentials stay in the secure vault. Generated setup files never contain your token.',
  files:'Runner and workspace files', filesBody:'Install the bundled runner, agent definitions, environment config and instructions in this same repository.',
  target:'Development target', targetSub:'Choose what you intend to build; this does not change the remote OS.', host:'Actual session host', hostSub:'Only the bundled Ubuntu host is selectable. Other native hosts are not connected yet.', selected:'Selected', notConnected:'Not connected',
  invalid_target:'Choose a supported development target.', unsupported_host:'Native host not connected; choose the Ubuntu runner.',
  runtime:'Linux runner', runtimeNote:'Codex is the currently proven launcher. Other agents require their supported runtime; config alone is not a launch test.',
  createPrivate:'Create private workspace', createPublic:'Create public workspace', retry:'Retry this workspace', checking:'Checking account and workspace…',
  checkingStep:'Check account and repository', creating_repo:'Create repository (only if new)', seeding:'Install workspace files and runner', verifying:'Verify Actions workflow', ready:'Workspace ready',
  existing:'Your existing workspace', pending:'Setup unfinished. Continue in the same repository; nothing is recreated.',
  saved:'This repository is linked to your account.', open:'Open workspace', useExisting:'Link existing Agent Hub workspace',
  openExisting:'Open other repositories', reset:'Retry checking', invalid_name:'Use 1–100 letters, digits, periods, underscores or hyphens.',
  public_consent:'Confirm public visibility first.', collision:'That repository name already exists. Use a different name, or explicitly link it if it was created by Agent Hub.',
  profile_conflict:'A workspace is already associated with this account. Open or retry that workspace.',
  repo_changed:'The saved workspace no longer matches its repository identity, visibility or branch. Nothing was created or written.',
  unverified:'Runner registration is not verified yet. Retry this workspace later; its repository and files are retained.',
  unsafe_existing:'Existing files differ or the repository is not a verified Agent Hub workspace. Nothing was overwritten.',
  network:'Check your connection and retry.', permissions:'The token needs permission to access repository Contents, Workflows and Actions.', token:'Reconnect your GitHub account.',
  unknown:'Workspace setup could not finish. Retry safely.', note:'A session can end while a runner is temporary. Commit the work and save a checkpoint before leaving; uncommitted files are not automatically guaranteed.',
 },
 ar: {
  eyebrow:'WORKSPACE / SETUP', title:'جهّز مساحة العمل', sub:'مستودع واحد ترجع لنفس ملفاته وفرعه في جلسة البرمجة التالية.',
  name:'اسم المستودع', hint:'اترك الاسم فاضي علشان نستخدم AgentLab.', visibility:'مين يقدر يشوف المستودع؟',
  private:'خاص', recommended:'الأفضل', privateBody:'أنت بس والمتعاونين اللي تسمح لهم بالوصول.',
  privateSpecs:'2 CPU · 8 GB RAM · 14 GB SSD', privateCosts:'خطة GitHub Free: رصيد تشغيل شهري $12 (حوالي 2,000 دقيقة Linux قياسية). الزيادة قد تكون مدفوعة.',
  publicSpecs:'4 CPU · 16 GB RAM · 14 GB SSD', publicCosts:'التشغيل القياسي للمستودع العام مجاني وفق حدود وشروط GitHub.',
  runLimit:'جلسة Linux x64 مؤقتة، حتى 6 ساعات حسب التوفر.',
  public:'عام', publicBody:'أي حد يقدر يشوف الملفات والتعديلات وسجلات Actions العامة.',
  consent:'فاهم إن المستودع هيبقى عام. مش هحط فيه شغل خاص أو مفاتيح وصول.',
  protected:'مفاتيح الوصول بتفضل في التخزين الآمن. ملفات التهيئة مش بتحتوي على التوكن.',
  files:'ملفات التشغيل ومساحة العمل', filesBody:'هنثبت مشغّل التطبيق وتعريفات الوكلاء والبيئات والتعليمات في نفس المستودع.',
  target:'منصة التطوير', targetSub:'اختار المنصة اللي هتطور لها. الاختيار لا يغير نظام جلسة التشغيل.', host:'نظام تشغيل الجلسة الفعلي', hostSub:'المشغّل الحالي Ubuntu فقط. باقي الأنظمة الأصلية لسه مش مربوطة.', selected:'مختار', notConnected:'غير متصل',
  invalid_target:'اختار منصة تطوير موجودة.', unsupported_host:'النظام الأصلي لسه مش متصل؛ استخدم Ubuntu.',
  runtime:'بيئة Linux', runtimeNote:'Codex هو المشغل المتحقق حاليًا. تعريفات الوكلاء التانية مش دليل على إن تشغيلهم متاح.',
  createPrivate:'إنشاء مساحة عمل خاصة', createPublic:'إنشاء مساحة عمل عامة', retry:'إعادة تجهيز نفس المستودع', checking:'جاري التحقق من الحساب ومساحة العمل…',
  checkingStep:'التحقق من الحساب والمستودع', creating_repo:'إنشاء المستودع عند الحاجة', seeding:'تجهيز المشغّل والملفات', verifying:'التحقق من Workflow', ready:'مساحة العمل جاهزة',
  existing:'مساحة عملك الحالية', pending:'لسه التجهيز ما خلصش. هنكمل في نفس المستودع بدون إنشاء واحد جديد.',
  saved:'المستودع ده مرتبط بحسابك.', open:'افتح مساحة العمل', useExisting:'اربط مستودع Agent Hub الموجود',
  openExisting:'عرض المستودعات التانية', reset:'أعد التحقق', invalid_name:'الاسم من 1 إلى 100 حرف إنجليزي أو رقم أو نقطة أو شرطة.',
  public_consent:'أكد اختيارك للمستودع العام أولًا.', collision:'الاسم موجود بالفعل. اختار اسم مختلف أو اربط المستودع لو أنشأه Agent Hub قبل كده.',
  profile_conflict:'حسابك مرتبط بمساحة عمل بالفعل. افتحها أو كمل تجهيزها.',
  repo_changed:'المستودع المحفوظ اتغير أو مش متاح. مفيش مستودع جديد اتعمل أو ملفات اتكتبت.',
  unverified:'لسه تسجيل الـWorkflow مش متحقق. جرب تجهيز نفس المستودع تاني؛ الملفات محفوظة.',
  unsafe_existing:'في ملفات مختلفة أو المستودع مش Agent Hub متحقق. مفيش ملفات اتعدلت.',
  network:'راجع الاتصال وحاول تاني.', permissions:'التوكن محتاج صلاحيات Contents وWorkflows وActions.', token:'اربط حساب GitHub تاني.',
  unknown:'مش قادرين نكمل تجهيز مساحة العمل حاليًا. حاول تاني.', note:'لما الجلسة تخلص، احفظ تعديلاتك في Commit واحفظ نقطة استئناف؛ الملفات اللي مش محفوظة مش مضمونة.',
 },
};
export default function WorkspaceSetup() {
  const router = useRouter();
 const params=useLocalSearchParams<{agentId?:string}>();const agentId=explicitLaunchAgent(params.agentId); const insets = useSafeAreaInsets();
  const {isRTL}=useI18n(); const l=isRTL ? labels.ar : labels.en;
  const [name,setName]=useState(''); const [target,setTarget]=useState<DevelopmentTarget>('linux'); const [isPrivate,setPrivate]=useState(true);
  const [consent,setConsent]=useState(false); const [profile,setProfile]=useState<WorkspaceProfile|null>(null);
  const [checking,setChecking]=useState(true); const [checked,setChecked]=useState(false);
  const [busy,setBusy]=useState(false); const lock=useRef(false);
  const [step,setStep]=useState<WorkspaceStep|null>(null);
  const [error,setError]=useState(''); const [collision,setCollision]=useState(false);
  const describe=(e:unknown)=>{
    if(e instanceof WorkspaceSetupError)return l[e.code];
    if(e instanceof GithubError){
      if(e.code==='insufficient_permissions')return l.permissions;
      if(e.code==='invalid_token'||e.code==='expired_token')return l.token;
      if(e.status===422)return l.collision;
      if(e.code==='network')return l.network;
    }
    return l.unknown;
  };
  const check=async()=>{
    setChecking(true);setChecked(false);
    try{
      const token=await getPat();
      if(!token){router.replace(loginForLaunch(agentId));return;}
      const p=await getSavedWorkspace(token);
      setProfile(p); if(p){setName(p.name);setPrivate(p.isPrivate);setTarget(p.developmentTarget||'linux');}
      setChecked(true);
    }catch(e){setError(describe(e));}
    finally{setChecking(false);}
  };
  useEffect(()=>{void check();},[]);
  const submit=async(reuseExisting=false)=>{
    if(lock.current || !checked)return;
    lock.current=true;setBusy(true);setError('');setCollision(false);
    try{
      const pat=await getPat();if(!pat){router.replace(loginForLaunch(agentId));return;}
      const p=await provisionWorkspace(pat,{name,isPrivate,developmentTarget:target,hostId:ACTIVE_HOST,publicConsent:consent,reuseExisting,onStep:setStep});
      setProfile(p);router.replace(typeof agentId === 'string' ? `${workspaceRoute(p)}?agentId=${encodeURIComponent(agentId)}` : workspaceRoute(p));
    }catch(e){
      setError(describe(e));
      if((e instanceof WorkspaceSetupError&&e.code==='collision')||(e instanceof GithubError&&e.status===422))setCollision(true);
      // If GitHub created the repository before a later failure, preserve the
      // account-scoped profile and never submit a second repository creation.
      try{
        const pat=await getPat();const p=pat ? await getSavedWorkspace(pat) : null;
        if(p){setProfile(p);setName(p.name);setPrivate(p.isPrivate);setTarget(p.developmentTarget||'linux');}
      }catch{/* original failure remains visible */ }
    }finally{lock.current=false;setBusy(false);}
  };
  const ready=profile?.status==='ready';
  const disabled=busy||checking||!!profile;
  const stepLabels=[l.checkingStep,l.creating_repo,l.seeding,l.verifying,l.ready];
  const rows:StepItem[]=STEPS.map((s,i)=>({label:stepLabels[i],state:step==='ready'||(step&&i<STEPS.indexOf(step))?'done':s===step?'active':'pending'}));
  const align={textAlign:isRTL?'right':'left'} as const;
  const nameShown=name.trim()||DEFAULT_WORKSPACE_NAME;
  return <ScrollView style={{flex:1,backgroundColor:colors.bg}} contentContainerStyle={{paddingTop:insets.top+spacing.lg,paddingBottom:insets.bottom+spacing.xxl,paddingHorizontal:spacing.lg}} keyboardShouldPersistTaps="handled">
    <View style={{height:2,backgroundColor:colors.brand,opacity:.8,width:40,borderRadius:2,marginBottom:spacing.md}}/>
    <Text style={styles.eyebrow}>{l.eyebrow}</Text>
    <Text style={[styles.title,align]}>{l.title}</Text><Text style={[styles.subtitle,align]}>{l.sub}</Text>
    {checking?<View style={{gap:spacing.sm,marginTop:spacing.xl}}><ActivityIndicator color={colors.brand}/><Text style={[styles.subtitle,{textAlign:'center'}]}>{l.checking}</Text></View>:null}
    {checked&&!ready?<Card style={{marginTop:spacing.xl,gap:spacing.md}}>
      {profile?<View><Text style={[styles.section,align]}>{l.existing}</Text><Text style={[styles.subtitle,align]}>{l.pending}</Text></View>:null}
      <TextField label={l.name} value={name} onChangeText={setName} placeholder={DEFAULT_WORKSPACE_NAME} editable={!disabled} mono/>
      <Text style={[styles.hint,align]}>{l.hint}</Text>
      <Text style={[styles.section,align]}>{l.visibility}</Text>
      {([true,false] as const).map(mode=>{
        const chosen=isPrivate===mode;const Icon=mode?Lock:Globe;
        return <Pressable key={String(mode)} disabled={disabled} accessibilityRole="radio" accessibilityState={{selected:chosen,disabled}}
          accessibilityLabel={mode?l.private:l.public} onPress={()=>{setPrivate(mode);setConsent(false);setCollision(false);}}
          style={[styles.visibility,chosen&&{borderColor:colors.brand,backgroundColor:colors.surfaceElevated}]}>
          <View style={styles.visibilityTop}><Icon size={20} color={chosen?colors.brand:colors.textSecondary}/>
            <Text style={styles.optionName}>{mode?l.private:l.public}</Text>
            {mode?<Text style={styles.recommended}>{l.recommended}</Text>:null}
            <View style={{flex:1}}/>{chosen?<Check size={18} color={colors.brand}/>:null}</View>
          <Text style={[styles.hint,align]}>{mode?l.privateBody:l.publicBody}</Text>
          <Text style={styles.specs}>{mode?l.privateSpecs:l.publicSpecs}</Text>
          <Text style={[styles.costs,align]}>{mode?l.privateCosts:l.publicCosts}</Text>
        </Pressable>;
      })}
      {!isPrivate?<Pressable accessibilityRole="checkbox" accessibilityState={{checked:consent}} accessibilityLabel={l.consent} disabled={busy}
        style={styles.consent} onPress={()=>setConsent(!consent)}>
        <View style={[styles.checkbox,consent&&{backgroundColor:colors.brand,borderColor:colors.brand}]}>{consent?<Check size={15} color="#0B0F17"/>:null}</View>
        <Text style={[styles.hint,{flex:1},align]}>{l.consent}</Text>
      </Pressable>:null}
      <View style={styles.secure}><ShieldCheck size={18} color={colors.accent}/><Text style={[styles.hint,{flex:1},align]}>{l.protected}</Text></View>
    </Card>:null}
    {checked&&!ready?<Card style={{marginTop:spacing.lg,gap:spacing.md}}>
      <View><Text style={[styles.section,align]}>{l.target}</Text><Text style={[styles.hint,align]}>{l.targetSub}</Text></View>
      <View style={styles.platformGrid}>{DEVELOPMENT_TARGETS.map(id=>{
        const info=TARGET_INFO[id],selected=target===id;
        return <Pressable key={id} accessibilityRole="radio" accessibilityLabel={info.title} accessibilityState={{selected,checked:selected,disabled}}
          disabled={disabled} onPress={()=>setTarget(id)} style={[styles.platformCard,selected&&{borderColor:colors.brand,backgroundColor:colors.surfaceElevated}]}>
          <View style={styles.platformTop}><PlatformMark logo={info.logo} windows={id==='windows'||id==='windows11'}/>
            <View style={{flex:1}}/>{selected?<Check size={17} color={colors.brand}/>:null}</View>
          <Text style={[styles.optionName,{fontSize:typeScale.caption}]}>{info.title}</Text>
        </Pressable>;
      })}</View>
      <View style={styles.targetNote}><Text style={[styles.hint,align]}>{isRTL?TARGET_INFO[target].ar:TARGET_INFO[target].en}</Text></View>
      <Text style={[styles.section,align]}>{l.host}</Text><Text style={[styles.hint,align]}>{l.hostSub}</Text>
      {HOST_OPTIONS.map(h=>{
        const active=h.id===ACTIVE_HOST;
        return <Pressable key={h.id} accessibilityRole="radio" accessibilityLabel={h.name} accessibilityState={{selected:active,checked:active,disabled:!active||disabled}}
          disabled={!active||disabled} style={[styles.hostRow,active&&{borderColor:colors.brand}]}>
          <PlatformMark logo={h.logo} windows={h.id.startsWith('windows')} />
          <View style={{flex:1}}><Text style={[styles.optionName,{fontSize:typeScale.caption}]}>{h.name}</Text><Text style={styles.costs}>{isRTL?h.ar:h.en}</Text></View>
          {active?<Check size={18} color={colors.brand}/>:<Lock size={15} color={colors.textMuted}/>}
        </Pressable>;
      })}
    </Card>:null}
        {checked?<Card style={{marginTop:spacing.lg,gap:spacing.sm}}>
      <View style={{flexDirection:'row',alignItems:'center',gap:spacing.sm}}><GitBranch size={20} color={colors.brand}/>
        <Text style={[styles.section,{flex:1}]}>{ready?l.existing:l.files}</Text></View>
      <Text style={styles.repo} numberOfLines={2}>{profile?.repoFullName || nameShown}</Text>
      <Text style={[styles.hint,align]}>{ready?l.saved:l.filesBody}</Text>
      <Text style={styles.runtime}>{l.runtime} · {profile?.branch||'main'}</Text>
      <Text style={styles.runtime}>{l.target}: {TARGET_INFO[profile?.developmentTarget||target].title}</Text>
      <Text style={[styles.hint,align]}>{l.runLimit}</Text>
      <Text style={[styles.hint,align]}>{l.runtimeNote}</Text>
    </Card>:null}
    {busy||step?<Card style={{marginTop:spacing.lg}}><StepList steps={rows}/></Card>:null}
    {error?<Text accessibilityRole="alert" style={[styles.error,align]}>{error}</Text>:null}
    {ready?<Button title={l.open} onPress={()=>router.replace(typeof agentId === 'string' ? `${workspaceRoute(profile)}?agentId=${encodeURIComponent(agentId)}` : workspaceRoute(profile))} style={{marginTop:spacing.xl}}/>:
      checked?<Button title={profile?l.retry:isPrivate?l.createPrivate:l.createPublic} onPress={()=>submit(false)} loading={busy}
        disabled={busy||(!isPrivate&&!consent)} style={{marginTop:spacing.xl}}/>:
      !checking?<Button title={l.reset} onPress={()=>{setError('');void check();}} style={{marginTop:spacing.xl}}/>:null}
    {collision&&!profile?<Button title={l.useExisting} variant="secondary" onPress={()=>submit(true)} disabled={busy||(!isPrivate&&!consent)} style={{marginTop:spacing.sm}}/>:null}
    <Button title={l.openExisting} variant="ghost" disabled={busy} onPress={()=>router.replace(projectSetupRoute(agentId))} style={{marginTop:spacing.sm}}/>
    <Text style={[styles.hint,{marginTop:spacing.md},align]}>{l.note}</Text>
  </ScrollView>;
}
const styles=StyleSheet.create({
  eyebrow:{fontFamily:theme.fonts.mono,fontSize:typeScale.micro,color:colors.brand,letterSpacing:1.1,marginBottom:spacing.xs},
  title:{color:colors.textPrimary,fontFamily:theme.fonts.interfaceBold,fontSize:typeScale.h2}, 
  subtitle:{color:colors.textSecondary,fontFamily:theme.fonts.interface,fontSize:typeScale.caption,lineHeight:20,marginTop:spacing.sm},
  hint:{color:colors.textSecondary,fontFamily:theme.fonts.interface,fontSize:typeScale.caption,lineHeight:19},
  section:{color:colors.textPrimary,fontFamily:theme.fonts.interfaceSemiBold,fontSize:typeScale.body},
  visibility:{padding:spacing.md,borderWidth:1,borderColor:colors.border,borderRadius:radius.md,gap:spacing.sm},
  visibilityTop:{flexDirection:'row',gap:spacing.sm,alignItems:'center'},
  optionName:{fontFamily:theme.fonts.interfaceSemiBold,color:colors.textPrimary,fontSize:typeScale.body},
  platformGrid:{flexDirection:'row',flexWrap:'wrap',gap:spacing.sm},
  platformCard:{width:'48%',gap:spacing.xs,padding:spacing.sm,borderWidth:1,borderColor:colors.border,borderRadius:radius.md},
  platformTop:{flexDirection:'row',alignItems:'center',gap:spacing.xs},
  platformGlyph:{width:38,height:38,borderRadius:radius.md,alignItems:'center',justifyContent:'center',backgroundColor:colors.surfaceElevated},
  targetNote:{borderLeftWidth:2,borderColor:colors.brand,paddingHorizontal:spacing.sm},
  hostRow:{flexDirection:'row',alignItems:'center',gap:spacing.sm,padding:spacing.sm,borderWidth:1,borderColor:colors.border,borderRadius:radius.md},
  specs:{fontFamily:theme.fonts.mono,color:colors.brand,fontSize:typeScale.micro},
  costs:{fontFamily:theme.fonts.interface,color:colors.textSecondary,fontSize:typeScale.micro,lineHeight:16},
  recommended:{fontFamily:theme.fonts.interface,color:colors.brand,fontSize:typeScale.micro},
  consent:{flexDirection:'row',gap:spacing.sm,alignItems:'center',paddingVertical:spacing.sm},
  checkbox:{width:23,height:23,borderRadius:5,borderWidth:1,borderColor:colors.border,alignItems:'center',justifyContent:'center'},
  secure:{flexDirection:'row',gap:spacing.sm,alignItems:'center',paddingTop:spacing.sm},
  repo:{fontFamily:theme.fonts.mono,color:colors.textPrimary,fontSize:typeScale.body},runtime:{fontFamily:theme.fonts.mono,color:colors.brand,fontSize:typeScale.caption},
  error:{fontFamily:theme.fonts.interface,fontSize:typeScale.caption,color:colors.error,marginTop:spacing.lg,lineHeight:19},
});
