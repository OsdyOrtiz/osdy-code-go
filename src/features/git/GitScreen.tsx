import { useCallback, useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { RemoteError } from '../../connection';
import type { GitCommit, GitDiffSelector, GitStatus } from '../../protocol';
import { Icon, type IconName } from '../../ui/Icon';
import { colors } from '../../ui/theme';
import { Changes, type OpenDiff } from './Changes';
import { gitCopy } from './copy';
import { Diff } from './Diff';
import { CommitDetail, History } from './History';
import { mergeRows, useGitRead, useGitSession, type GitScope, type Run } from './model';
import { Refs } from './Refs';
import { Card, Chip, GitButton, ReadState, ScrollChoices, styles } from './ui';
import { Touch as Pressable } from '../../ui/Touch';
import { AppModal } from '../../ui/AppModal';

const tabs = { changes: 'file', refs: 'branch', history: 'history', sync: 'activity' } as const satisfies Record<string, IconName>;
type Tab = keyof typeof tabs;
const mergeStatus = (previous: GitStatus, page: GitStatus): GitStatus => ({ ...page,
  entries: mergeRows(previous.entries, page.entries, ({ path }) => path), truncated: previous.truncated || page.truncated,
});

/** Detailed Git reads have their own lifetime; the agent panel keeps showing the compact subscription state. */
export function GitScreen({ scope, reducedMotion, onClose, onOutdated }: {
  scope: GitScope; reducedMotion: boolean; onClose: () => void; onOutdated: () => void;
}) {
  const t = gitCopy();
  const insets = useSafeAreaInsets();
  const [tab, setTab] = useState<Tab>('changes');
  const [branch, setBranch] = useState<string>();
  const [commit, setCommit] = useState<GitCommit>();
  const [diff, setDiff] = useState<{ path: string; selection: GitDiffSelector }>();
  const session = useGitSession(scope, onOutdated);
  const { wire, approval, notice } = session;
  const read = useCallback(async (cursor?: string) => {
    const result = await wire.status(cursor ? { cursor } : {});
    if (!result?.head || !Array.isArray(result.entries) || !result.entries.every((row) => row && typeof row.path === 'string') ||
      !(result.inProgress === null || ['merge', 'rebase', 'cherry_pick', 'revert'].includes(result.inProgress))) {
      throw new RemoteError('bad_response');
    }
    return result;
  }, [wire]);
  const page = useGitRead(session, read, mergeStatus);
  const status = page.value;
  const busy = session.busy || page.pending || !!page.error;
  const run = session.run(status?.head);
  const openDiff: OpenDiff = (path, selection) => setDiff({ path, selection });
  const switchTab = (next: Tab) => { setCommit(undefined); setDiff(undefined); setTab(next); };
  const close = () => {
    if (approval) session.cancel();
    else if (diff) setDiff(undefined);
    else if (commit) setCommit(undefined);
    else onClose();
  };
  return <AppModal visible animationType={reducedMotion ? 'none' : 'slide'} supportedOrientations={['portrait', 'landscape']}
    onRequestClose={close}>
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.fill}>
      <View style={[styles.screen, { paddingTop: insets.top ?? 0, paddingBottom: insets.bottom }]}
        pointerEvents={approval ? 'none' : 'auto'} accessibilityElementsHidden={!!approval}
        importantForAccessibility={approval ? 'no-hide-descendants' : 'auto'}>
        <View style={styles.header}>
          <Pressable accessibilityRole="button" accessibilityLabel={commit || diff ? t.back : t.close}
            style={styles.tile} onPress={close}><Icon name="left" size={20} color={colors.accent} /></Pressable>
          <View style={styles.fill}>
            <Text accessibilityRole="header" style={styles.title}>{t.title}</Text>
            {status && <Text style={styles.note} numberOfLines={2}>{status.head.branch ?? (status.head.oid ? t.detached : t.unborn)}</Text>}
          </View>
          <GitButton title={t.refresh} icon="history" disabled={session.busy || page.pending} onPress={session.refresh} />
        </View>
        {status && <View style={styles.wrap}>
          <Chip title={status.head.upstream ?? t.noUpstream} />
          {!!status.head.ahead && <Chip title={`↑ ${status.head.ahead}`} color={colors.accent} />}
          {!!status.head.behind && <Chip title={`↓ ${status.head.behind}`} color={colors.warn} />}
          {status.head.dirty && <Chip title={t.dirty} color={colors.warn} />}
        </View>}
        {!commit && !diff && <ScrollChoices>{(Object.keys(tabs) as Tab[]).map((key) =>
          <GitButton key={key} title={t.tabs[key]} icon={tabs[key]} selected={key === tab} disabled={!status}
            onPress={() => switchTab(key)} />)}</ScrollChoices>}
        {session.busy && <Text accessibilityLiveRegion="polite" style={styles.note}>{t.working}</Text>}
        <ReadState {...page} />
        {notice && <Card title={notice.title} icon="info" warning>
          {notice.detail && <ScrollView style={{ maxHeight: 116 }} nestedScrollEnabled>
            <Text selectable accessibilityLiveRegion="polite" style={styles.note}>{notice.detail}</Text>
          </ScrollView>}
          {notice.hint && <Text accessibilityLiveRegion="polite" style={styles.note}>{notice.hint}</Text>}
          <View style={styles.wrap}>
            {notice.hint === t.partial && <GitButton title={t.push} icon="up" disabled={busy} onPress={() => run({ op: 'push' })} />}
            <GitButton title={t.dismiss} onPress={session.dismiss} />
          </View>
        </Card>}
        {status?.inProgress && <Card title={t.inProgress(t.operation[status.inProgress])} icon="activity" warning>
          {status.entries.some(({ kind }) => kind === 'conflict') && <Text style={styles.note}>{t.conflictsHint}</Text>}
          <View style={styles.wrap}>
            <GitButton title={t.continue} disabled={busy} tone="primary" onPress={() => run({ op: 'continue', operation: status.inProgress! })} />
            <GitButton title={t.abort} disabled={busy} tone="danger" onPress={() => run({ op: 'abort', operation: status.inProgress! })} />
          </View>
        </Card>}
        {status && <View style={[styles.fill, (commit || diff) && styles.hidden]}>
          <ScrollView key={tab} style={styles.fill} contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
            {tab === 'changes' && <>
              {status.truncated && <Text style={styles.note}>{t.truncated}</Text>}
              <Changes {...{ status, session, busy, openDiff }} loadMore={page.more} />
            </>}
            {tab === 'refs' && <Refs head={status.head} {...{ session, busy }} onBranchHistory={(name) => {
              setBranch(name); switchTab('history');
            }} />}
            {tab === 'history' && <History {...{ branch, session }} onCommit={setCommit} />}
            {tab === 'sync' && <Sync {...{ run, busy }} lfs={status.lfs} showPush={notice?.hint !== t.partial} />}
          </ScrollView>
        </View>}
        {status && commit && <View style={[styles.fill, diff && styles.hidden]}>
          <ScrollView key={commit.hash} style={styles.fill} contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
            <CommitDetail head={status.head} {...{ commit, session, busy, openDiff }}
              onExplain={() => session.explain(commit.hash, commit.subject, onClose)} />
          </ScrollView>
        </View>}
        {diff && <Diff key={JSON.stringify(diff)} {...diff} session={session} />}
      </View>
      {approval && <View style={styles.scrim} accessibilityViewIsModal>
        <ScrollView style={styles.dialog} keyboardShouldPersistTaps="handled">
          <Card title={t.confirmTitle} icon="shield" warning>
            <Text style={styles.note}>{approval.effect}</Text>
            <Text selectable style={styles.code}>{approval.target}</Text>
            <View style={styles.wrap}>
              <GitButton title={t.cancel} onPress={session.cancel} />
              <GitButton title={t.confirm} tone="danger" icon="shield" onPress={session.confirm} />
            </View>
          </Card>
        </ScrollView>
      </View>}
    </KeyboardAvoidingView>
  </AppModal>;
}

function Sync({ run, busy, lfs, showPush }: { run: Run; busy: boolean; lfs: boolean; showPush: boolean }) {
  const t = gitCopy();
  return <>
    <Card title={t.tabs.sync} icon="activity">
      <View style={styles.wrap}>
        <GitButton title={t.fetch} icon="down" disabled={busy} onPress={() => run({ op: 'fetch' })} />
        {showPush && <GitButton title={t.push} icon="up" disabled={busy} onPress={() => run({ op: 'push' })} />}
      </View>
    </Card>
    <Card title={t.pull} icon="down">
      <View style={styles.wrap}>
        {([['merge', t.mergePull], ['ff_only', t.fastForwardPull], ['rebase', t.rebasePull]] as const).map(([mode, title]) =>
          <GitButton key={mode} title={title} disabled={busy} onPress={() => run({ op: 'pull', mode })} />)}
      </View>
    </Card>
    <Card title={t.lfs} icon="file">
      {lfs ? <View style={styles.wrap}>
        {(Object.keys(t.lfsActions) as (keyof typeof t.lfsActions)[]).map((action) => <GitButton key={action}
          title={t.lfsActions[action]} disabled={busy} onPress={() => run({ op: 'lfs', action })} />)}
      </View> : <Text style={styles.note}>{t.lfsMissing}</Text>}
    </Card>
  </>;
}