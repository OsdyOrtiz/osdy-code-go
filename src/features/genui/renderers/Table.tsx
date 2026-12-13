import { memo, useMemo, useState } from 'react';
import { ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { alpha } from '../../../ui/palette';
import { colors, currentTheme, font, radii, spacing, themedStyles } from '../../../ui/theme';
import { Action, EditorFooter } from '../controls';
import { genuiCopy } from '../copy';
import { cycleSort, toggledSelection, valueFromText, visibleRows, type Sort } from '../edits/table';
import { same } from '../edits/util';
import { chipFill, look, toneColor } from '../look';
import { cellText, statusTone, type Column, type TableRow, type TableSpec } from '../specs';
import type { Editor } from '../useEditor';
import { Touch as Pressable } from '../../../ui/Touch';

/** Rows drawn inline; the rest are counted. */
export const TABLE_ROWS = 100;
/** The selection column's width: a 44 dp target. */
const CHECK_WIDTH = 44;

const widthOf = (chars: number) => Math.min(240, Math.max(72, chars * 7.5 + 24));
const sameSort = (a?: Sort, b?: Sort) => a?.column === b?.column && a?.descending === b?.descending;

/**
 * A table as on the desktop: header taps sort the view (ascending, descending, the agent's order), the filter keeps rows
 * with a matching cell, status cells are chips, selected rows are tinted. With an `editor`, rows are selected with
 * their check (when `selectable`) and cells edited with a tap (when `editable`); both wait to be sent.
 */
export function TableView({ spec, editor }: { spec: TableSpec; editor?: Editor }) {
  const t = genuiCopy();
  const [view, setView] = useState<{ agent?: Sort; sort?: Sort }>({ agent: spec.sort, sort: spec.sort });
  // A new sort from the agent resets the view's.
  if (!sameSort(view.agent, spec.sort)) setView({ agent: spec.sort, sort: spec.sort });
  const [filter, setFilter] = useState('');
  const [editing, setEditing] = useState<{ row: string; column: string; text: string }>();
  const selecting = !!editor && spec.selectable;
  const busy = !!editor?.sending;

  const { rows, widths } = useMemo(() => {
    const byId = new Map(spec.rows.map((row) => [row.id, row]));
    const shown = visibleRows(spec, view.sort, filter).slice(0, TABLE_ROWS).map((id) => byId.get(id)!);
    return { rows: shown, widths: spec.columns.map((column) => widthOf(Math.max(column.label.length + 2,
      ...shown.map((row) => Math.min(30, cellText(row.cells[column.key]).length))))) };
  }, [spec, view.sort, filter]);
  const matching = filter.trim() ? visibleRows(spec, undefined, filter).length : spec.rows.length;
  const selected = useMemo(() => new Set(spec.selection), [spec.selection]);
  const hidden = matching - rows.length;

  const select = selecting ? (row: string) => editor.edit({ op: 'select', rows: toggledSelection({ selection: spec.selection }, row) }) :
    undefined;
  const startEdit = editor && spec.editable && !busy ?
    (row: string, column: string) => setEditing({ row, column, text: cellText(spec.rows.find(({ id }) => id === row)?.cells[column]) }) :
    undefined;
  const saveEdit = () => {
    if (!editor || !editing) return;
    const result = valueFromText({ columns: spec.columns }, editing.column, editing.text);
    if ('error' in result) {
      editor.refuse(t.needsNumber(result.label, result.text));
      return;
    }
    setEditing(undefined);
    const now = spec.rows.find(({ id }) => id === editing.row)?.cells[editing.column] ?? null;
    if (!same(now, result.value)) editor.edit({ op: 'edit_cell', row: editing.row, column: editing.column, value: result.value });
  };
  const editingColumn = editing && spec.columns.find(({ key }) => key === editing.column);

  return (
    <View style={look.gap}>
      {!!editor && spec.rows.length > 0 &&
        <TextInput testID="genui-filter" accessibilityLabel={t.filter} placeholder={t.filter} placeholderTextColor={colors.faint}
          value={filter} onChangeText={setFilter} autoCorrect={false} style={styles.filter}
          cursorColor={colors.accent} selectionColor={alpha(colors.accent, 0.4)}
          keyboardAppearance={currentTheme().light ? 'light' : 'dark'} />}
      <ScrollView horizontal showsHorizontalScrollIndicator nestedScrollEnabled>
        <View style={[look.well, styles.table]}>
          <View style={[styles.row, styles.head]}>
            {selecting && <View style={styles.check} />}
            {spec.columns.map((column, n) => {
              const arrow = view.sort?.column === column.key ? (view.sort.descending ? ' ▼' : ' ▲') : '';
              const label = <Text numberOfLines={1} style={[styles.cell, styles.headText, { width: widths[n], textAlign: column.align }]}>
                {column.label + arrow}</Text>;
              return editor ?
                <Pressable key={column.key} testID={`genui-sort-${column.key}`} accessibilityRole="button"
                  accessibilityLabel={t.sortBy(column.label)} onPress={() => setView({ ...view, sort: cycleSort(view.sort, column.key) })}
                  style={styles.headTap}>{label}</Pressable> :
                <View key={column.key}>{label}</View>;
            })}
          </View>
          {rows.map((row) => <Row key={row.id} row={row} columns={spec.columns} widths={widths} selected={selected.has(row.id)}
            onSelect={select} onEdit={startEdit} disabled={busy} />)}
        </View>
      </ScrollView>
      {!spec.rows.length && <Text style={look.faint}>{t.noRows}</Text>}
      {spec.rows.length > 0 && matching === 0 && <Text style={look.faint}>{t.noMatch}</Text>}
      {hidden > 0 && <Text style={look.faint}>{t.moreRows(hidden)}</Text>}
      {editing && editingColumn && <View style={styles.editing}>
        <Text style={look.label}>{t.editCell(editingColumn.label, editing.row)}</Text>
        <TextInput testID="genui-cell-input" accessibilityLabel={t.editCell(editingColumn.label, editing.row)} autoFocus
          value={editing.text} onChangeText={(text) => setEditing({ ...editing, text })} onSubmitEditing={saveEdit}
          keyboardType={editingColumn.type === 'number' ? 'numeric' : 'default'} style={styles.filter}
          cursorColor={colors.accent} selectionColor={alpha(colors.accent, 0.4)}
          keyboardAppearance={currentTheme().light ? 'light' : 'dark'} />
        <View style={look.row}>
          <Action testID="genui-cell-cancel" label={t.cancel} onPress={() => setEditing(undefined)} />
          <Action testID="genui-cell-save" label={t.save} tone="primary" onPress={saveEdit} disabled={busy} />
        </View>
      </View>}
      {editor && <EditorFooter editor={editor} />}
    </View>
  );
}

const Row = memo(function Row({ row, columns, widths, selected, onSelect, onEdit, disabled }: {
  row: TableRow; columns: Column[]; widths: number[]; selected: boolean; disabled: boolean;
  onSelect?: (row: string) => void; onEdit?: (row: string, column: string) => void;
}) {
  const t = genuiCopy();
  return (
    <View testID={`genui-row-${row.id}`} accessibilityState={{ selected }}
      style={[styles.row, styles.body, selected && { backgroundColor: alpha(colors.accent, 0.12) }]}>
      {onSelect && <Pressable testID={`genui-select-${row.id}`} accessibilityRole="checkbox"
        accessibilityLabel={t.selectRow(cellText(row.cells[columns[0]?.key ?? '']) || row.id)}
        accessibilityState={{ checked: selected, disabled }} disabled={disabled} onPress={() => onSelect(row.id)} style={styles.check}>
        <View style={[styles.box, selected && styles.boxOn]}>{selected && <View style={styles.dot} />}</View>
      </Pressable>}
      {columns.map((column, n) => {
        const value = cellText(row.cells[column.key]);
        const content = column.type === 'status' && value ?
          <View style={[styles.cell, { width: widths[n] }]}>
            <Text numberOfLines={1} style={[look.chip, { color: toneColor(statusTone(value)), backgroundColor: chipFill(toneColor(statusTone(value))) }]}>
              {value}</Text>
          </View> :
          <Text numberOfLines={2} selectable={!onEdit}
            style={[styles.cell, column.type === 'number' ? styles.number : column.type === 'link' ? styles.link : styles.text,
              { width: widths[n], textAlign: column.align }]}>{value}</Text>;
        return onEdit ?
          <Pressable key={column.key} testID={`genui-cell-${row.id}-${column.key}`} accessibilityRole="button"
            accessibilityLabel={t.editCell(column.label, row.id)} onPress={() => onEdit(row.id, column.key)} style={styles.cellTap}>
            {content}</Pressable> :
          <View key={column.key}>{content}</View>;
      })}
    </View>
  );
});

const styles = themedStyles(() => ({
  table: { overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center' },
  head: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
  headTap: { minHeight: 44, justifyContent: 'center' },
  body: { minHeight: 36, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: alpha(colors.border, 0.6) },
  cell: { paddingHorizontal: spacing.md, paddingVertical: spacing.sm },
  cellTap: { minHeight: 44, justifyContent: 'center' },
  headText: { color: colors.muted, ...font.semibold, fontSize: 12 },
  text: { color: colors.fg, ...font.regular, fontSize: 13 },
  number: { color: colors.fg, ...font.mono, fontSize: 12 },
  link: { color: colors.brand, ...font.regular, fontSize: 13, textDecorationLine: 'underline' },
  check: { width: CHECK_WIDTH, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  box: { width: 18, height: 18, borderRadius: 4, borderWidth: 1.5, borderColor: colors.faint, alignItems: 'center',
    justifyContent: 'center' },
  boxOn: { borderColor: colors.accent },
  dot: { width: 10, height: 10, borderRadius: 2, backgroundColor: colors.accent },
  filter: { minHeight: 44, paddingHorizontal: spacing.lg, borderRadius: radii.well, borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border, backgroundColor: colors.well, color: colors.fg, ...font.regular, fontSize: 13 },
  editing: { gap: spacing.sm },
}));
