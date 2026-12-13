import { useCallback, useEffect, useRef, useState, type ComponentProps, type ComponentRef, type ReactNode } from 'react';
import { Animated, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { RemoteError, type Connection, type ConnectionStatus } from '../connection';
import { AccountsSection } from '../features/account';
import { accountCopy } from '../features/account/copy';
import { ActivityPanel, type LoadJobOutput, type LoadSubagentActivity } from '../features/activity';
import { EngramTab, engramCopy } from '../features/engram';
import { FileViewer } from '../features/files/FileViewer';
import { CommitGraph } from '../features/git/CommitGraph';
import { GitScreen } from '../features/git/GitScreen';
import { gitCopy } from '../features/git/copy';
import type { GitScope } from '../features/git/model';
import { GitButton } from '../features/git/ui';
import { PreviewsTab, previewsCopy } from '../features/previews';
import { ProfilesSection, profilesCopy } from '../features/profiles';
import type { Activity, Entry, Git, GitChange, Results } from '../protocol';
import { strings } from '../strings';
import { Icon, type IconName } from '../ui/Icon';
import { colors, font, spacing, themedStyles, typeSize } from '../ui/theme';
import { useOverlayTransition } from './WorkspaceDrawer';
import { Touch as Pressable } from '../ui/Touch';

export type ListDir = (path: string) => Promise<Results['list_dir']>;

const width = 318;
/** Width of the panel docked beside the chat on an unfolded phone. */
export const dockedAgentPanelWidth = 360;
// Desktop git badges (crates/core/src/git/status.rs): A, M, D, R, `?` untracked.
const statusBadges: Record<GitChange['status'], { letter: string; color: string }> = {
  modified: { letter: 'M', color: colors.warn },
  added: { letter: 'A', color: colors.ok },
  deleted: { letter: 'D', color: colors.danger },
  renamed: { letter: 'R', color: colors.accent },
  untracked: { letter: '?', color: colors.muted },
};
const tabSize = 44;
const tabGap = 1;
const tabPadding = 1;
const tabs = [
  ['activity', 'activity'], ['folders', 'folder'], ['git', 'branch'],
  ['engram', 'brain'], ['previews', 'monitor'], ['accounts', 'user'], ['profiles', 'brain-circuit'],
] as const satisfies ReadonlyArray<readonly [string, IconName]>;

/**
 * Right-side drawer for the chat's activity and agent tools.
 * `docked`: a column beside the chat, without scrim or slide, that keeps Android Back.
 */
export function AgentPanel({
  agentId, connection, generation, epoch, status, account, activity, git, listDir, loadJobOutput, loadSubagentActivity, onClose,
  reducedMotion, docked = false,
}: {
  agentId: string; connection: Connection; generation: number; status: ConnectionStatus;
  account: ComponentProps<typeof AccountsSection>;
  activity: Activity | null | undefined; git: Git | null | undefined; listDir: ListDir;
  /** The live conversation's epoch; a new one resets the activity view and its reads. */
  epoch: number | undefined;
  loadJobOutput: LoadJobOutput; loadSubagentActivity: LoadSubagentActivity;
  onClose: () => void; reducedMotion: boolean; docked?: boolean;
}) {
  const { closing, requestClose, opacity, translateX } = useOverlayTransition(width, onClose, reducedMotion || docked);
  const [tab, setTab] = useState<(typeof tabs)[number][0]>('activity');
  const tabLabels = { ...strings.agentPanelTabs, engram: engramCopy().title, previews: previewsCopy().button,
    accounts: accountCopy().tab, profiles: profilesCopy().title };
  const session = { agentId, connection, generation };
  const sessionKey = `${agentId}:${generation}`;
  const { bottom } = useSafeAreaInsets();
  const tabStrip = useRef<ComponentRef<typeof ScrollView>>(null);
  const tabViewport = useRef(0);
  const tabOffset = useRef(0);

  function revealTab(index: number) {
    if (!tabViewport.current) return;
    const left = tabPadding + index * (tabSize + tabGap);
    const right = left + tabSize;
    const offset = tabOffset.current;
    const x = left < offset ? left : Math.max(offset, right - tabViewport.current);
    if (x !== offset) tabStrip.current?.scrollTo({ x, animated: !reducedMotion });
  }

  const panel = (
    <>
      <View style={styles.header}>
        <View style={styles.flex}>
          <Text style={styles.meta}>{strings.agentPanel}</Text>
          <Text accessibilityRole="header" style={styles.heading}>{tabLabels[tab]}</Text>
        </View>
        <Pressable accessibilityRole="button" accessibilityLabel={strings.closeAgentPanel}
          onPress={() => requestClose()} style={styles.close}>
          <Icon name="right" size={18} color={colors.muted} />
        </Pressable>
      </View>
      <View accessibilityRole="tablist" style={styles.tabStrip}>
        <ScrollView ref={tabStrip} horizontal style={styles.tabScroller} contentContainerStyle={styles.tabs} scrollEventThrottle={16}
          onScroll={({ nativeEvent }) => { tabOffset.current = nativeEvent.contentOffset.x; }}
          onLayout={({ nativeEvent }) => {
            tabViewport.current = nativeEvent.layout.width;
            revealTab(tabs.findIndex(([id]) => id === tab));
          }}>
          {tabs.map(([id, icon], index) => {
            const selected = id === tab;
            return (
              <Pressable key={id} accessibilityRole="tab" accessibilityLabel={tabLabels[id]}
                accessibilityState={{ selected }} onPress={() => { setTab(id); revealTab(index); }}
                style={({ pressed }) => [styles.tab, selected && styles.selectedTab, pressed && styles.pressed]}>
                <Icon name={icon} size={20} color={selected ? colors.accent : colors.muted} />
              </Pressable>
            );
          })}
        </ScrollView>
      </View>
      <ScrollView key={tab} style={styles.flex} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        {tab === 'activity' && <ActivityPanel key={epoch} activity={activity} loadJobOutput={loadJobOutput}
          loadSubagentActivity={loadSubagentActivity} embedded />}
        {tab === 'folders' && (
          <Section title={strings.projectFolders}>
            <FolderTree key={sessionKey} listDir={listDir} {...session} reducedMotion={reducedMotion} />
          </Section>
        )}
        {tab === 'git' && <GitSection key={sessionKey} scope={session} git={git}
          available={status === 'connected' && !closing} reducedMotion={reducedMotion} />}
        {tab === 'engram' && <EngramTab key={sessionKey} {...session} />}
        {tab === 'previews' && <PreviewsTab key={sessionKey} {...session} activity={activity} />}
        {tab === 'accounts' && <AccountsSection {...account} />}
        {tab === 'profiles' && <ProfilesSection key={sessionKey} agentId={agentId} connection={connection} status={status} />}
      </ScrollView>
      <View style={[styles.footer, { paddingBottom: bottom + 16 }]}>
        {git !== undefined && <BranchPill git={git} />}
      </View>
    </>
  );
  if (docked) return <View testID="docked-agent-panel" style={styles.docked}>{panel}</View>;

  return (
    <View collapsable={false} style={StyleSheet.absoluteFill} accessibilityViewIsModal>
      <Animated.View style={[styles.dim, { opacity }]}>
        <Pressable accessibilityRole="button" accessibilityLabel={strings.closeAgentPanel}
          onPress={() => requestClose()} style={StyleSheet.absoluteFill} />
      </Animated.View>
      <Animated.View pointerEvents={closing ? 'none' : 'auto'} style={[styles.panel, { transform: [{ translateX }] }]}>
        {panel}
      </Animated.View>
    </View>
  );
}

function BranchPill({ git }: { git: Git | null }) {
  const name = git === null ? strings.gitUnavailable : git.branch ?? strings.noBranch;
  return (
    <View testID="branch-pill" accessible
      accessibilityLabel={git?.branch ? strings.branchLabel(git.branch) : name} style={styles.branchPill}>
      <Icon name="branch" size={14} color={colors.muted} />
      <Text numberOfLines={1} ellipsizeMode="tail"
        style={[styles.branchName, !git?.branch && { color: colors.muted }]}>{name}</Text>
    </View>
  );
}

function GitSection({ scope, git, available, reducedMotion }: {
  scope: GitScope; git: Git | null | undefined; available: boolean; reducedMotion: boolean;
}) {
  const { connection } = scope;
  const t = gitCopy();
  const [opened, setOpened] = useState<Connection>();
  const [legacy, setLegacy] = useState<Connection>();
  // Bumped when Git tools close, since their actions can change history.
  const [reads, setReads] = useState(0);
  const onOutdated = useCallback(() => { setOpened(undefined); setLegacy(connection); }, [connection]);
  return <>
    {legacy === connection && <Text accessibilityLiveRegion="polite" style={styles.meta}>{t.outdated}</Text>}
    {git ? <Section title={`${strings.gitChanges} · ${git.changes.length}`}>
      {git.truncated && <Text style={styles.meta}>{strings.cut}</Text>}
      {!git.changes.length && <Text style={styles.meta}>{strings.noGitChanges}</Text>}
      {legacy === connection && git.changes.map((change) => <ChangeRow key={`${change.status}:${change.path}`} change={change} />)}
    </Section> : <Text style={styles.meta}>{git === null ? strings.gitUnavailable : strings.gitLoading}</Text>}
    {available && legacy !== connection && <GitButton title={t.open} icon="branch" tone="primary" onPress={() => setOpened(connection)} />}
    {available && legacy !== connection && git && <Section title={t.graph}>
      {/* The HEAD branch keys the read too, so a switch made anywhere redraws the graph. */}
      <CommitGraph key={`${git.branch}:${reads}`} {...{ scope, onOutdated }} />
    </Section>}
    {available && opened === connection && <GitScreen {...{ scope, reducedMotion, onOutdated }}
      onClose={() => { setOpened(undefined); setReads((n) => n + 1); }} />}
  </>;
}

function ChangeRow({ change }: { change: GitChange }) {
  const { letter, color } = statusBadges[change.status];
  const counts = [change.added !== undefined && `+${change.added}`, change.removed !== undefined && `−${change.removed}`]
    .filter((count): count is string => !!count);
  return (
    <View testID="git-change" accessible
      accessibilityLabel={[strings.gitStatus[change.status], change.path, ...counts].join(' ')} style={styles.row}>
      <Text style={[styles.status, { color }]}>{letter}</Text>
      <Text numberOfLines={1} ellipsizeMode="head" style={[styles.code, styles.flex]}>{change.path}</Text>
      {change.added !== undefined && <Text style={[styles.code, { color: colors.ok }]}>+{change.added}</Text>}
      {change.removed !== undefined && <Text style={[styles.code, { color: colors.danger }]}>−{change.removed}</Text>}
    </View>
  );
}

type Listing =
  | { state: 'loading' }
  | { state: 'ready'; entries: Entry[]; truncated: boolean }
  | { state: 'error'; message: string };

function folderError(error: unknown): string {
  const code = error instanceof RemoteError ? error.code : undefined;
  return code === 'not_found' ? strings.folderMissing : code === 'not_ready' ? strings.folderTooLarge :
    code === 'unknown_method' ? strings.foldersUnavailable : strings.folderFailed;
}

/** Lazy project tree: the root on open, then one `list_dir` per folder the first time it expands. */
function FolderTree({ listDir, agentId, connection, generation, reducedMotion }: {
  listDir: ListDir; agentId: string; connection: Connection; generation: number; reducedMotion: boolean;
}) {
  const [file, setFile] = useState<string>();
  const [listings, setListings] = useState<Record<string, Listing>>({});
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(() => new Set());
  const active = useRef(true);
  useEffect(() => () => { active.current = false; }, []);

  const load = useCallback((path: string) => {
    const settle = (listing: Listing) => {
      if (active.current) setListings((current) => ({ ...current, [path]: listing }));
    };
    settle({ state: 'loading' });
    listDir(path).then(
      ({ entries, truncated }) => settle({ state: 'ready', entries, truncated: truncated === true }),
      (error: unknown) => settle({ state: 'error', message: folderError(error) }),
    );
  }, [listDir]);
  useEffect(() => { load(''); }, [load]);

  const toggle = (path: string) => {
    const opening = !expanded.has(path);
    setExpanded((current) => {
      const next = new Set(current);
      if (opening) next.add(path); else next.delete(path);
      return next;
    });
    if (opening && !listings[path]) load(path);
  };

  const level = (path: string, depth: number): ReactNode => {
    const listing = listings[path];
    const indent = { paddingLeft: 8 + depth * 16 };
    if (!listing || listing.state === 'loading') return <Text style={[styles.meta, indent]}>{strings.folderLoading}</Text>;
    if (listing.state === 'error') return <Text style={[styles.meta, indent]}>{listing.message}</Text>;
    return (
      <>
        {!listing.entries.length && <Text style={[styles.meta, indent]}>{strings.folderEmpty}</Text>}
        {listing.entries.map(({ name, kind }) => {
          const child = path ? `${path}/${name}` : name;
          if (kind === 'file') return (
            <Pressable key={`f:${name}`} accessibilityRole="button" accessibilityLabel={name} onPress={() => setFile(child)}
              style={({ pressed }) => [styles.row, styles.fileRow, indent, pressed && styles.pressed]}>
              <Icon name="file" size={14} color={colors.muted} />
              <Text numberOfLines={1} style={[styles.text, styles.flex]}>{name}</Text>
            </Pressable>
          );
          const open = expanded.has(child);
          return (
            <View key={`d:${name}`}>
              <Pressable accessibilityRole="button" accessibilityLabel={name} accessibilityState={{ expanded: open }}
                onPress={() => toggle(child)} style={({ pressed }) => [styles.row, indent, pressed && styles.pressed]}>
                <Icon name={open ? 'down' : 'right'} size={12} color={colors.faint} />
                <Icon name="folder" size={14} color={colors.amber} />
                <Text numberOfLines={1} style={[styles.text, styles.flex]}>{name}</Text>
              </Pressable>
              {open && level(child, depth + 1)}
            </View>
          );
        })}
        {listing.truncated && <Text style={[styles.meta, indent]}>{strings.cut}</Text>}
      </>
    );
  };
  return <>
    {level('', 0)}
    {file !== undefined && <FileViewer key={file} path={file} agentId={agentId} connection={connection} generation={generation}
      reducedMotion={reducedMotion} onClose={() => setFile(undefined)} />}
  </>;
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View style={styles.section}>
      <Text accessibilityRole="header" style={styles.label}>{title}</Text>
      {children}
    </View>
  );
}

const styles = themedStyles(() => ({
  dim: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(8,6,20,.62)' },
  panel: { position: 'absolute', top: 0, right: 0, width, maxWidth: '92%', height: '100%', backgroundColor: colors.panel,
    borderLeftWidth: 1, borderColor: colors.glassBorder, elevation: 16 },
  docked: { width: dockedAgentPanelWidth, height: '100%', backgroundColor: colors.panel,
    borderLeftWidth: 1, borderColor: colors.glassBorder },
  header: { paddingLeft: 16, paddingRight: 4, paddingTop: 12, paddingBottom: 8, flexDirection: 'row', alignItems: 'center' },
  heading: { color: colors.fg, fontSize: 18, ...font.extrabold },
  close: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  tabStrip: { marginHorizontal: 8, borderRadius: 12, overflow: 'hidden',
    backgroundColor: colors.well, borderWidth: 1, borderColor: colors.border },
  tabScroller: { flexGrow: 0 },
  tabs: { flexDirection: 'row', padding: tabPadding, gap: tabGap },
  tab: { minWidth: tabSize, minHeight: tabSize, alignItems: 'center',
    justifyContent: 'center', borderRadius: 8 },
  selectedTab: { backgroundColor: colors.raised },
  pressed: { opacity: 0.7 },
  content: { paddingHorizontal: 12, paddingVertical: 12 },
  footer: { paddingHorizontal: 12, paddingTop: 8 },
  branchPill: { alignSelf: 'flex-start', maxWidth: '100%', flexDirection: 'row', alignItems: 'center',
    gap: spacing.xs, paddingLeft: 8, paddingRight: 2, paddingVertical: 2, borderRadius: 999,
    backgroundColor: colors.well, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
  branchName: { flexShrink: 1, minWidth: 0, color: colors.fg, ...font.mono, fontSize: typeSize.caption },
  section: { gap: 6 },
  meta: { color: colors.muted, ...font.regular, fontSize: 13 },
  label: { color: colors.muted, fontSize: 12, ...font.semibold, textTransform: 'uppercase', letterSpacing: 0.7 },
  row: { minHeight: 32, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 8 },
  fileRow: { minHeight: 44 },
  flex: { flex: 1, minWidth: 0 },
  text: { color: colors.fg, ...font.regular, fontSize: 13 },
  status: { width: 14, ...font.monoBold, fontSize: 12 },
  code: { color: colors.muted, ...font.mono, fontSize: 12 },
}));
