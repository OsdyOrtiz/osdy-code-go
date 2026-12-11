import { memo, useMemo } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { alpha } from '../../../ui/palette';
import { colors, font, spacing, themedStyles } from '../../../ui/theme';
import { genuiCopy } from '../copy';
import { chipFill, look, toneColor } from '../look';
import { cellText, sortedRows, statusTone, type Column, type TableRow, type TableSpec } from '../specs';

/** Rows drawn inline; the rest are counted. */
export const TABLE_ROWS = 100;

const widthOf = (chars: number) => Math.min(240, Math.max(72, chars * 7.5 + 24));

/** A read-only table: the spec's sort (▲/▼ on its column), status cells as chips, selected rows tinted, scrolling sideways. */
export function TableView({ spec }: { spec: TableSpec }) {
  const t = genuiCopy();
  const { rows, widths } = useMemo(() => {
    const shown = sortedRows(spec).slice(0, TABLE_ROWS);
    return { rows: shown, widths: spec.columns.map((column) => widthOf(Math.max(column.label.length + 2,
      ...shown.map((row) => Math.min(30, cellText(row.cells[column.key]).length))))) };
  }, [spec]);
  const selected = useMemo(() => new Set(spec.selection), [spec.selection]);
  const hidden = spec.rows.length - rows.length;
  return (
    <View style={look.gap}>
      <ScrollView horizontal showsHorizontalScrollIndicator nestedScrollEnabled>
        <View style={[look.well, styles.table]}>
          <View style={[styles.row, styles.head]}>
            {spec.columns.map((column, n) => {
              const arrow = spec.sort?.column === column.key ? (spec.sort.descending ? ' ▼' : ' ▲') : '';
              return <Text key={column.key} numberOfLines={1}
                style={[styles.cell, styles.headText, { width: widths[n], textAlign: column.align }]}>{column.label + arrow}</Text>;
            })}
          </View>
          {rows.map((row) => <Row key={row.id} row={row} columns={spec.columns} widths={widths} selected={selected.has(row.id)} />)}
        </View>
      </ScrollView>
      {!spec.rows.length && <Text style={look.faint}>{t.noRows}</Text>}
      {hidden > 0 && <Text style={look.faint}>{t.moreRows(hidden)}</Text>}
    </View>
  );
}

const Row = memo(function Row({ row, columns, widths, selected }: {
  row: TableRow; columns: Column[]; widths: number[]; selected: boolean;
}) {
  return (
    <View testID={`genui-row-${row.id}`} accessibilityState={{ selected }}
      style={[styles.row, styles.body, selected && { backgroundColor: alpha(colors.accent, 0.12) }]}>
      {columns.map((column, n) => {
        const value = cellText(row.cells[column.key]);
        if (column.type === 'status' && value) {
          const color = toneColor(statusTone(value));
          return <View key={column.key} style={[styles.cell, { width: widths[n] }]}>
            <Text numberOfLines={1} style={[look.chip, { color, backgroundColor: chipFill(color) }]}>{value}</Text>
          </View>;
        }
        return <Text key={column.key} numberOfLines={2} selectable
          style={[styles.cell, column.type === 'number' ? styles.number : column.type === 'link' ? styles.link : styles.text,
            { width: widths[n], textAlign: column.align }]}>{value}</Text>;
      })}
    </View>
  );
});

const styles = themedStyles(() => ({
  table: { overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center' },
  head: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
  body: { minHeight: 36, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: alpha(colors.border, 0.6) },
  cell: { paddingHorizontal: spacing.md, paddingVertical: spacing.sm },
  headText: { color: colors.muted, ...font.semibold, fontSize: 12 },
  text: { color: colors.fg, ...font.regular, fontSize: 13 },
  number: { color: colors.fg, ...font.mono, fontSize: 12 },
  link: { color: colors.brand, ...font.regular, fontSize: 13, textDecorationLine: 'underline' },
}));
