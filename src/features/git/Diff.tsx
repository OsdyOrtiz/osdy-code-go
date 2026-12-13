import { useCallback, useMemo, useState } from 'react';
import { FlatList, Text, View } from 'react-native';
import { fitsUtf8, RemoteError } from '../../connection';
import type { GitDiffSelector } from '../../protocol';
import { colors } from '../../ui/theme';
import { splitLines } from '../chat/diff';
import { gitCopy } from './copy';
import { useGitRead, type GitSession } from './model';
import { GitButton, ReadState, ScrollChoices, styles } from './ui';

export function Diff({ path, selection, session }: { path: string; selection: GitDiffSelector; session: GitSession }) {
  const t = gitCopy();
  const [mode, setMode] = useState(selection.mode);
  const commit = selection.commit;
  const { wire } = session;
  const read = useCallback(async () => {
    const result = await wire.diff(mode === 'commit' && commit ? { mode, commit, path } :
      { path, mode: mode === 'commit' ? 'head' : mode });
    if (result?.kind !== 'binary' && (result?.kind !== 'text' || typeof result.patch !== 'string' || !fitsUtf8(result.patch, 128 * 1024))) {
      throw new RemoteError('bad_response');
    }
    return result;
  }, [commit, mode, path, wire]);
  const page = useGitRead(session, read);
  const result = page.value;
  const patch = result?.kind === 'text' ? result.patch : undefined;
  const lines = useMemo(() => {
    let hunk = false;
    return patch ? splitLines(patch).map((line) => {
      if (line.startsWith('diff --git ')) hunk = false;
      if (line.startsWith('@@')) { hunk = true; return { line, kind: 'hunk' }; }
      return { line, kind: hunk && line.startsWith('+') ? 'added' : hunk && line.startsWith('-') ? 'removed' : 'context' };
    }) : [];
  }, [patch]);
  return <View style={[styles.fill, styles.stack]}>
    <Text accessibilityRole="header" selectable style={styles.code}>{path}</Text>
    {selection.mode !== 'commit' && <ScrollChoices>
      {(Object.keys(t.diffModes) as (keyof typeof t.diffModes)[]).map((key) => <GitButton key={key} title={t.diffModes[key]}
        selected={key === mode} onPress={() => setMode(key)} />)}
    </ScrollChoices>}
    <ReadState {...page} />
    {result?.kind === 'binary' && <Text style={styles.note}>{t.binary}</Text>}
    {result?.kind === 'text' && result.truncated && <Text style={styles.note}>{t.truncated}</Text>}
    {patch === '' && <Text style={styles.note}>{t.noPatch}</Text>}
    {lines.length > 0 && <View style={[styles.card, styles.fill]}>
      <FlatList testID="git-patch" data={lines} keyExtractor={(_, index) => String(index)} renderItem={({ item: { line, kind } }) =>
        <Text selectable style={[styles.code, { color: kind === 'added' ? colors.ok : kind === 'removed' ? colors.danger :
          kind === 'hunk' ? colors.accent : colors.fg }]}>{line || ' '}</Text>} />
    </View>}
  </View>;
}