import { memo, useMemo, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { alpha } from '../../../ui/palette';
import { colors, font, radii, spacing, themedStyles } from '../../../ui/theme';
import { Action, EditorFooter } from '../controls';
import { genuiCopy } from '../copy';
import { dispatches, dropped } from '../edits/kanban';
import { chipFill, look } from '../look';
import type { KanbanCard, KanbanColumn, KanbanSpec } from '../specs';
import type { Editor } from '../useEditor';
import { Touch as Pressable } from '../../../ui/Touch';

type Controls = { editor: Editor; selected?: string; select(id: string | undefined): void; columns: KanbanColumn[];
  byColumn: Map<string, KanbanCard[]> };

/** A column's count, `n/limit` when it has one; past the limit it is flagged (more cards are allowed, as on the desktop). */
const countOf = (column: KanbanColumn, cards: number) => column.limit !== undefined ? `${cards}/${column.limit}` : String(cards);

/**
 * A board's columns side by side (scrolling sideways), each with its cards and its limit. With an `editor`, a tap on a
 * card offers Move up / Move down in its column and Move to… another column (the desktop's drag); a card dropped into
 * a `starts` column goes to the agent at once with a `dispatch`.
 */
export function KanbanView({ spec, editor }: { spec: KanbanSpec; editor?: Editor }) {
  const [selected, select] = useState<string>();
  const byColumn = useMemo(() => {
    const groups = new Map<string, KanbanCard[]>(spec.columns.map(({ id }) => [id, []]));
    for (const card of spec.cards) groups.get(card.column)?.push(card);
    return groups;
  }, [spec]);
  const controls = editor && { editor, selected, select, columns: spec.columns, byColumn };
  return (
    <View style={look.gap}>
      <ScrollView horizontal showsHorizontalScrollIndicator nestedScrollEnabled contentContainerStyle={styles.board}>
        {spec.columns.map((column) => <Column key={column.id} column={column} cards={byColumn.get(column.id) ?? []} controls={controls} />)}
      </ScrollView>
      {editor && <EditorFooter editor={editor} />}
    </View>
  );
}

const Column = memo(function Column({ column, cards, controls }: { column: KanbanColumn; cards: KanbanCard[]; controls?: Controls }) {
  const t = genuiCopy();
  const over = column.limit !== undefined && cards.length > column.limit;
  const full = column.limit !== undefined && cards.length === column.limit;
  const countColor = over ? colors.danger : full ? colors.warn : colors.faint;
  return (
    <View testID={`genui-column-${column.id}`} style={[look.well, styles.column, over && { borderColor: alpha(colors.warn, 0.5) }]}>
      <View style={styles.header}>
        <Text numberOfLines={1} style={[look.strong, styles.title]}>{column.label}</Text>
        <Text testID={`genui-count-${column.id}`} style={[styles.count, { color: countColor }]}>{countOf(column, cards.length)}</Text>
      </View>
      {column.starts && <Text style={look.faint}>{t.startsHint}</Text>}
      {cards.map((card, index) => <Card key={card.id} card={card} index={index} total={cards.length} controls={controls} />)}
      {!cards.length && <Text style={look.faint}>{t.noCards}</Text>}
    </View>
  );
});

const Card = memo(function Card({ card, index, total, controls }: {
  card: KanbanCard; index: number; total: number; controls?: Controls;
}) {
  const t = genuiCopy();
  const [choosing, setChoosing] = useState(false);
  const body = <>
    <Text style={look.strong}>{card.title}</Text>
    {!!card.description && <Text numberOfLines={3} style={look.muted}>{card.description}</Text>}
    {(card.tags.length > 0 || !!card.assignee) && <View style={styles.tags}>
      {card.tags.map((tag) => <Text key={tag} style={[look.chip, { color: colors.brand, backgroundColor: chipFill(colors.brand) }]}>{tag}</Text>)}
      {!!card.assignee && <Text style={look.faint}>{card.assignee}</Text>}
    </View>}
  </>;
  if (!controls) return <View style={styles.card}>{body}</View>;
  const { editor, selected, select, columns, byColumn } = controls;
  const isSelected = selected === card.id;
  const busy = editor.sending;
  // A card moved into a `starts` column goes to the agent at once (`dispatch_started`).
  const sendsNow = (working: Record<string, unknown>, base: Record<string, unknown>) => dispatches(base, working).length > 0;
  const moveTo = (column: string, at: number) => {
    setChoosing(false);
    editor.edit({ op: 'order', column, cards: dropped(editor.spec, card.id, column, at) }, { now: sendsNow });
  };
  return (
    <View style={[styles.card, isSelected && styles.cardSelected]}>
      <Pressable testID={`genui-card-${card.id}`} accessibilityRole="button" accessibilityLabel={card.title}
        accessibilityState={{ selected: isSelected }} onPress={() => { setChoosing(false); select(isSelected ? undefined : card.id); }}
        style={styles.cardTap}>{body}</Pressable>
      {isSelected && <View style={styles.actions}>
        <View style={look.row}>
          <Action testID={`genui-up-${card.id}`} label="↑" accessibilityLabel={t.moveUp} disabled={busy || index === 0}
            onPress={() => moveTo(card.column, index - 1)} />
          <Action testID={`genui-down-${card.id}`} label="↓" accessibilityLabel={t.moveDown} disabled={busy || index >= total - 1}
            onPress={() => moveTo(card.column, index + 1)} />
          <Action testID={`genui-move-${card.id}`} label={t.moveTo} disabled={busy || columns.length < 2} on={choosing}
            onPress={() => setChoosing(!choosing)} />
        </View>
        {choosing && columns.filter(({ id }) => id !== card.column).map((column) => {
          const cards = byColumn.get(column.id)?.length ?? 0;
          return <Action key={column.id} testID={`genui-move-${card.id}-${column.id}`} disabled={busy}
            accessibilityLabel={t.moveToColumn(column.label)} onPress={() => moveTo(column.id, cards)}>
            <View style={look.row}>
              <Text numberOfLines={1} style={look.strong}>{column.label}</Text>
              <Text style={[styles.count, { color: column.limit !== undefined && cards >= column.limit ? colors.warn : colors.faint }]}>
                {countOf(column, cards)}</Text>
            </View>
          </Action>;
        })}
      </View>}
    </View>
  );
});

const styles = themedStyles(() => ({
  board: { gap: spacing.md },
  column: { width: 232, padding: spacing.md, gap: spacing.md },
  header: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  title: { flex: 1, minWidth: 0 },
  count: { ...font.mono, fontSize: 11 },
  card: { gap: spacing.xs, padding: spacing.md, borderRadius: radii.well, backgroundColor: colors.surface,
    borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
  cardSelected: { borderColor: colors.accent },
  cardTap: { minHeight: 44, gap: spacing.xs, justifyContent: 'center' },
  actions: { gap: spacing.sm, paddingTop: spacing.xs },
  tags: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing.xs },
}));
