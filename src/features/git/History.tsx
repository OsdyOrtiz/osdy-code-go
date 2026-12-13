import { useCallback, useState } from 'react';
import { Text, View } from 'react-native';
import { RemoteError } from '../../connection';
import type { GitCommit, GitCommitDetail, GitHead, GitLog, GitLogScope } from '../../protocol';
import { Icon } from '../../ui/Icon';
import { colors } from '../../ui/theme';
import type { OpenDiff } from './Changes';
import { gitCopy } from './copy';
import { commitId, inputFits, mergeRows, useGitRead, type GitSession, type Run } from './model';
import { CreateRef, NewWorktree } from './Refs';
import { Card, Chip, Choice, Counts, Field, GitButton, ReadState, ScrollChoices, styles } from './ui';
import { Touch as Pressable } from '../../ui/Touch';

type Scope = NonNullable<GitLogScope['scope']>;
const mergeLog = (previous: GitLog, page: GitLog): GitLog => ({ ...page,
  commits: previous.scope === page.scope && previous.branch === page.branch ?
    mergeRows(previous.commits, page.commits, ({ hash }) => hash) : page.commits, truncated: previous.truncated || page.truncated,
});
const mergeDetail = (previous: GitCommitDetail, page: GitCommitDetail): GitCommitDetail => ({ ...page,
  files: previous.hash === page.hash ? mergeRows(previous.files, page.files, ({ path }) => path) : page.files,
  truncated: previous.truncated || page.truncated,
});

export function History({ branch, session, onCommit }: {
  branch?: string; session: GitSession; onCommit: (commit: GitCommit) => void;
}) {
  const t = gitCopy();
  const [view, setView] = useState<Scope>(branch ? 'branch' : 'head');
  const [firstParent, setFirstParent] = useState(false);
  const [query, setQuery] = useState('');
  const mode = firstParent && view !== 'all' ? 'first_parent' : 'full';
  const { wire } = session;
  const read = useCallback(async (cursor?: string) => {
    const scope: GitLogScope = view === 'branch' && branch ? { scope: 'branch', branch } : { scope: view === 'all' ? 'all' : 'head' };
    const log = await wire.log({ ...scope, mode, ...(cursor && { cursor }) });
    if (!Array.isArray(log?.commits) || !log.commits.every((commit) => commit && typeof commit.hash === 'string' &&
      typeof commit.author === 'string' && typeof commit.subject === 'string' && Array.isArray(commit.refs) &&
      Array.isArray(commit.coauthors))) throw new RemoteError('bad_response');
    return log;
  }, [wire, view, mode, branch]);
  const page = useGitRead(session, read, mergeLog);
  const match = query.trim().toLocaleLowerCase();
  const commits = page.value?.commits.filter(({ hash, author, subject }) =>
    !match || [hash, author, subject].some((value) => value.toLocaleLowerCase().includes(match)));
  return <>
    <ScrollChoices>
      <GitButton title={t.logHead} selected={view === 'head'} onPress={() => setView('head')} />
      {branch && <GitButton title={branch} selected={view === 'branch'} onPress={() => setView('branch')} />}
      <GitButton title={t.logAll} selected={view === 'all'} onPress={() => setView('all')} />
    </ScrollChoices>
    {view !== 'all' && <Choice title={t.firstParent} checked={firstParent} onPress={() => setFirstParent(!firstParent)} />}
    <Field label={t.filter} value={query} onChange={setQuery} />
    <Card title={page.value ? t.logTotal(page.value.total) : t.tabs.history} icon="history">
      <ReadState {...page} />
      {view === 'branch' && page.value?.scope === 'head' && <Text style={styles.note}>{t.logAtHead}</Text>}
      {page.value?.truncated && <Text style={styles.note}>{t.truncated}</Text>}
      {commits?.length === 0 && <Text style={styles.note}>{t.noEntries}</Text>}
      {commits?.map((commit) => <Pressable key={commit.hash} accessibilityRole="button"
        accessibilityLabel={commit.subject || commit.hash} disabled={page.pending || !!page.error || !commitId(commit.hash)}
        style={[styles.row, styles.touch]} onPress={() => onCommit(commit)}>
        <View style={styles.line}>
          <Text style={[styles.heading, styles.fill]}>{commit.subject || commit.hash}</Text>
          <Icon name="right" size={14} color={colors.muted} />
        </View>
        <Text style={styles.note}>{`${commit.author} · ${new Date(commit.time * 1000).toLocaleDateString()}`}</Text>
        <View style={styles.wrap}>
          <Chip title={commit.hash.slice(0, 12)} />
          {commit.head && <Chip title="HEAD" color={colors.accent} />}
          {commit.refs.map(({ kind, name }, index) => <Chip key={`${kind}:${name}:${index}`} title={name} />)}
          {commit.stat && <Counts added={commit.stat.insertions} removed={commit.stat.deletions} />}
        </View>
      </Pressable>)}
      {page.more && <GitButton title={t.moreCommits} onPress={page.more} disabled={page.pending || !!page.error} />}
    </Card>
  </>;
}

export function CommitDetail({ commit, head, session, busy, openDiff, onExplain }: {
  commit: GitCommit; head: GitHead; session: GitSession; busy: boolean; openDiff: OpenDiff; onExplain: () => void;
}) {
  const t = gitCopy();
  const { wire } = session;
  const read = useCallback(async (cursor?: string) => {
    const result = await wire.commit({ commit: commit.hash, ...(cursor && { cursor }) });
    if (result?.hash !== commit.hash || typeof result.message !== 'string' || !Array.isArray(result.files) ||
      !result.files.every((file) => file && typeof file.path === 'string')) throw new RemoteError('bad_response');
    return result;
  }, [wire, commit.hash]);
  const page = useGitRead(session, read, mergeDetail);
  const run = session.run(head);
  const disabled = busy || page.pending || !!page.error;
  const detail = page.value;
  return <>
    <ReadState {...page} />
    {detail && <>
      <Card title={commit.subject || commit.hash} icon="history">
        <Text selectable style={styles.code}>{detail.hash}</Text>
        <Text style={styles.note}>{[commit.author, ...commit.coauthors].join(' · ')}</Text>
        <Text selectable style={styles.code}>{detail.message}</Text>
        <GitButton title={t.explain} icon="sparkles" disabled={disabled} onPress={onExplain} sends />
        {detail.truncated && <Text style={styles.note}>{t.truncated}</Text>}
      </Card>
      <Card title={`${t.tabs.changes} · ${detail.files.length}`} icon="file">
        {detail.files.length === 0 && <Text style={styles.note}>{t.noEntries}</Text>}
        {detail.files.map(({ path, oldPath, status, added, removed }) => <Pressable key={path} accessibilityRole="button"
          accessibilityLabel={path} disabled={disabled || !inputFits(path, 4096)} style={[styles.row, styles.line, styles.touch]}
          onPress={() => openDiff(path, { mode: 'commit', commit: detail.hash })}>
          <Chip title={status} color={status === 'D' ? colors.danger : status === 'A' ? colors.ok : colors.accent} />
          <View style={styles.fill}><Text style={styles.code}>{path}</Text>{oldPath && <Text style={styles.note}>{t.rename(oldPath)}</Text>}</View>
          <Counts {...{ added, removed }} /><Icon name="right" color={colors.muted} size={14} />
        </Pressable>)}
        {page.more && <GitButton title={t.moreFiles} onPress={page.more} disabled={disabled} />}
      </Card>
      <Card title={t.tabs.history} icon="branch">
        <Text style={styles.note}>{t.detachWarning}</Text>
        {head.dirty && <Text style={styles.note}>{t.switchWarning}</Text>}
        <View style={styles.wrap}>
          {([
            ['checkout_detached', t.checkoutDetached], ['cherry_pick', t.cherryPick], ['revert', t.revert],
          ] as const).map(([op, title]) => <GitButton key={op} title={title} disabled={disabled} onPress={() => run({ op, commit: detail.hash })} />)}
          <GitButton title={t.resetKeep} tone="danger" disabled={disabled}
            onPress={() => run({ op: 'reset', commit: detail.hash, mode: 'keep_changes' })} />
          <GitButton title={t.resetDiscard} tone="danger" disabled={disabled}
            onPress={() => run({ op: 'reset', commit: detail.hash, mode: 'discard_changes' })} />
        </View>
        {head.oid === detail.hash && <Reword {...{ run, busy: disabled }} subject={commit.subject} />}
        <CreateRef kind="branch" at={detail.hash} {...{ run, busy: disabled }} dirty={head.dirty} />
        <CreateRef kind="tag" at={detail.hash} {...{ run, busy: disabled }} />
        <NewWorktree at={detail.hash} {...{ run, busy: disabled, session }} />
      </Card>
    </>}
  </>;
}

function Reword({ subject, run, busy }: { subject: string; run: Run; busy: boolean }) {
  const t = gitCopy();
  const [value, setValue] = useState<string>();
  return value === undefined ? <GitButton title={t.reword} icon="pen" disabled={busy} onPress={() => setValue(subject)} /> : <View style={styles.stack}>
    <Field label={t.subject} value={value} onChange={setValue} disabled={busy} maxLength={16 * 1024} />
    <View style={styles.wrap}>
      <GitButton title={t.back} onPress={() => setValue(undefined)} disabled={busy} />
      <GitButton title={t.saveSubject} tone="primary" disabled={busy || !value.trim() || !inputFits(value, 16 * 1024)}
        onPress={() => run({ op: 'reword', subject: value.trim() }, () => setValue(undefined))} />
    </View>
  </View>;
}