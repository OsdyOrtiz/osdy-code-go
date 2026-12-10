import { useRef, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { RemoteError, type Connection } from '../connection';
import { answerParams, type DialogReply } from '../dialogs';
import type { Dialog } from '../protocol';
import { strings } from '../strings';
import { Button } from '../ui/Button';
import { Icon } from '../ui/Icon';
import { colors, font, radii, spacing, themedStyles, typeSize } from '../ui/theme';
import { styles } from './styles';

export function DialogCard({ agentId, dialog, generation, connection, onStale, session = false, modal = false }: {
  agentId: string;
  dialog: Dialog;
  generation: number;
  connection: Connection;
  onStale: (requestId: string) => void;
  session?: boolean;
  /** Float over the screen; Android back cancels, as Cancelar. */
  modal?: boolean;
}) {
  const [value, setValue] = useState(dialog.kind === 'editor' ? dialog.prefill ?? '' : '');
  const [problem, setProblem] = useState<'frameTooLarge' | 'agentNotReady' | 'answerFailed'>();
  const [busy, setBusy] = useState(false);
  const answering = useRef(false);
  const truncatedEditor = dialog.kind === 'editor' && dialog.truncated === true;

  async function answer(reply: DialogReply) {
    if (answering.current) return;
    const params = answerParams(agentId, dialog, reply);
    if (!params) return;
    answering.current = true;
    setBusy(true);
    setProblem(undefined);
    try {
      await connection.request('answer', params, { generation });
      // dialog_closed advances the queue, including answers sent from another device.
    } catch (error) {
      const code = error instanceof RemoteError ? error.code : undefined;
      if (code === 'stale_request' || code === 'not_found') {
        onStale(dialog.id);
      } else {
        setProblem(code === 'too_large' ? 'frameTooLarge' :
          code === 'not_ready' ? 'agentNotReady' : 'answerFailed');
        answering.current = false;
        setBusy(false);
      }
    }
  }

  const card = (
    <ScrollView style={[island.frame, session && island.session, modal && island.floating]}
      accessibilityViewIsModal={modal} contentContainerStyle={island.content} keyboardShouldPersistTaps="handled">
      <Text style={island.label}>{strings.light.needs_you}</Text>
      {session ? <View style={island.titleRow}>
        <View style={island.tile}>
          <Icon name={dialog.kind === 'confirm' ? 'term' : 'shield'} size={16} color={colors.amber} />
        </View>
        <Text accessibilityRole="header" style={[styles.title, island.title]}>{dialog.title || strings.dialog}</Text>
      </View> : <Text accessibilityRole="header" style={styles.title}>{dialog.title || strings.dialog}</Text>}
      {dialog.kind === 'confirm' && (
        <>
          <Text selectable style={[styles.code, island.well, island.message]}>{dialog.message}</Text>
          <View style={styles.badges}>
            <Button variant="primary" style={session && island.primary} title={strings.yes}
              disabled={busy} onPress={() => void answer({ confirmed: true })} />
            <Button variant={session ? 'ghost' : 'secondary'} title={strings.no}
              disabled={busy} onPress={() => void answer({ confirmed: false })} />
          </View>
        </>
      )}
      {dialog.kind === 'select' && dialog.options.map((option, index) => (
        <Pressable key={index} accessibilityRole="button" accessibilityState={{ disabled: busy }} disabled={busy}
          style={styles.option} onPress={() => void answer({ value: option })}>
          <Text style={styles.text}>{option || strings.emptyOption}</Text>
        </Pressable>
      ))}
      {truncatedEditor ? <Text style={styles.notice}>{strings.truncatedEditor}</Text> :
        (dialog.kind === 'input' || dialog.kind === 'editor') && (
          <>
            <TextInput
              accessibilityLabel={strings.dialogInput}
              style={[styles.input, island.well]} placeholderTextColor={colors.muted}
              placeholder={dialog.kind === 'input' ? dialog.placeholder : undefined}
              multiline={dialog.kind === 'editor'} editable={!busy} value={value} onChangeText={setValue}
            />
            <Button variant="primary" title={strings.send} disabled={busy} onPress={() => void answer({ value })} />
          </>
        )}
      {dialog.truncated && !truncatedEditor && <Text style={styles.notice}>{strings.cut}</Text>}
      <Button variant="ghost" title={strings.cancel} disabled={busy} onPress={() => void answer({ cancelled: true })} />
      {problem && <Text accessibilityLiveRegion="polite" style={styles.error}>{strings[problem]}</Text>}
    </ScrollView>
  );
  if (!modal) return card;
  return (
    <Modal transparent animationType="fade" supportedOrientations={['portrait', 'landscape']}
      onRequestClose={() => void answer({ cancelled: true })}>
      <SafeAreaProvider>
        <SafeAreaView style={island.scrim}>{card}</SafeAreaView>
      </SafeAreaProvider>
    </Modal>
  );
}

const island = themedStyles(() => ({
  frame: {
    maxHeight: '45%', flexGrow: 0, borderRadius: radii.island, backgroundColor: colors.popover,
    borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border,
  },
  session: { marginHorizontal: 12, borderColor: 'rgba(229,192,123,0.35)' },
  scrim: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: spacing.lg, backgroundColor: 'rgba(0, 0, 0, 0.44)' },
  floating: { width: '100%', maxWidth: 480, maxHeight: '100%' },
  content: { padding: spacing.lg, gap: spacing.md },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  tile: { width: 30, height: 30, borderRadius: radii.well, alignItems: 'center', justifyContent: 'center',
    backgroundColor: 'rgba(224,175,104,0.14)' },
  title: { flexShrink: 1 },
  primary: { flexGrow: 1 },
  label: { color: colors.warn, fontSize: typeSize.caption, ...font.bold, textTransform: 'uppercase' },
  well: { borderRadius: radii.well },
  message: { padding: spacing.md, color: colors.fg, backgroundColor: colors.well },
}));
