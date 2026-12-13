import type { GitCommit, GitLog } from '../../protocol';

/**
 * One line segment in a commit's row. `top` runs from the row's top edge to the node's height,
 * `bottom` from the node's height to the row's bottom edge. `color` is a lane index.
 */
export type GraphEdge = { half: 'top' | 'bottom'; from: number; to: number; color: number };
export type GraphRow = { lane: number; edges: GraphEdge[] };

const segment = (half: GraphEdge['half'], from: number, to: number): GraphEdge =>
  // A diagonal belongs to the side branch, which sits in the higher lane.
  ({ half, from, to, color: Math.max(from, to) });

function freeLane(lanes: (string | null)[]) {
  const index = lanes.indexOf(null);
  return index < 0 ? lanes.length : index;
}

/**
 * Lanes for commits in topological order, newest first (`git_log`). Each lane waits for the
 * commit it points to; a parent beyond the loaded page keeps its line running to the bottom.
 */
export function layoutGraph(commits: GitCommit[]): GraphRow[] {
  const lanes: (string | null)[] = [];
  return commits.map(({ hash, parents }) => {
    const known = lanes.includes(hash);
    const lane = known ? lanes.indexOf(hash) : freeLane(lanes);
    const top: GraphEdge[] = [];
    const through: GraphEdge[] = [];
    lanes.forEach((waiting, index) => {
      if (waiting === hash) top.push(segment('top', index, lane));
      else if (waiting !== null) {
        top.push(segment('top', index, index));
        through.push(segment('bottom', index, index));
      }
    });
    for (let index = 0; index < lanes.length; index++) if (lanes[index] === hash) lanes[index] = null;
    const down = parents.map((parent, index) => {
      let target = lanes.indexOf(parent);
      if (target < 0) {
        target = index === 0 && lanes[lane] == null ? lane : freeLane(lanes);
        lanes[target] = parent;
      }
      return segment('bottom', lane, target);
    });
    while (lanes.length && lanes[lanes.length - 1] === null) lanes.pop();
    return { lane, edges: [...top, ...through, ...down] };
  });
}

/** Up to two initials from the author's name; the desktop's avatars are not part of the protocol. */
export function initials(author: string) {
  const letters = author.trim().split(/\s+/).filter(Boolean).slice(0, 2).map((word) => Array.from(word)[0].toLocaleUpperCase());
  return letters.join('') || '?';
}

const isStrings = (value: unknown) => Array.isArray(value) && value.every((item) => typeof item === 'string');

/** The graph draws from parents and times, so a reply without them is malformed. */
export function isGitLog(log: GitLog | undefined): log is GitLog {
  return typeof log?.total === 'number' && Array.isArray(log.commits) && log.commits.every((commit) => commit &&
    typeof commit.hash === 'string' && isStrings(commit.parents) && typeof commit.subject === 'string' &&
    typeof commit.author === 'string' && typeof commit.time === 'number' && Array.isArray(commit.refs) &&
    commit.refs.every((ref) => ref && typeof ref.name === 'string'));
}
