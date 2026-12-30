import { useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { RemoteError, type Connection } from '../connection';
import { answerParams, type DialogReply } from '../dialogs';
import type { Dialog } from '../protocol';
import { strings } from '../strings';
import { Button } from '../ui/Button';
import { Icon } from '../ui/Icon';
import { colors, font, radii, spacing, themedStyles, typeSize } from '../ui/theme';
import { styles } from './styles';
import { feedback } from '../feedback';
import { AppModal } from '../ui/AppModal';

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
      <View style={island.header}>
        <View style={island.tile}>
          <Icon name={dialog.kind === 'confirm' ? 'shield' : 'pen'} size={18} color={colors.amber} />
        </View>
        <View style={island.heading}>
          <Text style={island.label}>{strings.light.needs_you}</Text>
          <Text accessibilityRole="header" style={island.title}>{dialog.title || strings.dialog}</Text>
        </View>
      </View>
      {dialog.kind === 'confirm' && (
        <>
          {!!dialog.message && <Text selectable style={island.message}>{dialog.message}</Text>}
          <View style={island.actions}>
            <Button variant="secondary" style={island.action} title={strings.no}
              disabled={busy} onPress={() => void answer({ confirmed: false })} />
            <Button variant="primary" style={island.action} title={strings.yes}
              disabled={busy} onPress={() => void answer({ confirmed: true })} />
          </View>
        </>
      )}
      {dialog.kind === 'select' && <View style={island.options}>
        {dialog.options.map((option, index) => (
          <Pressable key={index} accessibilityRole="button" accessibilityState={{ disabled: busy }} disabled={busy}
            style={({ pressed }) => [island.option, pressed && island.optionPressed, busy && island.disabled]}
            onPress={() => { void answer({ value: option }); feedback('tap'); }}>
            <Text style={island.optionText}>{option || strings.emptyOption}</Text>
            <Icon name="right" size={16} color={colors.muted} />
          </Pressable>
        ))}
      </View>}
      {truncatedEditor ? <Text style={styles.notice}>{strings.truncatedEditor}</Text> :
        (dialog.kind === 'input' || dialog.kind === 'editor') && (
          <>
            <TextInput
              accessibilityLabel={strings.dialogInput}
              style={[styles.input, dialog.kind === 'editor' && island.editor]} placeholderTextColor={colors.muted}
              placeholder={dialog.kind === 'input' ? dialog.placeholder : undefined}
              multiline={dialog.kind === 'editor'} editable={!busy} value={value} onChangeText={setValue}
            />
            <Button variant="primary" title={strings.send} disabled={busy} onPress={() => void answer({ value })} />
          </>
        )}
      {dialog.truncated && !truncatedEditor && <Text style={styles.notice}>{strings.cut}</Text>}
      {problem && <Text accessibilityLiveRegion="polite" style={styles.error}>{strings[problem]}</Text>}
      <Button variant="ghost" style={island.cancel} title={strings.cancel} disabled={busy}
        onPress={() => void answer({ cancelled: true })} />
    </ScrollView>
  );
  if (!modal) return card;
  return (
    <AppModal transparent animationType="fade" supportedOrientations={['portrait', 'landscape']}
      onRequestClose={() => void answer({ cancelled: true })}>
      <SafeAreaProvider>
        <SafeAreaView style={island.scrim}>{card}</SafeAreaView>
      </SafeAreaProvider>
    </AppModal>
  );
}

const island = themedStyles(() => ({
  frame: {
    maxHeight: '45%', flexGrow: 0, borderRadius: radii.island, backgroundColor: colors.popover,
    borderWidth: StyleSheet.hairlineWidth, borderColor: 'rgba(229,192,123,0.28)',
  },
  session: { marginHorizontal: 12 },
  scrim: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: spacing.lg, backgroundColor: 'rgba(0, 0, 0, 0.6)' },
  floating: { width: '100%', maxWidth: 440, maxHeight: '100%' },
  content: { padding: spacing.xxl, paddingBottom: spacing.md, gap: spacing.xl },
  header: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  tile: { width: 40, height: 40, borderRadius: radii.card, alignItems: 'center', justifyContent: 'center',
    backgroundColor: 'rgba(224,175,104,0.14)' },
  heading: { flex: 1, gap: 2 },
  label: { color: colors.warn, fontSize: typeSize.caption, ...font.semibold, letterSpacing: 0.6, textTransform: 'uppercase' },
  title: { color: colors.fg, fontSize: typeSize.title, ...font.bold },
  message: { color: colors.fg, fontSize: typeSize.body, lineHeight: 23, opacity: 0.88 },
  actions: { flexDirection: 'row', gap: spacing.lg },
  action: { flex: 1, minHeight: 48 },
  options: { gap: spacing.sm },
  option: {
    flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 48, paddingHorizontal: spacing.md,
    borderRadius: radii.card, backgroundColor: colors.surface, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border,
  },
  optionPressed: { backgroundColor: colors.raised },
  optionText: { flex: 1, color: colors.fg, fontSize: typeSize.body },
  disabled: { opacity: 0.5 },
  editor: { minHeight: 120, maxHeight: 240 },
  cancel: { alignSelf: 'stretch' },
}));
