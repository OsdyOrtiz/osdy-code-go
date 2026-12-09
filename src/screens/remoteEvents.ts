import type { Connection } from '../connection';
import type { DialogEvent } from '../dialogs';
import { MAX_FRAME_BYTES, MAX_REQUEST_ID_BYTES, type Dialog, type Request, type Results } from '../protocol';
import { strings } from '../strings';
import type { TranscriptEvent } from '../transcript';

export type RemoteFrame = { event: string; data: unknown };
export type Listen = (connection: Connection, listener: (frame: RemoteFrame) => void) => () => void;

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function hasKey(values: object, key: unknown): boolean {
  return typeof key === 'string' && Object.prototype.hasOwnProperty.call(values, key);
}

export function isInventory(value: unknown): value is Results['list_agents'] {
  return isRecord(value) && Array.isArray(value.workspaces) && value.workspaces.every((workspace: unknown) =>
    isRecord(workspace) && typeof workspace.id === 'string' && typeof workspace.name === 'string' &&
    typeof workspace.root === 'string' && Array.isArray(workspace.tabs) && workspace.tabs.every((tab: unknown) =>
      isRecord(tab) && typeof tab.id === 'string' && typeof tab.title === 'string' &&
      typeof tab.started === 'boolean' && Array.isArray(tab.agents) && tab.agents.every((agent: unknown) =>
        isRecord(agent) && typeof agent.id === 'string' && typeof agent.title === 'string' &&
        typeof agent.cwd === 'string' && typeof agent.state === 'string' &&
        ['starting', 'ready', 'failed'].includes(agent.state) &&
        hasKey(strings.light, agent.light) && typeof agent.running === 'boolean' &&
        (agent.mode === null || hasKey(strings.mode, agent.mode)) && Array.isArray(agent.dialogs))));
}

function isDialog(value: unknown): value is Dialog {
  if (!isRecord(value) || typeof value.id !== 'string' || typeof value.title !== 'string' ||
    (value.truncated !== undefined && value.truncated !== true) ||
    (value.timeoutMs !== undefined && !isIndex(value.timeoutMs))) return false;
  switch (value.kind) {
    case 'confirm': return typeof value.message === 'string';
    case 'select': return Array.isArray(value.options) && value.options.every((option) => typeof option === 'string');
    case 'input': return value.placeholder === undefined || typeof value.placeholder === 'string';
    case 'editor': return value.prefill === undefined || typeof value.prefill === 'string';
    default: return false;
  }
}

export function isDialogEvent(frame: RemoteFrame): frame is DialogEvent {
  const { event, data } = frame;
  return (event === 'dialog_opened' || event === 'dialog_closed') && isRecord(data) &&
    typeof data.agentId === 'string' && (event === 'dialog_opened'
      ? isDialog(data.dialog) : typeof data.requestId === 'string');
}

// TextEncoder is not required by the native runtime. Count UTF-8 without allocating a byte buffer.
export function fitsUtf8(text: string, limit: number): boolean {
  let bytes = 0;
  for (const character of text) {
    const code = character.codePointAt(0)!;
    bytes += code < 0x80 ? 1 : code < 0x800 ? 2 : code < 0x10000 ? 3 : 4;
    if (bytes > limit) return false;
  }
  return true;
}

export function fitsRequest(request: Omit<Extract<Request, { method: 'prompt' }>, 'id'> |
  Omit<Extract<Request, { method: 'answer' }>, 'id'>): boolean {
  // Reserve room for the request ID; JSON escaping can grow even strings below the text limit.
  return fitsUtf8(JSON.stringify({ id: '0'.repeat(MAX_REQUEST_ID_BYTES), ...request }), MAX_FRAME_BYTES);
}

function isRenderableItem(value: unknown): boolean {
  if (!isRecord(value) || typeof value.kind !== 'string') return false;
  switch (value.kind) {
    case 'user':
    case 'message':
      return typeof value.text === 'string';
    case 'assistant':
      return typeof value.streaming === 'boolean' && (value.error === undefined || typeof value.error === 'string') &&
        Array.isArray(value.blocks) && value.blocks.every((block: unknown) =>
          isRecord(block) && (block.type === 'text' || block.type === 'thinking') && typeof block.text === 'string');
    case 'tool':
      return typeof value.name === 'string' && typeof value.args === 'string' &&
        typeof value.output === 'string' && hasKey(strings.itemStatus, value.status);
    case 'shell':
      return typeof value.command === 'string' && typeof value.output === 'string' &&
        hasKey(strings.itemStatus, value.status);
    case 'notice':
      return typeof value.text === 'string' && hasKey(strings.severity, value.severity);
    default:
      return true; // Keep its slot in the transcript and render the unknown kind as a placeholder.
  }
}

function isIndex(value: unknown): boolean {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}

export function isTranscriptEvent(frame: RemoteFrame): frame is TranscriptEvent {
  const { event, data } = frame;
  return (event === 'snapshot' || event === 'patch') && isRecord(data) && typeof data.agentId === 'string' &&
    isIndex(data.epoch) && Array.isArray(data.items) && data.items.every(isRenderableItem) &&
    (event === 'snapshot' ? isIndex(data.omitted) : isIndex(data.from) && typeof data.running === 'boolean');
}
