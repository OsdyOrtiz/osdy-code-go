import { useEffect, useRef, useState } from 'react';
import {
  Button, FlatList, KeyboardAvoidingView, Platform, Pressable, Text, TextInput, View,
  type NativeScrollEvent, type NativeSyntheticEvent,
} from 'react-native';
import { fitsUtf8, RemoteError, type Connection, type ConnectionStatus } from '../connection';
import type { Agent, Dialog, Item } from '../protocol';
import { strings } from '../strings';
import { reduceTranscript, type Transcript } from '../transcript';
import { DialogCard } from './DialogCard';
import { PermissionPicker } from './PermissionPicker';
import { isTranscriptEvent, type Listen } from './remoteEvents';
import { styles } from './styles';

type Props = {
  agentId: string;
  title: string;
  gone: boolean;
  agent?: Agent;
  inventoryGeneration?: number;
  dialog?: Dialog;
  dialogGeneration?: number;
  onDropDialog: (requestId: string, generation: number) => void;
  status: ConnectionStatus;
  connection: Connection;
  listen: Listen;
  onBack: () => void;
};

export function AgentScreen({
  agentId, title, gone, agent, inventoryGeneration, dialog, dialogGeneration, onDropDialog, status, connection, listen, onBack,
}: Props) {
  const [transcript, setTranscript] = useState<Transcript>();
  const [problem, setProblem] = useState<string>();
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [stopping, setStopping] = useState(false);
  const [commandProblem, setCommandProblem] = useState<string>();
  const inFlight = useRef({ prompt: false, stop: false });
  const list = useRef<FlatList<Item>>(null);
  const atBottom = useRef(true);
  const userScrolling = useRef(false);
  const generation = connection.generation;

  useEffect(() => {
    if (status !== 'connected') return;
    setProblem(undefined);

    let active = true;
    let awaitingSnapshot = true;
    const unlisten = listen(connection, (frame) => {
      if (generation !== connection.generation || !isTranscriptEvent(frame) || frame.data.agentId !== agentId) return;
      if (frame.event === 'snapshot') {
        awaitingSnapshot = false;
        setProblem(undefined);
      }
      if (!awaitingSnapshot) setTranscript((current) => reduceTranscript(current, frame));
    });
    void connection.request('subscribe', { agentId }, { generation }).catch((error: unknown) => {
      if (!active || !awaitingSnapshot || generation !== connection.generation) return;
      const code = error instanceof RemoteError ? error.code : undefined;
      setProblem(code === 'not_found' ? strings.agentGone : strings.subscribeFailed);
    });
    return () => {
      active = false;
      unlisten();
      // If the socket dropped, its subscription is already gone.
      void connection.request('unsubscribe', { agentId }, { generation }).catch(() => {});
    };
  }, [agentId, connection, generation, listen, status]);

  function trackBottom({ nativeEvent }: NativeSyntheticEvent<NativeScrollEvent>) {
    const { contentOffset, contentSize, layoutMeasurement } = nativeEvent;
    atBottom.current = contentSize.height - layoutMeasurement.height - contentOffset.y <= 24;
  }

  const notice = gone ? strings.agentGone : status !== 'connected' ? strings.status[status] : problem;
  const available = status === 'connected' && !gone && problem !== strings.agentGone;
  const currentAgent = inventoryGeneration === generation ? agent : undefined;
  const ready = available && currentAgent?.state === 'ready';
  const running = currentAgent?.running ?? false;

  async function command(method: 'prompt' | 'stop') {
    if (!available || inFlight.current[method] || (method === 'prompt' ? !ready || !draft : !running)) return;
    if (method === 'prompt' && !fitsUtf8(draft, 900_000)) {
      setCommandProblem(strings.promptTooLong);
      return;
    }
    const setBusy = method === 'prompt' ? setSending : setStopping;
    inFlight.current[method] = true;
    setBusy(true);
    setCommandProblem(undefined);
    try {
      if (method === 'prompt') {
        await connection.request('prompt', { agentId, text: draft }, { generation });
        setDraft((current) => current === draft ? '' : current);
      } else {
        await connection.request('stop', { agentId }, { generation });
      }
    } catch (error) {
      const code = error instanceof RemoteError ? error.code : undefined;
      setCommandProblem(code === 'too_large' ? strings.frameTooLarge : code === 'not_found' ? strings.agentGone :
        code === 'not_ready' ? strings.agentNotReady : method === 'prompt' ? strings.promptFailed : strings.stopFailed);
    } finally {
      inFlight.current[method] = false;
      setBusy(false);
    }
  }

  return (
    <KeyboardAvoidingView style={styles.app} behavior={Platform.OS === 'ios' || Platform.OS === 'android' ? 'padding' : undefined}>
      <View style={styles.header}>
        <Button title={strings.back} onPress={onBack} />
        <Text style={styles.heading}>{title}</Text>
        {notice && <Text accessibilityLiveRegion="polite" style={styles.notice}>{notice}</Text>}
        {ready && <PermissionPicker key={generation} agentId={agentId} mode={currentAgent.mode}
          connection={connection} generation={generation} />}
      </View>
      {available && dialog && dialogGeneration === generation && <DialogCard
        key={JSON.stringify([dialogGeneration, dialog.id, dialog.kind, dialog.kind === 'editor' && dialog.prefill, dialog.truncated])}
        agentId={agentId} dialog={dialog} connection={connection} generation={dialogGeneration}
        onStale={(requestId) => onDropDialog(requestId, dialogGeneration)}
      />}
      {!gone && problem !== strings.agentGone && (
        <FlatList
          ref={list}
          data={transcript?.items}
          contentContainerStyle={styles.content}
          keyExtractor={(_, index) => `${transcript?.epoch}:${(transcript?.omitted ?? 0) + index}`}
          renderItem={({ item }) => <ItemRow item={item} />}
          ListEmptyComponent={!notice ? (
            <Text style={styles.text}>{transcript ? strings.transcriptEmpty : strings.transcriptLoading}</Text>
          ) : undefined}
          scrollEventThrottle={16}
          onScroll={(event) => { if (userScrolling.current) trackBottom(event); }}
          onScrollBeginDrag={() => { userScrolling.current = true; }}
          onMomentumScrollBegin={() => { userScrolling.current = true; }}
          onScrollEndDrag={(event) => { trackBottom(event); userScrolling.current = false; }}
          onMomentumScrollEnd={(event) => { trackBottom(event); userScrolling.current = false; }}
          onContentSizeChange={() => {
            if (atBottom.current && !userScrolling.current) list.current?.scrollToEnd({ animated: false });
          }}
        />
      )}
      {!gone && problem !== strings.agentGone && (
        <View style={styles.header}>
          <TextInput
            accessibilityLabel={strings.promptPlaceholder} placeholder={strings.promptPlaceholder}
            style={styles.input} placeholderTextColor="#aab4c1" multiline
            value={draft} editable={ready && !sending} onChangeText={setDraft}
          />
          <View style={styles.badges}>
            <Button title={running ? strings.steer : strings.send} disabled={!ready || sending || !draft}
              onPress={() => void command('prompt')} />
            {running && <Button title={strings.stop} disabled={!available || stopping}
              onPress={() => void command('stop')} />}
          </View>
          {commandProblem && <Text accessibilityLiveRegion="polite" style={styles.error}>{commandProblem}</Text>}
        </View>
      )}
    </KeyboardAvoidingView>
  );
}

function Disclosure({ label, text, code }: { label: string; text: string; code?: boolean }) {
  const [expanded, setExpanded] = useState(false);
  return (
    <View>
      <Pressable accessibilityRole="button" accessibilityState={{ expanded }}
        onPress={() => setExpanded(!expanded)}>
        <Text style={styles.disclosure}>{expanded ? '▾' : '▸'} {label}</Text>
      </Pressable>
      {expanded && <Text selectable style={code ? styles.code : styles.text}>{text}</Text>}
    </View>
  );
}

function ItemRow({ item }: { item: Item }) {
  return (
    <View style={styles.row}>
      <ItemBody item={item} />
      {item.truncated === true && <Text style={styles.notice}>{strings.cut}</Text>}
    </View>
  );
}

function ItemBody({ item }: { item: Item }) {
  switch (item.kind) {
    case 'user':
      return (
        <>
          <Text style={styles.title}>{strings.user}</Text>
          <Text selectable style={styles.text}>{item.text}</Text>
        </>
      );
    case 'assistant':
      return (
        <>
          <Text style={styles.title}>{strings.assistant}</Text>
          {item.blocks.map((block, index) => block.type === 'thinking' ? (
            <Disclosure key={index} label={strings.thinking} text={block.text} />
          ) : <Text key={index} selectable style={styles.text}>{block.text}</Text>)}
          {item.streaming && <Text style={styles.text}>{strings.streaming}</Text>}
          {item.error && <Text selectable style={styles.error}>{item.error}</Text>}
        </>
      );
    case 'tool':
      return (
        <>
          <Text style={styles.title}>{item.name} · {strings.itemStatus[item.status]}</Text>
          <Disclosure label={strings.toolArgs} text={item.args} code />
          <Disclosure label={strings.output} text={item.output} code />
        </>
      );
    case 'shell':
      return (
        <>
          <Text selectable style={styles.code}>{item.command}</Text>
          <Text style={styles.text}>{strings.itemStatus[item.status]}</Text>
          <Disclosure label={strings.output} text={item.output} code />
        </>
      );
    case 'notice':
      return (
        <Text selectable style={item.severity === 'error' ? styles.error :
          item.severity === 'warning' ? styles.notice : styles.text}>
          {strings.severity[item.severity]}: {item.text}
        </Text>
      );
    case 'message':
      return <Text selectable style={styles.text}>{item.text}</Text>;
    default:
      return <Text style={styles.text}>{strings.unsupportedItem}</Text>;
  }
}
