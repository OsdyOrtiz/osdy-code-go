import { memo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { Surface } from '../../protocol';
import { colors, currentTheme, font, radii, spacing, themedStyles } from '../../ui/theme';
import { useGenUiActions, type GenUiActions } from './context';
import { genuiCopy } from './copy';
import { isEditable, type EditableKind } from './edits';
import { isRecord } from './edits/util';
import { HtmlSurface } from './html/HtmlView';
import { KindIcon } from './icons';
import { chipFill, look } from './look';
import { CANVAS_KINDS, isSurfaceKind, surfaceExport } from './model';
import { CanvasView } from './renderers/Canvas';
import { DiagramEditor } from './renderers/DiagramEditor';
import { ChartSvg, ChartView } from './renderers/Chart';
import { ChecklistView } from './renderers/Checklist';
import { FormView } from './renderers/Form';
import { KanbanView } from './renderers/Kanban';
import { ReviewView } from './renderers/Review';
import { TableView } from './renderers/Table';
import { readChart, readChecklist, readForm, readKanban, readReview, readTable } from './specs';
import { useEditor, type Editor } from './useEditor';

/** The kind's name in the app's language; an unknown kind keeps its own. */
export function kindLabel(kind: string): string {
  return isSurfaceKind(kind) ? genuiCopy().kinds[kind] : kind;
}

/** What a surface is called in a step line: its title, else its id. */
export const surfaceName = (id: string, surface?: Surface) => surface?.title || id;

/**
 * A surface's current snapshot as an inline card: kind icon, title, kind and version over its view; inside a chat the
 * table, form, checklist, kanban and review take edits as on the desktop, and an html page talks to the agent.
 */
export const SurfaceCard = memo(function SurfaceCard({ surface }: { surface: Surface }) {
  const t = genuiCopy();
  const kind = kindLabel(surface.kind);
  const title = surface.title || kind;
  const closed = surface.closed === true;
  return (
    <View testID="genui-card" accessible={false} accessibilityLabel={t.card(kind, title)} style={styles.card}>
      <View accessible accessibilityRole="header"
        accessibilityLabel={[t.card(kind, title), closed && t.closedBadge, t.version(surface.version)].filter(Boolean).join(' · ')}
        style={styles.header}>
        <KindIcon kind={surface.kind} size={16} color={closed ? colors.faint : colors.accent} />
        <Text numberOfLines={1} style={styles.title}>{title}</Text>
        {title !== kind && <Text numberOfLines={1} style={[look.chip, styles.kind]}>{kind}</Text>}
        <View style={styles.flex} />
        {closed && <Text style={[look.chip, { color: colors.muted, backgroundColor: chipFill(colors.muted) }]}>{t.closedBadge}</Text>}
        <Text style={styles.version}>{t.version(surface.version)}</Text>
      </View>
      <View style={[styles.body, closed && styles.closed]}>
        {closed ? <Text style={look.muted}>{t.closedBody}</Text> :
          surface.truncated === true || surface.spec == null ? <Text style={look.muted}>{t.tooLarge}</Text> :
            <SurfaceBody surface={surface} />}
      </View>
    </View>
  );
});

function SurfaceBody({ surface }: { surface: Surface }) {
  const actions = useGenUiActions();
  const { kind, spec } = surface;
  // Inside a chat the native kinds take edits as on the desktop; a checklist filled from live data stays read-only.
  if (actions && isEditable(kind) && isRecord(spec) && !(kind === 'checklist' && spec.live != null)) {
    return <EditableBody surface={surface} kind={kind} actions={actions} />;
  }
  return <NativeBody surface={surface} />;
}

/** A native kind with its edits: the view draws the working copy and sends through the chat's connection. */
function EditableBody({ surface, kind, actions }: { surface: Surface; kind: EditableKind; actions: GenUiActions }) {
  const editor = useEditor(surface, kind, actions);
  return <NativeBody surface={surface} spec={editor.spec} editor={editor} />;
}

function NativeBody({ surface, spec = surface.spec, editor }: { surface: Surface; spec?: unknown; editor?: Editor }) {
  const actions = useGenUiActions();
  const t = genuiCopy();
  const { kind } = surface;
  const exported = surfaceExport(surface);
  const unreadable = <Text style={look.muted}>{t.unreadable}</Text>;
  // The desktop's SVG is drawn in light colors: on a dark theme the themed Mermaid or native view comes first.
  const light = currentTheme().light;
  if ((CANVAS_KINDS as readonly string[]).includes(kind)) {
    const svg = kind === 'diagram' && (light || !exported.mermaid) ? exported.svg : undefined;
    const canvas = <CanvasView svg={svg} mermaid={exported.mermaid} />;
    // The drawing stays the agent's; the editor below it lists and sends the edits.
    if (kind !== 'diagram' || !editor) return canvas;
    return <>{canvas}<DiagramEditor editor={editor} /></>;
  }
  switch (kind) {
    case 'table': { const read = readTable(spec); return read ? <TableView spec={read} editor={editor} /> : unreadable; }
    case 'form': { const read = readForm(spec); return read ? <FormView spec={read} editor={editor} /> : unreadable; }
    case 'checklist': { const read = readChecklist(spec); return read ? <ChecklistView spec={read} editor={editor} /> : unreadable; }
    case 'kanban': { const read = readKanban(spec); return read ? <KanbanView spec={read} editor={editor} /> : unreadable; }
    case 'review': { const read = readReview(spec); return read ? <ReviewView spec={read} editor={editor} /> : unreadable; }
    case 'chart': {
      if (exported.svg && light) return <ChartSvg svg={exported.svg} />;
      const read = readChart(spec);
      if (read) return <ChartView spec={read} />;
      return exported.svg ? <ChartSvg svg={exported.svg} /> : unreadable;
    }
    case 'html':
      // One page per surface, agent and connection generation: another identity gets a fresh page, never this one's
      // pending context or sends.
      return <HtmlSurface key={JSON.stringify([actions?.agentId, actions?.generation, surface.id])} surface={surface} />;
    default:
      return <Text style={look.muted}>{t.unknownKind(kind)}</Text>;
  }
}

const styles = themedStyles(() => ({
  card: { backgroundColor: colors.surface, borderRadius: radii.card, borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border, overflow: 'hidden' },
  header: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 44, paddingHorizontal: spacing.lg },
  title: { flexShrink: 1, color: colors.fg, ...font.semibold, fontSize: 13 },
  kind: { flexShrink: 0, color: colors.accent, backgroundColor: chipFill(colors.accent) },
  flex: { flex: 1 },
  version: { color: colors.faint, ...font.mono, fontSize: 11 },
  body: { paddingHorizontal: spacing.lg, paddingBottom: spacing.lg, gap: spacing.md },
  closed: { opacity: 0.6 },
}));
