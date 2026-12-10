import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { RemoteError, type Connection } from '../../connection';
import { MAX_PENDING_UPLOADS, MAX_UPLOAD_BYTES } from '../../protocol';
import { composerCopy } from './copy';
import { openFile, pickFiles, type AttachSource } from './pickers';
import { uploadFile, type UploadControl } from './uploads';

export type AttachmentChip = {
  key: number;
  name: string;
  /** The local file, for its preview. */
  uri: string;
  mimeType?: string;
  size: number;
  received: number;
  status: 'uploading' | 'done' | 'failed';
  /** Once finished: how the desktop will send it. */
  kind?: 'image' | 'file';
  uploadId?: string;
  /** The desktop's message, or ours for local failures. */
  error?: string;
};

type State = { agentId: string; generation: number; chips: AttachmentChip[]; notice?: string; unsupported: boolean };

const fresh = (agentId: string, generation: number, notice?: string): State =>
  ({ agentId, generation, chips: [], unsupported: false, notice });

// The desktop's own messages (bad_request, not_found, not_ready) are shown as sent.
function failure(error: unknown) {
  return error instanceof RemoteError && ['bad_request', 'not_found', 'not_ready'].includes(error.code)
    ? error.message : composerCopy().uploadFailed;
}

/**
 * Real attachments (docs/remote-protocol.md#uploads): each picked file uploads at once, in chunks.
 * Uploads belong to the agent and the connection: switching either cancels them, and after a
 * reconnect the chips are dropped with a notice because their ids mean nothing there.
 */
export function useAttachments({ agentId, connection, generation }: {
  agentId: string; connection: Connection; generation: number;
}) {
  const [stored, setStored] = useState<State>(() => fresh(agentId, generation));
  let state = stored;
  if (stored.agentId !== agentId || stored.generation !== generation) {
    const lost = stored.agentId === agentId && stored.chips.length > 0;
    state = fresh(agentId, generation, lost ? composerCopy().attachmentsLost : undefined);
    setStored(state);
  }
  const [picking, setPicking] = useState(false);
  const controls = useRef(new Map<number, UploadControl>());
  const nextKey = useRef(0);
  const latest = useRef(state);
  useLayoutEffect(() => { latest.current = state; });

  // Leaving the agent or the connection cancels what no prompt carried.
  useEffect(() => {
    const owned = controls.current;
    return () => {
      for (const control of owned.values()) {
        control.cancelled = true;
        if (control.uploadId) {
          void connection.request('upload_cancel', { uploadId: control.uploadId }, { generation }).catch(() => {});
        }
      }
      owned.clear();
    };
  }, [agentId, connection, generation]);

  const update = (from: State, change: (state: State) => State) => setStored((current) =>
    current.agentId === from.agentId && current.generation === from.generation ? change(current) : current);
  const patch = (from: State, key: number, fields: Partial<AttachmentChip>) => update(from, (current) =>
    ({ ...current, chips: current.chips.map((chip) => chip.key === key ? { ...chip, ...fields } : chip) }));

  async function attach(source: AttachSource) {
    const from = latest.current;
    if (picking || from.unsupported) return;
    const t = composerCopy();
    update(from, (current) => ({ ...current, notice: undefined }));
    setPicking(true);
    let picked;
    try {
      picked = await pickFiles(source);
    } catch {
      picked = undefined;
    } finally {
      setPicking(false);
    }
    // The agent or connection changed while picking: those uploads would go to the wrong place.
    if (latest.current.agentId !== from.agentId || latest.current.generation !== from.generation) return;
    if (!picked || picked === 'denied') {
      update(from, (current) => ({ ...current, notice: picked ? t.cameraDenied : t.pickFailed }));
      return;
    }
    let pending = latest.current.chips.length;
    const notices: string[] = [];
    for (const { uri, name, mimeType } of picked) {
      if (pending >= MAX_PENDING_UPLOADS) {
        notices.push(t.tooMany(MAX_PENDING_UPLOADS));
        break;
      }
      let file;
      try {
        file = openFile(uri);
      } catch {
        notices.push(t.readFailed(name));
        continue;
      }
      if (file.size > MAX_UPLOAD_BYTES) {
        file.close();
        notices.push(t.tooLarge(name));
        continue;
      }
      pending += 1;
      const key = nextKey.current++;
      const control: UploadControl = { cancelled: false };
      controls.current.set(key, control);
      update(from, (current) => ({ ...current,
        chips: [...current.chips, { key, name, uri, mimeType, size: file.size, received: 0, status: 'uploading' }] }));
      void upload(from, key, control, { name, ...file });
    }
    if (notices.length) update(from, (current) => ({ ...current, notice: notices.join(' ') }));
  }

  async function upload(from: State, key: number, control: UploadControl, file: ReturnType<typeof openFile> & { name: string }) {
    try {
      const result = await uploadFile({ connection, generation, agentId, file, control,
        onProgress: (received) => patch(from, key, { received }) });
      if (result && !control.cancelled) {
        patch(from, key, { status: 'done', received: file.size, kind: result.kind, name: result.name, uploadId: result.uploadId });
      }
    } catch (error) {
      if (control.cancelled) return;
      if (error instanceof RemoteError && error.code === 'unknown_method') {
        // A desktop without uploads: say so and keep no chips.
        controls.current.delete(key);
        update(from, (current) => ({ ...current, unsupported: true, notice: composerCopy().attachUnavailable,
          chips: current.chips.filter((chip) => chip.key !== key) }));
        return;
      }
      patch(from, key, { status: 'failed', error: failure(error) });
    } finally {
      file.close();
    }
  }

  function remove(key: number) {
    const control = controls.current.get(key);
    controls.current.delete(key);
    if (control) {
      control.cancelled = true;
      if (control.uploadId) {
        void connection.request('upload_cancel', { uploadId: control.uploadId }, { generation }).catch(() => {});
      }
    }
    update(state, (current) => ({ ...current, chips: current.chips.filter((chip) => chip.key !== key) }));
  }

  /** A prompt carried these uploads: they left the connection. */
  function sent(uploadIds: readonly string[]) {
    const carried = state.chips.filter(({ uploadId }) => uploadId && uploadIds.includes(uploadId));
    for (const { key } of carried) controls.current.delete(key);
    update(state, (current) => ({ ...current, notice: undefined,
      chips: current.chips.filter(({ key }) => !carried.some((chip) => chip.key === key)) }));
  }

  /** The prompt with these uploads failed: they stay, with the desktop's message. */
  function failed(error: unknown) {
    update(state, (current) => ({ ...current, notice: failure(error) }));
  }

  return {
    chips: state.chips,
    notice: state.notice,
    unsupported: state.unsupported,
    picking,
    uploading: state.chips.some(({ status }) => status === 'uploading'),
    /** Finished uploads, in the order they were picked. */
    uploadIds: state.chips.flatMap(({ status, uploadId }) => status === 'done' && uploadId ? [uploadId] : []),
    attach, remove, sent, failed,
  };
}
