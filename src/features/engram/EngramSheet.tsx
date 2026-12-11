import { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import type { Connection } from '../../connection';
import type { EngramScope, Memory } from '../../protocol';
import { Button } from '../../ui/Button';
import { Icon } from '../../ui/Icon';
import { alpha } from '../../ui/palette';
import { colors, font, radii, spacing, themedStyles, typeSize } from '../../ui/theme';
import { ChatIcon } from '../chat/icons';
import { Markdown } from '../chat/Markdown';
import { ComposerSheet, inputColors, textStyles } from '../composer/parts';
import { engramCopy } from './copy';
import {
  canLoadMore, moreListing, parseSections, RECENT_PAGE, updatedLabel, type Problem, type SectionKind, type Strip,
} from './model';
import { useEngram } from './useEngram';

export type EngramSheetProps = { agentId: string; connection: Connection; generation: number; onClose: () => void };

// The desktop's memory/view.rs colors, by theme role: purple is the accent, petal magenta, champagne amber.
function kindColor(kind: string) {
  switch (kind.trim().toLowerCase()) {
    case 'bugfix': case 'bug': return colors.danger;
    case 'decision': return colors.accent;
    case 'architecture': return colors.brand;
    case 'discovery': case 'learning': return colors.teal;
    case 'pattern': return colors.ok;
    case 'config': case 'preference': return colors.warn;
    case 'session_summary': case 'summary': return colors.amber;
    default: return colors.magenta;
  }
}

const sectionColor = (kind: SectionKind) =>
  ({ what: colors.brand, why: colors.accent, where: colors.teal, learned: colors.ok })[kind];

/** The Memory button beside the usage ring. */
export function EngramButton({ onPress }: { onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={engramCopy().title} onPress={onPress}
      style={({ pressed }) => [styles.iconTarget, pressed && styles.pressed]}>
      <Icon name="brain" size={20} color={colors.muted} />
    </Pressable>
  );
}

/** The desktop's Memory screen for the agent's folder: list, search, scope, detail and Sync. */
export function EngramSheet({ agentId, connection, generation, onClose }: EngramSheetProps) {
  const t = engramCopy();
  const engram = useEngram({ agentId, connection, generation });
  const { listing, list, detail, sync } = engram;
  const [query, setQuery] = useState('');
  const outdated = list.problem === 'outdated';
  // The scope switch and Reload read the search field, as the desktop's reload does.
  const reload = (scope: EngramScope = listing.scope) => void engram.load({ scope, query, shown: RECENT_PAGE });

  return (
    <ComposerSheet title={t.title} onClose={onClose} actions={!outdated &&
      <Button title={sync.syncing ? t.syncing : t.sync} variant="ghost" disabled={sync.syncing}
        onPress={() => void engram.runSync()} />}>
      {outdated ? <Text accessibilityLiveRegion="polite" style={textStyles.label}>{t.outdated}</Text> : <>
        <Text numberOfLines={1} style={textStyles.meta}>{t.project(list.project, listing.scope === 'all')}</Text>
        {sync.strip && <SyncStrip strip={sync.strip} busy={sync.syncing || sync.unignoring} unignoring={sync.unignoring}
          onUnignore={() => void engram.unignore()} onDismiss={engram.dismiss} />}
        {detail ? <MemoryDetail memory={detail.memory ?? detail.row} loading={!detail.memory && !detail.problem}
          problem={detail.problem} onBack={engram.close} /> : <>
          <TextInput accessibilityLabel={t.search} placeholder={t.search} placeholderTextColor={colors.muted}
            {...inputColors()} style={styles.search} value={query} onChangeText={setQuery} returnKeyType="search"
            onSubmitEditing={() => reload()} />
          <View style={styles.toolbar}>
            <View accessibilityRole="radiogroup" accessibilityLabel={t.scope} style={styles.segments}>
              {(['project', 'all'] as const).map((scope) => {
                const selected = listing.scope === scope;
                return (
                  <Pressable key={scope} accessibilityRole="radio" accessibilityLabel={t.scopes[scope]}
                    accessibilityState={{ checked: selected }} onPress={() => { if (!selected) reload(scope); }}
                    style={({ pressed }) => [styles.segment, selected && styles.segmentSelected, pressed && styles.pressed]}>
                    <Text numberOfLines={1} style={[styles.segmentLabel, selected && styles.segmentLabelSelected]}>
                      {t.scopes[scope]}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
            <Button title={t.reload} variant="ghost" disabled={list.loading} onPress={() => reload()} />
          </View>
          {list.loading && <Text accessibilityLiveRegion="polite" style={textStyles.meta}>{t.loading}</Text>}
          {list.problem && list.problem !== 'outdated' && <View style={styles.group}>
            <ErrorCard text={list.problem.text} />
            <Button title={t.retry} onPress={() => reload()} />
          </View>}
          {!list.loading && !list.problem && !list.items.length &&
            <Text style={[textStyles.meta, styles.empty]}>{listing.query.trim() ? t.noMatches : t.empty}</Text>}
          {list.items.map((memory) => <MemoryRow key={memory.id} memory={memory} all={listing.scope === 'all'}
            onPress={() => void engram.open(memory)} />)}
          {canLoadMore(listing, list.more) && <Button title={t.more} variant="ghost" disabled={list.loading}
            onPress={() => void engram.load(moreListing(listing))} />}
        </>}
      </>}
    </ComposerSheet>
  );
}

function KindChip({ label, color }: { label: string; color: string }) {
  return <Text numberOfLines={1} style={[styles.chip, { color, backgroundColor: alpha(color, 0.14),
    borderColor: alpha(color, 0.35) }]}>{label}</Text>;
}

function MemoryRow({ memory, all, onPress }: { memory: Memory; all: boolean; onPress: () => void }) {
  const t = engramCopy();
  const time = updatedLabel(memory.updatedAt);
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={t.open(memory.title)} onPress={onPress}
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
      <View style={styles.rowHead}>
        <KindChip label={memory.type} color={kindColor(memory.type)} />
        <Text numberOfLines={1} style={styles.rowTitle}>{memory.title}</Text>
      </View>
      <Text numberOfLines={1} style={styles.faint}>{all && memory.project ? `${time} · ${memory.project}` : time}</Text>
    </Pressable>
  );
}

function MemoryDetail({ memory, loading, problem, onBack }: {
  memory: Memory; loading: boolean; problem?: Problem; onBack: () => void;
}) {
  const t = engramCopy();
  const sections = memory.content === undefined ? null : parseSections(memory.content);
  return (
    <View style={styles.group}>
      <Button title={t.back} variant="ghost" style={styles.back} onPress={onBack} />
      <Text accessibilityRole="header" selectable style={styles.detailTitle}>{memory.title}</Text>
      <View style={styles.chips}>
        <KindChip label={`#${memory.id}`} color={colors.faint} />
        <KindChip label={memory.type} color={kindColor(memory.type)} />
        {!!memory.scope && <KindChip label={memory.scope} color={colors.magenta} />}
        {memory.topicKey !== undefined && <KindChip label={memory.topicKey} color={colors.amber} />}
        {memory.revisionCount > 0 && <KindChip label={t.revisions(memory.revisionCount)} color={colors.muted} />}
      </View>
      {loading && <Text accessibilityLiveRegion="polite" style={textStyles.meta}>{t.detailLoading}</Text>}
      {problem && <ErrorCard text={problem === 'outdated' ? t.outdated : problem.text} />}
      {memory.content !== undefined && <View style={styles.card}>
        {sections ? sections.map(({ kind, body }, index) => (
          <View key={index} style={styles.section}>
            <View style={styles.chips}><KindChip label={t.sections[kind]} color={sectionColor(kind)} /></View>
            <Markdown text={body} />
          </View>
        )) : <Markdown text={memory.content} />}
      </View>}
      {memory.truncated && <Text style={textStyles.meta}>{t.cut}</Text>}
    </View>
  );
}

function ErrorCard({ text }: { text: string }) {
  return (
    <View style={styles.error}>
      <ChatIcon name="alert" size={16} color={colors.danger} />
      <Text accessibilityLiveRegion="polite" style={styles.errorText}>{text}</Text>
    </View>
  );
}

function StripLine({ ok, text }: { ok: boolean; text: string }) {
  return <>
    <ChatIcon name={ok ? 'check' : 'alert'} size={16} color={ok ? colors.ok : colors.danger} />
    <Text accessibilityLiveRegion="polite" style={styles.stripText}>{text}</Text>
  </>;
}

/** The desktop's sync strip: the result with Dismiss, the ignored warning with Stop ignoring, and its result. */
function SyncStrip({ strip, busy, unignoring, onUnignore, onDismiss }: {
  strip: Strip; busy: boolean; unignoring: boolean; onUnignore: () => void; onDismiss: () => void;
}) {
  const t = engramCopy();
  return (
    <View testID="engram-sync-strip" style={[styles.strip,
      { backgroundColor: alpha(strip.ok ? colors.ok : colors.danger, 0.08) }]}>
      <View style={styles.stripLine}>
        <StripLine ok={strip.ok} text={strip.message} />
        <Pressable accessibilityRole="button" accessibilityLabel={t.dismiss} onPress={onDismiss}
          style={({ pressed }) => [styles.iconTarget, pressed && styles.pressed]}>
          <ChatIcon name="x" size={16} color={colors.muted} />
        </Pressable>
      </View>
      {strip.ignored !== undefined && <View style={styles.stripLine}>
        <ChatIcon name="alert" size={16} color={colors.warn} />
        <Text style={styles.stripText}>{strip.ignored}</Text>
        <Button title={unignoring ? t.unignoring : t.unignore} variant="ghost" disabled={busy} onPress={onUnignore} />
      </View>}
      {strip.unignored && <View style={styles.stripLine}><StripLine ok={strip.unignored.ok} text={strip.unignored.message} /></View>}
    </View>
  );
}

const styles = themedStyles(() => ({
  group: { gap: spacing.md },
  pressed: { backgroundColor: colors.hover },
  iconTarget: { minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center', borderRadius: radii.well },
  search: { minHeight: 44, paddingHorizontal: spacing.lg, borderRadius: radii.well, borderWidth: 1,
    borderColor: colors.border, backgroundColor: colors.well, color: colors.fg, ...font.regular, fontSize: typeSize.label },
  toolbar: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  segments: { flex: 1, flexDirection: 'row', gap: spacing.xs },
  segment: { minHeight: 44, minWidth: 44, paddingHorizontal: spacing.md, justifyContent: 'center', alignItems: 'center',
    borderRadius: radii.well, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, flexShrink: 1 },
  segmentSelected: { borderColor: colors.accent, backgroundColor: colors.raised },
  segmentLabel: { color: colors.muted, fontSize: typeSize.small, ...font.medium },
  segmentLabelSelected: { color: colors.fg },
  empty: { textAlign: 'center', paddingVertical: spacing.xl },
  row: { minHeight: 44, paddingHorizontal: spacing.lg, paddingVertical: spacing.md, gap: spacing.xs,
    borderRadius: radii.card, backgroundColor: colors.well },
  rowHead: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minWidth: 0 },
  rowTitle: { flex: 1, minWidth: 0, color: colors.fg, fontSize: typeSize.label, ...font.medium },
  faint: { color: colors.faint, fontSize: typeSize.caption, ...font.regular },
  chip: { flexShrink: 0, maxWidth: '100%', overflow: 'hidden', borderRadius: radii.pill, borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: spacing.md, paddingVertical: 2, fontSize: typeSize.caption, ...font.medium },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  back: { alignSelf: 'flex-start' },
  detailTitle: { color: colors.fg, fontSize: typeSize.title, ...font.semibold },
  card: { padding: spacing.lg, gap: spacing.xl, borderRadius: radii.card, backgroundColor: colors.surface,
    borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
  section: { gap: spacing.sm },
  error: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.md, padding: spacing.lg, borderRadius: radii.card,
    backgroundColor: alpha(colors.danger, 0.08), borderWidth: 1, borderColor: alpha(colors.danger, 0.22) },
  errorText: { flex: 1, color: colors.danger, fontSize: typeSize.small, ...font.regular },
  strip: { padding: spacing.md, gap: spacing.sm, borderRadius: radii.card },
  stripLine: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  stripText: { flex: 1, minWidth: 0, color: colors.fg, fontSize: typeSize.caption, ...font.regular },
}));
