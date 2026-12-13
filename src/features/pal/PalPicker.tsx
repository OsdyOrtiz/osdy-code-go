import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { fitsUtf8, RemoteError, type Connection } from '../../connection';
import type { Results } from '../../protocol';
import { styles as screenStyles } from '../../screens/styles';
import { Chip } from '../../ui/Chip';
import { Icon } from '../../ui/Icon';
import { Spinner } from '../../ui/Spinner';
import { colors, font, radii, spacing, themedStyles, typeSize } from '../../ui/theme';
import { palCopy } from './copy';
import { PalPreview } from './PalLogo';
import { Touch as Pressable } from '../../ui/Touch';

type Page = Results['list_pals'];
type Operation = { cursor?: string } | { palId: string };
type Failure = { code: string; selecting: boolean };

function isPalId(id: unknown): id is string {
  return typeof id === 'string' && id.length > 0 && fitsUtf8(id, 512);
}

function isPage(page: Page): boolean {
  return !!page && (page.selectedId === null || isPalId(page.selectedId)) &&
    (page.nextCursor === undefined || (typeof page.nextCursor === 'string' && fitsUtf8(page.nextCursor, 1024))) &&
    (page.truncated === undefined || page.truncated === true) &&
    Array.isArray(page.pals) && page.pals.length <= 50 && page.pals.every((pal) => pal &&
      isPalId(pal.id) && typeof pal.name === 'string' && fitsUtf8(pal.name, 512) &&
      (pal.preview === null || (pal.preview && typeof pal.preview.sprite === 'string' &&
        (pal.preview.version === 1 || pal.preview.version === 2))));
}

export function PalPicker({ connection, generation }: { connection: Connection; generation: number }) {
  const t = palCopy();
  const [catalog, setCatalog] = useState<Page>();
  const [operation, setOperation] = useState<Operation | null>({});
  const [failure, setFailure] = useState<Failure>();
  const selecting = !!operation && 'palId' in operation;
  // A new operation clears the last one's failure.
  function start(next: Operation) {
    setFailure(undefined);
    setOperation(next);
  }

  useEffect(() => {
    if (!operation) return;
    let active = true;
    async function apply(action: Operation) {
      try {
        if ('palId' in action) {
          const result = await connection.request('select_pal', action, { generation });
          if (result?.selectedId !== action.palId) throw new RemoteError('bad_response');
          // The catalog selection is independent of the live `pal` event (Pals can be off).
          if (active) setCatalog((current) => current && { ...current, selectedId: result.selectedId });
        } else {
          const page = await connection.request('list_pals', action, { generation });
          if (!isPage(page)) throw new RemoteError('bad_response');
          if (active) setCatalog((current) => {
            if (!current) return page;
            // A library edit may move rows between pages; keep one row per id, in first-seen order.
            const rows = new Map(current.pals.map((pal) => [pal.id, pal]));
            for (const pal of page.pals) rows.set(pal.id, pal);
            return { ...page, pals: [...rows.values()], truncated: current.truncated || page.truncated };
          });
        }
      } catch (error: unknown) {
        if (active) setFailure({ code: error instanceof RemoteError ? error.code : 'failed', selecting: 'palId' in action });
      } finally {
        if (active) setOperation(null);
      }
    }
    void apply(operation);
    return () => { active = false; };
  }, [connection, generation, operation]);

  const error = failure && (failure.code === 'unknown_method' ? t.outdated
    : failure.selecting ? failure.code === 'not_found' ? t.missing : t.selectFailed : t.listFailed);

  return <View style={styles.list}>
    <Text style={[styles.note, screenStyles.onBackdrop]}>{t.subtitle}</Text>
    {operation && <View style={styles.status}>
      <Spinner size={16} />
      <Text accessibilityLiveRegion="polite" style={[styles.note, screenStyles.onBackdrop]}>
        {selecting ? t.selecting : t.loading}
      </Text>
    </View>}
    {error && <Text accessibilityLiveRegion="polite" style={[styles.note, screenStyles.onBackdrop]}>{error}</Text>}
    {catalog?.truncated && <Text style={[styles.note, screenStyles.onBackdrop]}>{t.truncated}</Text>}
    {catalog?.pals.length === 0 && !operation && <Text style={[styles.note, screenStyles.onBackdrop]}>{t.empty}</Text>}
    <View accessibilityRole="radiogroup" accessibilityLabel={t.title} style={styles.list}>
      {catalog?.pals.map((pal) => {
        const selected = catalog.selectedId === pal.id;
        return <Pressable key={pal.id} accessibilityRole="radio" accessibilityLabel={pal.name}
          accessibilityState={{ selected, checked: selected, disabled: !!operation }} disabled={!!operation}
          onPress={() => { if (!selected) start({ palId: pal.id }); }}
          style={({ pressed }) => [styles.row, selected && styles.selected, pressed && styles.pressed]}>
          <View style={styles.preview}>
            <PalPreview connection={connection} preview={pal.preview} size={44}
              fallback={<Icon name="paw" size={20} color={selected ? colors.accent : colors.muted} />} />
          </View>
          <View style={styles.name}>
            <Text numberOfLines={2} style={styles.label}>{pal.name}</Text>
            {selected && <Chip label={t.selected} tone="ok" />}
          </View>
          {selected && <Icon name="check" size={18} color={colors.accent} />}
        </Pressable>;
      })}
    </View>
    {catalog?.nextCursor !== undefined && <Pressable accessibilityRole="button" accessibilityLabel={t.more}
      accessibilityState={{ disabled: !!operation }} disabled={!!operation}
      onPress={() => start({ cursor: catalog.nextCursor })}
      style={({ pressed }) => [styles.more, pressed && styles.pressed]}>
      <Text style={styles.moreLabel}>{t.more}</Text>
      <Icon name="down" size={16} color={colors.accent} />
    </Pressable>}
  </View>;
}

const styles = themedStyles(() => ({
  list: { gap: spacing.md },
  status: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  note: { color: colors.muted, fontSize: typeSize.small, ...font.regular },
  row: { minHeight: 72, flexDirection: 'row', alignItems: 'center', gap: spacing.lg, padding: spacing.md,
    borderRadius: radii.pane, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  selected: { borderColor: colors.accent, backgroundColor: colors.raised },
  pressed: { opacity: 0.75 },
  preview: { width: 58, height: 56, alignItems: 'center', justifyContent: 'center',
    borderRadius: radii.card, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border, backgroundColor: colors.well },
  name: { flex: 1, minWidth: 0, gap: spacing.xs },
  label: { color: colors.fg, fontSize: typeSize.body, ...font.bold },
  more: { minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.sm,
    borderRadius: radii.card, backgroundColor: colors.surface },
  moreLabel: { color: colors.accent, fontSize: typeSize.label, ...font.semibold },
}));
