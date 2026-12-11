import { memo, useMemo } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { colors, font, radii, spacing, themedStyles } from '../../../ui/theme';
import { genuiCopy } from '../copy';
import { chipFill, look } from '../look';
import type { KanbanCard, KanbanColumn, KanbanSpec } from '../specs';

/** A board's columns side by side (scrolling sideways), each with its cards and its limit, read-only. */
export function KanbanView({ spec }: { spec: KanbanSpec }) {
  const byColumn = useMemo(() => {
    const groups = new Map<string, KanbanCard[]>(spec.columns.map(({ id }) => [id, []]));
    for (const card of spec.cards) groups.get(card.column)?.push(card);
    return groups;
  }, [spec]);
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator nestedScrollEnabled contentContainerStyle={styles.board}>
      {spec.columns.map((column) => <Column key={column.id} column={column} cards={byColumn.get(column.id) ?? []} />)}
    </ScrollView>
  );
}

const Column = memo(function Column({ column, cards }: { column: KanbanColumn; cards: KanbanCard[] }) {
  const t = genuiCopy();
  const over = column.limit !== undefined && cards.length > column.limit;
  const full = column.limit !== undefined && cards.length === column.limit;
  const countColor = over ? colors.danger : full ? colors.warn : colors.faint;
  return (
    <View testID={`genui-column-${column.id}`} style={[look.well, styles.column]}>
      <View style={styles.header}>
        <Text numberOfLines={1} style={[look.strong, styles.title]}>{column.label}</Text>
        <Text style={[styles.count, { color: countColor }]}>
          {column.limit !== undefined ? `${cards.length}/${column.limit}` : String(cards.length)}
        </Text>
      </View>
      {cards.map((card) => <Card key={card.id} card={card} />)}
      {!cards.length && <Text style={look.faint}>{t.noCards}</Text>}
    </View>
  );
});

const Card = memo(function Card({ card }: { card: KanbanCard }) {
  return (
    <View style={styles.card}>
      <Text style={look.strong}>{card.title}</Text>
      {!!card.description && <Text numberOfLines={3} style={look.muted}>{card.description}</Text>}
      {(card.tags.length > 0 || !!card.assignee) && <View style={styles.tags}>
        {card.tags.map((tag) => <Text key={tag} style={[look.chip, { color: colors.brand, backgroundColor: chipFill(colors.brand) }]}>{tag}</Text>)}
        {!!card.assignee && <Text style={look.faint}>{card.assignee}</Text>}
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
  tags: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing.xs },
}));
