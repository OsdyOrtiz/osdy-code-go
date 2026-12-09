import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Button, FlatList, Pressable, Text, View } from 'react-native';
import { RemoteError, type Connection } from '../connection';
import type { Agent, Results, Session, Workspace } from '../protocol';
import { appendPage } from '../sessions';
import { strings } from '../strings';
import { isSessionPage, isSessionResumed } from './remoteEvents';
import { styles } from './styles';

type Props = {
  workspace: Pick<Workspace, 'id' | 'name'>;
  connection: Connection;
  generation: number;
  onBack: () => void;
  onResume: (agent?: Pick<Agent, 'id' | 'title'>) => void;
};

export function SessionsScreen({ workspace, connection, generation, onBack, onResume }: Props) {
  const { id: workspaceId, name } = workspace;
  const [page, setPage] = useState<Results['list_sessions']>();
  const [busy, setBusy] = useState(true);
  const [problem, setProblem] = useState<{ message: string; retry?: () => void }>();
  const active = useRef(false);
  const pending = useRef(false);

  useLayoutEffect(() => {
    active.current = true;
    return () => { active.current = false; };
  }, []);

  const load = useCallback(async function loadPage(cursor?: string) {
    if (!active.current || pending.current) return;
    pending.current = true;
    setBusy(true);
    setProblem(undefined);
    try {
      for (;;) {
        try {
          const result = await connection.request('list_sessions',
            cursor === undefined ? { workspaceId } : { workspaceId, cursor }, { generation });
          if (!active.current || connection.generation !== generation) return;
          if (!isSessionPage(result)) throw new Error('Invalid list_sessions result');
          const append = cursor !== undefined;
          setPage((previous) => ({ ...result, sessions: appendPage(append ? previous?.sessions ?? [] : [], result.sessions) }));
          break;
        } catch (error) {
          if (!active.current || connection.generation !== generation) return;
          const code = error instanceof RemoteError ? error.code : undefined;
          if (code === 'bad_request' && cursor !== undefined) {
            // An offset can become invalid when the history changes. Restart once, without a cursor.
            cursor = undefined;
            setPage(undefined);
            continue;
          }
          if (code === 'not_found') {
            setPage(undefined);
            setProblem({ message: strings.workspaceGone });
          } else {
            setProblem({ message: code === 'not_ready' ? strings.historyNotReady : strings.historyFailed,
              retry: () => void loadPage(cursor) });
          }
          break;
        }
      }
    } finally {
      pending.current = false;
      if (active.current) setBusy(false);
    }
  }, [connection, generation, workspaceId]);

  useEffect(() => { void load(); }, [load]);

  async function resume(session: Session) {
    if (!active.current || pending.current) return;
    pending.current = true;
    setBusy(true);
    setProblem(undefined);
    try {
      const result = await connection.request('resume_session', { workspaceId, sessionId: session.id }, { generation });
      if (!active.current || connection.generation !== generation) return;
      if (!isSessionResumed(result)) throw new Error('Invalid resume_session result');
      const [id] = result.agentIds;
      onResume(id === undefined ? undefined : { id, title: session.title });
    } catch (error) {
      if (!active.current || connection.generation !== generation) return;
      const code = error instanceof RemoteError ? error.code : undefined;
      if (code === 'not_found') setProblem({ message: strings.sessionGone });
      else setProblem({ message: code === 'not_ready' ? strings.historyNotReady : strings.resumeFailed,
        retry: () => void resume(session) });
    } finally {
      pending.current = false;
      if (active.current) setBusy(false);
    }
  }

  const cursor = page?.nextCursor;
  return (
    <FlatList
      data={page?.sessions}
      contentContainerStyle={styles.content}
      keyExtractor={(session) => session.id}
      ListHeaderComponent={<View style={styles.stack}>
        <Button title={strings.back} onPress={onBack} />
        <Text accessibilityRole="header" style={styles.heading}>{strings.history}</Text>
        <Text style={styles.title}>{name}</Text>
      </View>}
      renderItem={({ item }) => (
        <Pressable accessibilityRole="button" style={styles.row} disabled={busy} onPress={() => void resume(item)}>
          <Text style={styles.title}>{item.title}</Text>
          <View style={styles.badges}>
            <Text style={styles.text}>{new Date(item.modified).toLocaleString()}</Text>
            {item.messageCount !== undefined && <Text style={styles.text}>{strings.sessionMessages(item.messageCount)}</Text>}
            {item.tabId !== undefined && <Text style={styles.text}>{strings.sessionOpen}</Text>}
          </View>
        </Pressable>
      )}
      ListEmptyComponent={page && !busy && !problem ? <Text style={styles.text}>{strings.historyEmpty}</Text> : undefined}
      ListFooterComponent={<View style={styles.stack}>
        {busy && <Text accessibilityLiveRegion="polite" style={styles.text}>{strings.historyLoading}</Text>}
        {problem && <Text accessibilityLiveRegion="polite" style={styles.notice}>{problem.message}</Text>}
        {problem?.retry && <Button title={strings.retry} disabled={busy} onPress={problem.retry} />}
        {cursor !== undefined && <Button title={strings.loadMore} disabled={busy} onPress={() => void load(cursor)} />}
      </View>}
    />
  );
}
