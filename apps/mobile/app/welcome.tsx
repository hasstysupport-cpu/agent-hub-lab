import React from 'react';
import { View, Text, StyleSheet, ScrollView, Pressable, PanResponder, Image } from 'react-native';
import { GitBranch, TerminalSquare, PanelsTopLeft, ShieldCheck, ArrowRight, ArrowLeft, FolderGit2 } from 'lucide-react-native';
import { Button } from '../src/components/ui';
import { LegalLinks } from '../src/components/LegalLinks';
import { useI18n } from '../src/i18n';
import { colors, spacing, radius, typeScale, theme } from '../src/theme';
import { useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';

const slides = [
  { en: ['01 / YOUR PROJECTS', 'Start with your code.', 'Pick a GitHub repository and branch, then choose a supported coding agent.'], ar: ['٠١ / مشاريعك', 'ابدأ من الكود بتاعك.', 'اختار مستودع وفرع من GitHub، وبعدها وكيل برمجة مدعوم.'], icon: FolderGit2 },
  { en: ['02 / TERMINAL', 'A real terminal. In your pocket.', 'Interact with a supported remote agent session, see its output and send commands from your phone.'], ar: ['٠٢ / الطرفية', 'طرفية حقيقية في جيبك.', 'تفاعل مع جلسة وكيل مدعومة عن بُعد، وشوف النتائج وابعت أوامر من الموبايل.'], icon: TerminalSquare },
  { en: ['03 / EMBEDDED IDE', 'More room to work.', 'Open a compatible embedded web IDE when one is configured for your session.'], ar: ['٠٣ / محرر مدمج', 'مساحة أكبر للشغل.', 'افتح محرر ويب مدمج متوافق لما يكون متظبط مع جلستك.'], icon: PanelsTopLeft },
  { en: ['04 / YOUR WORKSPACE', 'Pick up where you left off.', 'Return to existing sessions when available, and keep saved code in your repository.'], ar: ['٠٤ / مساحة العمل', 'كمّل من مكان ما وقفت.', 'ارجع للجلسات المتاحة واحتفظ بالكود المحفوظ في مستودعك.'], icon: ShieldCheck },
];

const onboardingImages = [
  require('../assets/onboarding/project.jpg'),
  require('../assets/onboarding/terminal.jpg'),
  require('../assets/onboarding/editor.jpg'),
  require('../assets/onboarding/workspace.jpg'),
];

function Illustration({index,rtl}:{index:number;rtl:boolean}) {
  return <View accessible={false} importantForAccessibility="no-hide-descendants" style={styles.art}>
    <Image source={onboardingImages[index]} resizeMode="contain" style={styles.illustration} accessible={false}/>
    <View style={styles.artLabel}><View style={styles.liveDot}/><Text style={styles.artLabelText}>{rtl?'رسم توضيحي':'ILLUSTRATION'}</Text></View>
  </View>;
}

export default function Welcome() {
  const router=useRouter();
  const {t,isRTL}=useI18n();
  const [index,setIndex]=React.useState(0);
  const rtlRef=React.useRef(isRTL); rtlRef.current=isRTL;
  const last=slides.length-1;
  const swipe=React.useMemo(()=>PanResponder.create({
    onMoveShouldSetPanResponder:(_,g)=>Math.abs(g.dx)>16 && Math.abs(g.dx)>Math.abs(g.dy)*1.4,
    onPanResponderRelease:(_,g)=>{if(Math.abs(g.dx)<44)return;const forward=rtlRef.current?g.dx>0:g.dx<0;setIndex(v=>Math.min(last,Math.max(0,v+(forward?1:-1))));},
  }),[last]);
  const slide=slides[index], copy=isRTL?slide.ar:slide.en, Icon=slide.icon;
  const align=isRTL?'right':'left';
  const login=()=>router.push('/login');
  const stepLabel=isRTL?`الصفحة ${index+1} من ${slides.length}`:`Page ${index+1} of ${slides.length}`;
  return <SafeAreaView style={styles.safe} edges={['top','bottom']}>
    <ScrollView contentContainerStyle={styles.container} showsVerticalScrollIndicator={false}>
      <View style={[styles.brand,isRTL&&styles.reverse]}><View style={styles.mark}><TerminalSquare size={25} color={colors.brand}/></View><View style={{flex:1}}><Text style={[styles.brandName,{textAlign:align}]}>Agent Hub</Text><Text style={[styles.kicker,{textAlign:align}]}>REMOTE WORKSPACE</Text></View><Pressable accessibilityRole="button" accessibilityLabel={isRTL?'تخطي المقدمة':'Skip introduction'} onPress={login} style={styles.skip}><Text style={styles.skipText}>{isRTL?'تخطي':'Skip'}</Text></Pressable></View>
      <View {...swipe.panHandlers} style={styles.swipeArea}>
        <Illustration index={index} rtl={isRTL}/>
        <View style={[styles.sectionLabel,isRTL&&styles.reverse]}><Icon size={16} color={colors.brand}/><Text style={styles.eyebrow}>{copy[0]}</Text></View>
        <Text accessibilityRole="header" style={[styles.headline,{textAlign:align,fontFamily:isRTL?theme.fonts.arabicMedium:theme.fonts.interfaceBold}]}>{copy[1]}</Text>
        <Text style={[styles.support,{textAlign:align,fontFamily:isRTL?theme.fonts.arabic:theme.fonts.interface}]}>{copy[2]}</Text>
      </View>
      <View style={{flexGrow:1}}/>
      <View style={[styles.security,isRTL&&styles.reverse]}><ShieldCheck size={16} color={colors.accent}/><Text style={[styles.secondary,{textAlign:align}]}>{isRTL?'تسجيل الدخول بحساب GitHub الخاص بيك.':'You sign in with your own GitHub account.'}</Text></View>
      <LegalLinks />
    </ScrollView>
    {/* Keep paging controls inside the safe area even when legal text requires scrolling. */}
    <View style={styles.footer}>
      <View style={[styles.progress,isRTL&&styles.reverse]} accessible accessibilityLabel={stepLabel}><Text style={styles.page}>{index+1} / {slides.length}</Text><View style={[styles.progressDots,isRTL&&styles.reverse]}>{slides.map((_,i)=><View key={i} style={[styles.progressDot,i===index&&styles.progressActive]}/>)}</View></View>
      <View style={[styles.actions,isRTL&&styles.reverse]}>
        <View style={{width:108}}><Button title={isRTL?'رجوع':'Back'} variant="secondary" disabled={index===0} onPress={()=>setIndex(v=>Math.max(0,v-1))} icon={isRTL?<ArrowRight size={15} color={colors.textPrimary}/>:<ArrowLeft size={15} color={colors.textPrimary}/>}/></View>
        <Button title={index===last?t('welcome_connect'):(isRTL?'التالي':'Next')} onPress={()=>index===last?login():setIndex(v=>Math.min(last,v+1))} icon={index===last?<GitBranch size={17} color={colors.bg}/>:isRTL?<ArrowLeft size={17} color={colors.bg}/>:<ArrowRight size={17} color={colors.bg}/>} style={{flex:1}}/>
      </View>
      <Text style={[styles.secondary,{textAlign:'center',marginTop:spacing.sm}]}>{isRTL?'اسحب للتنقل بين الصفحات':'Swipe to explore'}</Text>
    </View>
  </SafeAreaView>;
}
const styles=StyleSheet.create({
 safe:{flex:1,backgroundColor:colors.bg},container:{flexGrow:1,padding:spacing.xl,paddingBottom:spacing.sm},footer:{paddingHorizontal:spacing.xl,paddingBottom:spacing.sm,backgroundColor:colors.bg,borderTopWidth:StyleSheet.hairlineWidth,borderTopColor:colors.border},brand:{flexDirection:'row',alignItems:'center',gap:spacing.md,marginBottom:spacing.xl},reverse:{flexDirection:'row-reverse'},mark:{width:48,height:48,borderRadius:radius.lg,borderWidth:1,borderColor:colors.border,backgroundColor:colors.surfaceElevated,alignItems:'center',justifyContent:'center'},brandName:{color:colors.textPrimary,fontFamily:theme.fonts.interfaceSemiBold,fontSize:typeScale.h2},kicker:{color:colors.textMuted,fontFamily:theme.fonts.mono,fontSize:9,letterSpacing:0.8,marginTop:3},skip:{minWidth:44,minHeight:44,justifyContent:'center',alignItems:'center'},skipText:{color:colors.textSecondary,fontSize:typeScale.caption},swipeArea:{gap:spacing.sm},
 art:{height:276,borderRadius:radius.xl,backgroundColor:colors.bgSecondary,borderColor:colors.border,borderWidth:1,overflow:'hidden',justifyContent:'center'},
 illustration:{width:'100%',height:'100%',position:'absolute',top:0,left:0},
 artLabel:{position:'absolute',left:16,top:12,flexDirection:'row',alignItems:'center',gap:7,backgroundColor:colors.bgSecondary,padding:4,borderRadius:radius.sm},
 liveDot:{width:6,height:6,borderRadius:3,backgroundColor:colors.brand},
 artLabelText:{fontFamily:theme.fonts.mono,fontSize:9,letterSpacing:0.5,color:colors.textSecondary},
 sectionLabel:{flexDirection:'row',alignItems:'center',gap:7,marginTop:spacing.md},eyebrow:{color:colors.brand,fontSize:typeScale.micro,fontFamily:theme.fonts.monoMedium,letterSpacing:.8},headline:{color:colors.textPrimary,fontSize:typeScale.display,lineHeight:37,marginTop:spacing.xs},support:{color:colors.textSecondary,fontSize:typeScale.body,lineHeight:23,marginBottom:spacing.md},security:{flexDirection:'row',alignItems:'center',gap:spacing.sm,marginTop:spacing.lg},secondary:{color:colors.textMuted,fontSize:typeScale.caption,flexShrink:1,lineHeight:18},progress:{flexDirection:'row',alignItems:'center',justifyContent:'space-between',marginVertical:spacing.sm},page:{color:colors.textSecondary,fontSize:typeScale.micro,fontFamily:theme.fonts.mono},progressDots:{flexDirection:'row',gap:7},progressDot:{width:7,height:7,borderRadius:4,backgroundColor:colors.border},progressActive:{width:25,backgroundColor:colors.brand},actions:{flexDirection:'row',gap:spacing.sm},
});
