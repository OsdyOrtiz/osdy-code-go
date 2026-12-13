import { useCallback } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';
import { RemoteError } from '../../connection';
import type { GitCommit } from '../../protocol';
import { colors, font, spacing, themedStyles, typeSize } from '../../ui/theme';
import { gitCopy } from './copy';
import { initials, isGitLog, layoutGraph, type GraphEdge } from './graph';
import { useGitRead, useGitSession, type GitScope } from './model';
import { ReadState, styles as gitStyles } from './ui';

const rowHeight = 30;
const laneWidth = 12;
// The panel is about 320 points wide; wider histories compress their lanes into this column instead of clipping.
const maxGraphWidth = 96;
const mid = rowHeight / 2;
/** Lane spacing that fits every lane, and every node, inside the graph column. */
const laneStep = (lanes: number) => Math.min(laneWidth, maxGraphWidth / lanes);
const laneX = (lane: number, step: number) => step / 2 + lane * step;
const laneColor = (lane: number) => {
  const palette = [colors.accent, colors.teal, colors.ok, colors.amber, colors.magenta, colors.brand, colors.danger, colors.warn];
  return palette[lane % palette.length];
};
// A switch, not a lookup: an unknown kind from a newer desktop, even `constructor`, falls back to muted.
function refColor(kind: string) {
  switch (kind) {
    case 'head': return colors.accent;
    case 'branch': return colors.ok;
    case 'remote': return colors.teal;
    case 'tag': return colors.amber;
    default: return colors.muted;
  }
}

function edgePath({ half, from, to }: GraphEdge, step: number) {
  const [y1, y2] = half === 'top' ? [0, mid] : [mid, rowHeight];
  const [x1, x2] = [laneX(from, step), laneX(to, step)];
  return x1 === x2 ? `M${x1} ${y1}V${y2}` : `M${x1} ${y1}C${x1} ${(y1 + y2) / 2} ${x2} ${(y1 + y2) / 2} ${x2} ${y2}`;
}

/** The desktop Git panel's commit graph over all refs, read once with `git_log` when the Git tab opens. */
export function CommitGraph({ scope, onOutdated }: { scope: GitScope; onOutdated: () => void }) {
  const t = gitCopy();
  const session = useGitSession(scope, onOutdated);
  const { wire } = session;
  const read = useCallback(async () => {
    const log = await wire.log({ scope: 'all', mode: 'full' });
    if (!isGitLog(log)) throw new RemoteError('bad_response');
    return { ...log, readAt: Date.now() / 1000 };
  }, [wire]);
  const page = useGitRead(session, read);
  const log = page.pending || page.error ? undefined : page.value;
  const rows = log ? layoutGraph(log.commits) : [];
  const lanes = Math.max(1, ...rows.flatMap(({ lane, edges }) => [lane, ...edges.map(({ to }) => to)]).map((lane) => lane + 1));
  const step = laneStep(lanes);
  return <>
    <ReadState {...page} />
    {log?.truncated && <Text style={styles.meta}>{t.truncated}</Text>}
    {log?.commits.length === 0 && <Text style={styles.meta}>{t.unborn}</Text>}
    {/* One contiguous column: a parent gap between rows would break the lines that join them. */}
    {!!log?.commits.length && <View testID="git-graph">
      {log.commits.map((commit, index) => <CommitRow key={commit.hash} commit={commit} {...rows[index]}
        step={step} width={lanes * step} age={t.ago(Math.max(0, log.readAt - commit.time))} />)}
    </View>}
  </>;
}

function CommitRow({ commit, lane, edges, step, width, age }: {
  commit: GitCommit; lane: number; edges: GraphEdge[]; step: number; width: number; age: string;
}) {
  const subject = commit.subject || commit.hash.slice(0, 7);
  const refs = [...commit.head ? [{ kind: 'head', name: 'HEAD' } as const] : [], ...commit.refs];
  return <View testID="git-graph-row" accessible style={styles.row}
    accessibilityLabel={[subject, ...refs.map(({ name }) => name), commit.author, age].join(', ')}>
    <Svg width={width} height={rowHeight}>
      {edges.map((edge, index) => <Path key={index} d={edgePath(edge, step)} stroke={laneColor(edge.color)} strokeWidth={Math.min(2, step / 3)}
        fill="none" strokeLinecap="round" />)}
      <Circle cx={laneX(lane, step)} cy={mid} r={Math.min(commit.head ? 5 : 4, step / 2)} fill={laneColor(lane)}
        stroke={commit.head ? colors.fg : colors.panel} strokeWidth={commit.head ? 2 : 1} />
    </Svg>
    <Text numberOfLines={1} ellipsizeMode="tail" style={styles.subject}>{subject}</Text>
    {!!refs.length && <View testID="git-graph-refs" style={styles.refs}>
      {refs.map(({ kind, name }, index) => <Text key={`${kind}:${name}:${index}`} numberOfLines={1} ellipsizeMode="middle"
        style={[gitStyles.chip, styles.ref, { color: refColor(kind) }]}>{name}</Text>)}
    </View>}
    <View style={styles.avatar}><Text style={styles.initials}>{initials(commit.author)}</Text></View>
    <Text style={styles.meta}>{age}</Text>
  </View>;
}

const styles = themedStyles(() => ({
  // A fixed height keeps each row's line segments meeting the next row's.
  row: { height: rowHeight, flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  subject: { flexGrow: 1, flexShrink: 1, flexBasis: 0, minWidth: 72, color: colors.fg, ...font.regular, fontSize: typeSize.small },
  // All badges share one bounded, clipped slot, so the subject always keeps its minimum width.
  refs: { flexDirection: 'row', flexShrink: 1, maxWidth: '40%', gap: 2, overflow: 'hidden' },
  ref: { flexShrink: 1, minWidth: 0 },
  avatar: { width: 20, height: 20, borderRadius: 10, alignItems: 'center', justifyContent: 'center',
    backgroundColor: colors.raised, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
  initials: { color: colors.fg, ...font.semibold, fontSize: 9 },
  meta: { color: colors.muted, ...font.regular, fontSize: typeSize.caption },
}));
