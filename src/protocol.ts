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
  /** `subagentId`: an `Activity.subagents[].id`. One-shot; ask again when `activity` changes. */
  | { id: string; method: 'get_subagent_activity'; params: { agentId: string; subagentId: string } }
  // Stops one of the agent's background jobs; its end arrives in `activity.jobs`.
  | { id: string; method: 'cancel_job'; params: { agentId: string; jobId: string } }
  /** `attachments`: finished upload ids, distinct, at most 8; absent sends none. */
  | { id: string; method: 'prompt'; params: { agentId: string; text: string; attachments?: string[] } }
  | { id: string; method: 'stop'; params: { agentId: string } }
  | { id: string; method: 'answer'; params: AnswerParams }
  | { id: string; method: 'set_permission_mode'; params: { agentId: string; mode: PermissionMode } }
  | { id: string; method: 'list_sessions'; params: { workspaceId: string; cursor?: string } }
  | { id: string; method: 'resume_session'; params: { workspaceId: string; sessionId: string } }
  | { id: string; method: 'new_session'; params: { workspaceId: string } }
  /** A `Tab.id`; `not_ready` when the tab has unsaved desktop edits. */
  | { id: string; method: 'close_session'; params: { tabId: string } }
  | { id: string; method: 'create_workspace_group'; params: { workspaceId: string; name: string; badge?: BadgeInput } }
  | { id: string; method: 'update_workspace_group'; params: { groupId: string; name?: string; badge?: BadgeInput } }
  | { id: string; method: 'delete_workspace_group'; params: { groupId: string } }
  | { id: string; method: 'move_workspace_to_group'; params: { workspaceId: string; groupId: string | null } }
  | { id: string; method: 'register_push'; params: { expoToken: string | null; language?: 'es' | 'en' } }
  | { id: string; method: 'list_dir'; params: { agentId: string; path: string } }
  /** A file path relative to the agent's `cwd`, with the same visibility rules as `list_dir`. */
  | { id: string; method: 'read_file'; params: { agentId: string; path: string } }
  /** Git paths are literal and relative to the repository's top level, not necessarily the agent's `cwd`. */
  | { id: string; method: 'git_status'; params: { agentId: string } & GitPageParams }
  | { id: string; method: 'git_diff'; params: { agentId: string; path: string } & GitDiffSelector }
  | { id: string; method: 'git_log'; params: { agentId: string; mode?: 'full' | 'first_parent' } & GitLogScope & GitPageParams }
  | { id: string; method: 'git_commit'; params: { agentId: string; commit?: string } & GitPageParams }
  | { id: string; method: 'git_refs'; params: { agentId: string } & (
    { kind: Exclude<GitRefKind, 'worktree_prune'> } & GitPageParams | { kind: 'worktree_prune'; cursor?: never; limit?: never }
  ) }
  | { id: string; method: 'git_action'; params: { agentId: string } & GitAction }
  | { id: string; method: 'set_model'; params: { agentId: string; model: string; provider?: string } }
  | { id: string; method: 'set_thinking_level'; params: { agentId: string; level: string } }
  | { id: string; method: 'compact'; params: { agentId: string } }
  | { id: string; method: 'switch_account'; params: { agentId: string; name: string } }
  /** Without `name`, refreshes every account. */
  | { id: string; method: 'account_usage'; params: { agentId: string; name?: string } }
  /** `range` omitted: `"all"`. */
  | { id: string; method: 'usage_stats'; params?: { range?: StatsRange; refresh?: boolean } }
  | { id: string; method: 'get_profiles'; params: { agentId: string } }
  | { id: string; method: 'profile_action'; params: ProfileActionParams }
  /** `sprite`: a live or catalog preview sheet. `offset`: bytes already received, below the sheet's size. */
  | { id: string; method: 'pal_sprite'; params: { sprite: string; offset: number } }
  /** Omit `cursor` on the first page; pass `nextCursor` back unchanged. */
  | { id: string; method: 'list_pals'; params?: { cursor?: string } }
  | { id: string; method: 'select_pal'; params: { palId: string } }
  | { id: string; method: 'set_review_mode'; params: { agentId: string; enabled: boolean; scope: ReviewChangeScope } }
  | { id: string; method: 'confirm_review_mode'; params: { agentId: string; token: string } }
  | { id: string; method: 'upload_begin'; params: { agentId: string; name: string; size: number } }
  | { id: string; method: 'upload_chunk'; params: { uploadId: string; offset: number; data: string } }
  | { id: string; method: 'upload_end'; params: { uploadId: string } }
  | { id: string; method: 'upload_cancel'; params: { uploadId: string } }
  | { id: string; method: 'engram_memories'; params: EngramMemoriesParams }
  /** `id`: a positive integer, a `Memory.id`. */
  | { id: string; method: 'engram_memory'; params: { agentId: string; id: number } }
  | { id: string; method: 'engram_sync'; params: { agentId: string } }
  | { id: string; method: 'engram_unignore'; params: { agentId: string } }
  | { id: string; method: 'list_previews'; params: { agentId: string } }
  | { id: string; method: 'open_preview'; params: { agentId: string; previewId: string } }
  /** Exactly one of `image` (an `ImageRef.id`) and `src` (a Markdown image's source); `offset` below the image's size. */
  | { id: string; method: 'transcript_image'; params: { agentId: string; offset: number } & ({ image: string } | { src: string }) }
  /** With `id`, only that surface (`not_found` "No surface <id>" when the conversation doesn't have it). */
  | { id: string; method: 'genui_surfaces'; params: { agentId: string; id?: string } }
  /** A user edit, sent as the desktop's `/gentle-ui:event`; `version` is the one the user edited. */
  | { id: string; method: 'genui_event'; params: GenUiEventParams }
  | { id: string; method: 'term_open'; params: { workspaceId: string } & TerminalSize }
  | { id: string; method: 'term_attach'; params: { terminalId: string } & TerminalSize }
  | { id: string; method: 'term_input'; params: { terminalId: string; data: string } }
  | { id: string; method: 'term_resize'; params: { terminalId: string } & TerminalSize }
  | { id: string; method: 'term_detach'; params: { terminalId: string } }
  | { id: string; method: 'term_close'; params: { terminalId: string } };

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
  list_agents: Agents;
  start_tab: { agentIds: string[] };
  subscribe: Record<string, never>;
  unsubscribe: Record<string, never>;
  /** Last 20 lines / 16 KiB; `truncated` is present only if the output was cut. */
  get_job_output: { output: string; truncated?: true };
  /** At most the last 40 tool steps, oldest first; `truncated` when steps were left out. */
  get_subagent_activity: { subagentId: string; tools: SubagentTool[]; truncated?: true };
  cancel_job: Record<string, never>;
  prompt: Record<string, never>;
  stop: Record<string, never>;
  answer: Record<string, never>;
  set_permission_mode: { mode: PermissionMode; persisted: boolean };
  list_sessions: { sessions: Session[]; nextCursor?: string };
  resume_session: { tabId: string; agentIds: string[] };
  /** A new agent tab in the workspace's folder, as the desktop's New Tab. */
  new_session: { tabId: string; agentIds: string[] };
  /** Once the desktop closed the tab; it leaves the inventory in the next `agents_changed`. */
  close_session: Record<string, never>;
  create_workspace_group: { groupId: string };
  update_workspace_group: Record<string, never>;
  delete_workspace_group: Record<string, never>;
  move_workspace_to_group: Record<string, never>;
  /** What the desktop's Usage & stats screen shows, from the same sources. */
  usage_stats: { subscription: Subscription; stats: Stats };
  register_push: Record<string, never>;
  /** One folder level, folders first; at most 500 entries, `truncated` when more were left out. */
  list_dir: { entries: Entry[]; truncated?: true };
  read_file: FilePreview;
  git_status: GitStatus;
  git_diff: GitDiff;
  git_log: GitLog;
  git_commit: GitCommitDetail;
  git_refs: GitRefs;
  git_action: GitActionResult;
  /** Once the agent switched; new thinking levels arrive in the next patch. */
  set_model: { model: Model };
  /** Once the agent accepted the level; `not_ready` when it refused (the desktop undoes its change). */
  set_thinking_level: { level: string };
  /** Once the compaction was requested; its progress arrives as `Composer.compacting`. */
  compact: Record<string, never>;
  /** Once the extension ran `/osdy-profile`; its confirmation is a `dialog_opened`, the new active a `patch`. */
  switch_account: Record<string, never>;
  /** Once the extension ran `/osdy-usage`; the usage text arrives in a later `patch`. */
  account_usage: Record<string, never>;
  /** The desktop's Profiles screen (`/gentle:profiles`) for the agent's tab. */
  get_profiles: Profiles;
  profile_action: ProfileActionResult;
  /** Up to 524288 bytes of a live or catalog Pal's sheet from `offset`, base64 in `data`; `total` is its size. */
  pal_sprite: { data: string; offset: number; total: number; mime: string };
  /** Up to 50 rows. `selectedId` is the resolved selection, even if the live Pal is off. */
  list_pals: { pals: PalChoice[]; selectedId: string | null; nextCursor?: string; truncated?: true };
  /** Once applied to the desktop's settings; the live Pal still comes from the `pal` event. */
  select_pal: { selectedId: string };
  /** `confirm`: nothing changed yet, show `text` and send `token` back only if approved; `state`: applied. */
  set_review_mode: { confirm: { text: string; token: string } } | { state: ReviewState };
  /** A stale or unknown token is `bad_request`: ask again with `set_review_mode`. */
  confirm_review_mode: { state: ReviewState };
  /** `chunkSize`: most decoded bytes per `upload_chunk` (524288). */
  upload_begin: { uploadId: string; chunkSize: number };
  /** Bytes received so far: the next chunk's `offset`. */
  upload_chunk: { received: number };
  /** How the desktop will send it, and the name it stored (may differ from the phone's). */
  upload_end: { kind: 'image' | 'file'; name: string; size: number };
  upload_cancel: Record<string, never>;
  /** `project`: the agent's Engram project, null when Engram doesn't know its folder. */
  engram_memories: { project: string | null; items: Memory[]; more?: true };
  /** With `content`. */
  engram_memory: Memory;
  engram_sync: SyncDone;
  engram_unignore: SyncDone;
  /** Newest first, at most 16; `[]` when the agent printed no dev-server URL. */
  list_previews: { previews: Preview[] };
  /** A one-time login URL to the desktop's proxy (2 minutes): open it at once, never keep or reuse it. */
  open_preview: { url: string };
  /** Up to 524288 bytes of the image from `offset`, base64 in `data`; `total` is its size. Start over if `total` changes. */
  transcript_image: { data: string; offset: number; total: number; mime: string };
  /** Every surface of the agent's conversation, as the desktop holds it now. */
  genui_surfaces: { surfaces: Surface[] };
  /**
   * The extension's outcome within 15 s (else `not_ready`): `current` is the surface at its new version; a stale
   * version, a surface no longer open or an invalid spec is `ok: false` with the reason (English). A Gentle Shell
   * without the gentle-ui extension answers `unsupported`.
   */
  genui_event: { ok: true; current: Surface } | { ok: false; error: string };
  term_open: { terminal: Terminal };
  /** ANSI snapshot at the requested size and the byte offset where live output starts. */
  term_attach: { offset: number; snapshot: string };
  term_input: Record<string, never>;
  term_resize: Record<string, never>;
  term_detach: Record<string, never>;
  term_close: Record<string, never>;
};

// Phase 3b uploads: osdy-code-desktop/docs/remote-protocol.md#uploads and #requests (upload_begin,
// upload_chunk, upload_end, upload_cancel, prompt attachments). Uploads belong to the connection:
// after a reconnect their ids mean nothing.
/** Uploads waiting for a prompt on one connection. */
export const MAX_PENDING_UPLOADS = 8;
/** Largest `upload_begin` size (100 MiB). */
export const MAX_UPLOAD_BYTES = 104_857_600;

export type ErrorCode =
  | 'bad_request'
  | 'unknown_method'
  | 'not_found'
  | 'not_ready'
  | 'stale_request'
  | 'unsupported'
  | 'git_failed'
  | 'git_conflict'
  | 'unauthorized'
  | 'pairing_refused'
  | 'pairing_expired'
  | 'unsupported_protocol';

export type RpcError = {
  code: ErrorCode | (string & {});
  message: string;
  /** `unsupported_protocol` carries `{ supported: number[] }`; see `GitErrorData` for Git action errors. */
  data?: unknown;
};

/** `id` is null when the request had no usable id. Carries `result` or `error`, never both. */
export type Response =
  | { id: string | null; result: unknown; error?: never }
  | { id: string | null; error: RpcError; result?: never };

// ---------------------------------------------------------------- Events

export type Events = {
  agents_changed: Agents;
  snapshot: {
    agentId: string; epoch: number; omitted: number; items: Item[]; activity?: Activity; git?: Git; composer?: Composer;
    accounts?: Accounts; review?: Review;
  };
  patch: {
    agentId: string; epoch: number; from: number; items: Item[]; running: boolean;
    activity?: Activity; git?: Git; composer?: Composer;
    /** Absent: unchanged; null: no longer available. */
    accounts?: Accounts | null; review?: Review | null;
  };
  dialog_opened: { agentId: string; dialog: Dialog };
  dialog_closed: { agentId: string; requestId: string };
  /** Connection-wide: after hello or pair, then whenever the desktop's Pal or its pose changes. */
  pal: { pal: Pal | null };
  /** Base64-encoded raw PTY bytes beginning at a byte offset. */
  term_output: { terminalId: string; offset: number; data: string };
  term_size: { terminalId: string } & TerminalSize;
  term_resync: { terminalId: string };
  term_exit: { terminalId: string; code: number | null };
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
  /** The helper's role. */
  name: string;
  /** Short title of what the helper is doing; may be absent or blank on older desktops. */
  label?: string;
  status: string;
  model?: string;
  lastStep?: string;
  elapsedMs?: number;
};

// Subagent activity: osdy-code-desktop/docs/remote-protocol.md#types (SubagentTool). Only a category and a state:
// no tool name, arguments, output or text. Show an unknown `kind` as `other`. A desktop without
// get_subagent_activity answers `unknown_method`.
export type SubagentToolKind = 'read' | 'search' | 'edit' | 'command' | 'delegate' | 'web' | 'other';

export type SubagentTool = { kind: SubagentToolKind; state: 'running' | 'done' | 'error' };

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

/** Read-only file preview: `size` in bytes, with at most 128 KiB of UTF-8 text or no content for binary. */
export type FilePreview = { kind: 'text'; text: string; size: number; truncated?: true } | { kind: 'binary'; size: number };

// Git details and actions: osdy-code-desktop/docs/remote-protocol.md#git and #types. The compact event is unchanged.
export type GitOperation = 'merge' | 'rebase' | 'cherry_pick' | 'revert';
export type GitHead = { branch: string | null; oid: string | null; upstream: string | null; ahead: number; behind: number; dirty: boolean };
export type GitCounts = { added: number; removed: number };
export type GitPath = {
  path: string;
  oldPath?: string;
  kind: 'tracked' | 'untracked' | 'conflict';
  /** Porcelain v2 X/Y codes (`.` for unchanged, `?` for untracked). */
  index: string;
  worktree: string;
  staged?: GitCounts;
  unstaged?: GitCounts;
};
export type GitCommit = {
  hash: string;
  parents: string[];
  subject: string;
  author: string;
  time: number;
  head: boolean;
  refs: { kind: 'branch' | 'remote' | 'tag'; name: string }[];
  coauthors: string[];
  stat?: { files: number; insertions: number; deletions: number };
};
export type GitCommitFile = { path: string; oldPath?: string; status: 'A' | 'M' | 'D' | 'R' | 'C' | 'T'; added?: number; removed?: number };
export type GitNamedRef = {
  name: string; sha: string; subject: string; current: boolean; upstream: string | null; ahead: number; behind: number; gone: boolean;
};
export type GitStash = { name: string; hash: string; branch: string | null; message: string };
export type GitWorktree = {
  path: string; head: string | null; branch: string | null;
  main: boolean; current: boolean; detached: boolean; bare: boolean; locked: boolean; prunable: boolean;
  status?: { changed: number; upstream?: { ahead: number; behind: number } };
};
export type GitRefRows = {
  branches: GitNamedRef; remote_branches: GitNamedRef; tags: GitNamedRef; remotes: { name: string };
  stashes: GitStash; worktrees: GitWorktree; submodules: { path: string; sha: string; state: string; describe?: string };
  worktree_prune: string;
};
export type GitRefKind = keyof GitRefRows;
/** Use an opaque cursor with the same agent and selectors. `truncated` means content was cut, not more pages. */
export type GitPageParams = { cursor?: string; limit?: number };
export type GitPage = { nextCursor?: string; truncated?: true };
export type GitStatus = GitPage & { head: GitHead; entries: GitPath[]; inProgress: GitOperation | null; lfs: boolean };
export type GitDiffSelector = { mode: 'head' | 'staged' | 'unstaged'; commit?: never } | { mode: 'commit'; commit: string };
export type GitDiff = { kind: 'text'; patch: string; truncated?: true } | { kind: 'binary' };
export type GitLogScope = { scope?: 'head' | 'all'; branch?: never } | { scope: 'branch'; branch: string };
export type GitLog = GitPage & { scope: 'head' | 'branch' | 'all'; branch?: string; total: number; commits: GitCommit[] };
export type GitCommitDetail = GitPage & { hash: string; message: string; files: GitCommitFile[] };
export type GitRefs = { [K in GitRefKind]: { kind: K; entries: GitRefRows[K][] } & GitPage }[GitRefKind];

/** Only fixed operations; commit selectors are full object ids, never revision expressions. */
export type GitAction =
  | { op: 'stage' | 'unstage'; paths: string[] }
  | { op: 'stage_tracked' | 'unstage_all' | 'generate_commit_message' | 'fetch' | 'push' }
  | { op: 'discard'; path: string; side: 'staged' | 'unstaged' }
  | { op: 'commit' | 'commit_push'; summary: string; description?: string; amend?: boolean }
  | { op: 'stash_push'; message?: string }
  | { op: 'stash_apply' | 'stash_pop' | 'stash_drop'; name: string; hash: string }
  | { op: 'pull'; mode?: 'merge' | 'ff_only' | 'rebase' }
  | { op: 'create_branch'; name: string; at: string; checkout?: boolean }
  | { op: 'switch_branch' | 'checkout_remote' | 'delete_branch'; branch: string }
  | { op: 'checkout_detached' | 'cherry_pick' | 'revert'; commit: string }
  | { op: 'create_tag'; name: string; at: string; message?: string }
  | { op: 'push_tag' | 'delete_tag'; tag: string }
  | { op: 'reset'; commit: string; mode: 'keep_changes' | 'discard_changes' }
  | { op: 'reword'; subject: string }
  | { op: 'add_remote'; name: string; url: string }
  | { op: 'lfs'; action: 'checkout' | 'pull' | 'push' | 'prune' }
  | { op: 'continue' | 'abort'; operation: GitOperation }
  | { op: 'add_worktree'; branch: string } & ({ new: true; at?: string } | { new: false; at?: never })
  | { op: 'remove_worktree'; path: string; deleteBranch?: string }
  | { op: 'prune_worktrees'; entries: string[] };
export type GitGeneratedMessage = { summary: string; description: string; truncated?: true };
export type GitActionResult = Record<string, never> | GitGeneratedMessage | { path: string } | { warning: string; truncated?: true };
/** A failed push can follow a completed commit. Conflicts do not always leave an operation to continue. */
export type GitErrorData = { completed: 'commit' } | { inProgress: GitOperation | null; hasConflicts: boolean };

// Phase 3 composer: osdy-code-desktop/docs/remote-protocol.md#types (Composer, Model, Context, Plan, PlanWindow),
// #events and #requests (set_model, set_thinking_level, compact). A snapshot without composer is unsupported;
// a patch carries it whole only when it changed, and its absence keeps the last one.
export type Composer = {
  /** The desktop picker's models in its order, at most 200. */
  models: Model[];
  /** null when the agent hasn't reported it. */
  model: Model | null;
  /** Only when the selected model thinks: its levels, lowest to highest (at most 16), and the selected one. */
  thinkingLevels?: string[];
  thinkingLevel?: string;
  /** Only while the desktop shows the context ring. */
  context?: ComposerContext;
  compacting: boolean;
  /** Only when the model's provider reports subscription windows. */
  plan?: Plan;
  truncated?: true;
};

/** Send `id` and `provider` back in `set_model`; `provider` is omitted when the agent reports none. */
export type Model = { id: string; name: string; provider?: string };

/** The doc's `Context`. Unknown numbers are omitted; `estimated` numbers get a `~` prefix. */
export type ComposerContext = { tokens?: number; window?: number; percent?: number; estimated?: true };

/** Windows shortest first, at most 16. */
export type Plan = { name?: string; windows: PlanWindow[] };

/** `label` in the desktop's language; `percent` 0–100 used; `resetsAt` Unix milliseconds. */
export type PlanWindow = { label: string; percent: number; resetsAt?: number };

// Phase 4 accounts and review: osdy-code-desktop/docs/remote-protocol.md#types (Accounts, Account, Review),
// #events and #requests (switch_account, account_usage, set_review_mode, confirm_review_mode). Each is sent only
// while the desktop has it: a snapshot without it hides the feature; on a patch, absence keeps it and null removes it.
/**
 * The osdy-gentle extension's accounts feed: at most 50 rows between both lists. `accounts` are the Codex rows and
 * `active` (null when none is) names the active one; `claudeAccounts`, omitted while there are none and by older
 * desktops, are the Claude rows, each with its own `active` and never a `usage`.
 */
export type Accounts = { active: string | null; accounts: Account[]; claudeAccounts?: Account[]; truncated?: true };

/** No ids, emails, plans or percentages: `usage` is the extension's own display text. Send `name` back. */
export type Account = { name: string; active: boolean; binding?: string; usage?: string };

export type ReviewState = 'enabled' | 'disabled' | 'unknown';

/** `scope`: what decided the state, omitted when unknown; `changing` while a change is on its way. */
export type Review = { state: ReviewState; scope?: 'default' | 'global' | 'repository'; changing?: true };

export type ReviewChangeScope = 'repository' | 'global';

// Usage: osdy-code-desktop/docs/remote-protocol.md#usage and #types (Subscription, Stats). A desktop without
// usage_stats, new_session or close_session answers them with `unknown_method`.
/** `loading` and `error` come only with an empty `providers`; `others` have no usage endpoint. */
export type Subscription = {
  providers: UsageProvider[]; others?: string[]; loading?: true; error?: string; truncated?: true;
};

export type UsageStatus = 'ok' | 'loading' | 'pending' | 'stale' | 'signed_out' | 'failed' | 'unavailable';

export type UsageProvider = {
  id: string;
  title: string;
  status: UsageStatus;
  plan?: string;
  /** The card's note, sign-in hint or error, in the desktop's language. */
  message?: string;
  /** Unix milliseconds; only for `ok`. */
  fetchedAt?: number;
  refresh?: 'unsupported' | 'out_of_scope';
  limits: UsageLimit[];
};

export type UsageLimit = { name: string; limitReached?: true; windows: UsageWindow[] };

/** `percent`: integer percent used, can exceed 100; `resetsAt` Unix milliseconds. */
export type UsageWindow = { label: string; percent: number; resetsAt?: number; used?: number; budget?: number };

export type StatsRange = 'all' | '30d' | '7d';

/** `providers` only when Gentle Shell's aggregation reports it. */
export type Stats = {
  range: StatsRange;
  totals: StatsTotals;
  daily: StatsDay[];
  models: StatsModel[];
  providers?: StatsProvider[];
  projects: StatsProject[];
  notes?: string[];
  truncated?: true;
};

/** `cost` in US dollars; the rest are counts. */
export type StatsTotals = {
  tokens: number; cost: number; sessions: number; messages: number; activeDays: number;
  input: number; output: number; cacheRead: number; cacheWrite: number;
};

/** `date` is a local `YYYY-MM-DD` on the desktop, oldest first. */
export type StatsDay = { date: string; tokens: number; cost?: number };

/** `share`: 0–1 of the range's tokens. */
export type StatsModel = { name: string; provider?: string; messages: number; tokens: number; cost: number; share: number };

export type StatsProvider = { name: string; messages: number; tokens: number; cost: number; share: number };

export type StatsProject = { name: string; sessions: number; messages: number; tokens: number; cost: number };

// Model profiles: osdy-code-desktop/docs/remote-protocol.md#model-profiles and #types (Profiles, Profile, RouteRow,
// Route, ProfileModel, Pin). A desktop without get_profiles or profile_action answers them with `unknown_method`.
export type Profiles = {
  profiles: Profile[];
  /** The table's agent rows in its order; the orchestrator is not one. */
  agents: string[];
  models: ProfileModel[];
  thinkingLevels: string[];
  /** The global default. */
  default: string | null;
  /** The profile the agent's session is bound to. */
  session: string | null;
  /** null outside a Git worktree: nothing can be pinned. */
  pin: Pin | null;
  /** The profile the screen opens on. */
  shown: string | null;
  piDefault?: Route;
  notices: string[];
};

export type ProfileMode = 'organic' | 'full-delegation';

export type Profile = {
  name: string;
  roles: number;
  default: boolean;
  session: boolean;
  pinned: boolean;
  declared: boolean;
  mode: ProfileMode;
  controlledEngineering: boolean;
  /** The orchestrator first when routed, then agents; a row without one inherits. */
  routes: RouteRow[];
  notes: string[];
};

export type ServiceTier = 'fast' | 'standard';

/** Each field omitted when it inherits. */
export type Route = { model?: string; thinking?: string; tier?: ServiceTier };

export type RouteRow = Route & { row: string };

/** `reasoning: false` offers only the `off` effort; `fast` offers the Fast tier. */
export type ProfileModel = { id: string; name: string; reasoning: boolean; fast: boolean };

export type Pin = { local: string | null; declaration: string | null; winner: string | null };

/** `orchestrator`, one of `Profiles.agents`, or `all` (every agent row). */
export type ProfileRow = string;

export type ProfileEdit =
  | { kind: 'model'; row: ProfileRow; model: string | null }
  | { kind: 'thinking'; row: ProfileRow; level: string | null }
  /** Not for the `all` row. */
  | { kind: 'tier'; row: ProfileRow; tier: ServiceTier }
  | { kind: 'allFast' }
  | { kind: 'mode'; mode: ProfileMode }
  | { kind: 'controlledEngineering'; enabled: boolean };

/** Every op except create, import, unlink and confirm names a saved `profile`. */
export type ProfileActionParams = { agentId: string } & (
  | { op: 'create'; name: string }
  | { op: 'duplicate'; profile: string; name?: string }
  | { op: 'rename'; profile: string; name: string }
  | { op: 'delete' | 'use_in_session' | 'make_default' | 'use_in_repository' | 'publish' | 'export'; profile: string }
  /** At most 512 edits, applied in order. */
  | { op: 'save'; profile: string; edits: ProfileEdit[] }
  | { op: 'unlink' }
  | { op: 'import'; text: string }
  | { op: 'confirm'; token: string }
);

/** `confirm`: nothing done yet; send its `token` with op `confirm` only if the user approves. */
export type ProfileActionResult = {
  state: Profiles;
  message?: string;
  confirm?: { text: string; token: string };
  export?: { fileName: string; text: string };
};

// Engram: osdy-code-desktop/docs/remote-protocol.md#engram and #types (Memory, SyncDone): the desktop's Memory screen
// for an agent's folder. A desktop without them answers `unknown_method`; `not_ready` carries the screen's message.
export type EngramScope = 'project' | 'all';

/**
 * `query`: at most 512 UTF-8 bytes, trimmed; empty or absent browses the newest `limit` (1–1000, default 60) and sets
 * `more` when Engram holds more. A query searches: at most 40 matches, never `more`.
 */
export type EngramMemoriesParams = { agentId: string; scope: EngramScope; query?: string; limit?: number };

/** A list row; `engram_memory` adds `content` (16 KiB at most, `truncated` when cut). */
export type Memory = {
  id: number;
  type: string;
  title: string;
  project?: string;
  scope?: string;
  topicKey?: string;
  revisionCount: number;
  createdAt: string;
  updatedAt: string;
  content?: string;
  truncated?: true;
};

/**
 * The Memory screen's strip. After `engram_sync`, `ignored` is the warning that git ignores `.engram/` (shown with
 * Stop ignoring); after `engram_unignore`, the rule that still ignores it.
 */
export type SyncDone = { ok: boolean; message: string; ignored?: string };

// Previews: osdy-code-desktop/docs/remote-protocol.md#previews. A desktop without them answers `unknown_method`;
// `not_found` for an unknown agent or preview, `not_ready` ("The dev server is not running") when it doesn't answer.
/** A loopback `http` URL the agent's tool output printed; `id` is opaque and stable per origin. */
export type Preview = { id: string; url: string };

// Pal: osdy-code-desktop/docs/remote-protocol.md#pal and #types (Pal, PalChoice). A desktop without the live Pal
// never sends `pal` and answers `pal_sprite` with `unknown_method`; the catalog methods are additive.
export type PalPose = 'idle' | 'running' | 'waiting' | 'review' | 'jumping' | 'failed';

/**
 * `sprite`: SHA-256 of the sheet (lowercase hex). The sheet is 8 columns of 192×208 cells, 9 rows in version 1 and
 * 11 in version 2. `row` is the pose's atlas row; `frames` how long each column shows, in milliseconds, from column 0.
 */
export type Pal = {
  id: string; name: string; version: 1 | 2; sprite: string; pose: PalPose | (string & {}); row: number; frames: number[];
};

/** A library row; `preview` may name a sheet even when the Pal isn't selected or on screen. */
export type PalChoice = { id: string; name: string; preview: { sprite: string; version: 1 | 2 } | null };

// Generative UI: osdy-code-desktop/docs/remote-protocol.md#generative-ui. A desktop without it answers
// `genui_surfaces` and `genui_event` with `unknown_method` and sends no `ui` on items.
export type SurfaceKind =
  | 'diagram' | 'table' | 'form' | 'checklist' | 'kanban' | 'chart' | 'sequence' | 'erd' | 'state' | 'timeline' | 'html'
  | 'review';

/**
 * A surface at its latest version. `spec` is the kind's normalized spec, null when `closed` or `truncated` (dropped to
 * fit the frame: ask for it alone with `id`; still truncated alone, it is unavailable). `export` holds the desktop's
 * drawings when the spec parses (SVG, in light colors: diagram, chart; Mermaid: diagram, sequence, erd, state,
 * timeline); every export is dropped first when the list doesn't fit a frame.
 */
export type Surface = {
  id: string;
  version: number;
  kind: SurfaceKind | (string & {});
  title?: string;
  spec: unknown;
  closed?: boolean;
  truncated?: boolean;
  export?: { svg?: string; mermaid?: string };
};

/**
 * Which surface a `gentle_ui` tool item belongs to, what the call did to it and the version its result holds. A running
 * `show` has none yet (its id is known once its result arrives); a failed `update` or `close` keeps it without `version`.
 */
export type SurfaceAction = { id: string; action: 'show' | 'update' | 'close'; version?: number };

/** `inserted`: a template the user inserted, a new surface that lives at that message. */
export type SurfaceEventRef = { id: string; version: number; inserted?: true };

/**
 * `id` matches `^[a-z0-9][a-z0-9_-]{0,63}$`; `changes`: the kind's change records; `summary`: the lines the agent reads
 * (a single string is one line), at most 16 KiB; `spec`: the whole edited spec; `note` at most 16 KiB.
 */
export type GenUiEventParams = {
  agentId: string; id: string; version: number; changes: unknown[]; summary: string[] | string; spec: Record<string, unknown>;
  note?: string;
};

/** `groups` is absent on older desktops, and present even when there are no groups on supporting ones. */
export type Agents = { workspaces: Workspace[]; groups?: WorkspaceGroup[] };
export type Badge = { color?: string; icon?: string };
export type BadgeColor = 'accent' | 'info' | 'teal' | 'success' | 'champagne' | 'warning' | 'danger' | 'purple';
/** Badge writes use color keys, not the rendered hex colors in inventory. Null clears; omission leaves unchanged. */
export type BadgeInput = { icon?: string | null; color?: BadgeColor | null };

export type WorkspaceGroup = { id: string; name: string; badge?: Badge; collapsed: boolean };
export type Workspace = { id: string; name: string; root: string; tabs: Tab[]; badge?: Badge; group?: string };

/** A restored tab not opened yet has `started: false` and no agents. */
export type Tab = { id: string; title: string; started: boolean; agents: Agent[]; terminals?: Terminal[] };

export type TerminalSize = { cols: number; rows: number };
export type Terminal = { id: string; title: string; cwd: string } & TerminalSize;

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

/** An image of a `user` or `tool` item: `id` is the SHA-256 of its bytes (lowercase hex), `size` its byte count. */
export type ImageRef = { id: string; mime: string; size: number };

/**
 * One conversation row. Any text over 16 KiB is cut and the item gets `truncated: true`, as does an item with more
 * than 8 images (it keeps the first 8).
 */
export type Item = (
  | { kind: 'user'; text: string; images?: ImageRef[] }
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
      /** The images in its result. */
      images?: ImageRef[];
      /** Only on `gentle_ui` calls: the surface they show, update or close. */
      ui?: SurfaceAction;
    }
  | { kind: 'shell'; command: string; output: string; status: ItemStatus }
  | { kind: 'notice'; severity: 'info' | 'warning' | 'error'; text: string }
  // `type`: the extension's message type (desktop docs/remote-protocol.md, Types); absent for command output.
  // `details`: only the fields the desktop's card shows, for the types it draws as a card.
  // `ui`: on `gentle-ui.event` messages, the surface and the version the message records.
  | { kind: 'message'; text: string; type?: string; details?: unknown; ui?: SurfaceEventRef }
) & { truncated?: true };
