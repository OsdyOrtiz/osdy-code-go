import { useLayoutEffect, useRef, useState } from 'react';
import type { GestureResponderEvent, LayoutChangeEvent } from 'react-native';
import { RemoteError, type Connection } from '../connection';
import type { Workspace, WorkspaceGroup } from '../protocol';
import { strings } from '../strings';

type Target = { workspace: Workspace } | { groupId: string | null };
type Zone = { x: number; y: number; width: number; height: number };

type Scope = { connection: Connection; generation: number };

/** Pass `workspaceGroups` only while connected to a desktop that advertises groups. */
export function useWorkspaceGroups(workspaceGroups?: Scope & { groups: WorkspaceGroup[] }) {
  const [dragging, setDragging] = useState<string>();
  const [hover, setHover] = useState<string>();
  const [busy, setBusy] = useState(false);
  // A failure belongs to the connection and generation it happened on, and ends when grouping is unavailable.
  const [failure, setFailure] = useState<Scope>();
  const failed = !!failure && failure.connection === workspaceGroups?.connection &&
    failure.generation === workspaceGroups.generation;
  // A disconnect can come back on the same generation, so each unavailable spell starts a new session;
  // a reply that fails across one is stale.
  const available = workspaceGroups !== undefined;
  const [availability, setAvailability] = useState({ available, session: 0 });
  if (availability.available !== available) {
    setAvailability({ available, session: availability.session + (available ? 0 : 1) });
    if (!available) setFailure(undefined);
  }
  const session = availability.session;
  const live = useRef({ workspaceGroups, session });
  useLayoutEffect(() => { live.current = { workspaceGroups, session }; });
  const origin = useRef({ x: 0, y: 0 });
  const pulled = useRef(0);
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
    const started = session;
    setBusy(true);
    setFailure(undefined);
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
      const current = live.current;
      if (current.session === started && current.workspaceGroups?.connection === connection &&
          current.workspaceGroups.generation === generation && connection.generation === generation) {
        setFailure({ connection, generation });
      }
    } finally {
      setBusy(false);
    }
  }

  // All targets are direct children of the same scroll content. Only the grip
  // takes the responder, so swiping anywhere else still scrolls normally.
  // `origin` is that content's top-left on screen, so safe-area insets and a docked or overlay drawer cancel out.
  function hit(event: GestureResponderEvent) {
    if (pulled.current - event.nativeEvent.pageX >= 32 && targets.has('ungroup')) return 'ungroup';
    const x = event.nativeEvent.pageX - origin.current.x;
    const y = event.nativeEvent.pageY - origin.current.y;
    for (const id of targets.keys()) {
      const rect = layouts.current.get(id);
      if (rect && x >= rect.x && x < rect.x + rect.width && y >= rect.y && y < rect.y + rect.height) return id;
    }
  }

  function clear() {
    setDragging(undefined);
    setHover(undefined);
  }

  function grip(workspace: Workspace, leftBorder: number) {
    const id = 'workspace-' + workspace.id;
    return {
      testID: 'drag-' + workspace.id,
      onStartShouldSetResponder: () => !busy && layouts.current.has(id),
      onResponderGrant: ({ nativeEvent }: GestureResponderEvent) => {
        // The grip starts just inside the row's left border.
        const row = layouts.current.get(id);
        pulled.current = nativeEvent.pageX;
        origin.current = { x: nativeEvent.pageX - nativeEvent.locationX - leftBorder - (row?.x ?? 0),
          y: nativeEvent.pageY - nativeEvent.locationY - (row?.y ?? 0) };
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
