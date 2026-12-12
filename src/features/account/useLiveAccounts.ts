import { useEffect, useRef, useState } from 'react';
import { RemoteError, type Connection } from '../../connection';
import type { Accounts } from '../../protocol';
import { accountCopy } from './copy';

/** The `not_ready` message that means the extension is missing (docs/remote-protocol.md); others are generic. */
const EXTENSION_MISSING = 'The Osdy Gentle extension is not available';

type Switching = { name: string; generation: number; previousDialog?: string; dialogId?: string };

/** Uses the chat's existing accounts feed; switching waits for a live patch or the extension's confirmation. */
export function useAccountActions({ agentId, connection, generation, accounts, confirmation }: {
  agentId: string; connection: Connection; generation: number; accounts?: Accounts; confirmation?: string;
}) {
  const t = accountCopy();
  const [pending, setPending] = useState<Switching>();
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string>();
  // The Codex-only `active` field does not track a Claude switch; either provider's row can become active.
  const active = !!pending && [...accounts?.accounts ?? [], ...accounts?.claudeAccounts ?? []]
    .some((account) => account.active && account.name === pending.name);
  const switchDialog = pending?.generation === generation && pending.dialogId !== undefined && pending.dialogId === confirmation;
  if (pending) {
    if (pending.generation !== generation || (pending.dialogId !== undefined && !switchDialog)) setPending(undefined);
    // Remember the confirmation until it closes, even if the account patch arrives first.
    else if (!pending.dialogId && confirmation && confirmation !== pending.previousDialog) setPending({ ...pending, dialogId: confirmation });
    else if (!pending.dialogId && active) setPending(undefined);
  }
  const dialogOpen = useRef(false);
  useEffect(() => { dialogOpen.current = switchDialog; }, [switchDialog]);

  function problem(cause: unknown, fallback: string) {
    const code = cause instanceof RemoteError ? cause.code : undefined;
    return code === 'bad_request' ? t.unknownAccount :
      code === 'not_ready' && (cause as RemoteError).message === EXTENSION_MISSING ? t.extensionMissing : fallback;
  }

  async function switchTo(name: string) {
    if (pending) return;
    setPending({ name, generation, previousDialog: confirmation });
    setError(undefined);
    try {
      await connection.request('switch_account', { agentId, name }, { generation });
    } catch (cause) {
      // The extension's confirmation is open, so the switch is in its hands: its outcome ends the wait.
      if (dialogOpen.current || generation !== connection.generation) return;
      setPending(undefined);
      setError(problem(cause, t.switchFailed));
    }
  }

  async function refresh(name?: string) {
    if (refreshing) return;
    setRefreshing(true);
    setError(undefined);
    try {
      await connection.request('account_usage', { agentId, ...(name !== undefined && { name }) }, { generation });
    } catch (cause) {
      if (generation === connection.generation) setError(problem(cause, t.refreshFailed));
    } finally {
      setRefreshing(false);
    }
  }

  return { switching: active ? undefined : pending?.name, refreshing, error, switchDialog, switchTo, refresh };
}
