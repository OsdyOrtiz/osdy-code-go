import { fitsUtf8, type Connection } from '../connection';
import type { DialogEvent } from '../dialogs';
import type { Dialog, Events, Model, Results } from '../protocol';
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
  return isRecord(value) && (value.groups === undefined || (Array.isArray(value.groups) &&
    value.groups.every((group: unknown) => isRecord(group) && typeof group.id === 'string' &&
      typeof group.name === 'string' && typeof group.collapsed === 'boolean'))) &&
    Array.isArray(value.workspaces) && value.workspaces.every((workspace: unknown) =>
    isRecord(workspace) && typeof workspace.id === 'string' && typeof workspace.name === 'string' &&
    typeof workspace.root === 'string' && (workspace.group === undefined || typeof workspace.group === 'string') &&
    Array.isArray(workspace.tabs) && workspace.tabs.every((tab: unknown) =>
      isRecord(tab) && typeof tab.id === 'string' && typeof tab.title === 'string' &&
      typeof tab.started === 'boolean' && Array.isArray(tab.agents) && tab.agents.every((agent: unknown) =>
        isRecord(agent) && typeof agent.id === 'string' && typeof agent.title === 'string' &&
        typeof agent.cwd === 'string' && typeof agent.state === 'string' &&
        ['starting', 'ready', 'failed'].includes(agent.state) &&
        hasKey(strings.light, agent.light) && typeof agent.running === 'boolean' &&
        (agent.mode === null || hasKey(strings.mode, agent.mode)) && Array.isArray(agent.dialogs))));
}

export function isSessionPage(value: unknown): value is Results['list_sessions'] {
  return isRecord(value) && (value.nextCursor === undefined || typeof value.nextCursor === 'string') &&
    Array.isArray(value.sessions) && value.sessions.every((session: unknown) =>
      isRecord(session) && typeof session.id === 'string' && typeof session.title === 'string' &&
      typeof session.modified === 'string' && Number.isFinite(Date.parse(session.modified)) &&
      (session.messageCount === undefined || isIndex(session.messageCount)) &&
      (session.tabId === undefined || typeof session.tabId === 'string'));
}

/** `resume_session` and `new_session` answer the same `{tabId, agentIds}`. */
export function isSessionResumed(value: unknown): value is Results['resume_session'] {
  return isRecord(value) && typeof value.tabId === 'string' && Array.isArray(value.agentIds) &&
    value.agentIds.every((id: unknown) => typeof id === 'string');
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

function isActivityList(value: unknown, validRow: (row: Record<string, unknown>) => boolean): boolean {
  return Array.isArray(value) && value.length <= 32 && value.every((row: unknown) => isRecord(row) && validRow(row));
}

function isActivityId(value: unknown): boolean {
  return typeof value === 'string' && value.length > 0 && fitsUtf8(value, 512);
}

function isTimestamp(value: unknown): boolean {
  return value === undefined || (typeof value === 'number' && Number.isSafeInteger(value) &&
    Number.isFinite(new Date(value).getTime()));
}

function isActivity(value: unknown): boolean {
  return isRecord(value) && (value.truncated === undefined || value.truncated === true) &&
    isActivityList(value.subagents, (row) =>
      isActivityId(row.id) && typeof row.name === 'string' && typeof row.status === 'string' &&
      (row.label === undefined || typeof row.label === 'string') &&
      (row.model === undefined || typeof row.model === 'string') &&
      (row.lastStep === undefined || typeof row.lastStep === 'string') &&
      (row.elapsedMs === undefined || isIndex(row.elapsedMs))) &&
    isActivityList(value.jobs, (row) =>
      isActivityId(row.id) && typeof row.label === 'string' && (row.status === 'running' || row.status === 'exited') &&
      isTimestamp(row.startedAt) && isTimestamp(row.endedAt) &&
      (row.exitCode === undefined || row.exitCode === null ||
        (typeof row.exitCode === 'number' && Number.isSafeInteger(row.exitCode)))) &&
    isActivityList(value.todos, (row) =>
      isIndex(row.id) && typeof row.title === 'string' && typeof row.status === 'string' &&
      ['pending', 'in_progress', 'done', 'blocked', 'dropped'].includes(row.status) &&
      (row.note === undefined || typeof row.note === 'string'));
}

const gitStatuses = ['modified', 'added', 'deleted', 'renamed', 'untracked'];

// Desktop sends at most the first 100 changes (docs/remote-protocol.md#types, Git).
function isGit(value: unknown): boolean {
  return isRecord(value) && (value.branch === null || typeof value.branch === 'string') &&
    (value.truncated === undefined || value.truncated === true) &&
    Array.isArray(value.changes) && value.changes.length <= 100 && value.changes.every((change: unknown) =>
      isRecord(change) && typeof change.path === 'string' && gitStatuses.includes(change.status as string) &&
      (change.added === undefined || isIndex(change.added)) && (change.removed === undefined || isIndex(change.removed)));
}

function isModel(value: unknown): value is Model {
  return isRecord(value) && isActivityId(value.id) && typeof value.name === 'string' &&
    (value.provider === undefined || isActivityId(value.provider));
}

function isPercent(value: unknown): boolean {
  return isIndex(value) && (value as number) <= 100;
}

// docs/remote-protocol.md#types (Composer): at most 200 models, 16 thinking levels and 16 plan windows.
function isComposer(value: unknown): boolean {
  if (!isRecord(value) || typeof value.compacting !== 'boolean' ||
    (value.truncated !== undefined && value.truncated !== true) ||
    !Array.isArray(value.models) || value.models.length > 200 || !value.models.every(isModel) ||
    (value.model !== null && !isModel(value.model))) return false;
  const { thinkingLevels, thinkingLevel, context, plan } = value;
  if (thinkingLevels !== undefined && !(Array.isArray(thinkingLevels) && thinkingLevels.length <= 16 &&
    thinkingLevels.every(isActivityId))) return false;
  if (thinkingLevel !== undefined && !isActivityId(thinkingLevel)) return false;
  if (context !== undefined && !(isRecord(context) &&
    (context.tokens === undefined || isIndex(context.tokens)) && (context.window === undefined || isIndex(context.window)) &&
    (context.percent === undefined || isIndex(context.percent)) &&
    (context.estimated === undefined || context.estimated === true))) return false;
  return plan === undefined || (isRecord(plan) && (plan.name === undefined || typeof plan.name === 'string') &&
    Array.isArray(plan.windows) && plan.windows.length <= 16 && plan.windows.every((window: unknown) =>
      isRecord(window) && typeof window.label === 'string' && isPercent(window.percent) && isTimestamp(window.resetsAt)));
}

// docs/remote-protocol.md#types (Accounts): at most 50 rows between both lists; usage is the extension's display text.
function isAccounts(value: unknown): boolean {
  const claude = value !== null && typeof value === 'object' && 'claudeAccounts' in value ? value.claudeAccounts : [];
  return isRecord(value) && (value.active === null || typeof value.active === 'string') &&
    (value.truncated === undefined || value.truncated === true) &&
    Array.isArray(value.accounts) && Array.isArray(claude) && value.accounts.length + claude.length <= 50 &&
    [...value.accounts, ...claude].every((account: unknown) =>
      isRecord(account) && typeof account.name === 'string' && typeof account.active === 'boolean' &&
      (account.binding === undefined || typeof account.binding === 'string') &&
      (account.usage === undefined || typeof account.usage === 'string'));
}

const reviewStates = ['enabled', 'disabled', 'unknown'];

function isReview(value: unknown): boolean {
  return isRecord(value) && reviewStates.includes(value.state as string) &&
    (value.scope === undefined || ['default', 'global', 'repository'].includes(value.scope as string)) &&
    (value.changing === undefined || value.changing === true);
}

/** `set_review_mode`: a confirmation to show first, or the state once applied. */
export function isReviewChange(value: unknown): value is Results['set_review_mode'] {
  return isRecord(value) && (isRecord(value.confirm)
    ? typeof value.confirm.text === 'string' && isActivityId(value.confirm.token)
    : reviewStates.includes(value.state as string));
}

const isAmount = (value: unknown) => typeof value === 'number' && Number.isFinite(value) && value >= 0;
const isOptional = (value: unknown, check: (value: unknown) => boolean) => value === undefined || check(value);
const isText = (value: unknown) => typeof value === 'string';
const isTrue = (value: unknown) => value === true;
const isList = (value: unknown, check: (row: Record<string, unknown>) => boolean) =>
  Array.isArray(value) && value.every((row: unknown) => isRecord(row) && check(row));
const isTexts = (value: unknown) => Array.isArray(value) && value.every(isText);

function isUsageWindow(row: Record<string, unknown>): boolean {
  return isText(row.label) && isIndex(row.percent) && isTimestamp(row.resetsAt) &&
    isOptional(row.used, isAmount) && isOptional(row.budget, isAmount);
}

// A status the phone doesn't know still renders, with its wire name and a neutral chip.
function isUsageProvider(row: Record<string, unknown>): boolean {
  return isText(row.id) && isText(row.title) && isText(row.status) && isOptional(row.plan, isText) &&
    isOptional(row.message, isText) && isTimestamp(row.fetchedAt) && isOptional(row.refresh, isText) &&
    isList(row.limits, (limit) => isText(limit.name) && isOptional(limit.limitReached, isTrue) &&
      isList(limit.windows, isUsageWindow));
}

const statsRanges = ['all', '30d', '7d'];
const isRow = (row: Record<string, unknown>) => isText(row.name) && isAmount(row.messages) && isAmount(row.tokens) &&
  isAmount(row.cost);
const isShareRow = (row: Record<string, unknown>) => isRow(row) && isAmount(row.share);

function isStats(value: unknown): boolean {
  if (!isRecord(value) || !statsRanges.includes(value.range as string) || !isOptional(value.truncated, isTrue) ||
    !isOptional(value.notes, isTexts)) return false;
  const { totals } = value;
  return isRecord(totals) &&
    ['tokens', 'cost', 'sessions', 'messages', 'activeDays', 'input', 'output', 'cacheRead', 'cacheWrite']
      .every((key) => isAmount(totals[key])) &&
    isList(value.daily, (day) => isText(day.date) && isAmount(day.tokens) && isOptional(day.cost, isAmount)) &&
    isList(value.models, (model) => isShareRow(model) && isOptional(model.provider, isText)) &&
    isOptional(value.providers, (providers) => isList(providers, isShareRow)) &&
    isList(value.projects, (project) => isRow(project) && isAmount(project.sessions));
}

/** `usage_stats`: the desktop's Subscription and Local stats tabs; unknown fields are ignored. */
export function isUsageStats(value: unknown): value is Results['usage_stats'] {
  if (!isRecord(value) || !isStats(value.stats)) return false;
  const { subscription } = value;
  return isRecord(subscription) && isList(subscription.providers, isUsageProvider) &&
    isOptional(subscription.others, isTexts) && isOptional(subscription.loading, isTrue) &&
    isOptional(subscription.error, isText) && isOptional(subscription.truncated, isTrue);
}

const isNullableText = (value: unknown) => value === null || isText(value);
const isTier = (value: unknown) => value === 'fast' || value === 'standard';
const isRoute = (row: Record<string, unknown>) =>
  isOptional(row.model, isText) && isOptional(row.thinking, isText) && isOptional(row.tier, isTier);

function isProfile(row: Record<string, unknown>): boolean {
  return isText(row.name) && isIndex(row.roles) &&
    ['default', 'session', 'pinned', 'declared', 'controlledEngineering'].every((key) => typeof row[key] === 'boolean') &&
    (row.mode === 'organic' || row.mode === 'full-delegation') &&
    isList(row.routes, (route) => isText(route.row) && isRoute(route)) && isTexts(row.notes);
}

/** `get_profiles`: the desktop's Profiles screen for an agent; unknown fields are ignored. */
export function isProfiles(value: unknown): value is Results['get_profiles'] {
  if (!isRecord(value)) return false;
  const { pin } = value;
  return isList(value.profiles, isProfile) && isTexts(value.agents) && isTexts(value.thinkingLevels) &&
    isList(value.models, (model) => isText(model.id) && isText(model.name) && typeof model.reasoning === 'boolean' &&
      typeof model.fast === 'boolean') &&
    isNullableText(value.default) && isNullableText(value.session) && isNullableText(value.shown) &&
    (pin === null || (isRecord(pin) && isNullableText(pin.local) && isNullableText(pin.declaration) &&
      isNullableText(pin.winner))) &&
    isOptional(value.piDefault, (route) => isRecord(route) && isRoute(route)) && isTexts(value.notices);
}

/** `profile_action`: the screen after the operation, with its message, a confirmation or an export. */
export function isProfileActionResult(value: unknown): value is Results['profile_action'] {
  return isRecord(value) && isProfiles(value.state) && isOptional(value.message, isText) &&
    isOptional(value.confirm, (confirm) => isRecord(confirm) && isText(confirm.text) && isActivityId(confirm.token)) &&
    isOptional(value.export, (file) => isRecord(file) && isText(file.fileName) && isText(file.text));
}

/** One `list_dir` level: at most 500 entries, each a named `dir` or `file`. */
export function isDirListing(value: unknown): value is Results['list_dir'] {
  return isRecord(value) && (value.truncated === undefined || value.truncated === true) &&
    Array.isArray(value.entries) && value.entries.length <= 500 && value.entries.every((entry: unknown) =>
      isRecord(entry) && typeof entry.name === 'string' && entry.name.length > 0 &&
      (entry.kind === 'dir' || entry.kind === 'file'));
}

export function isJobOutput(value: unknown): value is Results['get_job_output'] {
  return isRecord(value) && typeof value.output === 'string' && fitsUtf8(value.output, 16 * 1024) &&
    value.output.replace(/\n$/, '').split('\n').length <= 20 &&
    (value.truncated === undefined || value.truncated === true);
}

/** Atlas rows per sheet version; the sheet has 8 columns. */
export const palRows = { 1: 9, 2: 11 } as const;

// `sprite` names the cache file, so only a SHA-256 hex digest passes. Unknown poses play their row and frames.
function isPal(value: unknown): boolean {
  return isRecord(value) && isActivityId(value.id) && isText(value.name) &&
    (value.version === 1 || value.version === 2) && typeof value.sprite === 'string' &&
    /^[0-9a-f]{64}$/.test(value.sprite) && isText(value.pose) &&
    isIndex(value.row) && (value.row as number) < palRows[value.version] &&
    Array.isArray(value.frames) && value.frames.length > 0 && value.frames.length <= 8 &&
    value.frames.every((ms) => isIndex(ms) && ms > 0);
}

/** The `pal` event's data: the desktop's Pal, or null for none. */
export function isPalData(value: unknown): value is Events['pal'] {
  return isRecord(value) && (value.pal === null || isPal(value.pal));
}

/** One `pal_sprite` chunk. */
export function isPalSprite(value: unknown): value is Results['pal_sprite'] {
  return isRecord(value) && isText(value.data) && isIndex(value.offset) && isIndex(value.total) &&
    isText(value.mime);
}

export function isTranscriptEvent(frame: RemoteFrame): frame is TranscriptEvent {
  const { event, data } = frame;
  return (event === 'snapshot' || event === 'patch') && isRecord(data) && typeof data.agentId === 'string' &&
    isIndex(data.epoch) && Array.isArray(data.items) && data.items.every(isRenderableItem) &&
    (data.activity === undefined || isActivity(data.activity)) && (data.git === undefined || isGit(data.git)) &&
    (data.composer === undefined || isComposer(data.composer)) &&
    // Only a patch may say null: the feature is no longer available.
    (data.accounts === undefined || (data.accounts === null && event === 'patch') || isAccounts(data.accounts)) &&
    (data.review === undefined || (data.review === null && event === 'patch') || isReview(data.review)) &&
    (event === 'snapshot' ? isIndex(data.omitted) : isIndex(data.from) && typeof data.running === 'boolean');
}
