/**
 * Memory tab — the Memory Center (master prompt §4.2 and §11.5).
 *
 * Three things, all real:
 *  - the rows that exist, per scope, read from the database
 *  - what a session would actually receive: the memory package ranks the rows for
 *    the request you type and builds the prompt block within its token budget
 *  - adding a knowledge item, which is the one scope a person writes by hand
 *
 * Nothing here invents content. An empty scope says zero, an unreachable database
 * says so, and the prompt preview is the package's own output, not a mock.
 */
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, RefreshControl, ScrollView, Text, View, StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Badge, Button, Card, SectionTitle, TextField } from '../../src/components/ui';
import { useI18n } from '../../src/i18n';
import { colors, spacing, typeScale, theme } from '../../src/theme';
import { data, MEMORY_TABLES, type MemoryScopeCount } from '../../src/services/data';
import { getIdentity } from '../../src/services/secure-store';
import { friendlyError } from '../../src/services/friendly-error';
import { buildMemoryPrompt, type MemoryRecord } from '../../../../packages/memory/src/index';

const LABELS: Record<(typeof MEMORY_TABLES)[number], { en: string; ar: string }> = {
  global_memories: { en: 'Global', ar: 'عامة' },
  project_memories: { en: 'Project', ar: 'المشروع' },
  agent_memories: { en: 'Agent', ar: 'الوكيل' },
  conversation_summaries: { en: 'Conversation summaries', ar: 'ملخصات المحادثات' },
  knowledge_items: { en: 'Knowledge', ar: 'المعرفة' },
};

const CAP = 200;

async function loadRecords(): Promise<{ records: MemoryRecord[]; counts: MemoryScopeCount[] }> {
  const records: MemoryRecord[] = [];
  const counts: MemoryScopeCount[] = [];

  const globals = await data.select<{ id: string; content: string; tags: string[]; importance: number; pinned: boolean; archived: boolean; updated_at: string }>(
    'global_memories',
    { columns: 'id,content,tags,importance,pinned,archived,updated_at', limit: CAP },
  );
  counts.push({ table: 'global_memories', count: globals.length, capped: globals.length >= CAP });
  for (const r of globals) {
    records.push({ id: r.id, scope: 'global', content: r.content, tags: r.tags, importance: r.importance, pinned: r.pinned, archived: r.archived, updatedAt: r.updated_at });
  }

  const projects = await data.select<{ id: string; project_id: string | null; content: string; tags: string[]; importance: number; pinned: boolean; archived: boolean; updated_at: string }>(
    'project_memories',
    { columns: 'id,project_id,content,tags,importance,pinned,archived,updated_at', limit: CAP },
  );
  counts.push({ table: 'project_memories', count: projects.length, capped: projects.length >= CAP });
  for (const r of projects) {
    records.push({ id: r.id, scope: 'project', projectId: r.project_id, content: r.content, tags: r.tags, importance: r.importance, pinned: r.pinned, archived: r.archived, updatedAt: r.updated_at });
  }

  const agents = await data.select<{ id: string; agent_id: string | null; project_id: string | null; content: string; tags: string[]; importance: number; pinned: boolean; archived: boolean; updated_at: string }>(
    'agent_memories',
    { columns: 'id,agent_id,project_id,content,tags,importance,pinned,archived,updated_at', limit: CAP },
  );
  counts.push({ table: 'agent_memories', count: agents.length, capped: agents.length >= CAP });
  for (const r of agents) {
    records.push({ id: r.id, scope: 'agent', agentId: r.agent_id, projectId: r.project_id, content: r.content, tags: r.tags, importance: r.importance, pinned: r.pinned, archived: r.archived, updatedAt: r.updated_at });
  }

  const summaries = await data.select<{ id: string; session_id: string; project_id: string | null; agent_id: string | null; summary: string; work_done: string | null; work_remaining: string | null; created_at: string }>(
    'conversation_summaries',
    { columns: 'id,session_id,project_id,agent_id,summary,work_done,work_remaining,created_at', limit: CAP },
  );
  counts.push({ table: 'conversation_summaries', count: summaries.length, capped: summaries.length >= CAP });
  for (const r of summaries) {
    records.push({ id: r.id, scope: 'summary', content: r.summary, projectId: r.project_id, agentId: r.agent_id, updatedAt: r.created_at, workDone: r.work_done, workRemaining: r.work_remaining });
  }

  const knowledge = await data.select<{ id: string; title: string; body: string | null; tags: string[]; updated_at: string }>(
    'knowledge_items',
    { columns: 'id,title,body,tags,updated_at', limit: CAP },
  );
  counts.push({ table: 'knowledge_items', count: knowledge.length, capped: knowledge.length >= CAP });
  for (const r of knowledge) {
    records.push({ id: r.id, scope: 'knowledge', content: r.body ? `${r.title}: ${r.body}` : r.title, tags: r.tags, updatedAt: r.updated_at });
  }

  return { records, counts };
}

export default function MemoryTab() {
  const insets = useSafeAreaInsets();
  const { t, isRTL, lang } = useI18n();
  const [records, setRecords] = useState<MemoryRecord[] | null>(null);
  const [counts, setCounts] = useState<MemoryScopeCount[]>([]);
  const [error, setError] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const [request, setRequest] = useState('');
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [saving, setSaving] = useState(false);
  const [saveNote, setSaveNote] = useState('');

  const load = useCallback(async () => {
    try {
      const { records: rows, counts: c } = await loadRecords();
      setRecords(rows);
      setCounts(c);
      setError('');
    } catch (e) {
      setRecords(null);
      setError(friendlyError(e));
    } finally {
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const preview = useMemo(() => {
    if (!records) return null;
    return buildMemoryPrompt(records, { requestText: request.trim() || undefined, now: new Date().toISOString() });
  }, [records, request]);

  const addKnowledge = async () => {
    if (!title.trim()) return;
    setSaving(true);
    setSaveNote('');
    try {
      const identity = await getIdentity();
      if (!identity) throw new Error('No identity token on this device yet.');
      await data.insert('knowledge_items', {
        user_id: identity.userId,
        title: title.trim(),
        body: body.trim() || null,
        source_kind: 'manual',
      });
      setTitle('');
      setBody('');
      setSaveNote('Saved.');
      await load();
    } catch (e) {
      setSaveNote(friendlyError(e));
    } finally {
      setSaving(false);
    }
  };

  const total = counts.reduce((sum, c) => sum + c.count, 0);

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: colors.bg }}
      contentContainerStyle={{ paddingTop: insets.top + spacing.md, paddingBottom: spacing.xxl, paddingHorizontal: spacing.lg }}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={() => {
            setRefreshing(true);
            load();
          }}
          tintColor={colors.brand}
        />
      }
    >
      <Text style={[styles.title, { textAlign: isRTL ? 'right' : 'left' }]}>{t('nav_memory')}</Text>

      {records === null && error ? (
        <Card style={{ marginTop: spacing.md }}>
          <Text style={styles.cardTitle}>{t('memory_unavailable')}</Text>
          <Text style={styles.note}>{error}</Text>
          <Text style={styles.note}>
            Nothing is shown rather than a zero, because an empty memory and an unreachable one are different problems.
          </Text>
        </Card>
      ) : records === null ? (
        <Card style={{ marginTop: spacing.md }}>
          <ActivityIndicator color={colors.brand} />
        </Card>
      ) : (
        <>
          <View style={{ flexDirection: 'row', marginTop: spacing.xs, gap: spacing.xs }}>
            <Badge text={`${total} ${lang === 'ar' ? 'سجل' : 'records'}`} tone={total > 0 ? 'success' : 'neutral'} />
            <Badge text="live from database" tone="success" />
          </View>

          <SectionTitle>{t('memory_scopes')}</SectionTitle>
          {counts.map((c) => (
            <Card key={c.table} style={{ marginBottom: spacing.sm }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                <Text style={styles.cardTitle}>{LABELS[c.table][lang]}</Text>
                <Badge text={c.capped ? `${c.count}+` : String(c.count)} tone={c.count > 0 ? 'success' : 'neutral'} />
              </View>
              <Text style={styles.note}>{c.table}</Text>
            </Card>
          ))}

          <SectionTitle>{t('memory_preview')}</SectionTitle>
          <TextField
            label={t('memory_preview_label')}
            value={request}
            onChangeText={setRequest}
            placeholder={t('memory_preview_placeholder')}
            placeholderTextColor={colors.textMuted}
            autoCapitalize="none"
          />
          {preview ? (
            <Card style={{ marginTop: spacing.sm }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                <Text style={styles.cardTitle}>{`${preview.sections.reduce((n, sec) => n + sec.items.length, 0)} ${lang === 'ar' ? 'سجل داخل' : 'included'}`}</Text>
                <Badge text={`~${preview.totalTokens} tok`} tone={preview.totalTokens > 0 ? 'brand' : 'neutral'} />
              </View>
              <Text style={styles.note}>
                {`${preview.dropped} dropped by budget, ${preview.excluded} out of scope, ${preview.redacted} redacted`}
              </Text>
              <Text style={styles.prompt}>{preview.text || (lang === 'ar' ? 'مفيش ذاكرة تدخل في الطلب ده.' : 'Nothing would be sent for this request.')}</Text>
            </Card>
          ) : null}

          <SectionTitle>{t('memory_add')}</SectionTitle>
          <TextField
            label={t('memory_add_title')}
            value={title}
            onChangeText={setTitle}
            placeholder="Deploy notes"
            placeholderTextColor={colors.textMuted}
          />
          <TextField
            label={t('memory_add_body')}
            value={body}
            onChangeText={setBody}
            placeholder={t('memory_add_placeholder')}
            placeholderTextColor={colors.textMuted}
            multiline
            style={{ minHeight: 88, textAlignVertical: 'top' }}
          />
          <Button title={t('memory_add_save')} onPress={addKnowledge} loading={saving} disabled={!title.trim() || saving} style={{ marginTop: spacing.sm }} />
          {saveNote ? <Text style={styles.note}>{saveNote}</Text> : null}
        </>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  title: { fontFamily: theme.fonts.interfaceBold, fontSize: typeScale.h1, color: colors.textPrimary },
  note: { fontFamily: theme.fonts.interface, fontSize: typeScale.caption, color: colors.textSecondary, marginTop: spacing.xs, lineHeight: 18 },
  cardTitle: { fontFamily: theme.fonts.interfaceSemiBold, fontSize: typeScale.body, color: colors.textPrimary },
  prompt: { fontFamily: theme.fonts.mono, fontSize: 11, color: colors.textSecondary, marginTop: spacing.xs, lineHeight: 16 },
});
