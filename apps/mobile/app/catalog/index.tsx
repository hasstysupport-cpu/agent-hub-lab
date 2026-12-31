import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ChevronLeft, Bot, ChevronRight, Monitor, FolderGit2 } from 'lucide-react-native';
import { catalogSetupRoute, projectSetupRoute } from '../../src/catalog/launch-intent';
import { ToolDirectory } from '../../src/catalog/ToolDirectory';
import { useI18n } from '../../src/i18n';
import { colors, fonts, radius, spacing, typeScale } from '../../src/theme';

export default function CatalogAgentsScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { isRTL } = useI18n();
  return (
    <ScrollView style={styles.screen} contentContainerStyle={[styles.body, { paddingTop: insets.top + spacing.sm, paddingBottom: Math.max(insets.bottom, spacing.xxl) }]} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
      <View style={[styles.header, isRTL && styles.reverse]}>
        <Pressable accessibilityRole="button" accessibilityLabel={isRTL ? 'رجوع' : 'Back'} onPress={() => router.back()} style={styles.back}>
          <ChevronLeft size={23} color={colors.textPrimary} style={isRTL ? { transform: [{ rotate: '180deg' }] } : undefined} />
        </Pressable>
        <View style={{ flex: 1, gap: spacing.xs }}><Text style={[styles.kicker, isRTL && styles.rtl]}>{isRTL ? 'مختبر الأدوات' : 'AGENT LAB'}</Text><Text style={[styles.title, isRTL && styles.rtl]}>{isRTL ? 'الوكلاء والمحررات' : 'Agents & IDEs'}</Text></View>
      </View>
      <View style={styles.hero}>
        <View style={[styles.heroRow, isRTL && styles.reverse]}>
          <View style={styles.icon}><Bot color={colors.accent} size={25} /></View>
          <View style={{ flex: 1, gap: spacing.xs }}>
            <Text style={[styles.heroTitle, isRTL && styles.rtl]}>{isRTL ? 'اكتشف الأدوات المناسبة لمشروعك' : 'Find the right tool for your project'}</Text>
            <Text style={[styles.desc, isRTL && styles.rtl]}>{isRTL ? 'استعرض CLI وIDE والخدمات مع توضيح ما جرى اختباره وما لم يتصل بالتشغيل.' : 'Explore CLI, IDE and cloud products with honest execution status and the surfaces that have actually been tested.'}</Text>
          </View>
        </View>
        <Pressable accessibilityRole="button" onPress={() => router.push(projectSetupRoute())} style={[styles.guideButton, isRTL && styles.reverse]}>
          <FolderGit2 size={19} color={colors.bg} /><Text style={[styles.guideText, isRTL && styles.rtl]}>{isRTL ? 'اختار المشروع أولاً' : 'Choose a project first'}</Text><ChevronRight size={17} color={colors.bg} style={isRTL ? { transform: [{ rotate: '180deg' }] } : undefined} />
        </Pressable>
        <Pressable accessibilityRole="button" onPress={() => router.push('/catalog/environments')} style={[styles.envButton, isRTL && styles.reverse]}>
          <Monitor size={19} color={colors.brand} /><Text style={styles.envText}>{isRTL ? 'دليل بيئات التشغيل' : 'Browse environments'}</Text><ChevronRight size={17} color={colors.textMuted} style={isRTL ? { transform: [{ rotate: '180deg' }] } : undefined} />
        </Pressable>
      </View>
      <ToolDirectory isRTL={isRTL} launchContext="choose-project" onDetails={item=>router.push({pathname:'/catalog/agents/[id]',params:{id:item.id}})} onLaunch={item=>{const route=catalogSetupRoute(item);if(route)router.push(route)}} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { direction: 'ltr', flex: 1, backgroundColor: colors.bg }, body: { paddingHorizontal: spacing.lg, gap: spacing.lg },
  rtl: { textAlign: 'right' }, reverse: { flexDirection: 'row-reverse' },
  header: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  back: { width: 44, height: 44, borderRadius: radius.md, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, alignItems: 'center', justifyContent: 'center' },
  kicker: { color: colors.accent, fontFamily: fonts.interfaceSemiBold, fontSize: typeScale.micro, letterSpacing: 0.8 },
  title: { color: colors.textPrimary, fontFamily: fonts.interfaceSemiBold, fontSize: typeScale.h1 },
  hero: { backgroundColor: colors.surfaceElevated, borderRadius: radius.xl, padding: spacing.lg, borderColor: colors.border, borderWidth: 1, gap: spacing.md },
  heroRow: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.md },
  icon: { width: 44, height: 44, borderRadius: radius.md, backgroundColor: colors.bgSecondary, alignItems: 'center', justifyContent: 'center' },
  heroTitle: { color: colors.textPrimary, fontFamily: fonts.interfaceSemiBold, fontSize: typeScale.h3 },
  desc: { color: colors.textSecondary, fontFamily: fonts.interface, fontSize: typeScale.caption, lineHeight: 20 },
  guideButton: { flexDirection: 'row', alignItems: 'center', minHeight: 50, borderRadius: radius.md, paddingHorizontal: spacing.md, gap: spacing.sm, backgroundColor: colors.brand },
  guideText: { flex: 1, color: colors.bg, fontFamily: fonts.interfaceSemiBold, fontSize: typeScale.body },
  envButton: { flexDirection: 'row', alignItems: 'center', minHeight: 48, borderRadius: radius.md, borderWidth: 1, borderColor: colors.brandDeep, paddingHorizontal: spacing.md, gap: spacing.sm, backgroundColor: colors.bgSecondary },
  envText: { flex: 1, color: colors.brand, fontFamily: fonts.interfaceSemiBold, fontSize: typeScale.body },
});
