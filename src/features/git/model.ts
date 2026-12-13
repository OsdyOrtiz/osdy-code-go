import { useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { fitsUtf8, RemoteError, type Connection } from '../../connection';
import { feedback } from '../../feedback';
import type { GitAction, GitActionResult, GitDiffSelector, GitHead, GitLogScope, GitPage, GitPageParams, GitRefKind } from '../../protocol';
import { authenticateBiometrics } from '../../screens/biometrics';
import { gitCopy } from './copy';

export type GitScope = { connection: Connection; agentId: string; generation: number };
export type Run = (action: GitAction, done?: (result: GitActionResult) => void, committed?: () => void) => void;
type Notice = { title: string; detail?: string; hint?: string };
type PagedRef = Exclude<GitRefKind, 'worktree_prune'>;
type Approval = { target: string; effect: string; send: () => void };

export const commitId = (value: string) => /^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(value);
export const inputFits = (value: string, limit: number) => !value.includes('\0') && fitsUtf8(value, limit);
export const gitSelector = (value: string) => value.length > 0 && inputFits(value, 512);

/** Wire contract #git: every request passes through this decision, including compound actions. */
function approvalFor(action: GitAction, head?: GitHead): Omit<Approval, 'send'> | undefined {
  const t = gitCopy();
  const e = t.effects;
  const local = head?.branch ?? head?.oid ?? t.unborn;
  const remote = head?.upstream ?? t.defaultRemote;
  switch (action.op) {
    case 'discard': return { target: action.path, effect: action.side === 'staged' ? e.discardStaged : e.discardUnstaged };
    case 'commit': return action.amend ? { target: [local, action.summary].filter(Boolean).join('\n'), effect: e.amend } : undefined;
    case 'commit_push': return { target: `${local} → ${remote}\n${action.summary}`, effect: e.commitPush };
    case 'stash_push': return { target: [local, action.message].filter(Boolean).join('\n'), effect: e.stash_push };
    case 'stash_pop': case 'stash_drop': return { target: `${action.name}\n${action.hash}`, effect: e[action.op] };
    case 'pull': return action.mode === 'rebase' ? { target: `${local} ← ${remote}`, effect: e.pull } : undefined;
    case 'push': return { target: `${local} → ${remote}`, effect: e.push };
    case 'delete_branch': return { target: action.branch, effect: e.delete_branch };
    case 'push_tag': return { target: `${action.tag} → ${t.defaultRemote}`, effect: e.push_tag };
    case 'delete_tag': return { target: action.tag, effect: e.delete_tag };
    case 'reset': return { target: `${local} → ${action.commit}`, effect: action.mode === 'keep_changes' ? e.resetKeep : e.resetDiscard };
    case 'reword': return { target: `${local}\n${action.subject}`, effect: e.reword };
    case 'add_remote': return { target: `${action.name}\n${action.url}`, effect: e.add_remote };
    case 'lfs': return action.action === 'push' ? { target: `${local} → ${t.defaultRemote}`, effect: e.lfsPush } :
      action.action === 'prune' ? { target: local, effect: e.lfsPrune } : undefined;
    case 'continue': return action.operation === 'rebase' ? { target: t.operation.rebase, effect: e.continue } : undefined;
    case 'abort': return { target: t.operation[action.operation], effect: e.abort };
    case 'remove_worktree': return { target: [action.path, action.deleteBranch].filter(Boolean).join('\n'), effect: e.remove_worktree };
    case 'prune_worktrees': return { target: action.entries.join('\n'), effect: e.prune_worktrees };
    case 'stage': case 'stage_tracked': case 'unstage': case 'unstage_all': case 'generate_commit_message':
    case 'stash_apply': case 'fetch': case 'create_branch': case 'switch_branch': case 'checkout_remote': case 'checkout_detached':
    case 'create_tag': case 'cherry_pick': case 'revert': case 'add_worktree': return undefined;
    default: {
      const unexpected: never = action;
      throw new RemoteError('bad_request', String(unexpected));
    }
  }
}

export function useGitSession({ connection, agentId, generation }: GitScope, onOutdated: () => void) {
  const [revision, setRevision] = useState(0);
  const [notice, setNotice] = useState<Notice>();
  const [approval, setApproval] = useState<Approval>();
  const [busy, setBusy] = useState(false);
  const pending = useRef(false);
  const proposal = useRef<Approval>(undefined);
  // Each scope gets its own identity. A delayed approval must never act on a different agent or connection.
  const active = useRef<object>(null);
  const wire = useMemo(() => ({
    status: (params: GitPageParams) => connection.request('git_status', { agentId, ...params }, { generation }),
    diff: (params: GitDiffSelector & { path: string }) => connection.request('git_diff', { agentId, ...params }, { generation }),
    log: (params: GitLogScope & GitPageParams & { mode: 'full' | 'first_parent' }) =>
      connection.request('git_log', { agentId, ...params }, { generation }),
    commit: (params: GitPageParams & { commit?: string }) => connection.request('git_commit', { agentId, ...params }, { generation }),
    refs: (params: (GitPageParams & { kind: PagedRef }) | { kind: 'worktree_prune'; cursor?: never; limit?: never }) =>
      connection.request('git_refs', { agentId, ...params }, { generation }),
    action: (action: GitAction) => connection.request('git_action', { agentId, ...action }, { generation }),
  }), [connection, agentId, generation]);
  useLayoutEffect(() => {
    active.current = wire;
    return () => { active.current = null; };
  }, [wire]);
  const isActive = () => active.current === wire && connection.generation === generation;
  const refresh = () => setRevision((n) => n + 1);
  const show = (title: string, detail?: string, hint?: string) => setNotice({ title, detail, hint });
  const cancel = () => { proposal.current = undefined; setApproval(undefined); };
  const report = (error: unknown, committed?: () => void) => {
    const t = gitCopy();
    if (!(error instanceof RemoteError)) { show(t.failed); return; }
    switch (error.code) {
      case 'unknown_method': onOutdated(); return;
      case 'git_conflict': show(t.conflict, error.message); return;
      case 'unsupported': show(t.unsupported); return;
      case 'not_found': show(t.missing); return;
      case 'timeout': case 'not_ready': case 'disconnected': show(t.uncertain); return;
      case 'git_failed': {
        const completed = typeof error.data === 'object' && error.data !== null && 'completed' in error.data && error.data.completed === 'commit';
        if (completed) committed?.();
        show(t.failed, error.message, completed ? t.partial : undefined);
        return;
      }
      default: show(t.failed);
    }
  };
  const execute = async (work: () => Promise<void>, needsApproval: boolean, reread: boolean, committed?: () => void) => {
    if (!isActive() || pending.current) return;
    pending.current = true;
    setBusy(true);
    setNotice(undefined);
    let sent = false;
    try {
      if (needsApproval) {
        const t = gitCopy();
        const result = await authenticateBiometrics(t.auth, isActive);
        if (!isActive()) return;
        if (result !== 'approved') { show(result === 'enroll' ? t.enroll : t.authFailed); return; }
      }
      sent = true;
      await work();
    } catch (error) {
      if (isActive()) report(error, committed);
    } finally {
      pending.current = false;
      if (isActive()) {
        setBusy(false);
        if (sent && reread) refresh();
      }
    }
  };
  const run = (head: GitHead | undefined): Run => (action, done, committed) => {
    if (!isActive() || pending.current || proposal.current) return;
    const details = approvalFor(action, head);
    const send = () => void execute(async () => {
      const result = await wire.action(action);
      if (!isActive()) return;
      if (action.op === 'remove_worktree' && result && 'warning' in result && typeof result.warning === 'string') {
        const t = gitCopy();
        show(t.warning, result.warning, result.truncated ? t.truncated : undefined);
      }
      done?.(result);
    }, !!details, true, committed);
    if (!details) { send(); return; }
    const next = { ...details, send };
    proposal.current = next;
    setApproval(next);
  };
  const stageUntracked = (paths: string[]) => {
    if (proposal.current || !paths.length) return;
    // One explicit Stage All, sent as distinct bounded requests. Stop on failure; never retry a mutation.
    void execute(async () => {
      for (let i = 0; i < paths.length && isActive(); i += 32) {
        await wire.action({ op: 'stage', paths: paths.slice(i, i + 32) });
      }
    }, false, true);
  };
  const reviewPrune = async (head: GitHead) => {
    if (proposal.current) return;
    let entries: string[] | undefined;
    await execute(async () => {
      const preview = await wire.refs({ kind: 'worktree_prune' });
      if (!isActive()) return;
      const t = gitCopy();
      if (preview?.kind !== 'worktree_prune' || !Array.isArray(preview.entries) || preview.truncated !== undefined ||
        preview.nextCursor !== undefined || !preview.entries.every((entry) => typeof entry === 'string' && !entry.includes('\0')) ||
        !fitsUtf8(JSON.stringify(preview.entries), 64 * 1024)) { show(t.pruneInvalid); return; }
      if (!preview.entries.length) { show(t.pruneEmpty); return; }
      entries = preview.entries;
    }, false, false);
    if (entries) run(head)({ op: 'prune_worktrees', entries });
  };
  const readAmend = (done: (message: string, truncated: boolean) => void) => {
    if (proposal.current) return;
    void execute(async () => {
      const result = await wire.commit({});
      if (typeof result?.message !== 'string') throw new RemoteError('bad_response');
      if (isActive()) done(result.message, result.truncated === true);
    }, false, false);
  };
  const explain = (commit: string, subject: string, done: () => void) => {
    if (proposal.current || !commitId(commit)) return;
    // Same request and wording as the desktop's History → Explain action.
    const text = `Explain commit ${commit} ("${subject}") in this repository: what it changes and why. ` +
      `Read it with \`git show ${commit}\` and the code around it. Don't change any files.`;
    void execute(async () => {
      await connection.request('prompt', { agentId, text }, { generation });
      feedback('send');
      if (isActive()) done();
    }, false, false);
  };
  return { revision, refresh, wire, onOutdated, notice, show, dismiss: () => setNotice(undefined), busy, explain,
    approval, cancel, confirm: () => { const next = proposal.current; cancel(); next?.send(); }, run, stageUntracked, reviewPrune, readAmend };
}

export type GitSession = ReturnType<typeof useGitSession>;

type ReadState<T> = { read: object; revision: number; value?: T; pending: boolean; error?: string };

/** Cursor paging stays tied to the exact selector and refresh. Stale cursors restart at page one. */
export function useGitRead<T extends object>(session: GitSession, read: (cursor?: string) => Promise<T>,
  merge?: (previous: T, page: T) => T) {
  const { revision, onOutdated } = session;
  const [state, setState] = useState<ReadState<T>>();
  const token = useRef<object>(null);
  // Asks for a page. A new read or revision already shows as pending, so the effect only fetches.
  const fetchPage = useCallback((previous?: T, cursor?: string) => {
    const current = {};
    token.current = current;
    void (async () => {
      try {
        let value: T;
        try {
          const page = await read(cursor);
          value = previous && merge ? merge(previous, page) : page;
        } catch (error) {
          if (!cursor || !(error instanceof RemoteError) || error.code !== 'bad_request' || token.current !== current) throw error;
          value = await read();
        }
        if (token.current === current) setState({ read, revision, value, pending: false });
      } catch (error) {
        if (token.current !== current) return;
        const code = error instanceof RemoteError ? error.code : 'bad_response';
        if (code === 'unknown_method') onOutdated();
        else setState((old) => ({ read, revision, value: previous ?? (old?.read === read ? old.value : undefined),
          error: code, pending: false }));
      }
    })();
  }, [onOutdated, read, revision, merge]);
  const load = useCallback((previous?: T, cursor?: string) => {
    setState((old) => ({ read, revision, value: previous ?? (old?.read === read ? old.value : undefined), pending: true }));
    fetchPage(previous, cursor);
  }, [fetchPage, read, revision]);
  useLayoutEffect(() => {
    fetchPage();
    return () => { token.current = null; };
  }, [fetchPage]);
  const current = state?.read === read && state.revision === revision ? state : undefined;
  const value = state?.read === read ? state.value : undefined;
  const cursor = (current?.value as GitPage | undefined)?.nextCursor;
  return { value, pending: current?.pending ?? true, error: current?.error,
    retry: () => load(), more: cursor && value ? () => load(value, cursor) : undefined };
}

export function mergeRows<T>(previous: T[], page: T[], key: (row: T) => string): T[] {
  return [...new Map([...previous, ...page].map((row) => [key(row), row])).values()];
}
