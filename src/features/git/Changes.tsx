import { useState } from 'react';
import { Text, View } from 'react-native';
import { fitsUtf8, RemoteError } from '../../connection';
import type { GitDiffSelector, GitHead, GitPath, GitStatus } from '../../protocol';
import { Icon } from '../../ui/Icon';
import { colors } from '../../ui/theme';
import { gitCopy } from './copy';
import { inputFits, type GitSession, type Run } from './model';
import { Card, Chip, Choice, Counts, Field, GitButton, styles } from './ui';
import { Touch as Pressable } from '../../ui/Touch';

export type OpenDiff = (path: string, selection: GitDiffSelector) => void;
const messageLimit = 16 * 1024;

export function Changes({ status, busy, session, loadMore, openDiff }: {
  status: GitStatus; busy: boolean; session: GitSession; loadMore?: () => void; openDiff: OpenDiff;
}) {
  const t = gitCopy();
  const run = session.run(status.head);
  const groups = {
    staged: status.entries.filter(({ kind, index }) => kind === 'tracked' && index !== '.'),
    unstaged: status.entries.filter(({ kind, worktree }) => kind === 'conflict' || (kind === 'tracked' && worktree !== '.')),
    untracked: status.entries.filter(({ kind }) => kind === 'untracked'),
  };
  return <>
    {Object.entries(groups).map(([group, rows]) => {
      const staged = group === 'staged';
      const untracked = group === 'untracked';
      const allUntracked = !status.nextCursor && !status.truncated;
      const bulk = staged ? () => run({ op: 'unstage_all' }) : untracked ?
        () => session.stageUntracked(rows.map(({ path }) => path)) : () => run({ op: 'stage_tracked' });
      const bulkLabel = staged ? t.unstageAll : untracked ? t.stageUntracked : t.stageTracked;
      return <Card key={group} title={`${t.groups[group as keyof typeof groups]} · ${rows.length}`} icon={staged ? 'check' : 'file'}>
        {rows.length > 0 ? <>
          <View style={styles.wrap}><GitButton title={bulkLabel} onPress={bulk} disabled={busy || (untracked && !allUntracked)} />
            {untracked && !allUntracked && <Text style={styles.note}>{t.loadUntracked}</Text>}
          </View>
          {rows.map((entry) => <ChangeRow key={entry.path} {...{ entry, staged, run, openDiff, busy }} />)}
        </> : <Text style={styles.note}>{t.empty}</Text>}
      </Card>;
    })}
    {loadMore && <GitButton title={t.moreChanges} disabled={busy} onPress={loadMore} />}
    <CommitBox head={status.head} session={session} busy={busy} />
  </>;
}

function ChangeRow({ entry, staged, run, openDiff, busy }: {
  entry: GitPath; staged: boolean; run: Run; openDiff: OpenDiff; busy: boolean;
}) {
  const t = gitCopy();
  const { path, oldPath, kind } = entry;
  const side = staged ? 'staged' : 'unstaged';
  const badge = staged ? entry.index : kind === 'conflict' ? '!' : entry.worktree;
  const color = kind === 'conflict' || badge === 'D' ? colors.danger : badge === 'A' ? colors.ok : staged ? colors.accent : colors.warn;
  const valid = path.length > 0 && inputFits(path, 4096);
  return <View style={styles.row}>
    <Pressable accessibilityRole="button" accessibilityLabel={t.viewDiff(path, staged)} disabled={!valid}
      style={[styles.line, styles.touch]} onPress={() => openDiff(path, { mode: side })}>
      <Chip title={badge} color={color} />
      <View style={styles.fill}>
        <Text style={styles.code}>{path}</Text>
        {oldPath && <Text style={styles.note}>{t.rename(oldPath)}</Text>}
      </View>
      <Counts {...entry[side]} />
      <Icon name="right" color={colors.muted} size={14} />
    </Pressable>
    <View style={styles.wrap}>
      <GitButton title={staged ? t.unstage : t.stage} label={staged ? t.unstagePath(path) : t.stagePath(path)} disabled={busy || !valid}
        onPress={() => run({ op: staged ? 'unstage' : 'stage', paths: [path] })} />
      {kind !== 'conflict' && <GitButton title={t.discard} label={t.discardPath(path, staged)} tone="danger" disabled={busy || !valid}
        onPress={() => run({ op: 'discard', path, side })} />}
    </View>
  </View>;
}

function CommitBox({ head, session, busy }: { head: GitHead; session: GitSession; busy: boolean }) {
  const t = gitCopy();
  const [summary, setSummary] = useState('');
  const [description, setDescription] = useState('');
  const [amend, setAmend] = useState(false);
  const [truncated, setTruncated] = useState(false);
  const run = session.run(head);
  const clear = () => { setSummary(''); setDescription(''); setAmend(false); setTruncated(false); };
  const toggleAmend = () => {
    if (amend) { clear(); return; }
    session.readAmend((message, cut) => {
      const [subject, ...body] = message.trimEnd().split('\n');
      const desc = body.join('\n').trimStart();
      const incomplete = cut || !inputFits(subject, messageLimit) || !inputFits(desc, messageLimit);
      setAmend(true);
      setTruncated(incomplete);
      setSummary(incomplete ? '' : subject);
      setDescription(incomplete ? '' : desc);
    });
  };
  const submit = (op: 'commit' | 'commit_push') => run({
    op, summary: summary.trim(), ...(description && { description }), ...(amend && { amend: true }),
  }, clear, clear);
  const valid = (summary.trim() || amend) && inputFits(summary, messageLimit) && inputFits(description, messageLimit);
  return <>
    <Card title={t.commit} icon="pen">
      <Field label={t.summary} value={summary} onChange={setSummary} disabled={busy} maxLength={messageLimit} />
      <Field label={t.description} value={description} onChange={setDescription} disabled={busy} maxLength={messageLimit} multiline />
      <Choice title={t.amend} checked={amend} onPress={toggleAmend} disabled={busy || !head.oid} />
      {amend && <Text style={styles.note}>{truncated ? t.amendTruncated : t.amendKeep}</Text>}
      <View style={styles.wrap}>
        <GitButton title={t.generate} icon="sparkles" disabled={busy} onPress={() => run({ op: 'generate_commit_message' }, (result) => {
          if (!result || !('summary' in result) || typeof result.summary !== 'string' || typeof result.description !== 'string' ||
            !fitsUtf8(result.summary, messageLimit) || !fitsUtf8(result.description, messageLimit)) throw new RemoteError('bad_response');
          setSummary(result.summary);
          setDescription(result.description);
          if (result.truncated) session.show(t.truncated);
        })} />
        <GitButton title={t.commit} icon="check" tone="primary" disabled={busy || !valid} onPress={() => submit('commit')} />
        <GitButton title={t.commitPush} icon="up" disabled={busy || !valid} onPress={() => submit('commit_push')} />
      </View>
    </Card>
    <StashBox {...{ run, busy }} />
  </>;
}

export function StashBox({ run, busy }: { run: Run; busy: boolean }) {
  const t = gitCopy();
  const [open, setOpen] = useState(false);
  const [message, setMessage] = useState('');
  return open ? <Card title={t.stashChanges} icon="folder">
    <Field label={t.stashMessage} value={message} onChange={setMessage} disabled={busy} maxLength={messageLimit} />
    <View style={styles.wrap}>
      <GitButton title={t.back} disabled={busy} onPress={() => setOpen(false)} />
      <GitButton title={t.createStash} tone="primary" disabled={busy || !inputFits(message, messageLimit)}
        onPress={() => run({ op: 'stash_push', ...(message && { message }) }, () => { setMessage(''); setOpen(false); })} />
    </View>
  </Card> : <GitButton title={t.stashChanges} icon="folder" disabled={busy} onPress={() => setOpen(true)} />;
}