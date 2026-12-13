import { useCallback, useState } from 'react';
import { Text, View } from 'react-native';
import { RemoteError } from '../../connection';
import type { GitHead, GitRefs, GitRefKind } from '../../protocol';
import { colors } from '../../ui/theme';
import { StashBox } from './Changes';
import { gitCopy } from './copy';
import { commitId, gitSelector, inputFits, mergeRows, useGitRead, type GitSession, type Run } from './model';
import { Card, Chip, Choice, Field, GitButton, ReadState, ScrollChoices, styles } from './ui';

type Kind = Exclude<GitRefKind, 'worktree_prune'>;
type RefsPage = Exclude<GitRefs, { kind: 'worktree_prune' }>;

const keyOf = (row: RefsPage['entries'][number]) => 'path' in row ? row.path : row.name;
const mergeRefs = (previous: RefsPage, page: RefsPage) => ({ ...page,
  entries: mergeRows(previous.entries, page.entries, keyOf), truncated: previous.truncated || page.truncated,
} as RefsPage); // The read below requires the kind requested by both pages.

export function Refs({ head, busy, session, onBranchHistory }: {
  head: GitHead; busy: boolean; session: GitSession; onBranchHistory: (branch: string) => void;
}) {
  const t = gitCopy();
  const [kind, setKind] = useState<Kind>('branches');
  const { wire } = session;
  const read = useCallback(async (cursor?: string) => {
    const result = await wire.refs({ kind, ...(cursor && { cursor }) });
    if (result?.kind !== kind || !Array.isArray(result.entries) || !result.entries.every((row) =>
      row && typeof row === 'object' && (kind === 'worktrees' || kind === 'submodules' ? 'path' in row && typeof row.path === 'string' :
        'name' in row && typeof row.name === 'string'))) throw new RemoteError('bad_response');
    return result;
  }, [wire, kind]);
  const page = useGitRead(session, read, mergeRefs);
  const run = session.run(head);
  const disabled = busy || page.pending || !!page.error;
  return <>
    <ScrollChoices>{(Object.keys(t.refKinds) as Kind[]).map((key) => <GitButton key={key} title={t.refKinds[key]}
      selected={key === kind} onPress={() => setKind(key)} />)}</ScrollChoices>
    {kind === 'branches' && head.oid && <CreateRef key="branch" kind="branch" at={head.oid} {...{ run, busy: disabled }} dirty={head.dirty} />}
    {kind === 'tags' && head.oid && <CreateRef key="tag" kind="tag" at={head.oid} {...{ run, busy: disabled }} />}
    {kind === 'remotes' && <NewRemote {...{ run, busy: disabled }} />}
    {kind === 'stashes' && <StashBox {...{ run, busy: disabled }} />}
    {kind === 'worktrees' && <>
      <NewWorktree {...{ run, busy: disabled, session }} />
      <GitButton title={t.reviewPrune} onPress={() => void session.reviewPrune(head)} disabled={disabled} />
    </>}
    <Card title={`${t.refKinds[kind]}${page.value ? ` · ${page.value.entries.length}` : ''}`} icon="branch">
      <ReadState {...page} />
      {head.dirty && (kind === 'branches' || kind === 'remote_branches') && <Text style={styles.note}>{t.switchWarning}</Text>}
      {page.value && !page.value.entries.length && <Text style={styles.note}>{t.noEntries}</Text>}
      {page.value?.truncated && <Text style={styles.note}>{t.truncated}</Text>}
      {page.value && renderRows(page.value, run, disabled, onBranchHistory)}
      {page.more && <GitButton title={t.moreRefs} onPress={page.more} disabled={disabled} />}
    </Card>
  </>;
}

function renderRows(page: RefsPage, run: Run, busy: boolean, onBranchHistory: (branch: string) => void) {
  const t = gitCopy();
  switch (page.kind) {
    case 'branches': case 'remote_branches': case 'tags': return page.entries.map((row) => {
      const { name, sha, subject, current, upstream, ahead, behind, gone } = row;
      const disabled = busy || !gitSelector(name);
      return <View key={name} style={styles.row}>
        <View style={styles.wrap}><Text style={styles.code}>{name}</Text><Chip title={sha} />
          {current && <Chip title={t.current} color={colors.accent} />}{gone && <Chip title={t.gone} color={colors.warn} />}</View>
        {!!subject && <Text style={styles.note}>{subject}</Text>}
        {upstream && <Text style={styles.note}>{`${upstream} · ↑ ${ahead}  ↓ ${behind}`}</Text>}
        <View style={styles.wrap}>
          {page.kind === 'branches' && <>
            {!current && <GitButton title={t.switchBranch(name)} disabled={disabled} onPress={() => run({ op: 'switch_branch', branch: name })} />}
            <GitButton title={t.logBranch} disabled={disabled} onPress={() => onBranchHistory(name)} />
            {!current && <GitButton title={t.deleteBranch(name)} tone="danger" disabled={disabled} onPress={() => run({ op: 'delete_branch', branch: name })} />}
          </>}
          {page.kind === 'remote_branches' && <GitButton title={t.checkoutRemote(name)} disabled={disabled}
            onPress={() => run({ op: 'checkout_remote', branch: name })} />}
          {page.kind === 'tags' && <>
            <GitButton title={t.pushTag(name)} disabled={disabled} onPress={() => run({ op: 'push_tag', tag: name })} />
            <GitButton title={t.deleteTag(name)} tone="danger" disabled={disabled} onPress={() => run({ op: 'delete_tag', tag: name })} />
          </>}
        </View>
      </View>;
    });
    case 'stashes': return page.entries.map(({ name, hash, branch, message }) => <View key={`${name}:${hash}`} style={styles.row}>
      <Text style={styles.code}>{branch ? `${name} · ${branch}` : name}</Text>
      {!!message && <Text style={styles.note}>{message}</Text>}
      <View style={styles.wrap}>
        {(['apply', 'pop', 'drop'] as const).map((op) => <GitButton key={op} title={`${t[op]} ${name}`}
          tone={op === 'drop' ? 'danger' : undefined} disabled={busy || !gitSelector(name) || typeof hash !== 'string' || !commitId(hash)}
          onPress={() => run({ op: `stash_${op}`, name, hash })} />)}
      </View>
    </View>);
    case 'remotes': return page.entries.map(({ name }) => <Text key={name} style={[styles.row, styles.code]}>{name}</Text>);
    case 'worktrees': return page.entries.map((tree) => {
      const { path, branch, head, main, current, detached, bare, locked, prunable, status } = tree;
      const remove = !main && !locked && !prunable && !bare && status?.changed === 0 && path.length > 0 && inputFits(path, 4096);
      return <View key={path} style={styles.row}>
        <Text selectable style={styles.code}>{path}</Text>
        <View style={styles.wrap}>
          {(branch ?? head) && <Chip title={(branch ?? head)!} />}
          {main && <Chip title={t.main} />}{current && <Chip title={t.current} color={colors.accent} />}
          {detached && <Chip title={t.detached} />}{bare && <Chip title={t.bare} />}{locked && <Chip title={t.locked} />}
          {prunable && <Chip title={t.prunable} color={colors.warn} />}{!!status?.changed && <Chip title={`${t.dirty} · ${status.changed}`} color={colors.warn} />}
          {status?.upstream && <Chip title={`↑ ${status.upstream.ahead}  ↓ ${status.upstream.behind}`} />}
        </View>
        {remove && <View style={styles.wrap}>
          <GitButton title={t.removeWorktree(path)} tone="danger" disabled={busy} onPress={() => run({ op: 'remove_worktree', path })} />
          {branch && gitSelector(branch) && <GitButton title={t.removeWithBranch(path)} tone="danger" disabled={busy}
            onPress={() => run({ op: 'remove_worktree', path, deleteBranch: branch })} />}
        </View>}
      </View>;
    });
    case 'submodules': return page.entries.map(({ path, sha, state, describe }) => <View key={path} style={styles.row}>
      <Text selectable style={styles.code}>{path}</Text>
      <View style={styles.wrap}><Chip title={state === ' ' ? '✓' : state} /><Chip title={sha} />{describe && <Text style={styles.note}>{describe}</Text>}</View>
    </View>);
  }
}

export function CreateRef({ kind, at, run, busy, dirty }: { kind: 'branch' | 'tag'; at: string; run: Run; busy: boolean; dirty?: boolean }) {
  const t = gitCopy();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [message, setMessage] = useState('');
  const [checkout, setCheckout] = useState(true);
  const branch = kind === 'branch';
  const title = branch ? t.newBranch : t.newTag;
  return open ? <Card title={title} icon="branch">
    <Text selectable style={styles.code}>{at}</Text>
    <Field label={branch ? t.branchName : t.tagName} value={name} onChange={setName} disabled={busy} />
    {branch ? <>
      <Choice title={t.checkout} checked={checkout} onPress={() => setCheckout(!checkout)} disabled={busy} />
      {checkout && dirty && <Text style={styles.note}>{t.switchWarning}</Text>}
    </> : <Field label={t.annotation} value={message} onChange={setMessage} disabled={busy} maxLength={16 * 1024} multiline />}
    <View style={styles.wrap}>
      <GitButton title={t.back} onPress={() => setOpen(false)} disabled={busy} />
      <GitButton title={branch ? t.createBranch : t.createTag} tone="primary"
        disabled={busy || !gitSelector(name.trim()) || !commitId(at) || !inputFits(message, 16 * 1024)} onPress={() => {
          const fields = { name: name.trim(), at };
          run(branch ? { op: 'create_branch', ...fields, checkout } : { op: 'create_tag', ...fields, ...(message && { message }) },
            () => { setOpen(false); setName(''); setMessage(''); });
        }} />
    </View>
  </Card> : <GitButton title={title} icon="plus" disabled={busy} onPress={() => setOpen(true)} />;
}

function NewRemote({ run, busy }: { run: Run; busy: boolean }) {
  const t = gitCopy();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [url, setUrl] = useState('');
  // The desktop owns effective Git URL validation. Do not display or send credential-bearing HTTPS URLs from the phone.
  const address = url.trim();
  const https = /^https:\/\/[^@/?#\s]+(?:\/[^?#\s]*)?$/.test(address);
  const ssh = /^(?:ssh:\/\/(?:[\w.-]+@)?[^@/\s]+\/[^?#\s]+|[\w.-]+@[^@:\s]+:[^?#\s]+)$/.test(address);
  return open ? <Card title={t.newRemote} icon="branch">
    <Field label={t.remoteName} value={name} onChange={setName} disabled={busy} />
    <Field label={t.remoteUrl} value={url} onChange={setUrl} disabled={busy} maxLength={2048} />
    <Text style={styles.note}>{t.urlHint}</Text>
    <View style={styles.wrap}>
      <GitButton title={t.back} onPress={() => setOpen(false)} disabled={busy} />
      <GitButton title={t.addRemote} tone="primary"
        disabled={busy || !gitSelector(name.trim()) || !inputFits(address, 2048) || (!https && !ssh)} onPress={() =>
          run({ op: 'add_remote', name: name.trim(), url: address }, () => { setOpen(false); setName(''); setUrl(''); })} />
    </View>
  </Card> : <GitButton title={t.newRemote} icon="plus" disabled={busy} onPress={() => setOpen(true)} />;
}

export function NewWorktree({ run, busy, session, at }: { run: Run; busy: boolean; session: GitSession; at?: string }) {
  const t = gitCopy();
  const [open, setOpen] = useState(false);
  const [branch, setBranch] = useState('');
  const [newBranch, setNewBranch] = useState(false);
  return open ? <Card title={t.newWorktree} icon="folder">
    <Text style={styles.note}>{t.worktreeHint}</Text>
    {at && <Text selectable style={styles.code}>{at}</Text>}
    <Field label={t.branchName} value={branch} onChange={setBranch} disabled={busy} />
    {!at && <Choice title={t.useNewBranch} checked={newBranch} onPress={() => setNewBranch(!newBranch)} disabled={busy} />}
    <View style={styles.wrap}>
      <GitButton title={t.back} onPress={() => setOpen(false)} disabled={busy} />
      <GitButton title={t.addWorktree} tone="primary" disabled={busy || !gitSelector(branch.trim())} onPress={() =>
        run({ op: 'add_worktree', branch: branch.trim(), ...(at || newBranch ? { new: true, at } : { new: false }) }, (result) => {
          setOpen(false); setBranch('');
          if (result && 'path' in result && typeof result.path === 'string') session.show(t.worktreeAdded, result.path);
        })} />
    </View>
  </Card> : <GitButton title={t.newWorktree} icon="plus" disabled={busy} onPress={() => setOpen(true)} />;
}