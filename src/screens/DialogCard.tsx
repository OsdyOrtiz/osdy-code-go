import { useRef, useState } from 'react';
import { Button, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { RemoteError, type Connection } from '../connection';
import { answerParams, type DialogReply } from '../dialogs';
import type { Dialog } from '../protocol';
import { strings } from '../strings';
import { fitsRequest } from './remoteEvents';
import { styles } from './styles';

export function DialogCard({ agentId, dialog, connection, onStale }: {
  agentId: string;
  dialog: Dialog;
  connection: Connection;
  onStale: (requestId: string) => void;
}) {
  const [value, setValue] = useState(dialog.kind === 'editor' ? dialog.prefill ?? '' : '');
  const [problem, setProblem] = useState<string>();
  const [busy, setBusy] = useState(false);
  const answering = useRef(false);
  const truncatedEditor = dialog.kind === 'editor' && dialog.truncated === true;

  async function answer(reply: DialogReply) {
    if (answering.current) return;
    const params = answerParams(agentId, dialog, reply);
    if (!params) return;
    if (!fitsRequest({ method: 'answer', params })) {
      setProblem(strings.frameTooLarge);
      return;
    }
    answering.current = true;
    setBusy(true);
    setProblem(undefined);
    try {
      await connection.request('answer', params);
      // dialog_closed advances the queue, including answers sent from another device.
    } catch (error) {
      const code = error instanceof RemoteError ? error.code : undefined;
      if (code === 'stale_request' || code === 'not_found') {
        onStale(dialog.id);
      } else {
        setProblem(code === 'not_ready' ? strings.agentNotReady : strings.answerFailed);
        answering.current = false;
        setBusy(false);
      }
    }
  }

  return (
    <ScrollView style={styles.dialogPanel} contentContainerStyle={styles.row} keyboardShouldPersistTaps="handled">
      <Text accessibilityRole="header" style={styles.title}>{dialog.title || strings.dialog}</Text>
      {dialog.kind === 'confirm' && (
        <>
          <Text selectable style={styles.text}>{dialog.message}</Text>
          <View style={styles.badges}>
            <Button title={strings.yes} disabled={busy} onPress={() => void answer({ confirmed: true })} />
            <Button title={strings.no} disabled={busy} onPress={() => void answer({ confirmed: false })} />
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
              style={styles.input} placeholderTextColor="#aab4c1"
              placeholder={dialog.kind === 'input' ? dialog.placeholder : undefined}
              multiline={dialog.kind === 'editor'} editable={!busy} value={value} onChangeText={setValue}
            />
            <Button title={strings.send} disabled={busy} onPress={() => void answer({ value })} />
          </>
        )}
      {dialog.truncated && !truncatedEditor && <Text style={styles.notice}>{strings.cut}</Text>}
      <Button title={strings.cancel} disabled={busy} onPress={() => void answer({ cancelled: true })} />
      {problem && <Text accessibilityLiveRegion="polite" style={styles.error}>{problem}</Text>}
    </ScrollView>
  );
}
