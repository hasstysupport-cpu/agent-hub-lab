/**
 * Files tab — a repository browser (master prompt §4.2, File Manager).
 *
 * Real directory listings and real file contents from GitHub at the chosen ref.
 * A file that is binary, empty or too large says so instead of showing nothing.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Badge, Button, Card, Row, SectionTitle } from '../../src/components/ui';
import { useI18n } from '../../src/i18n';
import { colors, spacing, typeScale, theme } from '../../src/theme';
import { getPat } from '../../src/services/secure-store';
import { listContents, readFileAtRef, type ContentEntry } from '../../src/services/github';
import { friendlyError } from '../../src/services/friendly-error';

const MAX_SHOWN_CHARS = 20000;

function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${Math.round(n / 102.4) / 10} KB`;
  return `${Math.round(n / 104857.6) / 10} MB`;
}

export default function FilesScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { t } = useI18n();
  const params = useLocalSearchParams<{ repo?: string; ref?: string }>();
  const repo = decodeURIComponent(params.repo || '');
  const ref = params.ref || 'main';

  const [path, setPath] = useState('');
  const [entries, setEntries] = useState<ContentEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [openFile, setOpenFile] = useState<{ path: string; text: string | null; truncated: boolean } | null>(null);

  const load = useCallback(
    async (dir: string) => {
      setLoading(true);
      setError('');
      setOpenFile(null);
      try {
        const pat = await getPat();
        if (!pat) throw new Error('Sign in first.');
        setEntries(await listContents(pat, repo, dir, ref));
        setPath(dir);
      } catch (e) {
        setError(friendlyError(e));
        setEntries([]);
      } finally {
        setLoading(false);
      }
    },
    [repo, ref],
  );

  useEffect(() => {
    if (repo) load('');
  }, [repo, load]);

  const open = async (entry: ContentEntry) => {
    if (entry.type === 'dir') {
      load(entry.path);
      return;
    }
    setLoading(true);
    try {
      const pat = await getPat();
      if (!pat) throw new Error('Sign in first.');
      const text = await readFileAtRef(pat, repo, entry.path, ref);
      if (text === null) {
        setOpenFile({ path: entry.path, text: null, truncated: false });
      } else {
        setOpenFile({
          path: entry.path,
          text: text.slice(0, MAX_SHOWN_CHARS),
          truncated: text.length > MAX_SHOWN_CHARS,
        });
      }
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setLoading(false);
    }
  };

  const parent = path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : '';

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: colors.bg }}
      contentContainerStyle={{ paddingTop: insets.top + spacing.md, paddingBottom: spacing.xxl, paddingHorizontal: spacing.lg }}
    >
      <Text style={styles.title}>{t('files_title')}</Text>
      <Text style={styles.mono}>
        {repo} @ {ref}
      </Text>
      <Text style={styles.path}>{path ? `/${path}` : '/'}</Text>

      {loading ? (
        <Card style={{ marginTop: spacing.md }}>
          <ActivityIndicator color={colors.brand} />
        </Card>
      ) : error ? (
        <Card style={{ marginTop: spacing.md }}>
          <Text style={styles.cardTitle}>{t('files_error')}</Text>
          <Text style={styles.note}>{error}</Text>
        </Card>
      ) : openFile ? (
        <>
          <SectionTitle>{openFile.path}</SectionTitle>
          <Card>
            {openFile.text === null ? (
              <Text style={styles.note}>{t('files_binary')}</Text>
            ) : (
              <>
                <Text style={styles.code}>{openFile.text || t('files_empty')}</Text>
                {openFile.truncated ? <Text style={styles.note}>{t('files_truncated')}</Text> : null}
              </>
            )}
          </Card>
          <Button title={t('back')} variant="ghost" onPress={() => setOpenFile(null)} style={{ marginTop: spacing.sm }} />
        </>
      ) : (
        <>
          {path ? (
            <Button title={`.. /${parent}`} variant="ghost" onPress={() => load(parent)} style={{ marginTop: spacing.sm }} />
          ) : null}
          <Card style={{ paddingVertical: spacing.xs, marginTop: spacing.sm }}>
            {entries.length === 0 ? (
              <Text style={styles.note}>{t('files_empty_dir')}</Text>
            ) : (
              entries.map((e) => (
                <Row
                  key={e.sha + e.path}
                  title={e.type === 'dir' ? `${e.name}/` : e.name}
                  subtitle={e.type === 'file' ? formatBytes(e.size) : undefined}
                  right={<Badge text={e.type === 'dir' ? 'dir' : 'file'} tone="neutral" />}
                  onPress={() => open(e)}
                />
              ))
            )}
          </Card>
        </>
      )}

      <Button
        title={t('files_open_diff')}
        variant="ghost"
        onPress={() => router.push({ pathname: '/diff/[repo]', params: { repo: encodeURIComponent(repo), base: ref } })}
        style={{ marginTop: spacing.lg, backgroundColor: colors.surfaceElevated }}
      />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  title: { fontFamily: theme.fonts.interfaceBold, fontSize: typeScale.h1, color: colors.textPrimary },
  mono: { fontFamily: theme.fonts.mono, fontSize: typeScale.caption, color: colors.textSecondary, marginTop: 4 },
  path: { fontFamily: theme.fonts.mono, fontSize: typeScale.caption, color: colors.brand, marginTop: 2 },
  note: { fontFamily: theme.fonts.interface, fontSize: typeScale.caption, color: colors.textSecondary, marginTop: spacing.xs, lineHeight: 18 },
  cardTitle: { fontFamily: theme.fonts.interfaceSemiBold, fontSize: typeScale.body, color: colors.textPrimary },
  code: { fontFamily: theme.fonts.mono, fontSize: 11, color: colors.textPrimary, lineHeight: 16 },
});
