import { useCallback, useEffect, useLayoutEffect, useRef, useState, type PropsWithChildren } from 'react';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { RemoteError, type Connection } from '../connection';
import type { Agent, Results, Session, Workspace } from '../protocol';
import { appendPage } from '../sessions';
import { strings } from '../strings';
import { Button } from '../ui/Button';
import { Glass } from '../ui/Glass';
import { Spinner } from '../ui/Spinner';
import { colors, radii, spacing, typeSize } from '../ui/theme';
import { useWideLayout } from '../ui/useWideLayout';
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
  const [problem, setProblem] = useState<{
    message: 'workspaceGone' | 'historyNotReady' | 'historyFailed' | 'sessionGone' | 'resumeFailed';
    retry?: () => void;
  }>();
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
            setProblem({ message: 'workspaceGone' });
          } else {
            setProblem({ message: code === 'not_ready' ? 'historyNotReady' : 'historyFailed',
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
      if (code === 'not_found') setProblem({ message: 'sessionGone' });
      else setProblem({ message: code === 'not_ready' ? 'historyNotReady' : 'resumeFailed',
        retry: () => void resume(session) });
    } finally {
      pending.current = false;
      if (active.current) setBusy(false);
    }
  }

  const cursor = page?.nextCursor;
  return (
    <HistoryLayout>
      <FlatList
        data={page?.sessions}
        contentContainerStyle={local.content}
        keyExtractor={(session) => session.id}
        ListHeaderComponent={<Glass style={local.pane}>
          <Button title={strings.back} onPress={onBack} variant="ghost" style={local.back} />
          <Text accessibilityRole="header" style={styles.heading}>{strings.history}</Text>
          <Text style={styles.title}>{name}</Text>
        </Glass>}
        renderItem={({ item }) => (
          <Glass>
            <Pressable accessibilityRole="button" accessibilityState={{ disabled: busy }} disabled={busy}
              style={({ pressed }) => [local.row, pressed && local.pressed]} onPress={() => void resume(item)}>
              <Text style={styles.title}>{item.title}</Text>
              <View style={styles.badges}>
                <Text style={local.meta}>{strings.sessionDate(item.modified)}</Text>
                {item.messageCount !== undefined && <Text style={local.meta}>{strings.sessionMessages(item.messageCount)}</Text>}
                {item.tabId !== undefined && <Text style={local.meta}>{strings.sessionOpen}</Text>}
              </View>
            </Pressable>
          </Glass>
        )}
        ListEmptyComponent={page && !busy && !problem ? (
          <Glass style={local.pane}><Text style={styles.text}>{strings.historyEmpty}</Text></Glass>
        ) : undefined}
        ListFooterComponent={<View style={styles.stack}>
          {busy && <Glass style={[local.pane, styles.badges]}>
            <Spinner />
            <Text accessibilityLiveRegion="polite" style={styles.text}>{strings.historyLoading}</Text>
          </Glass>}
          {problem && <Glass style={local.pane}>
            <Text accessibilityLiveRegion="polite" style={styles.error}>{strings[problem.message]}</Text>
            {problem.retry && <Button title={strings.retry} disabled={busy} onPress={problem.retry} />}
          </Glass>}
          {cursor !== undefined && <Button title={strings.loadMore} variant="secondary" disabled={busy}
            onPress={() => void load(cursor)} />}
        </View>}
      />
    </HistoryLayout>
  );
}

function HistoryLayout({ children }: PropsWithChildren) {
  const wide = useWideLayout();
  return <View style={[local.layout, wide && local.wide]}>{children}</View>;
}

const local = StyleSheet.create({
  layout: { flex: 1 },
  wide: { alignSelf: 'center', width: '100%', maxWidth: 640 },
  content: { padding: spacing.xxl, gap: spacing.md },
  pane: { padding: spacing.xl, gap: spacing.md },
  back: { alignSelf: 'flex-start' },
  row: { padding: spacing.xl, gap: spacing.xs, minHeight: 44, minWidth: 44, borderRadius: radii.pane },
  pressed: { backgroundColor: colors.surface },
  meta: { color: colors.muted, fontSize: typeSize.small },
});
