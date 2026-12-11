import { useMemo, useState, type ReactNode } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import { alpha } from '../../../ui/palette';
import { colors, currentTheme, font, radii, spacing, themedStyles } from '../../../ui/theme';
import { Action, EditorFooter } from '../controls';
import {
  EDGE_STYLES, edgeName, freshEdgeId, freshGroupId, groupName, MAX_LABEL, readDiagram, type Diagram, type DiagramEdge,
  type DiagramNode, type Direction, type EdgeStyle,
} from '../edits/diagram';
import { truncate } from '../edits/util';
import { chipFill, look } from '../look';
import type { Editor } from '../useEditor';
import { diagramCopy } from './diagramCopy';

/** Trimmed text, cut as the desktop cuts a label; empty is none. */
const cleanLabel = (text: string) => text.trim() ? truncate(text.trim(), MAX_LABEL) : undefined;

/**
 * A diagram's edits from the phone, under its drawing: "Editar" opens a panel that lists the nodes, connections and
 * groups of the working copy and makes the desktop's edits (`DiagramView`: rename, description, group / new group,
 * delete; connect with a label and style, restyle, relabel, disconnect; ungroup; direction). Moving stays on the
 * desktop: it stores coordinates dragged on its canvas, which the phone doesn't have. The edits pile up in the card's
 * footer (count, Descartar, Enviar al agente; Reintentar after a failed send); the drawing updates with the agent's
 * next version.
 */
export function DiagramEditor({ editor }: { editor: Editor }) {
  const t = diagramCopy();
  const [open, setOpen] = useState(false);
  const diagram = useMemo(() => readDiagram(editor.spec), [editor.spec]);
  if (!diagram) return <Text style={look.muted}>{t.unreadable}</Text>;
  return (
    <View style={styles.editor}>
      <View style={look.row}>
        <Action testID="genui-diagram-edit" label={open ? t.done : t.edit} accessibilityLabel={t.edit} on={open}
          onPress={() => setOpen(!open)} />
      </View>
      {open && <Panel diagram={diagram} editor={editor} />}
      {editor.pending > 0 && <Text style={look.faint}>{t.redrawHint}</Text>}
      <EditorFooter editor={editor} />
    </View>
  );
}

function Panel({ diagram, editor }: { diagram: Diagram; editor: Editor }) {
  const t = diagramCopy();
  const [node, setNode] = useState<string>();
  const [edge, setEdge] = useState<string>();
  const busy = editor.sending;
  const selectedNode = diagram.nodes.find(({ id }) => id === node);
  const selectedEdge = diagram.edges.find(({ id }) => id === edge);
  const direction = (value: Direction) => {
    if (value !== diagram.direction) editor.edit({ op: 'set_direction', direction: value });
  };
  return (
    <View style={styles.panel}>
      <Section title={t.direction}>
        <View style={styles.wrap}>
          <Action testID="genui-diagram-direction-LR" label={t.leftRight} on={diagram.direction === 'LR'} disabled={busy}
            onPress={() => direction('LR')} />
          <Action testID="genui-diagram-direction-TB" label={t.topBottom} on={diagram.direction === 'TB'} disabled={busy}
            onPress={() => direction('TB')} />
        </View>
      </Section>

      <Section title={t.nodes}>
        {!diagram.nodes.length && <Text style={look.faint}>{t.noNodes}</Text>}
        <View style={styles.wrap}>
          {diagram.nodes.map((item) => (
            <Action key={item.id} testID={`genui-diagram-node-${item.id}`} accessibilityLabel={t.selectNode(item.label)}
              on={item.id === node} onPress={() => { setEdge(undefined); setNode(item.id === node ? undefined : item.id); }}>
              <View style={look.row}>
                <Text numberOfLines={1} style={look.strong}>{item.label}</Text>
                {item.group !== undefined && <Text numberOfLines={1} style={[look.chip, styles.groupChip]}>
                  {groupName(diagram, item.group)}</Text>}
              </View>
            </Action>
          ))}
        </View>
        {selectedNode && <NodeDetails key={`${selectedNode.id}\n${selectedNode.label}\n${selectedNode.description ?? ''}`}
          node={selectedNode} diagram={diagram} editor={editor} onDeleted={() => setNode(undefined)} />}
        <Text style={look.faint}>{t.moveHint}</Text>
      </Section>

      <Section title={t.connections}>
        {!diagram.edges.length && <Text style={look.faint}>{t.noConnections}</Text>}
        <View style={styles.wrap}>
          {diagram.edges.map((item) => {
            const name = edgeName(diagram, item);
            return <Action key={item.id} testID={`genui-diagram-edge-${item.id}`} accessibilityLabel={t.selectEdge(name)}
              label={item.label ? `${name} · ${item.label}` : name} on={item.id === edge}
              onPress={() => { setNode(undefined); setEdge(item.id === edge ? undefined : item.id); }} />;
          })}
        </View>
        {selectedEdge && <EdgeDetails key={`${selectedEdge.id}\n${selectedEdge.label ?? ''}`} edge={selectedEdge} editor={editor}
          onDeleted={() => setEdge(undefined)} />}
        <Connect diagram={diagram} editor={editor} />
      </Section>

      <Section title={t.groups}>
        {!diagram.groups.length && <Text style={look.faint}>{t.noGroups}</Text>}
        {diagram.groups.map((group) => (
          <View key={group.id} style={look.row}>
            <Text numberOfLines={1} style={[look.strong, styles.flex]}>{group.label}</Text>
            <Text style={look.faint}>{t.members(diagram.nodes.filter((item) => item.group === group.id).length)}</Text>
            <Action testID={`genui-diagram-ungroup-${group.id}`} label={t.ungroup} disabled={busy}
              onPress={() => editor.edit({ op: 'remove_group', group: group.id })} />
          </View>
        ))}
      </Section>
    </View>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View style={styles.section}>
      <Text accessibilityRole="header" style={look.label}>{title}</Text>
      {children}
    </View>
  );
}

function Field({ testID, label, value, onChangeText, multiline = false }: {
  testID: string; label: string; value: string; onChangeText(text: string): void; multiline?: boolean;
}) {
  return (
    <TextInput testID={testID} accessibilityLabel={label} placeholder={label} placeholderTextColor={colors.faint} value={value}
      onChangeText={onChangeText} multiline={multiline} style={[styles.input, multiline && styles.multiline]}
      cursorColor={colors.accent} selectionColor={alpha(colors.accent, 0.4)}
      keyboardAppearance={currentTheme().light ? 'light' : 'dark'} />
  );
}

/** A node's name, description and group (an existing one, none or a new one), and Delete; as the desktop's details. */
function NodeDetails({ node, diagram, editor, onDeleted }: {
  node: DiagramNode; diagram: Diagram; editor: Editor; onDeleted(): void;
}) {
  const t = diagramCopy();
  const busy = editor.sending;
  const [name, setName] = useState(node.label);
  const [description, setDescription] = useState(node.description ?? '');
  const [newGroup, setNewGroup] = useState<string>();
  const label = name.trim();
  const described = description.trim() || null;
  const setGroup = (group: string | null) => {
    if (group !== (node.group ?? null)) editor.edit({ op: 'update_node', node: node.id, group });
  };
  const createGroup = () => {
    const groupLabel = cleanLabel(newGroup ?? '');
    if (!groupLabel) return;
    const id = freshGroupId(diagram, 'group');
    if (editor.edit({ op: 'add_group', group: { id, label: groupLabel } })) {
      editor.edit({ op: 'update_node', node: node.id, group: id });
      setNewGroup(undefined);
    }
  };
  return (
    <View style={[look.well, styles.details]}>
      <View style={look.row}>
        <View style={styles.flex}><Field testID="genui-diagram-name" label={t.name} value={name} onChangeText={setName} /></View>
        <Action testID="genui-diagram-rename" label={t.rename} disabled={busy || !label || label === node.label}
          onPress={() => editor.edit({ op: 'update_node', node: node.id, label })} />
      </View>
      <Field testID="genui-diagram-description" label={t.description} value={description} onChangeText={setDescription} multiline />
      <View style={look.row}>
        <Action testID="genui-diagram-description-save" label={t.saveDescription}
          disabled={busy || described === (node.description ?? null)}
          onPress={() => editor.edit({ op: 'update_node', node: node.id, description: described })} />
      </View>
      <Text style={look.label}>{t.group}</Text>
      <View style={styles.wrap}>
        <Action testID="genui-diagram-group-none" label={t.noGroup} on={node.group === undefined} disabled={busy}
          onPress={() => setGroup(null)} />
        {diagram.groups.map((group) => (
          <Action key={group.id} testID={`genui-diagram-group-${group.id}`} label={group.label}
            accessibilityLabel={t.moveInto(group.label)} on={node.group === group.id} disabled={busy}
            onPress={() => setGroup(group.id)} />
        ))}
        <Action testID="genui-diagram-group-new" label={t.newGroup} on={newGroup !== undefined} disabled={busy}
          onPress={() => setNewGroup(newGroup === undefined ? '' : undefined)} />
      </View>
      {newGroup !== undefined && <View style={look.row}>
        <View style={styles.flex}>
          <Field testID="genui-diagram-group-name" label={t.groupName} value={newGroup} onChangeText={setNewGroup} />
        </View>
        <Action testID="genui-diagram-group-create" label={t.create} tone="primary" disabled={busy || !cleanLabel(newGroup)}
          onPress={createGroup} />
      </View>}
      <View style={look.row}>
        <Action testID="genui-diagram-delete-node" label={t.deleteNode} disabled={busy}
          onPress={() => { if (editor.edit({ op: 'remove_node', node: node.id })) onDeleted(); }} />
      </View>
    </View>
  );
}

/** A connection's style and label, and Delete. */
function EdgeDetails({ edge, editor, onDeleted }: { edge: DiagramEdge; editor: Editor; onDeleted(): void }) {
  const t = diagramCopy();
  const busy = editor.sending;
  const [label, setLabel] = useState(edge.label ?? '');
  const next = cleanLabel(label) ?? null;
  return (
    <View style={[look.well, styles.details]}>
      <Text style={look.label}>{t.style}</Text>
      <View style={styles.wrap}>
        {EDGE_STYLES.map((style) => (
          <Action key={style} testID={`genui-diagram-edge-style-${style}`} label={t.styles[style]} on={edge.style === style}
            disabled={busy} onPress={() => { if (style !== edge.style) editor.edit({ op: 'update_edge', edge: edge.id, style }); }} />
        ))}
      </View>
      <View style={look.row}>
        <View style={styles.flex}><Field testID="genui-diagram-edge-label" label={t.label} value={label} onChangeText={setLabel} /></View>
        <Action testID="genui-diagram-edge-label-save" label={t.saveLabel} disabled={busy || next === (edge.label ?? null)}
          onPress={() => editor.edit({ op: 'update_edge', edge: edge.id, label: next })} />
      </View>
      <View style={look.row}>
        <Action testID="genui-diagram-delete-edge" label={t.deleteConnection} disabled={busy}
          onPress={() => { if (editor.edit({ op: 'remove_edge', edge: edge.id })) onDeleted(); }} />
      </View>
    </View>
  );
}

/** A new connection: from, to (another node), an optional label and a style (the desktop's drag ● plus its details). */
function Connect({ diagram, editor }: { diagram: Diagram; editor: Editor }) {
  const t = diagramCopy();
  const busy = editor.sending;
  const [from, setFrom] = useState<string>();
  const [to, setTo] = useState<string>();
  const [label, setLabel] = useState('');
  const [style, setStyle] = useState<EdgeStyle>('sync');
  const exists = (id: string | undefined) => id !== undefined && diagram.nodes.some((item) => item.id === id);
  const ready = exists(from) && exists(to) && from !== to;
  const connect = () => {
    if (!ready || from === undefined || to === undefined) return;
    const text = cleanLabel(label);
    const edge = { id: freshEdgeId(diagram, from, to), from, to, ...(text !== undefined && { label: text }), style };
    if (editor.edit({ op: 'add_edge', edge })) {
      setFrom(undefined);
      setTo(undefined);
      setLabel('');
      setStyle('sync');
    }
  };
  const picks = (end: 'from' | 'to') => (
    <View style={styles.wrap}>
      {diagram.nodes.map((item) => {
        const chosen = end === 'from' ? from === item.id : to === item.id;
        return <Action key={item.id} testID={`genui-diagram-${end}-${item.id}`} label={item.label}
          accessibilityLabel={end === 'from' ? t.pickFrom(item.label) : t.pickTo(item.label)} on={chosen} disabled={busy}
          onPress={() => (end === 'from' ? setFrom : setTo)(chosen ? undefined : item.id)} />;
      })}
    </View>
  );
  return (
    <View style={[look.well, styles.details]}>
      <Text style={look.strong}>{t.connect}</Text>
      <Text style={look.label}>{t.from}</Text>
      {picks('from')}
      <Text style={look.label}>{t.to}</Text>
      {picks('to')}
      <Field testID="genui-diagram-connect-label" label={t.label} value={label} onChangeText={setLabel} />
      <Text style={look.label}>{t.style}</Text>
      <View style={styles.wrap}>
        {EDGE_STYLES.map((item) => (
          <Action key={item} testID={`genui-diagram-style-${item}`} label={t.styles[item]} on={style === item} disabled={busy}
            onPress={() => setStyle(item)} />
        ))}
      </View>
      <View style={look.row}>
        <Action testID="genui-diagram-connect" label={t.connect} tone="primary" disabled={busy || !ready} onPress={connect} />
      </View>
    </View>
  );
}

const styles = themedStyles(() => ({
  editor: { gap: spacing.sm },
  panel: { gap: spacing.lg },
  section: { gap: spacing.sm },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  details: { gap: spacing.sm, padding: spacing.md },
  flex: { flex: 1, minWidth: 0 },
  groupChip: { color: colors.muted, backgroundColor: chipFill(colors.muted) },
  input: { minHeight: 44, paddingHorizontal: spacing.lg, paddingVertical: spacing.md, borderRadius: radii.well,
    borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border, backgroundColor: colors.surface, color: colors.fg,
    ...font.regular, fontSize: 13 },
  multiline: { minHeight: 72, textAlignVertical: 'top' },
}));
