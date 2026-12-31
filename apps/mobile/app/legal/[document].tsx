import React, { useState } from 'react';
import { Alert, Linking, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ArrowLeft, ArrowRight, ShieldCheck } from 'lucide-react-native';
import { useI18n } from '../../src/i18n';
import { colors, radius, spacing, theme } from '../../src/theme';
import { LegalLinks } from '../../src/components/LegalLinks';
import { getLegalDocument, LEGAL_DOCUMENTS, LEGAL_REVIEW_NOTICE, LEGAL_VERSION, type LegalLanguage } from '../../src/legal/policy';

export default function LegalDocumentScreen() {
  const router = useRouter();
  const { isRTL } = useI18n();
  const params = useLocalSearchParams<{ document?: string }>();
  const [language, setLanguage] = useState<LegalLanguage>(isRTL ? 'ar' : 'en');
  const rtl = language === 'ar';
  const id = getLegalDocument(params.document);
  const doc = id ? LEGAL_DOCUMENTS[id] : null;
  const align = rtl ? 'right' : 'left';
  const textStyle = { textAlign: align as 'left' | 'right', writingDirection: rtl ? 'rtl' as const : 'ltr' as const, fontFamily: rtl ? theme.fonts.arabic : theme.fonts.interface };
  const headingStyle = { ...textStyle, fontFamily: rtl ? theme.fonts.arabicMedium : theme.fonts.interfaceSemiBold };
  const goBack = () => router.canGoBack() ? router.back() : router.replace('/welcome');
  const open = (url: string) => {
    // External provider policies are opened only after the user taps a link.
    Linking.openURL(url).catch(() => Alert.alert(rtl ? 'تعذر فتح الرابط' : 'Could not open link'));
  };
  return (
    <SafeAreaView edges={['top', 'bottom']} style={styles.safe}>
      <View style={[styles.header, rtl && styles.reverse]}>
        <Pressable accessibilityRole="button" accessibilityLabel={rtl ? 'رجوع' : 'Back'} onPress={goBack} style={styles.back}>
          {rtl ? <ArrowRight size={21} color={colors.textPrimary} /> : <ArrowLeft size={21} color={colors.textPrimary} />}
        </Pressable>
        <View style={{ flex: 1 }}>
          <Text style={[styles.kicker, textStyle]}>{rtl ? 'مركز الشروط والخصوصية' : 'LEGAL CENTER'}</Text>
          <Text accessibilityRole="header" style={[styles.title, headingStyle]}>{doc?.title[language] ?? (rtl ? 'الوثيقة غير موجودة' : 'Document not found')}</Text>
        </View>
        <ShieldCheck size={25} color={colors.brand} />
      </View>
      <View style={styles.languages}>
        {(['en','ar'] as const).map(item => (
          <Pressable key={item} accessibilityRole="button" accessibilityState={{ selected: language === item }}
            accessibilityLabel={item === 'ar' ? 'العربية' : 'English'}
            onPress={() => setLanguage(item)}
            style={[styles.language, language === item && styles.activeLanguage]}>
            <Text style={[styles.languageText, { fontFamily: item === 'ar' ? theme.fonts.arabicMedium : theme.fonts.interfaceSemiBold, color: language === item ? colors.brand : colors.textSecondary }]}>
              {item === 'ar' ? 'العربية' : 'English'}
            </Text>
          </Pressable>
        ))}
      </View>
      <ScrollView key={String(id) + language} contentContainerStyle={styles.content} showsVerticalScrollIndicator>
        {doc ? <>
          <View style={styles.summary}>
            <Text style={[styles.version, textStyle]}>{rtl ? 'الإصدار' : 'VERSION'} {LEGAL_VERSION}</Text>
            <Text style={[styles.subtitle, headingStyle]}>{doc.subtitle[language]}</Text>
            <Text style={[styles.body, textStyle]}>{doc.summary[language]}</Text>
          </View>
          <View style={styles.review}>
            <Text style={[styles.reviewTitle, headingStyle]}>{rtl ? 'مسودة مراجعة قبل النشر' : 'Pre-release review draft'}</Text>
            <Text style={[styles.body, textStyle]}>{LEGAL_REVIEW_NOTICE[language]}</Text>
          </View>
          {doc.sections.map(section => (
            <View key={section.title.en} style={styles.section}>
              <Text accessibilityRole="header" style={[styles.sectionTitle, headingStyle]}>{section.title[language]}</Text>
              <Text style={[styles.body, textStyle]}>{section.body[language]}</Text>
            </View>
          ))}
          <View style={styles.section}>
            <Text accessibilityRole="header" style={[styles.sectionTitle, headingStyle]}>{rtl ? 'مصادر الخدمات الرسمية' : 'Official service policies'}</Text>
            {doc.links.map(link => (
              <Pressable key={link.url} accessibilityRole="link" accessibilityLabel={link.title[language]} onPress={() => open(link.url)} style={styles.externalLink}>
                <Text style={[styles.externalText, headingStyle]}>{link.title[language]} ↗</Text>
              </Pressable>
            ))}
          </View>
        </> : <Text style={[styles.body, textStyle]}>{rtl ? 'اختر إحدى الوثيقتين أدناه.' : 'Choose one of the documents below.'}</Text>}
        <LegalLinks caption={false} language={language} />
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  header: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingHorizontal: spacing.lg, paddingVertical: spacing.md, borderBottomWidth: 1, borderBottomColor: colors.border },
  reverse: { flexDirection: 'row-reverse' },
  back: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: colors.border, borderRadius: radius.md },
  kicker: { color: colors.textMuted, fontSize: 11, marginBottom: 3 },
  title: { color: colors.textPrimary, fontSize: 22, lineHeight: 32 },
  languages: { flexDirection: 'row', gap: spacing.sm, paddingHorizontal: spacing.lg, paddingVertical: spacing.md, borderBottomWidth: 1, borderBottomColor: colors.border },
  language: { flex: 1, minHeight: 44, justifyContent: 'center', alignItems: 'center', borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  activeLanguage: { borderColor: colors.brand, backgroundColor: colors.surfaceElevated },
  languageText: { fontSize: 14, lineHeight: 22 },
  content: { padding: spacing.lg, paddingBottom: spacing.xxl, gap: spacing.md },
  summary: { borderWidth: 1, borderColor: colors.brand, backgroundColor: colors.surface, borderRadius: radius.lg, padding: spacing.lg, gap: spacing.sm },
  version: { color: colors.brand, fontSize: 11, lineHeight: 17 },
  subtitle: { color: colors.textPrimary, fontSize: 19, lineHeight: 28 },
  review: { borderWidth: 1, borderColor: colors.border, backgroundColor: colors.bgSecondary, borderRadius: radius.md, padding: spacing.md, gap: spacing.xs },
  reviewTitle: { color: colors.warning, fontSize: 14, lineHeight: 22 },
  section: { borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, borderRadius: radius.lg, padding: spacing.lg, gap: spacing.sm },
  sectionTitle: { color: colors.textPrimary, fontSize: 17, lineHeight: 26 },
  body: { color: colors.textSecondary, fontSize: 15, lineHeight: 25 },
  externalLink: { minHeight: 44, justifyContent: 'center', borderBottomWidth: 1, borderBottomColor: colors.border },
  externalText: { color: colors.brand, fontSize: 14, lineHeight: 22 },
});
