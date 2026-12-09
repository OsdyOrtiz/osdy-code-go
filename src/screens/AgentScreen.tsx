import { useEffect, useRef, useState } from 'react';
import { Button, FlatList, Pressable, Text, View, type NativeScrollEvent, type NativeSyntheticEvent } from 'react-native';
import { RemoteError, type Connection, type ConnectionStatus } from '../connection';
import type { Item } from '../protocol';
import { strings } from '../strings';
import { reduceTranscript, type Transcript } from '../transcript';
import { isTranscriptEvent, type Listen } from './remoteEvents';
import { styles } from './styles';

type Props = {
  agentId: string;
  title: string;
  gone: boolean;
  status: ConnectionStatus;
  connection: Connection;
  listen: Listen;
  onBack: () => void;
};

export function AgentScreen({ agentId, title, gone, status, connection, listen, onBack }: Props) {
  const [transcript, setTranscript] = useState<Transcript>();
  const [problem, setProblem] = useState<string>();
  const list = useRef<FlatList<Item>>(null);
  const atBottom = useRef(true);
  const userScrolling = useRef(false);

  useEffect(() => {
    if (status !== 'connected') return;
    setProblem(undefined);

    let active = true;
    let awaitingSnapshot = true;
    const unlisten = listen(connection, (frame) => {
      if (!isTranscriptEvent(frame) || frame.data.agentId !== agentId) return;
      if (frame.event === 'snapshot') {
        awaitingSnapshot = false;
        setProblem(undefined);
      }
      if (!awaitingSnapshot) setTranscript((current) => reduceTranscript(current, frame));
    });
    void connection.request('subscribe', { agentId }).catch((error: unknown) => {
      if (!active || !awaitingSnapshot) return;
      const code = error instanceof RemoteError ? error.code : undefined;
      setProblem(code === 'not_found' ? strings.agentGone : strings.subscribeFailed);
    });
    return () => {
      active = false;
      unlisten();
      // If the socket dropped, its subscription is already gone.
      void connection.request('unsubscribe', { agentId }).catch(() => {});
    };
  }, [agentId, connection, listen, status]);

  function trackBottom({ nativeEvent }: NativeSyntheticEvent<NativeScrollEvent>) {
    const { contentOffset, contentSize, layoutMeasurement } = nativeEvent;
    atBottom.current = contentSize.height - layoutMeasurement.height - contentOffset.y <= 24;
  }

  const notice = gone ? strings.agentGone : status !== 'connected' ? strings.status[status] : problem;

  return (
    <View style={styles.app}>
      <View style={styles.header}>
        <Button title={strings.back} onPress={onBack} />
        <Text style={styles.heading}>{title}</Text>
        {notice && <Text accessibilityLiveRegion="polite" style={styles.notice}>{notice}</Text>}
      </View>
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
    </View>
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
