import { useRef, useState } from 'react';
import type { GestureResponderEvent, LayoutChangeEvent } from 'react-native';
import { RemoteError, type Connection } from '../connection';
import type { Workspace, WorkspaceGroup } from '../protocol';
import { strings } from '../strings';

type Target = { workspace: Workspace } | { groupId: string | null };
type Zone = { x: number; y: number; width: number; height: number };

export function useWorkspaceGroups(workspaceGroups?: { groups: WorkspaceGroup[]; connection: Connection; generation: number }) {
  const [dragging, setDragging] = useState<string>();
  const [hover, setHover] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const origin = useRef({ x: 0, y: 0 });
  const layouts = useRef(new Map<string, Zone>());
  const targets = new Map<string, Target>();

  function zone(id: string, target: Target) {
    targets.set(id, target);
    return {
      testID: id,
      onLayout: ({ nativeEvent: { layout } }: LayoutChangeEvent) => {
        layouts.current.set(id, layout);
      },
    };
  }

  async function change(source: Workspace, target?: Target) {
    if (busy || !workspaceGroups) return;
    const { connection, generation } = workspaceGroups;
    if (connection.generation !== generation) return;
    setBusy(true);
    setFailed(false);
    try {
      const other = target && 'workspace' in target ? target.workspace : undefined;
      if (other?.id === source.id) return;
      let groupId = target && 'groupId' in target ? target.groupId : other?.group;
      if (groupId === undefined) {
        const result = await connection.request('create_workspace_group',
          { workspaceId: other?.id ?? source.id, name: strings.workspaceGroups.defaultName }, { generation });
        if (!other) return;
        if (!result || typeof result.groupId !== 'string' || !result.groupId) throw Error();
        groupId = result.groupId;
      }
      if ((source.group ?? null) !== groupId) {
        try {
          await connection.request('move_workspace_to_group', { workspaceId: source.id, groupId }, { generation });
        } catch (error) {
          // Undo only the new pair on a definitive rejection, never on an ambiguous timeout.
          if (other && !other.group && groupId && error instanceof RemoteError &&
              ['bad_request', 'not_found', 'not_ready'].includes(error.code)) {
            await connection.request('delete_workspace_group', { groupId }, { generation });
          }
          throw error;
        }
      }
    } catch {
      if (connection.generation === generation) setFailed(true);
    } finally {
      setBusy(false);
    }
  }

  // All targets are direct children of the same scroll content. Only the grip
  // takes the responder, so swiping anywhere else still scrolls normally.
  function hit(event: GestureResponderEvent) {
    if (origin.current.x - event.nativeEvent.pageX >= 32 && targets.has('ungroup')) return 'ungroup';
    const y = event.nativeEvent.pageY - origin.current.y;
    for (const id of targets.keys()) {
      const rect = layouts.current.get(id);
      const x = event.nativeEvent.pageX;
      if (rect && x >= rect.x && x < rect.x + rect.width && y >= rect.y && y < rect.y + rect.height) return id;
    }
  }

  function clear() {
    setDragging(undefined);
    setHover(undefined);
  }

  function grip(workspace: Workspace) {
    const id = 'workspace-' + workspace.id;
    return {
      testID: 'drag-' + workspace.id,
      onStartShouldSetResponder: () => !busy && layouts.current.has(id),
      onResponderGrant: ({ nativeEvent }: GestureResponderEvent) => {
        origin.current = { x: nativeEvent.pageX,
          y: nativeEvent.pageY - nativeEvent.locationY - (layouts.current.get(id)?.y ?? 0) };
        setDragging(workspace.id);
      },
      onResponderTerminationRequest: () => false,
      onResponderTerminate: clear,
      onResponderMove: (event: GestureResponderEvent) => setHover(hit(event)),
      onResponderRelease: (event: GestureResponderEvent) => {
        const target = targets.get(hit(event) ?? '');
        clear();
        if (target) return change(workspace, target);
      },
    };
  }

  return { zone, grip, dragging, hover, busy, failed, change };
}
