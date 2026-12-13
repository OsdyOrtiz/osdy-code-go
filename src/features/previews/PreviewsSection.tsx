import { Text, View } from 'react-native';
import type { Connection } from '../../connection';
import { Icon } from '../../ui/Icon';
import { Spinner } from '../../ui/Spinner';
import { colors, font, themedStyles } from '../../ui/theme';
import { previewsCopy } from './copy';
import { previewLabel, type Problem } from './model';
import { usePreviews } from './usePreviews';
import { Touch as Pressable } from '../../ui/Touch';

const problemText = (problem: Problem) => problem === 'outdated' ? previewsCopy().outdated : problem.text;

/** The agent panel's dev servers: each opens through the desktop's proxy in the system browser. */
export function PreviewsSection(props: { agentId: string; connection: Connection; generation: number }) {
  const t = previewsCopy();
  const { list, rows, refresh, open } = usePreviews(props);
  return (
    <View style={styles.section}>
      <View style={styles.header}>
        <Text accessibilityRole="header" style={[styles.label, styles.flex]}>{t.title}</Text>
        <Pressable accessibilityRole="button" accessibilityLabel={t.refresh} accessibilityState={{ busy: list.loading }}
          onPress={() => void refresh()} style={({ pressed }) => [styles.refresh, pressed && styles.pressed]}>
          <Text style={styles.refreshLabel}>{t.refresh}</Text>
        </Pressable>
      </View>
      {list.loading && !list.previews.length && <Text style={styles.meta}>{t.loading}</Text>}
      {list.problem && <Text accessibilityLiveRegion="polite" style={styles.error}>{problemText(list.problem)}</Text>}
      {!list.loading && !list.problem && !list.previews.length && <Text style={styles.meta}>{t.empty}</Text>}
      {list.previews.map((preview) => {
        const label = previewLabel(preview.url);
        const row = rows[preview.id];
        const busy = row?.busy === true;
        return (
          <View key={preview.id} testID={`preview-${preview.id}`}>
            <Pressable accessibilityRole="button" accessibilityLabel={t.open(label)}
              accessibilityState={{ busy, disabled: busy }} onPress={() => void open(preview)}
              style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
              <Icon name="monitor" size={14} color={colors.muted} />
              <Text numberOfLines={1} ellipsizeMode="middle" style={[styles.code, styles.flex]}>{label}</Text>
              {busy ? <Spinner /> : <Icon name="right" size={12} color={colors.faint} />}
            </Pressable>
            {row?.problem && (
              <Text accessibilityLiveRegion="polite" style={[styles.error, styles.rowError]}>{problemText(row.problem)}</Text>
            )}
          </View>
        );
      })}
    </View>
  );
}

const styles = themedStyles(() => ({
  section: { gap: 6 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  label: { color: colors.muted, fontSize: 12, ...font.semibold, textTransform: 'uppercase', letterSpacing: 0.7 },
  refresh: { minWidth: 44, minHeight: 44, paddingHorizontal: 8, alignItems: 'center', justifyContent: 'center' },
  refreshLabel: { color: colors.accent, fontSize: 13, ...font.semibold },
  row: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 8 },
  rowError: { paddingHorizontal: 8, paddingBottom: 4 },
  pressed: { opacity: 0.7 },
  flex: { flex: 1, minWidth: 0 },
  meta: { color: colors.muted, ...font.regular, fontSize: 13 },
  error: { color: colors.danger, ...font.regular, fontSize: 13 },
  code: { color: colors.fg, ...font.mono, fontSize: 12 },
}));
