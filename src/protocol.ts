// Wire types for the Osdy Code Desktop remote protocol, v1.
// Source of truth: osdy-code-desktop/docs/remote-protocol.md.
// Within v1 the desktop may add methods, events, fields and item kinds:
// ignore unknown events and fields, and show an unknown item kind as a placeholder.

export const PROTOCOL_VERSION = 1;

/** Largest frame either side may send (1 MiB). */
export const MAX_FRAME_BYTES = 1024 * 1024;

/** Request ids are strings of at most 256 UTF-8 bytes. */
export const MAX_REQUEST_ID_BYTES = 256;

export type Platform = 'android' | 'ios';

export type PermissionMode = 'normal' | 'auto' | 'yolo' | 'super-yolo';

// ---------------------------------------------------------------- Requests

export type Request =
  | { id: string; method: 'pair'; params: { protocol: 1; code: string; device: { name: string; platform: Platform } } }
  | { id: string; method: 'hello'; params: { protocol: 1; token: string } }
  | { id: string; method: 'list_agents'; params?: Record<string, never> }
  | { id: string; method: 'start_tab'; params: { tabId: string } }
  | { id: string; method: 'subscribe'; params: { agentId: string } }
  | { id: string; method: 'unsubscribe'; params: { agentId: string } }
  | { id: string; method: 'get_job_output'; params: { agentId: string; jobId: string } }
  | { id: string; method: 'prompt'; params: { agentId: string; text: string } }
  | { id: string; method: 'stop'; params: { agentId: string } }
  | { id: string; method: 'answer'; params: AnswerParams }
  | { id: string; method: 'set_permission_mode'; params: { agentId: string; mode: PermissionMode } }
  | { id: string; method: 'list_sessions'; params: { workspaceId: string; cursor?: string } }
  | { id: string; method: 'resume_session'; params: { workspaceId: string; sessionId: string } }
  | { id: string; method: 'register_push'; params: { expoToken: string | null; language?: 'es' | 'en' } }
  | { id: string; method: 'list_dir'; params: { agentId: string; path: string } };

export type Method = Request['method'];

/** Exactly one of `value`, `confirmed` or `cancelled`. */
export type AnswerParams = { agentId: string; requestId: string } & (
  | { value: string }
  | { confirmed: boolean }
  | { cancelled: true }
);

// ---------------------------------------------------------------- Results

export type DesktopInfo = { name: string; version: string };

export type Results = {
  pair: { token: string; device: { id: string }; desktop: DesktopInfo };
  hello: { device: { id: string }; desktop: DesktopInfo };
  list_agents: { workspaces: Workspace[] };
  start_tab: { agentIds: string[] };
  subscribe: Record<string, never>;
  unsubscribe: Record<string, never>;
  /** Last 20 lines / 16 KiB; `truncated` is present only if the output was cut. */
  get_job_output: { output: string; truncated?: true };
  prompt: Record<string, never>;
  stop: Record<string, never>;
  answer: Record<string, never>;
  set_permission_mode: { mode: PermissionMode; persisted: boolean };
  list_sessions: { sessions: Session[]; nextCursor?: string };
  resume_session: { tabId: string; agentIds: string[] };
  register_push: Record<string, never>;
  /** One folder level, folders first; at most 500 entries, `truncated` when more were left out. */
  list_dir: { entries: Entry[]; truncated?: true };
};

export type ErrorCode =
  | 'bad_request'
  | 'unknown_method'
  | 'not_found'
  | 'not_ready'
  | 'stale_request'
  | 'unsupported'
  | 'unauthorized'
  | 'pairing_refused'
  | 'pairing_expired'
  | 'unsupported_protocol';

export type RpcError = {
  code: ErrorCode | (string & {});
  message: string;
  /** `unsupported_protocol` carries `{ supported: number[] }`. */
  data?: unknown;
};

/** `id` is null when the request had no usable id. Carries `result` or `error`, never both. */
export type Response =
  | { id: string | null; result: unknown; error?: never }
  | { id: string | null; error: RpcError; result?: never };

// ---------------------------------------------------------------- Events

export type Events = {
  agents_changed: { workspaces: Workspace[] };
  snapshot: { agentId: string; epoch: number; omitted: number; items: Item[]; activity?: Activity; git?: Git };
  patch: { agentId: string; epoch: number; from: number; items: Item[]; running: boolean; activity?: Activity; git?: Git };
  dialog_opened: { agentId: string; dialog: Dialog };
  dialog_closed: { agentId: string; requestId: string };
};

export type Event = { [K in keyof Events]: { event: K; data: Events[K] } }[keyof Events];

// ---------------------------------------------------------------- Close codes

export const CloseCode = {
  /** Binary frame sent by the phone. */
  UnsupportedData: 1003,
  /** Unknown or revoked token, or the device was revoked while connected. */
  Unauthorized: 4001,
  /** Pairing refused, or code expired or already used. */
  PairingFailed: 4002,
  /** Unsupported protocol version. */
  UnsupportedProtocol: 4003,
  /** No `pair` or `hello` within 10 seconds. */
  HelloTimeout: 4008,
} as const;

// ---------------------------------------------------------------- Types

// Phase 1 activity: osdy-code-desktop/docs/remote-protocol.md#types (Activity) and #events.
// A snapshot without activity is unsupported; a patch without it leaves all three lists unchanged.
export type Activity = { subagents: Subagent[]; jobs: Job[]; todos: Todo[]; truncated?: true };

export type Subagent = {
  id: string;
  name: string;
  status: string;
  model?: string;
  lastStep?: string;
  elapsedMs?: number;
};

export type Job = {
  id: string;
  label: string;
  status: 'running' | 'exited';
  /** Unix milliseconds, omitted when unreported. */
  startedAt?: number;
  endedAt?: number;
  /** null for a recorded exit without a code; omitted when unreported. */
  exitCode?: number | null;
};

export type Todo = {
  id: number;
  title: string;
  status: 'pending' | 'in_progress' | 'done' | 'blocked' | 'dropped';
  note?: string;
};

// Phase 2 git and folders: osdy-code-desktop/docs/remote-protocol.md#types (Git, Change, Entry),
// #events and #requests (list_dir). A snapshot without git is unsupported; a patch without it keeps the last one.
/** `branch` is null on a detached HEAD, outside a repository, or before the desktop's first read. */
export type Git = { branch: string | null; changes: GitChange[]; truncated?: true };

export type GitChange = {
  /** Relative to the repository's top level, `/`-separated. */
  path: string;
  status: 'modified' | 'added' | 'deleted' | 'renamed' | 'untracked';
  /** Line counts against HEAD; omitted for binary files and when unknown. */
  added?: number;
  removed?: number;
};

export type Entry = { name: string; kind: 'dir' | 'file' };

export type Workspace = { id: string; name: string; root: string; tabs: Tab[] };

/** A restored tab not opened yet has `started: false` and no agents. */
export type Tab = { id: string; title: string; started: boolean; agents: Agent[] };

export type AgentState = 'starting' | 'ready' | 'failed';

export type Light = 'needs_you' | 'working' | 'subagents' | 'jobs' | 'idle';

export type Agent = {
  id: string;
  title: string;
  cwd: string;
  state: AgentState;
  light: Light;
  running: boolean;
  /** null when that agent's Gentle Shell doesn't report it. */
  mode: PermissionMode | null;
  dialogs: Dialog[];
};

export type Session = {
  id: string;
  title: string;
  /** ISO 8601, UTC. */
  modified: string;
  messageCount?: number;
  /** Set when a desktop tab already holds this conversation. */
  tabId?: string;
};

type DialogBase = {
  id: string;
  title: string;
  timeoutMs?: number;
  /** Present (true) when any text field was cut. */
  truncated?: true;
};

export type Dialog =
  | (DialogBase & { kind: 'confirm'; message: string })
  | (DialogBase & { kind: 'select'; options: string[] })
  | (DialogBase & { kind: 'input'; placeholder?: string })
  | (DialogBase & { kind: 'editor'; prefill?: string });

export type ItemStatus = 'running' | 'done' | 'failed';

/** One conversation row. Any text over 16 KiB is cut and the item gets `truncated: true`. */
export type Item = (
  | { kind: 'user'; text: string }
  | {
      kind: 'assistant';
      blocks: { type: 'text' | 'thinking'; text: string }[];
      streaming: boolean;
      error?: string;
    }
  | {
      kind: 'tool';
      callId: string;
      name: string;
      /** Pretty JSON as text. */
      args: string;
      status: ItemStatus;
      output: string;
      durationMs?: number;
    }
  | { kind: 'shell'; command: string; output: string; status: ItemStatus }
  | { kind: 'notice'; severity: 'info' | 'warning' | 'error'; text: string }
  | { kind: 'message'; text: string }
) & { truncated?: true };
