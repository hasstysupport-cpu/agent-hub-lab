import React from 'react';
import { Pressable, Text, View, StyleSheet } from 'react-native';
import { useRouter } from 'expo-router';
import { useI18n } from '../i18n';
import { colors, spacing, radius, theme } from '../theme';
import { LEGAL_DOCUMENTS, type LegalDocumentId, type LegalLanguage } from '../legal/policy';

const DOCUMENTS: readonly LegalDocumentId[] = ['terms', 'privacy'];

export function LegalLinks({ caption = true, language: selectedLanguage }: { caption?: boolean; language?: LegalLanguage }) {
  const router = useRouter();
  const { isRTL: appRTL } = useI18n();
  const language = selectedLanguage ?? (appRTL ? 'ar' : 'en');
  const isRTL = language === 'ar';
  return (
    <View style={styles.container}>
      {caption ? <Text style={[styles.caption, { textAlign: isRTL ? 'right' : 'left', fontFamily: isRTL ? theme.fonts.arabic : theme.fonts.interface }]}>
        {isRTL ? 'راجع شروط الاستخدام وكيفية التعامل مع بياناتك قبل الربط.' : 'Review the terms and how your data is handled before connecting.'}
      </Text> : null}
      <View style={[styles.row, isRTL && styles.reverse]}>
        {DOCUMENTS.map(document => (
          <Pressable
            key={document}
            accessibilityRole="link"
            accessibilityLabel={LEGAL_DOCUMENTS[document].title[language]}
            onPress={() => router.push({ pathname: '/legal/[document]', params: { document } })}
            style={({ pressed }) => [styles.link, pressed && { opacity: 0.7 }]}
          >
            <Text style={[styles.linkText, { fontFamily: isRTL ? theme.fonts.arabicMedium : theme.fonts.interfaceSemiBold }]}>
              {LEGAL_DOCUMENTS[document].title[language]}
            </Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { marginVertical: spacing.sm, gap: spacing.xs },
  caption: { color: colors.textSecondary, fontSize: 13, lineHeight: 21 },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  reverse: { flexDirection: 'row-reverse' },
  link: { borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.bgSecondary, minHeight: 44, paddingHorizontal: spacing.md, justifyContent: 'center' },
  linkText: { color: colors.brand, fontSize: 13, lineHeight: 21 },
});
