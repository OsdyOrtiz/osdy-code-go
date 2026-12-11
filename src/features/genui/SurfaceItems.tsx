import type { ReactNode } from 'react';
import { Text, View } from 'react-native';
import type { Item } from '../../protocol';
import { colors, font, radii, spacing, themedStyles } from '../../ui/theme';
import { useGenUi } from './context';
import { genuiCopy } from './copy';
import { KindIcon } from './icons';
import { homeKey, itemSurface } from './model';
import { SurfaceCard, surfaceName } from './SurfaceCard';

type ToolItem = Extract<Item, { kind: 'tool' }>;
type MessageItem = Extract<Item, { kind: 'message' }>;

/** A quiet one-line step about a surface (the desktop's superseded and event rows). */
function SurfaceStep({ kind, text }: { kind?: string; text: string }) {
  return (
    <View accessible accessibilityLabel={text} style={styles.step}>
      <KindIcon kind={kind ?? 'unknown'} size={16} color={colors.faint} />
      <Text numberOfLines={1} style={styles.stepText}>{text}</Text>
    </View>
  );
}

/** The line under a generic step when the desktop can't send surfaces. */
function Outdated() {
  return <Text style={styles.outdated}>{genuiCopy().outdated}</Text>;
}

/**
 * A `gentle_ui` call, drawn as the desktop draws it: at the surface's home (its latest call), the live card; an
 * earlier show, update or close, a quiet line. A running show (its surface not known yet) and a failed call keep
 * `generic`, the usual tool step with its error; an old desktop, `generic` plus a line to update it.
 */
export function SurfaceToolItem({ item, generic }: { item: ToolItem; generic: ReactNode }) {
  const genui = useGenUi();
  const ref = itemSurface(item);
  if (genui?.status === 'outdated') return <>{generic}<Outdated /></>;
  if (!ref || ref.action === 'event' || item.status === 'failed') return generic;
  const t = genuiCopy();
  const surface = genui?.surfaces.get(ref.id);
  if (genui && genui.homes.get(ref.id) === homeKey(item)) {
    // Keyed by surface: a row that now draws another surface (rows are keyed by position) gets a fresh card.
    if (surface) return <SurfaceCard key={surface.id} surface={surface} />;
    return genui.status === 'loading' ? <SurfaceStep text={t.loading} /> : generic;
  }
  const name = surfaceName(ref.id, surface);
  const line = ref.action === 'show' ? t.shown(name) : ref.action === 'update' ? t.updated(name) : t.closed(name);
  return <SurfaceStep kind={surface?.kind} text={line} />;
}

/**
 * A `gentle-ui.event` message: the card when it inserted a template that no call has taken over since, else a quiet
 * line naming the surface the user edited; without a surface, `generic`.
 */
export function SurfaceEventItem({ item, generic }: { item: MessageItem; generic: ReactNode }) {
  const genui = useGenUi();
  const ref = itemSurface(item);
  if (!ref || genui?.status === 'outdated') return generic;
  const surface = genui?.surfaces.get(ref.id);
  if (surface && genui?.homes.get(ref.id) === homeKey(item)) return <SurfaceCard key={surface.id} surface={surface} />;
  return <SurfaceStep kind={surface?.kind} text={genuiCopy().edited(surfaceName(ref.id, surface))} />;
}

const styles = themedStyles(() => ({
  step: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 44, paddingHorizontal: spacing.lg,
    borderRadius: radii.well },
  stepText: { flexShrink: 1, color: colors.muted, ...font.regular, fontSize: 13 },
  outdated: { color: colors.faint, ...font.italic, fontSize: 12, paddingHorizontal: spacing.lg },
}));
