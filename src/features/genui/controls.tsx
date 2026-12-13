import type { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { colors, font, radii, spacing, themedStyles } from '../../ui/theme';
import { genuiCopy } from './copy';
import { chipFill, look } from './look';
import type { Editor } from './useEditor';
import { Touch as Pressable } from '../../ui/Touch';

export type ActionTone = 'primary' | 'ghost' | 'accepted' | 'rejected';

/** A card control: at least 44 dp each way, theme roles only; `on` marks a chosen toggle. */
export function Action({ label, onPress, disabled = false, tone = 'ghost', on, testID, accessibilityLabel, children }: {
  label?: string; onPress: () => void; disabled?: boolean; tone?: ActionTone; on?: boolean; testID?: string;
  accessibilityLabel?: string; children?: ReactNode;
}) {
  const ink = tone === 'primary' ? colors.onAccent : tone === 'accepted' && on ? colors.ok :
    tone === 'rejected' && on ? colors.danger : colors.fg;
  const fill = tone === 'primary' ? colors.accent : on ? chipFill(tone === 'rejected' ? colors.danger : tone === 'accepted' ?
    colors.ok : colors.accent) : colors.raised;
  return (
    <Pressable testID={testID} accessibilityRole="button" accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ disabled, ...(on !== undefined && { selected: on }) }} disabled={disabled} onPress={onPress}
      style={({ pressed }) => [styles.action, { backgroundColor: fill }, disabled ? styles.disabled : pressed && styles.pressed]}>
      {children ?? <Text numberOfLines={1} style={[styles.actionText, { color: ink }]}>{label}</Text>}
    </Pressable>
  );
}

/** A line under the card in a tone: the send error, a refused edit, sending, sent. */
export function Notice({ text, tone, testID }: { text: string; tone: 'danger' | 'ok' | 'muted'; testID?: string }) {
  const color = tone === 'danger' ? colors.danger : tone === 'ok' ? colors.ok : colors.muted;
  return <Text testID={testID} accessibilityLiveRegion="polite" style={[look.muted, { color }]}>{text}</Text>;
}

/**
 * The desktop's panel footer: why an edit was refused or a send failed; while edits wait, their count (or a review's
 * progress), Discard and Send to agent (Send decisions), Retry after a failed send; then Sending… and Sent to the agent.
 * `count: null` leaves the count out and `discardLabel` renames Discard (a form's Edit answers).
 */
export function EditorFooter({ editor, count, sendLabel, discardLabel }: {
  editor: Editor; count?: string | null; sendLabel?: string; discardLabel?: string;
}) {
  const t = genuiCopy();
  const lines = <>
    {!!editor.refused && <Notice testID="genui-refused" text={editor.refused} tone="danger" />}
    {!!editor.error && <Notice testID="genui-error" text={editor.error} tone="danger" />}
  </>;
  if (editor.sending) return <View style={styles.footer}>{lines}<Notice testID="genui-sending" text={t.sending} tone="muted" /></View>;
  if (editor.pending > 0) {
    const retry = !!editor.error;
    return (
      <View style={styles.footer}>
        {lines}
        <View style={styles.row}>
          {count !== null && <Text testID="genui-pending"
            style={[look.chip, styles.count, { color: colors.accent, backgroundColor: chipFill(colors.accent) }]}>
            {count ?? t.changes(editor.pending)}
          </Text>}
          <View style={styles.flex} />
          <Action testID="genui-discard" label={discardLabel ?? t.discard} onPress={editor.discard} />
          <Action testID={retry ? 'genui-retry' : 'genui-send'} label={retry ? t.retry : sendLabel ?? t.send} tone="primary"
            onPress={editor.send} />
        </View>
      </View>
    );
  }
  return (
    <View style={styles.footer}>
      {lines}
      {editor.sent && !editor.error && <Notice testID="genui-sent" text={t.sentToAgent} tone="ok" />}
    </View>
  );
}

const styles = themedStyles(() => ({
  action: { minHeight: 44, minWidth: 44, paddingHorizontal: spacing.lg, borderRadius: radii.well, alignItems: 'center',
    justifyContent: 'center', borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
  actionText: { ...font.semibold, fontSize: 13 },
  disabled: { opacity: 0.45 },
  pressed: { opacity: 0.8 },
  footer: { gap: spacing.sm },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, flexWrap: 'wrap' },
  count: { alignSelf: 'center' },
  flex: { flex: 1 },
}));
