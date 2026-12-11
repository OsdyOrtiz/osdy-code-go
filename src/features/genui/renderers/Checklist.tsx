import { memo } from 'react';
import { Text, View } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';
import { colors, font, spacing, themedStyles } from '../../../ui/theme';
import { genuiCopy } from '../copy';
import { chipFill, look } from '../look';
import type { ChecklistItem, ChecklistSpec, ItemStatus } from '../specs';

const count = (items: ChecklistItem[]): { done: number; total: number } => items.reduce((sum, item) => {
  const nested = count(item.items);
  return { done: sum.done + nested.done + (item.status === 'done' ? 1 : 0), total: sum.total + nested.total + 1 };
}, { done: 0, total: 0 });

/** A checklist's items and sub-items with their run status (desktop checklist.rs icons and tones), read-only. */
export function ChecklistView({ spec }: { spec: ChecklistSpec }) {
  const t = genuiCopy();
  const { done, total } = count(spec.items);
  return (
    <View style={look.gap}>
      <View style={look.row}>
        {spec.run && <Text style={[look.chip, { color: colors.accent, backgroundColor: chipFill(colors.accent) }]}>{t.runPlan}</Text>}
        <Text style={look.faint}>{t.progress(done, total)}</Text>
      </View>
      {spec.items.map((item) => <Row key={item.id} item={item} depth={0} />)}
    </View>
  );
}

const Row = memo(function Row({ item, depth }: { item: ChecklistItem; depth: number }) {
  const t = genuiCopy();
  const finished = item.status === 'done' || item.status === 'skipped';
  return (
    <>
      <View testID={`genui-item-${item.id}`} accessible accessibilityLabel={`${item.label} · ${t.status[item.status]}`}
        style={[styles.row, depth > 0 && { marginLeft: 26 * depth }]}>
        <StatusIcon status={item.status} />
        <View style={styles.text}>
          <Text style={[look.body, finished && styles.finished]}>{item.label}</Text>
          {!!item.note && <Text style={look.muted}>{item.note}</Text>}
        </View>
      </View>
      {item.items.map((child) => <Row key={child.id} item={child} depth={depth + 1} />)}
    </>
  );
});

function StatusIcon({ status }: { status: ItemStatus }) {
  const color = status === 'done' ? colors.ok : status === 'running' ? colors.accent : status === 'failed' ? colors.danger :
    colors.faint;
  return (
    <Svg width={18} height={18} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={2} strokeLinecap="round"
      strokeLinejoin="round" accessible={false}>
      <Circle cx="12" cy="12" r="9" strokeDasharray={status === 'running' ? '4 3' : undefined} />
      {status === 'done' && <Path d="M8 12.5l2.7 2.7L16 9.5" />}
      {status === 'failed' && <Path d="M9 9l6 6M15 9l-6 6" />}
      {status === 'skipped' && <Path d="M6 18L18 6" />}
    </Svg>
  );
}

const styles = themedStyles(() => ({
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.md, paddingVertical: spacing.xs },
  text: { flex: 1, minWidth: 0, gap: 2 },
  finished: { color: colors.muted, textDecorationLine: 'line-through', ...font.regular },
}));
