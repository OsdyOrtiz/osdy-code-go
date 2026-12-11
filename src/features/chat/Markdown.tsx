import { memo, useMemo, useState, type ReactNode } from 'react';
import { Linking, ScrollView, StyleSheet, Text, View } from 'react-native';
import { mix } from '../../ui/palette';
import { colors, currentTheme, font, radii, spacing, themedStyles } from '../../ui/theme';
import { chatCopy } from './copy';
import { MarkdownPicture } from './images/ChatImage';
import { parseMarkdown, type Block, type Inline } from './markdownSyntax';
import { tableWidths } from './tableLayout';

/** An answer's Markdown as the desktop's prose: unboxed on the background, code in cards. */
export const Markdown = memo(function Markdown({ text, size = 14 }: { text: string; size?: number }) {
  const blocks = useMemo(() => parseMarkdown(text), [text]);
  const base = { fontSize: size, lineHeight: Math.round(size * 1.5) };
  return <View style={styles.column}>{blocks.map((block, index) => <BlockView key={index} block={block} base={base} />)}</View>;
});

type Base = { fontSize: number; lineHeight: number };

function BlockView({ block, base }: { block: Block; base: Base }): ReactNode {
  switch (block.type) {
    case 'heading': {
      const fontSize = Math.max(base.fontSize, [0, 20, 18, 16][block.level] ?? base.fontSize);
      return <Text accessibilityRole="header" selectable style={[styles.text, styles.heading, { fontSize, lineHeight: Math.round(fontSize * 1.35) }]}>
        {inlines(block.content)}
      </Text>;
    }
    case 'paragraph': {
      const images = block.content.filter((node) => node.type === 'image');
      // A paragraph of only images shows them as blocks.
      if (images.length && block.content.every((node) => node.type === 'image' || (node.type === 'text' && !node.text.trim()))) {
        return <>{images.map((image, index) => <MarkdownPicture key={index} src={image.src} alt={image.alt} />)}</>;
      }
      return <Text selectable style={[styles.text, base]}>{inlines(block.content)}</Text>;
    }
    case 'code':
      return <CodeBlock lang={block.lang} code={block.code} />;
    case 'list':
      return (
        <View style={styles.list}>
          {block.items.map((item, index) => (
            <View key={index} style={styles.listItem}>
              <Text style={[styles.text, base, styles.marker]}>{block.ordered ? `${block.start + index}.` : '•'}</Text>
              <View style={styles.listBody}>{item.map((child, n) => <BlockView key={n} block={child} base={base} />)}</View>
            </View>
          ))}
        </View>
      );
    case 'quote':
      return <View style={styles.quote}>{block.children.map((child, index) => <BlockView key={index} block={child} base={base} />)}</View>;
    case 'rule':
      return <View style={styles.rule} />;
    case 'table':
      return <TableView header={block.header} rows={block.rows} base={base} />;
  }
}

/** A table as wide as its place: measured on every layout, so folding or unfolding the phone resizes its columns. */
function TableView({ header, rows, base }: { header: Inline[][]; rows: Inline[][][]; base: Base }) {
  const [available, setAvailable] = useState(0);
  const all = useMemo(() => [header, ...rows], [header, rows]);
  // The table's hairline border takes a pixel of the width.
  const widths = useMemo(() => tableWidths(header.map((_, column) => all.map((row) => plain(row[column] ?? []))),
    Math.floor(available) - 1, base.fontSize), [header, all, available, base.fontSize]);
  return (
    <View onLayout={(event) => setAvailable(event.nativeEvent.layout.width)}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false}>
        <View style={styles.table}>
          {all.map((row, index) => (
            <View key={index} style={[styles.tableRow, index === 0 && styles.tableHeader]}>
              {header.map((_, column) => (
                <Text key={column} selectable
                  style={[styles.text, base, styles.cell, index === 0 && styles.headerCell, { width: widths[column] }]}>
                  {inlines(row[column] ?? [])}
                </Text>
              ))}
            </View>
          ))}
        </View>
      </ScrollView>
    </View>
  );
}

function plain(nodes: readonly Inline[]): string {
  return nodes.map((node) => ('children' in node ? plain(node.children) : node.type === 'image' ? node.alt : node.text)).join('');
}

/** A fenced block as the desktop's answer code card: the language chip over a well. */
export function CodeBlock({ lang, code }: { lang: string; code: string }) {
  return (
    <View testID="markdown-code-card" style={styles.codeCard}>
      {!!lang && <Text style={styles.chip}>{lang.charAt(0).toUpperCase() + lang.slice(1)}</Text>}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.well} contentContainerStyle={styles.wellContent}>
        <Text selectable style={styles.code}>{code}</Text>
      </ScrollView>
    </View>
  );
}

function openLink(href: string) {
  if (/^(https?:|mailto:)/i.test(href)) void Linking.openURL(href).catch(() => {});
}

function inlines(nodes: readonly Inline[]): ReactNode[] {
  return nodes.map((node, index) => {
    switch (node.type) {
      case 'text':
        return node.text;
      case 'code':
        return <Text key={index} style={styles.inlineCode}>{node.text}</Text>;
      case 'strong':
        return <Text key={index} style={styles.strong}>{inlines(node.children)}</Text>;
      case 'em':
        return <Text key={index} style={styles.em}>{inlines(node.children)}</Text>;
      case 'del':
        return <Text key={index} style={styles.del}>{inlines(node.children)}</Text>;
      case 'link':
        return <Text key={index} accessibilityRole="link" style={styles.link} onPress={() => openLink(node.href)}>
          {inlines(node.children)}
        </Text>;
      case 'image':
        return <Text key={index} style={styles.imageText}>{chatCopy().image(node.alt)}</Text>;
    }
  });
}

// The desktop's code spans: the theme's teal (darker on a light theme) on a solid tint of the popover.
const codeTint = () => currentTheme().light ? mix(colors.teal, '#000000', 0.45) : colors.teal;

const styles = themedStyles(() => ({
  column: { gap: spacing.lg },
  text: { color: colors.fg, ...font.regular },
  heading: { ...font.bold },
  strong: { ...font.bold },
  em: { ...font.italic },
  del: { textDecorationLine: 'line-through' },
  link: { color: colors.brand, textDecorationLine: 'underline' },
  inlineCode: { ...font.mono, fontSize: 12.5, color: codeTint(), backgroundColor: mix(colors.popover, codeTint(), 0.14) },
  list: { gap: spacing.xs },
  listItem: { flexDirection: 'row', gap: spacing.sm },
  // List markers take the info tint, so a list's items are found down its edge.
  marker: { color: colors.brand, minWidth: 14 },
  listBody: { flex: 1, minWidth: 0, gap: spacing.xs },
  quote: { borderLeftWidth: 3, borderColor: colors.border, paddingLeft: spacing.lg, gap: spacing.sm, opacity: 0.85 },
  rule: { height: StyleSheet.hairlineWidth, backgroundColor: colors.border },
  table: { borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border, borderRadius: radii.well, overflow: 'hidden' },
  tableRow: { flexDirection: 'row', borderTopWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
  tableHeader: { borderTopWidth: 0, backgroundColor: colors.surface },
  cell: { paddingHorizontal: spacing.md, paddingVertical: spacing.sm },
  headerCell: { ...font.semibold },
  codeCard: { backgroundColor: colors.surface, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border,
    borderRadius: radii.card, padding: 10, gap: spacing.md },
  chip: { alignSelf: 'flex-start', color: colors.fg, ...font.semibold, fontSize: 12, backgroundColor: colors.hover,
    borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border, borderRadius: radii.pill, overflow: 'hidden',
    paddingHorizontal: 11, paddingVertical: 3 },
  well: { backgroundColor: colors.well, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border, borderRadius: radii.well },
  wellContent: { padding: spacing.lg },
  code: { color: colors.fg, ...font.mono, fontSize: 12.5, lineHeight: 21 },
  imageText: { color: colors.muted, ...font.italic, fontSize: 13 },
}));
