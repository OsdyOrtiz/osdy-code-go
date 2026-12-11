import { RemoteError, type Connection } from '../../connection';
import type { GenUiEventParams, Surface } from '../../protocol';
import { genuiCopy } from './copy';
import { readSurfaces } from './model';

/** The extension's answer to sent edits: the surface it took them into, or why not (in the app's words when the desktop's). */
export type EventOutcome = { ok: true; current: Surface } | { ok: false; error: string };

/**
 * Sends a surface's edits as the desktop's panels do (`genui_event` → `/gentle-ui:event`, never a prompt) and reads the
 * extension's outcome. A refusal carries the extension's reason; a desktop that couldn't deliver them says why.
 */
export async function sendEvent(connection: Connection, generation: number, params: GenUiEventParams): Promise<EventOutcome> {
  const t = genuiCopy();
  try {
    const result: unknown = await connection.request('genui_event', params, { generation });
    if (result !== null && typeof result === 'object') {
      const { ok, current, error } = result as { ok?: unknown; current?: unknown; error?: unknown };
      if (ok === true) {
        const surface = readSurfaces({ surfaces: [current] })?.[0];
        if (surface) return { ok: true, current: surface };
      } else if (ok === false) {
        return { ok: false, error: typeof error === 'string' && error ? error : t.sendFailed };
      }
    }
    return { ok: false, error: t.sendFailed };
  } catch (cause) {
    const code = cause instanceof RemoteError ? cause.code : '';
    switch (code) {
      case 'not_ready': return { ok: false, error: t.notReady };
      case 'unsupported': return { ok: false, error: t.unsupported };
      case 'unknown_method': return { ok: false, error: t.outdatedEdits };
      case 'disconnected': return { ok: false, error: t.disconnected };
      default: return { ok: false, error: cause instanceof RemoteError && cause.message !== cause.code ? cause.message : t.sendFailed };
    }
  }
}
