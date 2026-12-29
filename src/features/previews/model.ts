import { RemoteError } from '../../connection';
import type { Preview, Results } from '../../protocol';
import { previewsCopy } from './copy';

/** What a row shows: host:port and path, without the scheme, query, fragment or a lone root slash. */
export function previewLabel(url: string): string {
  const match = /^[a-z][a-z0-9+.-]*:\/\/([^/?#]+)([^?#]*)/i.exec(url);
  if (!match) return url;
  const [, host, path] = match;
  return path && path !== '/' ? host + path : host;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value);
const isFilled = (value: unknown): value is string => typeof value === 'string' && value.length > 0;

const isPreview = (value: unknown): value is Preview => isRecord(value) && isFilled(value.id) && isFilled(value.url);

export function isPreviews(value: unknown): value is Results['list_previews'] {
  return isRecord(value) && Array.isArray(value.previews) && value.previews.every(isPreview);
}

export function isOpened(value: unknown): value is Results['open_preview'] {
  return isRecord(value) && isFilled(value.url);
}

/** `outdated`: the desktop answered `unknown_method`. */
export type Problem = 'outdated' | { text: string };

/** A stopped dev server shows the desktop's own message; the other errors the protocol names, the phone's. */
export function previewProblem(cause: unknown, during: 'list' | 'open'): Problem {
  const t = previewsCopy();
  const code = cause instanceof RemoteError ? cause.code : undefined;
  if (code === 'unknown_method') return 'outdated';
  if (code === 'not_ready' && cause instanceof Error && cause.message && cause.message !== code) {
    return { text: cause.message };
  }
  if (code === 'not_found') return { text: during === 'list' ? t.agentMissing : t.previewMissing };
  // Only the internet relay's sessions get this answer.
  if (code === 'unsupported') return { text: t.relayUnsupported };
  return { text: during === 'list' ? t.loadFailed : t.openFailed };
}

/** `cancel_job`: an agent without Gentle Shell's cancel and an old desktop get the phone's lines, the rest the desktop's. */
export function jobProblem(cause: unknown): Problem {
  const t = previewsCopy();
  const code = cause instanceof RemoteError ? cause.code : undefined;
  if (code === 'unknown_method') return 'outdated';
  if (code === 'unsupported') return { text: t.stopUnsupported };
  if (cause instanceof Error && cause.message && cause.message !== code) return { text: cause.message };
  return { text: t.stopFailed };
}
