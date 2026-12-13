import { memo, useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { Item, ItemStatus } from '../../protocol';
import { strings } from '../../strings';
import { alpha, mix } from '../../ui/palette';
import { colors, font, radii, spacing, themedStyles, typeSize } from '../../ui/theme';
import { GENTLE_UI_EVENT, GENTLE_UI_TOOL, SurfaceEventItem, SurfaceToolItem } from '../genui';
import { assistantParts } from './assistant';
import { chatCopy } from './copy';
import { customLook, toneColor, type CustomLook } from './custom';
import { clipLines, type DiffLine } from './diff';
import { ChatIcon } from './icons';
import { ImageTiles, imageRefs, ToolImages } from './images/ChatImage';
import { Markdown } from './Markdown';
import { noticeLook, type Severity } from './notice';
import { commandLanguage, toolCard, type ToolCard, type ToolIcon } from './tools';
import { Touch as Pressable } from '../../ui/Touch';

// The desktop's well sizes (session/view.rs INPUT_LINES, OUTPUT_LINES): a command from its head, an output from its tail.
const INPUT_LINES = 6;
const OUTPUT_LINES = 8;

/** One transcript row, drawn as the desktop's transcript draws it. Rows re-render only when their item changes. */
export const ChatItem = memo(function ChatItem({ item }: { item: Item }) {
  return (
    <View style={styles.item}>
      <ItemBody item={item} />
      {item.truncated === true && <Text style={styles.cut}>{strings.cut}</Text>}
    </View>
  );
});

function ItemBody({ item }: { item: Item }) {
  switch (item.kind) {
    case 'user':
      return <UserBubble item={item} />;
    case 'assistant':
      return <Assistant item={item} />;
    case 'tool':
      if (item.name === GENTLE_UI_TOOL) return <SurfaceToolItem item={item} generic={<ToolStep item={item} />} />;
      return <ToolStep item={item} />;
    case 'shell':
      return <ShellCard command={item.command} output={item.output} status={item.status} />;
    case 'notice':
      return <NoticeCard severity={item.severity} text={item.text} />;
    case 'message':
      if (item.type === GENTLE_UI_EVENT) return <SurfaceEventItem item={item} generic={<MessageCard item={item} />} />;
      return <MessageCard item={item} />;
    default:
      return <Text style={styles.placeholder}>{strings.unsupportedItem}</Text>;
  }
}

/** An extension message as its custom card; a message without a card look (or type) as Markdown. */
function MessageCard({ item }: { item: Extract<Item, { kind: 'message' }> }) {
  const look = customLook(item.type, item.details);
  if (look) return <CustomCard look={look} text={item.text} />;
  return <View style={[styles.card, styles.message]}><Markdown text={item.text} size={13} /></View>;
}

/** The desktop's user bubble: its images as numbered tiles over the text. */
function UserBubble({ item }: { item: Extract<Item, { kind: 'user' }> }) {
  const images = useMemo(() => imageRefs(item), [item]);
  return (
    <View style={styles.userRow}>
      <View style={styles.userBubble}>
        {images.length > 0 && <ImageTiles images={images} />}
        {(!!item.text || !images.length) &&
          <Text selectable accessibilityLabel={strings.userMessage(item.text)} style={styles.prose}>{item.text}</Text>}
      </View>
    </View>
  );
}

function Assistant({ item }: { item: Extract<Item, { kind: 'assistant' }> }) {
  const parts = useMemo(() => assistantParts(item), [item]);
  return (
    <View style={styles.assistant}>
      {parts.map((part) => part.kind === 'thinking' ?
        <Thinking key={part.index} text={part.text} live={part.live} /> :
        <View key={part.index} testID="assistant-answer"><Markdown text={part.text} /></View>)}
      {item.error && <NoticeCard severity="error" text={item.error} />}
    </View>
  );
}

/** A muted italic row: a live thought reads along, a finished one folds away; a tap flips either. */
function Thinking({ text, live }: { text: string; live: boolean }) {
  const [toggled, setToggled] = useState(false);
  const open = live !== toggled;
  const label = live ? chatCopy().thinkingLive : strings.thought;
  return (
    <View style={styles.thinking}>
      <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ expanded: open }}
        onPress={() => setToggled(!toggled)} style={({ pressed }) => [styles.line, pressed && styles.pressed]}>
        <Text style={[styles.thinkingText, { color: live ? colors.brand : colors.faint }]}>✳</Text>
        <Text style={styles.thinkingText}>{label}</Text>
        <ChatIcon name={open ? 'chevron-up' : 'chevron-down'} size={12} color={colors.faint} />
      </Pressable>
      {open && <Text selectable style={[styles.thinkingText, styles.thought]}>{text.trim()}</Text>}
    </View>
  );
}

// A step's icon tint by kind (desktop step_tone): commands, reading and searching, edits, helpers, the web.
function tone(icon: ToolIcon) {
  switch (icon) {
    case 'code': return colors.amber;
    case 'file': case 'search': case 'folder': return colors.brand;
    case 'pen': return colors.teal;
    case 'users': return colors.magenta;
    case 'globe': return colors.accent;
    default: return colors.muted;
  }
}

const duration = (ms: number | undefined) =>
  typeof ms === 'number' && Number.isFinite(ms) && ms >= 0 ? strings.durationMs(ms) : undefined;

/** The row a quiet step line and an open card's header share: icon, title, chip, subject, +n/−n, duration, chevron. */
function StepRow({ card, status, time, quiet, open, onPress }: {
  card: Pick<ToolCard, 'icon' | 'title' | 'subject' | 'chip' | 'added' | 'removed'>; status: ItemStatus; time?: string;
  quiet: boolean; open?: boolean; onPress?: () => void;
}) {
  const failed = quiet && status === 'failed';
  const label = [card.title, card.subject, card.chip,
    card.added !== undefined || card.removed !== undefined ? chatCopy().diff(card.added ?? 0, card.removed ?? 0) : undefined,
    strings.itemStatus[status], time].filter(Boolean).join(' · ');
  const content = <>
    <ChatIcon name={failed ? 'x-circle' : card.icon} size={16} color={failed ? colors.danger : tone(card.icon)} />
    <Text numberOfLines={1} style={quiet ? styles.quietTitle : styles.cardTitle}>{card.title}</Text>
    {!!card.chip && <Text numberOfLines={1} style={styles.chip}>{card.chip}</Text>}
    <Text numberOfLines={1} style={[styles.subject, { color: quiet ? colors.faint : colors.muted }]}>{card.subject}</Text>
    {card.added !== undefined && <Text style={[styles.mono, { color: colors.ok }]}>{`+${card.added}`}</Text>}
    {card.removed !== undefined && <Text style={[styles.mono, { color: colors.danger }]}>{`−${card.removed}`}</Text>}
    {!!time && <Text style={styles.time}>{time}</Text>}
    {onPress && <ChatIcon name={open ? 'chevron-up' : 'chevron-down'} size={12} color={colors.faint} />}
  </>;
  if (!onPress) return <View accessible accessibilityLabel={label} style={[styles.line, styles.stepRow]}>{content}</View>;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ expanded: open }} onPress={onPress}
      style={({ pressed }) => [styles.line, styles.stepRow, pressed && styles.pressed]}>
      {content}
    </Pressable>
  );
}

/** A tool step: one quiet line that unfolds into its card; a failed step or one with images starts open. */
function ToolStep({ item }: { item: Extract<Item, { kind: 'tool' }> }) {
  const card = useMemo(() => toolCard(item.name, item.args, item.status, item.output), [item]);
  const images = useMemo(() => imageRefs(item), [item]);
  const [toggled, setToggled] = useState(false);
  const open = (card.openByDefault || images.length > 0) !== toggled;
  const time = duration(item.durationMs);
  const row = <StepRow card={card} status={item.status} time={time} quiet={!open} open={open} onPress={() => setToggled(!toggled)} />;
  if (!open) return row;
  return (
    <View testID="tool-card" style={styles.card}>
      {row}
      {card.input && <View style={styles.body}>
        {'diff' in card.input ? <DiffWell lines={card.input.diff} /> : <TextWell text={card.input.text} from="head" max={INPUT_LINES} />}
      </View>}
      {!!card.output.trim() && <View style={styles.body}><TextWell text={card.output} from="tail" max={OUTPUT_LINES} /></View>}
      {images.length > 0 && <View style={styles.body}><ToolImages images={images} /></View>}
      <StatusFooter status={item.status} time={time} />
    </View>
  );
}

/** What you ran yourself: always a card, its command and output shown. */
function ShellCard({ command, output, status }: { command: string; output: string; status: ItemStatus }) {
  const head = { icon: 'code' as const, title: strings.shell, subject: '', chip: commandLanguage(command) };
  return (
    <View testID="shell-card" style={styles.card}>
      <StepRow card={head} status={status} quiet={false} />
      <View style={styles.body}><TextWell text={command} from="head" max={INPUT_LINES} /></View>
      {!!output.trim() && <View style={styles.body}><TextWell text={output} from="tail" max={OUTPUT_LINES} /></View>}
      <StatusFooter status={status} />
    </View>
  );
}

/**
 * An extension message as the desktop's custom card (session/view/cards.rs `render_custom`): folded to one quiet line
 * (icon tinted for danger and warning, title, badge in its tone), a tap opens the card with its body; danger and warning tint its border.
 */
function CustomCard({ look, text }: { look: CustomLook; text: string }) {
  const [open, setOpen] = useState(false);
  const color = toneColor(look.tone);
  const tinted = look.tone === 'danger' || look.tone === 'warning';
  const label = [look.title, look.badge].filter(Boolean).join(' · ');
  const row = (
    <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ expanded: open }}
      onPress={() => setOpen(!open)} style={({ pressed }) => [styles.line, styles.stepRow, pressed && styles.pressed]}>
      {/* As the desktop's quiet step: only danger and warning tint the icon; the badge keeps the tone. */}
      <ChatIcon name={look.icon} size={16} color={tinted ? color : colors.faint} />
      <Text numberOfLines={1} style={[styles.quietTitle, styles.customTitle]}>{look.title}</Text>
      {!!look.badge && <Text numberOfLines={1}
        style={[styles.chip, { color, backgroundColor: mix(colors.surface, color, 0.16) }]}>{look.badge}</Text>}
      <View style={styles.flex} />
      <ChatIcon name={open ? 'chevron-up' : 'chevron-down'} size={12} color={colors.faint} />
    </Pressable>
  );
  if (!open) return row;
  return (
    <View testID="custom-card" style={[styles.card, tinted && { borderColor: alpha(color, 0.35) }]}>
      {row}
      {!!text.trim() && <View style={styles.body}>
        {look.body === 'markdown' ? <MarkdownHead text={text} /> :
          <TextWell text={text} from={look.body} max={INPUT_LINES} plain={look.body === 'head'} />}
      </View>}
    </View>
  );
}

/** A helper's Markdown answer: its first lines until shown in full. */
function MarkdownHead({ text }: { text: string }) {
  const [all, setAll] = useState(false);
  const clipped = useMemo(() => clipLines(text, INPUT_LINES, 'head'), [text]);
  return (
    <View>
      <Markdown text={all ? text : clipped.shown} size={13} />
      {clipped.hidden > 0 && <MoreLines hidden={clipped.hidden} open={all} from="head" onPress={() => setAll(!all)} />}
    </View>
  );
}

function MoreLines({ hidden, open, from, onPress }: { hidden: number; open: boolean; from: 'head' | 'tail'; onPress: () => void }) {
  const copy = chatCopy();
  const label = open ? copy.fewerLines : from === 'head' ? copy.moreLines(hidden) : copy.earlierLines(hidden);
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress}
      style={({ pressed }) => [styles.more, pressed && styles.pressed]}>
      <Text style={styles.moreText}>{label}</Text>
    </Pressable>
  );
}

/** A code well; `plain` drops the well for muted prose lines (a helper message's head). */
function TextWell({ text, from, max, plain = false }: { text: string; from: 'head' | 'tail'; max: number; plain?: boolean }) {
  const [all, setAll] = useState(false);
  const clipped = useMemo(() => clipLines(text, max, from), [text, max, from]);
  const more = clipped.hidden > 0 && <MoreLines hidden={clipped.hidden} open={all} from={from} onPress={() => setAll(!all)} />;
  return (
    <View style={plain ? styles.plainWell : styles.well}>
      {from === 'tail' && more}
      <Text selectable style={plain ? styles.plainText : styles.code}>{all ? text.trimEnd() : clipped.shown}</Text>
      {from === 'head' && more}
    </View>
  );
}

function DiffWell({ lines }: { lines: DiffLine[] }) {
  const [all, setAll] = useState(false);
  const shown = all ? lines : lines.slice(0, INPUT_LINES);
  return (
    <View style={[styles.well, styles.diff]}>
      {shown.map((line, index) => {
        const color = line.sign === '+' ? colors.ok : line.sign === '-' ? colors.danger : undefined;
        return (
          <View key={index} style={[styles.diffRow, color !== undefined && { backgroundColor: alpha(color, 0.08) }]}>
            <Text style={[styles.code, styles.sign, { color: color ?? colors.faint }]}>{line.sign === '-' ? '−' : line.sign}</Text>
            <Text selectable style={[styles.code, styles.flex, { color: color ? colors.fg : colors.muted }]}>{line.text}</Text>
          </View>
        );
      })}
      {lines.length > INPUT_LINES && <View style={styles.diffMore}>
        <MoreLines hidden={lines.length - INPUT_LINES} open={all} from="head" onPress={() => setAll(!all)} />
      </View>}
    </View>
  );
}

function StatusFooter({ status, time }: { status: ItemStatus; time?: string }) {
  const color = status === 'running' ? colors.brand : status === 'done' ? colors.ok : colors.danger;
  return (
    <View style={styles.footer}>
      {status !== 'running' && <ChatIcon name={status === 'done' ? 'check' : 'x'} size={12} color={color} />}
      <Text style={[styles.footerText, { color }]}>{strings.itemStatus[status]}</Text>
      {!!time && <Text style={styles.time}>{time}</Text>}
    </View>
  );
}

function NoticeCard({ severity, text }: { severity: Severity; text: string }) {
  const look = noticeLook(severity);
  return (
    <View accessible accessibilityLabel={`${strings.severity[severity]}: ${text}`} testID="notice-card"
      style={[styles.card, styles.notice, { borderColor: look.border }]}>
      <ChatIcon name={look.icon} size={14} color={look.color} />
      <Text selectable style={[styles.noticeText, { color: look.text }]}>{text}</Text>
    </View>
  );
}

const styles = themedStyles(() => ({
  item: { gap: spacing.xs },
  cut: { color: colors.warn, ...font.regular, fontSize: typeSize.caption },
  flex: { flex: 1, minWidth: 0 },
  prose: { color: colors.fg, ...font.regular, fontSize: 14, lineHeight: 21 },
  placeholder: { color: colors.muted, ...font.italic, fontSize: 13 },
  // The desktop's user bubble: right-aligned on the theme's raised color.
  userRow: { flexDirection: 'row', justifyContent: 'flex-end' },
  userBubble: { maxWidth: '86%', minWidth: 0, gap: spacing.md, backgroundColor: colors.raised, borderRadius: radii.pane,
    paddingVertical: 10, paddingHorizontal: spacing.xl },
  assistant: { gap: spacing.lg },
  thinking: { gap: spacing.xs },
  thinkingText: { color: colors.muted, ...font.italic, fontSize: 13, lineHeight: 19 },
  thought: { marginLeft: 5, paddingLeft: spacing.lg },
  line: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: 44, borderRadius: radii.well },
  pressed: { backgroundColor: colors.hover },
  stepRow: { paddingHorizontal: spacing.lg, gap: spacing.md },
  quietTitle: { flexShrink: 1, maxWidth: '45%', color: colors.muted, ...font.regular, fontSize: 13 },
  cardTitle: { flexShrink: 1, maxWidth: '45%', color: colors.amber, ...font.semibold, fontSize: 13 },
  chip: { flexShrink: 0, color: colors.brand, backgroundColor: mix(colors.surface, colors.brand, 0.16), ...font.medium,
    fontSize: 11, borderRadius: radii.pill, overflow: 'hidden', paddingHorizontal: spacing.md, paddingVertical: 1 },
  subject: { flex: 1, minWidth: 0, ...font.mono, fontSize: 12 },
  mono: { ...font.mono, fontSize: 12 },
  time: { color: colors.faint, ...font.mono, fontSize: 11 },
  card: { backgroundColor: colors.surface, borderRadius: radii.card, borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border, overflow: 'hidden' },
  body: { paddingHorizontal: spacing.lg, paddingBottom: spacing.md },
  well: { backgroundColor: colors.well, borderRadius: radii.well, borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border, paddingVertical: spacing.md, paddingHorizontal: spacing.lg, gap: spacing.xs },
  diff: { paddingHorizontal: 0 },
  diffRow: { flexDirection: 'row', gap: spacing.sm, paddingHorizontal: spacing.lg },
  diffMore: { paddingHorizontal: spacing.lg },
  sign: { width: 10 },
  code: { color: colors.fg, ...font.mono, fontSize: 12, lineHeight: 18 },
  more: { minHeight: 44, justifyContent: 'center', borderRadius: radii.xs },
  moreText: { color: colors.faint, ...font.regular, fontSize: 11 },
  footer: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingHorizontal: spacing.lg, paddingBottom: spacing.md },
  footerText: { ...font.regular, fontSize: 12 },
  message: { padding: spacing.lg },
  customTitle: { maxWidth: '60%' },
  plainWell: { gap: spacing.xs },
  plainText: { color: colors.muted, ...font.regular, fontSize: 13, lineHeight: 19 },
  notice: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.md, paddingHorizontal: spacing.lg, paddingVertical: spacing.md },
  noticeText: { flex: 1, minWidth: 0, ...font.regular, fontSize: 12, lineHeight: 18 },
}));
