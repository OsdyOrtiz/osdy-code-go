import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { Animated, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { RemoteError, type Connection } from '../connection';
import { ActivityPanel, type LoadJobOutput } from '../features/activity';
import { PreviewsSection } from '../features/previews';
import type { Activity, Entry, Git, GitChange, Results } from '../protocol';
import { strings } from '../strings';
import { Icon } from '../ui/Icon';
import { colors, font, spacing, themedStyles, typeSize } from '../ui/theme';
import { useOverlayTransition } from './WorkspaceDrawer';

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
const tabs = ['subagents', 'jobs', 'folders', 'git', 'previews'] as const;

/**
 * Right-side drawer for the agent's live activity, project folders, Git state and dev-server previews.
 * `docked`: a column beside the chat, without scrim or slide, that keeps Android Back.
 */
export function AgentPanel({
  activity, git, listDir, loadJobOutput, agentId, connection, generation, onClose, reducedMotion, docked = false,
}: {
  activity: Activity | null | undefined; git: Git | null | undefined; listDir: ListDir;
  loadJobOutput: LoadJobOutput; agentId: string; connection: Connection; generation: number;
  onClose: () => void; reducedMotion: boolean; docked?: boolean;
}) {
  const { closing, requestClose, opacity, translateX } = useOverlayTransition(width, onClose, reducedMotion || docked);
  const [tab, setTab] = useState<(typeof tabs)[number]>('subagents');
  const { subagents, jobs } = strings.light;
  const tabLabels = { subagents, jobs, ...strings.agentPanelTabs };
  const { bottom } = useSafeAreaInsets();

  const panel = (
    <>
      <View style={styles.header}>
        <Text accessibilityRole="header" style={styles.heading}>{strings.agentPanel}</Text>
        <Pressable accessibilityRole="button" accessibilityLabel={strings.closeAgentPanel}
          onPress={() => requestClose()} style={styles.close}>
          <Icon name="right" size={18} color={colors.muted} />
        </Pressable>
      </View>
      <View accessibilityRole="tablist" style={styles.tabs}>
        {tabs.map((id) => {
          const selected = id === tab;
          return (
            <Pressable key={id} accessibilityRole="tab" accessibilityLabel={tabLabels[id]}
              accessibilityState={{ selected }} onPress={() => setTab(id)}
              style={({ pressed }) => [styles.tab, selected && styles.selectedTab, pressed && styles.pressed]}>
              <Text style={[styles.tabLabel, selected && styles.selectedLabel]}>{tabLabels[id]}</Text>
            </Pressable>
          );
        })}
      </View>
      <ScrollView key={tab} style={styles.flex} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        {(tab === 'subagents' || tab === 'jobs') &&
          <ActivityPanel activity={activity} group={tab} loadJobOutput={loadJobOutput} embedded />}
        {tab === 'folders' && (
          <Section title={strings.projectFolders}><FolderTree listDir={listDir} /></Section>
        )}
        {tab === 'git' && (!git ? (
          <Text style={styles.meta}>{git === null ? strings.gitUnavailable : strings.gitLoading}</Text>
        ) : (
          <Section title={`${strings.gitChanges} · ${git.changes.length}`}>
            {git.truncated && <Text style={styles.meta}>{strings.cut}</Text>}
            {!git.changes.length && <Text style={styles.meta}>{strings.noGitChanges}</Text>}
            {git.changes.map((change) => <ChangeRow key={`${change.status}:${change.path}`} change={change} />)}
          </Section>
        ))}
        {tab === 'previews' &&
          <PreviewsSection agentId={agentId} connection={connection} generation={generation} />}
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
function FolderTree({ listDir }: { listDir: ListDir }) {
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
            <View key={`f:${name}`} style={[styles.row, indent]}>
              <Icon name="file" size={14} color={colors.muted} />
              <Text numberOfLines={1} style={[styles.text, styles.flex]}>{name}</Text>
            </View>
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
  return level('', 0);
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
  heading: { flex: 1, color: colors.fg, fontSize: 18, ...font.extrabold },
  close: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  tabs: { flexDirection: 'row', marginHorizontal: 12, padding: 2, gap: 2, borderRadius: 12,
    backgroundColor: colors.well, borderWidth: 1, borderColor: colors.border },
  tab: { flexGrow: 1, flexShrink: 1, minWidth: 44, minHeight: 44, paddingHorizontal: 4, paddingVertical: 4,
    justifyContent: 'center', borderRadius: 8 },
  tabLabel: { color: colors.muted, fontSize: 12, ...font.semibold, textAlign: 'center' },
  selectedTab: { backgroundColor: colors.raised },
  selectedLabel: { color: colors.accent },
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
  flex: { flex: 1, minWidth: 0 },
  text: { color: colors.fg, ...font.regular, fontSize: 13 },
  status: { width: 14, ...font.monoBold, fontSize: 12 },
  code: { color: colors.muted, ...font.mono, fontSize: 12 },
}));
