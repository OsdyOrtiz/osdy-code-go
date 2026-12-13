import { act } from 'react';
import { createRoot, type Root } from 'test-renderer';
import { Connection } from '../../connection';
import { feedback } from '../../feedback';
import type { GitOperation } from '../../protocol';
import { setLanguage, strings } from '../../strings';
import { AgentScreen } from '../AgentScreen';
import type { RemoteFrame } from '../remoteEvents';

jest.mock('react-native', () => {
  const { createElement } = jest.requireActual<typeof import('react')>('react');
  return {
    BackHandler: { addEventListener: () => ({ remove: jest.fn() }) },
    FlatList: (props: import('react-native').FlatListProps<unknown>) => createElement('FlatList', props,
      props.testID === 'git-patch' ? props.data && Array.from(props.data, (item, index) =>
        createElement('View', { key: index }, props.renderItem?.({ item, index, separators: {
          highlight: () => {}, unhighlight: () => {}, updateProps: () => {},
        } }))) : undefined),
    KeyboardAvoidingView: 'KeyboardAvoidingView', Modal: 'Modal',
    Pressable: 'Pressable', ScrollView: 'ScrollView', Text: 'Text', TextInput: 'TextInput', View: 'View',
    Platform: { OS: 'android' }, useWindowDimensions: () => ({ width: 392 }),
    Animated: { View: 'AnimatedView', Value: class { setValue() {} } },
    StyleSheet: { create: (styles: object) => styles, absoluteFill: {}, hairlineWidth: 1 },
  };
});
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ bottom: 0 }) }));
jest.mock('react-native-svg', () => ({ __esModule: true, default: 'Svg',
  Path: 'Path', Circle: 'Circle', Ellipse: 'Ellipse', Rect: 'Rect',
}));
jest.mock('../../features/composer', () => ({
  AttachmentTray: 'AttachmentTray', AttachSheet: () => null, ComposerBar: 'ComposerBar', ContextMeter: 'ContextMeter',
  ContextSheet: () => null, EffortSheet: () => null, ModelSheet: () => null, planPercent: () => undefined,
  useAttachments: () => ({ chips: [], uploadIds: [] }),
  useLiveComposer: () => ({ setSheet: () => {}, errorFor: () => undefined }),
}));
jest.mock('../../ui/Brand', () => ({ AnimatedLogo: 'AnimatedLogo' }));
jest.mock('../../ui/brand/PairingArt', () => ({ PairingSky: 'PairingSky', PulseRing: 'PulseRing' }));
jest.mock('../../ui/Spinner', () => ({ Spinner: 'Spinner' }));
jest.mock('../../ui/useReducedMotion', () => ({ useReducedMotion: () => true }));
const mockBiometrics = jest.fn();
jest.mock('../biometrics', () => ({ authenticateBiometrics: (...args: unknown[]) => mockBiometrics(...args) }));
jest.mock('../../feedback', () => ({ feedback: jest.fn() }));

class Socket {
  static current: Socket;
  onopen?: () => void;
  onmessage?: (message: { data: string }) => void;
  sent: { id: string; method: string; params?: Record<string, unknown> }[] = [];
  constructor() { Socket.current = this; }
  send(frame: string) { this.sent.push(JSON.parse(frame)); }
  receive(frame: object) { this.onmessage?.({ data: JSON.stringify(frame) }); }
  close() {}
}

const agentId = 'a3';
const realGit = {
  branch: 'main',
  changes: [
    { path: 'src/main.rs', status: 'modified', added: 3, removed: 1 },
    { path: 'logo.png', status: 'added' },
    { path: 'notes.md', status: 'untracked', added: 12, removed: 0 },
    { path: 'old.txt', status: 'deleted', added: 0, removed: 4 },
    { path: 'new/name.ts', status: 'renamed', added: 1, removed: 1 },
  ],
  futureField: 'ignore me',
};
const newGit = { branch: 'feat/x', changes: [{ path: 'README.md', status: 'modified', added: 2, removed: 0 }], truncated: true };

let root: Root;
let connection: Connection;
let socket: Socket;
const originalSocket = globalThis.WebSocket;
beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true, WebSocket: Socket });
  setLanguage('es');
  mockBiometrics.mockReset().mockResolvedValue('approved');
  root = createRoot({ textComponentTypes: ['Text'] });
  const listeners = new Set<(frame: RemoteFrame) => void>();
  connection = new Connection({ host: 'desktop.test', port: 1234 }, { token: 'test-token' }, {
    onEvent: (frame) => { for (const listener of listeners) listener(frame); },
  });
  connection.start();
  socket = Socket.current;
  socket.onopen?.();
  socket.receive({ id: '1', result: { device: { id: 'phone' }, desktop: { name: 'Test', version: '1' } } });
  act(() => root.render(<AgentScreen agentId={agentId} gone={false} status="connected"
    connection={connection} onDropDialog={jest.fn()} listen={(_, listener) => {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    }} />));
  expect(socket.sent[1]).toEqual({ id: '2', method: 'subscribe', params: { agentId } });
  socket.receive({ id: '2', result: {} });
});
afterEach(() => {
  act(() => root.unmount());
  connection.close();
  globalThis.WebSocket = originalSocket;
  setLanguage('es');
});

const nodes = (type: string) => root.container.queryAll((node) => node.type === type);
const texts = () => nodes('Text').map((node) => node.children.join(''));
const status = () => nodes('View').find((node) => node.props.testID === 'chat-status-strip');
const statusText = () => status()?.queryAll((node) => node.type === 'Text').map((node) => node.children.join(''));
const press = (label: string) => {
  const targets = nodes('Pressable').filter((node) => node.props.accessibilityLabel === label ||
    (!node.props.accessibilityLabel && node.queryAll((child) => child.type === 'Text' && child.children.join('') === label).length));
  expect(targets).toHaveLength(1);
  expect(targets[0].props.disabled).not.toBe(true);
  act(() => targets[0].props.onPress());
};
const emptyActivity = { subagents: [], jobs: [], todos: [] };
const snapshot = (fields: object, epoch = 2) => act(() => socket.receive({
  event: 'snapshot', data: {
    agentId, epoch, omitted: 0, items: [{ kind: 'user', text: 'Keep this message' }], activity: emptyActivity, ...fields,
  },
}));
const patch = (fields: object) => act(() => socket.receive({
  event: 'patch', data: { agentId, epoch: 2, from: 1, items: [], running: false, ...fields },
}));
const reply = (id: string, body: object) => act(async () => socket.receive({ id, ...body }));
const openTab = (tab: 'Git' | 'Carpetas') => {
  press(strings.openAgentPanel);
  press(tab);
};
const branchPill = () => nodes('View').find((node) => node.props.testID === 'branch-pill');
const changeRows = () => nodes('View').filter((node) => node.props.testID === 'git-change')
  .map((node) => node.queryAll((child) => child.type === 'Text').map((child) => child.children.join('')));
const sentAfterSubscribe = () => socket.sent.slice(2);

// An older desktop answers the graph's `git_log` with `unknown_method`; the tab falls back to the subscription rows.
const openLegacyGit = async () => {
  openTab('Git');
  expect(sentAfterSubscribe()).toEqual([{ id: '3', method: 'git_log', params: { agentId, scope: 'all', mode: 'full' } }]);
  await reply('3', { error: { code: 'unknown_method', message: 'git_log' } });
  expect(texts()).toContain('Actualiza Osdy Code Desktop para usar todas las herramientas de Git.');
  expect(texts()).not.toContain('Abrir herramientas de Git');
  expect(nodes('View').filter((node) => node.props.testID === 'git-graph-row')).toHaveLength(0);
};

const graphRows = () => nodes('View').filter((node) => node.props.testID === 'git-graph-row');
const rowTexts = (row: ReturnType<typeof graphRows>[number]) =>
  row.queryAll((node) => node.type === 'Text').map((node) => node.children.join(''));
const tip = 'c'.repeat(40);
const side = 'd'.repeat(40);
const base = 'e'.repeat(40);
const now = 1_700_000_000;
const graphLog = { scope: 'all', total: 3, commits: [
  { hash: tip, parents: [base, side], subject: 'Merge branch feature into main with a long subject', author: 'Ana María López',
    time: now - 2 * 3600, head: true, refs: [{ kind: 'branch', name: 'main' }, { kind: 'remote', name: 'origin/main' }], coauthors: [] },
  { hash: side, parents: [base], subject: 'Add feature', author: 'osdy', time: now - 3 * 86400, head: false,
    refs: [{ kind: 'tag', name: 'v1.2' }], coauthors: [] },
  { hash: base, parents: [], subject: '', author: 'Bea', time: now - 30, head: false, refs: [], coauthors: [] },
] };

test('the Git tab, not the default Activity tab, reads the real commit graph and draws connected lanes', async () => {
  jest.spyOn(Date, 'now').mockReturnValue(now * 1000);
  snapshot({ git: realGit });
  press(strings.openAgentPanel);
  expect(nodes('Text').filter((node) => node.props.accessibilityRole === 'header').map((node) => node.children.join('')))
    .toContain('Actividad');
  expect(sentAfterSubscribe()).toEqual([]);
  press('Git');
  expect(sentAfterSubscribe()).toEqual([{ id: '3', method: 'git_log', params: { agentId, scope: 'all', mode: 'full' } }]);
  expect(texts()).toEqual(expect.arrayContaining(['Gráfico de commits', 'Leyendo Git…', `${strings.gitChanges} · 5`,
    'Abrir herramientas de Git']));
  await reply('3', { result: graphLog });
  expect(texts()).not.toContain('Leyendo Git…');
  const rows = graphRows();
  expect(rows.map(rowTexts)).toEqual([
    ['Merge branch feature into main with a long subject', 'HEAD', 'main', 'origin/main', 'AM', '2 h'],
    ['Add feature', 'v1.2', 'O', '3 d'],
    ['eeeeeee', 'B', 'ahora'],
  ]);
  const subject = rows[0].queryAll((node) => node.type === 'Text')[0];
  expect(subject.props).toMatchObject({ numberOfLines: 1, ellipsizeMode: 'tail' });
  expect(rows[0].props.accessibilityLabel).toBe(
    'Merge branch feature into main with a long subject, HEAD, main, origin/main, Ana María López, 2 h');
  // Each row draws its node and the line segments that connect it to the rows above and below.
  const paths = rows.map((row) => row.queryAll((node) => node.type === 'Path').map((node) => node.props.d));
  expect(rows.map((row) => row.queryAll((node) => node.type === 'Circle'))).toEqual(rows.map(() => [expect.anything()]));
  expect(paths.map((row) => row.length)).toEqual([2, 4, 1]);
  const [mainLane, sideLane] = rows.map((row) => row.queryAll((node) => node.type === 'Circle')[0].props);
  expect(sideLane.cx).toBeGreaterThan(mainLane.cx);
  expect(sideLane.fill).not.toBe(mainLane.fill);
  expect(texts()).not.toContain('Simulado');
  jest.mocked(Date.now).mockRestore();
});

test('graph rows sit in one gapless column with bounded badges, and wide histories fit every lane', async () => {
  const parents = Array.from({ length: 12 }, (_, index) => index.toString(16).repeat(40));
  const octopus = { hash: tip, parents, subject: 'Octopus merge', author: 'Ana', time: now, head: true,
    refs: [{ kind: 'branch', name: 'main' }, { kind: 'remote', name: 'origin/main' }, { kind: 'constructor', name: 'future' }],
    coauthors: [] };
  const ends = parents.map((hash) => ({ hash, parents: [], subject: hash, author: 'Bea', time: now, head: false, refs: [], coauthors: [] }));
  snapshot({ git: realGit });
  openTab('Git');
  await reply('3', { result: { scope: 'all', total: 13, commits: [octopus, ...ends] } });
  const [graph] = nodes('View').filter((node) => node.props.testID === 'git-graph');
  expect(graph.children.map((child) => typeof child === 'string' ? child : child.props.testID))
    .toEqual(Array(13).fill('git-graph-row'));
  expect(graph.props.style).toBeUndefined();
  expect(graphRows().map((row) => row.props.style.height)).toEqual(Array(13).fill(30));
  // Twelve lanes compress into the column; no node or line is clipped.
  const svgs = graphRows().map((row) => row.queryAll((node) => node.type === 'Svg')[0].props);
  expect(new Set(svgs.map(({ width }) => width))).toEqual(new Set([96]));
  const nodeX = graphRows().map((row) => row.queryAll((node) => node.type === 'Circle')[0].props)
    .map(({ cx, r }) => [cx - r, cx + r]);
  for (const [left, right] of nodeX) {
    expect(left).toBeGreaterThanOrEqual(0);
    expect(right).toBeLessThanOrEqual(96);
  }
  const ends12 = graphRows()[0].queryAll((node) => node.type === 'Path')
    .map((node) => {
      const d: string = node.props.d;
      // The x where each line leaves the octopus row: `M x yV y2` or a curve ending in `x2 y2`.
      const numbers = d.match(/-?[\d.]+/g)!.map(Number);
      return d.includes('V') ? numbers[0] : numbers[numbers.length - 2];
    });
  expect(ends12).toHaveLength(12);
  expect(new Set(ends12).size).toBe(12);
  expect(Math.max(...ends12)).toBeLessThanOrEqual(96);
  // HEAD, main, origin/main and an unknown kind share one bounded slot; the subject keeps room.
  const [refs] = graphRows()[0].queryAll((node) => node.props.testID === 'git-graph-refs');
  expect(refs.props.style).toMatchObject({ maxWidth: '40%', flexShrink: 1, overflow: 'hidden' });
  expect(refs.queryAll((node) => node.type === 'Text').map((node) => node.children.join('')))
    .toEqual(['HEAD', 'main', 'origin/main', 'future']);
  const subject = graphRows()[0].queryAll((node) => node.type === 'Text')[0];
  expect(subject.children.join('')).toBe('Octopus merge');
  expect(subject.props.style.minWidth).toBeGreaterThanOrEqual(72);
});

test('the commit graph shows an empty repository honestly', async () => {
  snapshot({ git: realGit });
  openTab('Git');
  await reply('3', { result: { scope: 'all', total: 0, commits: [] } });
  expect(texts()).toContain('Todavía no hay commits');
  expect(graphRows()).toHaveLength(0);
  expect(texts()).toContain('Abrir herramientas de Git');
});

test.each([
  ['a desktop error', { error: { code: 'not_ready', message: 'busy' } }],
  ['a malformed reply', { result: { scope: 'all', total: 1, commits: [{ hash: tip, subject: 'x' }] } }],
])('the commit graph shows %s and retries the read', async (_, body) => {
  snapshot({ git: realGit });
  openTab('Git');
  await reply('3', body);
  expect(texts()).toContain('No se pudo leer Git en el escritorio.');
  expect(graphRows()).toHaveLength(0);
  expect(texts()).toContain('Abrir herramientas de Git');
  press('Reintentar lectura');
  expect(sentAfterSubscribe()[1]).toEqual({ id: '4', method: 'git_log', params: { agentId, scope: 'all', mode: 'full' } });
  await reply('4', { result: graphLog });
  expect(graphRows()).toHaveLength(3);
  expect(texts()).not.toContain('No se pudo leer Git en el escritorio.');
});

test('the commit graph reads again after Git tools close and after the HEAD branch changes', async () => {
  snapshot({ git: realGit });
  openTab('Git');
  await reply('3', { result: graphLog });
  press('Abrir herramientas de Git');
  expect(sentAfterSubscribe()[1]).toMatchObject({ id: '4', method: 'git_status' });
  press('Cerrar herramientas de Git');
  expect(sentAfterSubscribe()[2]).toEqual({ id: '5', method: 'git_log', params: { agentId, scope: 'all', mode: 'full' } });
  await reply('5', { result: graphLog });
  patch({ items: [{ kind: 'message', text: 'Same branch' }], git: realGit });
  expect(sentAfterSubscribe()).toHaveLength(3);
  patch({ from: 2, git: newGit });
  expect(sentAfterSubscribe()[3]).toEqual({ id: '6', method: 'git_log', params: { agentId, scope: 'all', mode: 'full' } });
  expect(socket.sent.filter(({ method }) => method === 'git_action')).toHaveLength(0);
});

test('the commit graph is localized in English', async () => {
  setLanguage('en');
  jest.spyOn(Date, 'now').mockReturnValue(now * 1000);
  snapshot({ git: realGit });
  openTab('Git');
  expect(texts()).toEqual(expect.arrayContaining(['Commit graph', 'Reading Git…']));
  await reply('3', { result: graphLog });
  expect(graphRows().map((row) => rowTexts(row).at(-1))).toEqual(['2h', '3d', 'now']);
  jest.mocked(Date.now).mockRestore();
});

test('a snapshot with git shows the real branch, changes with status letters and the change count on an older desktop', async () => {
  snapshot({ git: realGit });
  expect(statusText()).toEqual(['0 en curso', '±', '5', '0']);
  expect(status()?.props.accessibilityLabel).toContain('5 cambios en Git');
  await openLegacyGit();
  expect(texts()).toContain(`${strings.gitChanges} · 5`);
  expect(changeRows()).toEqual([
    ['M', 'src/main.rs', '+3', '−1'],
    ['A', 'logo.png'],
    ['?', 'notes.md', '+12', '−0'],
    ['D', 'old.txt', '+0', '−4'],
    ['R', 'new/name.ts', '+1', '−1'],
  ]);
  expect(texts()).not.toContain('ignore me');
  expect(texts()).not.toContain(strings.cut);
  expect(branchPill()?.props.accessibilityLabel).toBe('Rama: main');
  expect(branchPill()?.queryAll((node) => node.type === 'Text').map((node) => node.children.join(''))).toEqual(['main']);
  expect(texts()).not.toContain('Simulado');
});

test('a patch with git replaces it; a patch without git keeps it', async () => {
  snapshot({ git: realGit });
  await openLegacyGit();
  patch({ items: [{ kind: 'message', text: 'New message' }] });
  expect(changeRows()).toHaveLength(5);
  expect(statusText()).toEqual(['0 en curso', '±', '5', '0']);
  patch({ from: 2, git: newGit });
  expect(changeRows()).toEqual([['M', 'README.md', '+2', '−0']]);
  expect(texts()).toContain(strings.cut);
  expect(statusText()).toEqual(['0 en curso', '±', '1+', '0']);
  expect(branchPill()?.props.accessibilityLabel).toBe('Rama: feat/x');
  patch({ from: 2, agentId: 'other', git: realGit });
  patch({ from: 2, epoch: 3, git: realGit });
  expect(changeRows()).toHaveLength(1);
  expect(nodes('FlatList')[0].props.data[0]).toEqual({ kind: 'message', text: 'New message' });
});

test('a null branch outside a repository shows the no-branch state and no changes', async () => {
  snapshot({ git: realGit });
  await openLegacyGit();
  patch({ git: { branch: null, changes: [] } });
  expect(branchPill()?.props.accessibilityLabel).toBe('Sin rama');
  expect(texts()).toEqual(expect.arrayContaining(['Sin rama', `${strings.gitChanges} · 0`, 'Sin cambios.']));
  expect(statusText()).toEqual(['0 en curso', '±', '0', '0']);
});

test('a desktop without git support shows an honest unavailable state and no fake data', () => {
  snapshot({});
  expect(statusText()).toEqual(['0 en curso', '0']);
  expect(status()?.props.accessibilityLabel).toContain('Git no disponible en este escritorio.');
  openTab('Git');
  expect(texts().filter((text) => text === 'Git no disponible en este escritorio.')).toHaveLength(2);
  expect(changeRows()).toEqual([]);
  expect(texts()).not.toContain('Simulado');
  expect(texts()).not.toContain('feat/desktop-parity-ui');
  snapshot({ git: realGit }, 3);
  snapshot({}, 4);
  expect(changeRows()).toEqual([]);
  expect(statusText()).toEqual(['0 en curso', '0']);
});

const hash = 'a'.repeat(40);
const nextHash = 'b'.repeat(40);
const head = { branch: 'main', oid: hash, upstream: 'origin/main', ahead: 1, behind: 0, dirty: true };
const entries = [
  { path: 'both.ts', kind: 'tracked', index: 'M', worktree: 'M', staged: { added: 1, removed: 2 } },
  { path: 'new.ts', kind: 'untracked', index: '?', worktree: '?' },
];
const statusPage: { head: typeof head; entries: typeof entries; inProgress: GitOperation | null; lfs: boolean; nextCursor?: string } =
  { head, entries, inProgress: null, lfs: true };
const commit = (oid = hash, subject = 'First commit') => ({
  hash: oid, subject, author: 'Author', time: 1700000000, refs: [], head: oid === hash, parents: [], coauthors: [],
});
const last = () => socket.sent.at(-1)!;
const answer = (result: object) => reply(last().id, { result });
const reject = (code: string, message: string, data?: object) => reply(last().id, { error: { code, message, data } });
const actionCount = () => socket.sent.filter(({ method }) => method === 'git_action').length;
const expectLast = (method: string, params: object = {}) => expect(last()).toEqual({
  id: expect.any(String), method, params: { agentId, ...params },
});
const field = (label: string, value: string) => {
  const input = nodes('TextInput').find((node) => node.props.accessibilityLabel === label);
  expect(input).toBeDefined();
  act(() => input!.props.onChangeText(value));
};
const openGit = async (page = statusPage) => {
  setLanguage('en');
  snapshot({ git: realGit });
  openTab('Git');
  press('Open Git tools');
  expectLast('git_status');
  await answer(page);
};
const pressAsync = async (label: string) => { await act(async () => press(label)); };
const confirm = () => pressAsync('Confirm');

test('Git shows split status groups, restarts an invalid cursor, and opens a colored patch by side', async () => {
  await openGit({ ...statusPage, nextCursor: 'status-2' });
  expect(texts()).toEqual(expect.arrayContaining(['Staged · 1', 'Unstaged · 1', 'Untracked · 1', 'both.ts', 'new.ts']));
  press('Load more changes');
  expectLast('git_status', { cursor: 'status-2' });
  await reject('bad_request', 'Stale cursor');
  expectLast('git_status');
  await answer(statusPage);
  press('View staged diff: both.ts');
  expectLast('git_diff', { path: 'both.ts', mode: 'staged' });
  await answer({ kind: 'text', patch: '--- a/both.ts\n+++ b/both.ts\n@@ -1 +1 @@\n-before\n+after\n' });
  const removed = nodes('Text').find((node) => node.children.join('') === '-before');
  const added = nodes('Text').find((node) => node.children.join('') === '+after');
  expect(removed?.props.style.at(-1).color).toBeDefined();
  expect(added?.props.style.at(-1).color).toBeDefined();
  expect(added?.props.style.at(-1).color).not.toBe(removed?.props.style.at(-1).color);
  press('Against HEAD');
  expectLast('git_diff', { path: 'both.ts', mode: 'head' });
  await answer({ kind: 'binary' });
  expect(texts()).toContain('Binary differences cannot be shown as text.');
});

test('stage and unstage send literal paths without biometrics and refresh status without waiting for patch.git', async () => {
  await openGit();
  press('Stage new.ts');
  expectLast('git_action', { op: 'stage', paths: ['new.ts'] });
  await answer({});
  expectLast('git_status');
  await answer(statusPage);
  press('Unstage both.ts');
  expectLast('git_action', { op: 'unstage', paths: ['both.ts'] });
  await answer({});
  expectLast('git_status');
  expect(mockBiometrics).not.toHaveBeenCalled();
});

test('commit sends summary and description; commit+push confirms and authenticates', async () => {
  await openGit();
  field('Commit summary', 'Ship Git');
  field('Description', 'Details');
  press('Commit');
  expectLast('git_action', { op: 'commit', summary: 'Ship Git', description: 'Details' });
  expect(mockBiometrics).not.toHaveBeenCalled();
  await answer({});
  await answer(statusPage);
  field('Commit summary', 'Ship again');
  press('Commit + push');
  expect(actionCount()).toBe(1);
  await confirm();
  expect(mockBiometrics).toHaveBeenCalledTimes(1);
  expectLast('git_action', { op: 'commit_push', summary: 'Ship again' });
  await reject('git_failed', 'Push rejected', { completed: 'commit' });
  expect(texts()).toEqual(expect.arrayContaining(['Git action failed', 'Push rejected', 'The commit was created. Retry only the push.']));
  expectLast('git_status');
  await answer(statusPage);
  expect(nodes('TextInput').find((node) => node.props.accessibilityLabel === 'Commit summary')?.props.value).toBe('');
});

const branch = { name: 'feature', sha: 'a123456', subject: 'First', current: false, upstream: null, ahead: 0, behind: 0, gone: false };
const openRefs = async () => {
  press('Refs');
  expectLast('git_refs', { kind: 'branches' });
  await answer({ kind: 'branches', entries: [branch] });
};

test('creates a branch at the full HEAD and switches branches without biometric prompts', async () => {
  await openGit();
  await openRefs();
  press('New branch');
  field('Branch name', 'next');
  press('Create branch');
  expectLast('git_action', { op: 'create_branch', name: 'next', at: hash, checkout: true });
  await answer({});
  const latestReads = socket.sent.slice(-2).map(({ method, params }) => [method, params]);
  expect(latestReads).toEqual(expect.arrayContaining([['git_status', { agentId }], ['git_refs', { agentId, kind: 'branches' }]]));
  for (const frame of socket.sent.slice(-2)) {
    await reply(frame.id, { result: frame.method === 'git_status' ? statusPage : { kind: 'branches', entries: [branch] } });
  }
  press('Switch to feature');
  expectLast('git_action', { op: 'switch_branch', branch: 'feature' });
  expect(mockBiometrics).not.toHaveBeenCalled();
});

test('paginates history, opens commit details, and requests commit diffs by full hash', async () => {
  await openGit();
  press('History');
  expectLast('git_log', { scope: 'head', mode: 'full' });
  await answer({ scope: 'head', total: 2, commits: [commit()], nextCursor: 'log-2' });
  press('Load more commits');
  expectLast('git_log', { scope: 'head', mode: 'full', cursor: 'log-2' });
  await answer({ scope: 'head', total: 2, commits: [commit(nextHash, 'Earlier commit')] });
  expect(texts()).toEqual(expect.arrayContaining(['First commit', 'Earlier commit']));
  press('Earlier commit');
  expectLast('git_commit', { commit: nextHash });
  await answer({ hash: nextHash, message: 'Earlier commit\n\nFull message', files: [{ path: 'gone.ts', status: 'D' }] });
  expect(texts()).toContain('Earlier commit\n\nFull message');
  press('gone.ts');
  expectLast('git_diff', { path: 'gone.ts', mode: 'commit', commit: nextHash });
});

test('a conflict refreshes changes and offers continue or abort only for a live operation', async () => {
  await openGit({ ...statusPage, inProgress: 'merge' });
  expect(texts()).toContain('Merge in progress');
  press('Continue operation');
  expectLast('git_action', { op: 'continue', operation: 'merge' });
  expect(mockBiometrics).not.toHaveBeenCalled();
  await reject('git_conflict', 'Merge stopped with conflicts.', { inProgress: 'merge', hasConflicts: true });
  expect(texts()).toEqual(expect.arrayContaining(['Git conflicts', 'Merge stopped with conflicts.']));
  expectLast('git_status');
  await answer({ ...statusPage, inProgress: 'merge' });
  press('Abort operation');
  await confirm();
  expectLast('git_action', { op: 'abort', operation: 'merge' });
  await answer({});
  await answer(statusPage);
  expect(texts()).not.toContain('Merge in progress');
});

async function refs(kind: string, label: string, entries: object[]) {
  await openRefs();
  press(label);
  expectLast('git_refs', { kind });
  await answer({ kind, entries });
}
const stash = { name: 'stash@{0}', hash, branch: 'main', message: 'saved' };
const worktree = { path: '/repo-feature', head: hash, branch: 'feature', main: false, current: false,
  detached: false, bare: false, locked: false, prunable: false, status: { changed: 0 } };
const syncTab = async () => press('Sync');
const showCommit = async () => {
  press('History');
  await answer({ scope: 'head', total: 1, commits: [commit()] });
  press('First commit');
  await answer({ hash, message: 'First commit', files: [] });
};
const destructive: Array<{
  label: string; params: object; target: string; prepare?: () => Promise<void>;
  operation?: 'rebase'; preview?: boolean;
}> = [
  { label: 'Discard staged changes in both.ts', params: { op: 'discard', path: 'both.ts', side: 'staged' }, target: 'both.ts' },
  { label: 'Discard changes in new.ts', params: { op: 'discard', path: 'new.ts', side: 'unstaged' }, target: 'new.ts' },
  { label: 'Commit', params: { op: 'commit', summary: 'First commit', amend: true }, target: 'First commit', prepare: async () => {
    press('Amend HEAD');
    expectLast('git_commit');
    await answer({ hash, message: 'First commit', files: [] });
  } },
  { label: 'Commit + push', params: { op: 'commit_push', summary: 'Publish' }, target: 'origin/main',
    prepare: async () => field('Commit summary', 'Publish') },
  { label: 'Create stash', params: { op: 'stash_push', message: 'WIP' }, target: 'main', prepare: async () => {
    press('Stash changes');
    field('Stash message', 'WIP');
  } },
  ...(['pop', 'drop'] as const).map((op) => ({ label: `${op === 'pop' ? 'Pop' : 'Drop'} stash@{0}`,
    params: { op: `stash_${op}`, name: stash.name, hash }, target: stash.name, prepare: () => refs('stashes', 'Stashes', [stash]) })),
  { label: 'Pull · rebase', params: { op: 'pull', mode: 'rebase' }, target: 'origin/main', prepare: syncTab },
  { label: 'Push', params: { op: 'push' }, target: 'origin/main', prepare: syncTab },
  { label: 'Delete branch feature', params: { op: 'delete_branch', branch: 'feature' }, target: 'feature', prepare: openRefs },
  ...(['push', 'delete'] as const).map((op) => ({ label: `${op === 'push' ? 'Push' : 'Delete'} tag v1`,
    params: { op: `${op}_tag`, tag: 'v1' }, target: 'v1', prepare: () => refs('tags', 'Tags', [{ ...branch, name: 'v1' }]) })),
  ...(['keep_changes', 'discard_changes'] as const).map((mode) => ({
    label: mode === 'keep_changes' ? 'Reset · keep changes' : 'Reset · discard changes',
    params: { op: 'reset', commit: hash, mode }, target: hash, prepare: showCommit,
  })),
  { label: 'Save subject', params: { op: 'reword', subject: 'A new subject' }, target: 'A new subject', prepare: async () => {
    await showCommit();
    press('Reword HEAD');
    field('New subject', 'A new subject');
  } },
  { label: 'Add remote', params: { op: 'add_remote', name: 'backup', url: 'https://example.test/repo.git' },
    target: 'https://example.test/repo.git', prepare: async () => {
      await refs('remotes', 'Remotes', []);
      press('New remote');
      field('Remote name', 'backup');
      field('Remote URL', 'https://example.test/repo.git');
    } },
  ...(['push', 'prune'] as const).map((operation) => ({ label: `LFS ${operation}`, params: { op: 'lfs', action: operation },
    target: 'main', prepare: syncTab })),
  { label: 'Continue operation', params: { op: 'continue', operation: 'rebase' }, target: 'Rebase', operation: 'rebase' },
  { label: 'Abort operation', params: { op: 'abort', operation: 'rebase' }, target: 'Rebase', operation: 'rebase' },
  { label: 'Remove worktree /repo-feature', params: { op: 'remove_worktree', path: '/repo-feature' },
    target: worktree.path, prepare: () => refs('worktrees', 'Worktrees', [worktree]) },
  { label: 'Review worktree prune', params: { op: 'prune_worktrees', entries: ['stale metadata'] }, target: 'stale metadata',
    prepare: () => refs('worktrees', 'Worktrees', []), preview: true },
];

test.each(destructive)('$label confirms the target, then requires successful biometrics before sending', async ({
  label, params, target, prepare, operation, preview,
}) => {
  await openGit({ ...statusPage, inProgress: operation ?? null });
  await prepare?.();
  const selectAction = async () => {
    press(label);
    if (preview) {
      expectLast('git_refs', { kind: 'worktree_prune' });
      await answer({ kind: 'worktree_prune', entries: ['stale metadata'] });
    }
    const dialog = nodes('View').find((node) => node.props.accessibilityViewIsModal &&
      node.queryAll((child) => child.props.accessibilityLabel === 'Confirm').length);
    expect(dialog?.queryAll((child) => child.type === 'Text').map((child) => child.children.join('')).join('\n')).toContain(target);
    expect(actionCount()).toBe(0);
  };
  await selectAction();
  press('Cancel');
  expect(mockBiometrics).not.toHaveBeenCalled();
  expect(actionCount()).toBe(0);
  await selectAction();
  mockBiometrics.mockResolvedValueOnce('failed');
  await confirm();
  expect(texts()).toContain('Biometric authentication did not succeed.');
  expect(actionCount()).toBe(0);
  await selectAction();
  let approve!: (result: string) => void;
  mockBiometrics.mockImplementationOnce(() => new Promise<string>((resolve) => { approve = resolve; }));
  press('Confirm');
  expect(mockBiometrics).toHaveBeenCalledTimes(2);
  expect(actionCount()).toBe(0);
  await act(async () => approve('approved'));
  expect(actionCount()).toBe(1);
  expectLast('git_action', params);
});

test('closing Git during biometric authentication prevents the approved action from being sent', async () => {
  await openGit();
  press('Discard staged changes in both.ts');
  let approve!: (result: string) => void;
  mockBiometrics.mockImplementationOnce(() => new Promise<string>((resolve) => { approve = resolve; }));
  press('Confirm');
  expect(mockBiometrics).toHaveBeenCalledTimes(1);
  press('Close Git tools');
  await act(async () => approve('approved'));
  expect(actionCount()).toBe(0);
  expect(nodes('Modal')).toHaveLength(0);
});

test('worktree prune never confirms a truncated or paged dry-run list', async () => {
  await openGit();
  await refs('worktrees', 'Worktrees', []);
  for (const flag of [{ truncated: true }, { nextCursor: 'prune-2' }]) {
    press('Review worktree prune');
    expectLast('git_refs', { kind: 'worktree_prune' });
    await answer({ kind: 'worktree_prune', entries: ['stale metadata'], ...flag });
    expect(texts()).toContain('The full prune list is not available. Nothing was pruned.');
    expect(nodes('Pressable').some((node) => node.props.accessibilityLabel === 'Confirm')).toBe(false);
    expect(actionCount()).toBe(0);
    expect(mockBiometrics).not.toHaveBeenCalled();
  }
});

test('stage-all distinguishes tracked edits from untracked paths; generating a message does not commit', async () => {
  await openGit();
  const actions = [
    ['Stage all tracked', { op: 'stage_tracked' }], ['Unstage all', { op: 'unstage_all' }],
    ['Stage all untracked', { op: 'stage', paths: ['new.ts'] }],
  ] as const;
  for (const [label, params] of actions) {
    press(label);
    expectLast('git_action', params);
    await answer({});
    expectLast('git_status');
    await answer(statusPage);
  }
  press('Generate message');
  expectLast('git_action', { op: 'generate_commit_message' });
  await answer({ summary: 'Generated', description: 'Overview' });
  expectLast('git_status');
  await answer(statusPage);
  expect(nodes('TextInput').filter((node) => ['Commit summary', 'Description'].includes(node.props.accessibilityLabel))
    .map((node) => node.props.value)).toEqual(['Generated', 'Overview']);
  expect(actionCount()).toBe(4);
  expect(mockBiometrics).not.toHaveBeenCalled();
});

test('sync sends fetch, non-rebase pull modes and read-side LFS actions without biometrics', async () => {
  await openGit();
  press('Sync');
  const actions = [
    ['Fetch all', { op: 'fetch' }], ['Pull · merge', { op: 'pull', mode: 'merge' }],
    ['Pull · fast-forward only', { op: 'pull', mode: 'ff_only' }],
    ['LFS checkout', { op: 'lfs', action: 'checkout' }], ['LFS pull', { op: 'lfs', action: 'pull' }],
  ] as const;
  for (const [label, params] of actions) {
    press(label);
    expectLast('git_action', params);
    if (label === 'LFS pull') {
      await reject('unsupported', 'git-lfs not installed');
      expect(texts()).toContain('This Git action is not supported on the desktop.');
    } else await answer({});
    expectLast('git_status');
    await answer(statusPage);
  }
  expect(mockBiometrics).not.toHaveBeenCalled();
});

test('history can ask the agent to explain a commit without making a Git mutation', async () => {
  await openGit();
  await showCommit();
  jest.mocked(feedback).mockClear();
  press('Explain with agent');
  expectLast('prompt', { text: `Explain commit ${hash} ("First commit") in this repository: what it changes and why. Read it with \`git show ${hash}\` and the code around it. Don't change any files.` });
  expect(feedback).not.toHaveBeenCalled();
  await answer({});
  // The accepted send gives its feedback once (S5).
  expect(jest.mocked(feedback).mock.calls).toEqual([['send']]);
  expect(actionCount()).toBe(0);
  expect(mockBiometrics).not.toHaveBeenCalled();
  expect(nodes('Modal')).toHaveLength(0);
});

test.each([
  ['es', 'Rama: main', 'Sin rama', 'Git no disponible en este escritorio.'],
  ['en', 'Branch: main', 'No branch', 'Git is not available on this desktop.'],
] as const)('the %s branch pill localizes its states', (lang, named, none, unavailable) => {
  setLanguage(lang);
  snapshot({ git: realGit });
  press(strings.openAgentPanel);
  expect(branchPill()?.props.accessibilityLabel).toBe(named);
  patch({ git: { branch: null, changes: [] } });
  expect(branchPill()?.props.accessibilityLabel).toBe(none);
  snapshot({}, 3);
  expect(branchPill()?.props.accessibilityLabel).toBe(unavailable);
});

test('Carpetas lists the root on open and expands a folder with the joined path', async () => {
  snapshot({ git: realGit });
  openTab('Carpetas');
  expect(sentAfterSubscribe()).toEqual([{ id: '3', method: 'list_dir', params: { agentId, path: '' } }]);
  expect(texts()).toContain('Cargando carpeta…');
  await reply('3', { result: { entries: [
    { name: 'crates', kind: 'dir' }, { name: 'docs', kind: 'dir' }, { name: 'Cargo.toml', kind: 'file' },
  ] } });
  expect(texts()).not.toContain('Cargando carpeta…');
  const order = texts();
  expect(order.indexOf('crates')).toBeLessThan(order.indexOf('docs'));
  expect(order.indexOf('docs')).toBeLessThan(order.indexOf('Cargo.toml'));
  expect(sentAfterSubscribe()).toHaveLength(1);

  press('crates');
  expect(sentAfterSubscribe()[1]).toEqual({ id: '4', method: 'list_dir', params: { agentId, path: 'crates' } });
  await reply('4', { result: { entries: [{ name: 'core', kind: 'dir' }, { name: 'lib.rs', kind: 'file' }], truncated: true } });
  expect(texts()).toEqual(expect.arrayContaining(['core', 'lib.rs', strings.cut]));
  press('core');
  expect(sentAfterSubscribe()[2]).toEqual({ id: '5', method: 'list_dir', params: { agentId, path: 'crates/core' } });

  // Collapsing hides the children; expanding again reuses the listing.
  press('crates');
  expect(texts()).not.toContain('lib.rs');
  press('crates');
  expect(texts()).toContain('lib.rs');
  expect(sentAfterSubscribe()).toHaveLength(3);
});

test.each([
  ['not_found', { error: { code: 'not_found', message: 'gone' } }, 'Esta carpeta ya no existe.'],
  ['not_ready', { error: { code: 'not_ready', message: 'too large' } }, 'Carpeta demasiado grande para mostrarla.'],
  ['bad_request', { error: { code: 'bad_request', message: 'bad path' } }, 'No se pudo cargar la carpeta.'],
  ['a malformed reply', { result: { entries: [{ name: 'x', kind: 'link' }] } }, 'No se pudo cargar la carpeta.'],
  ['an old desktop', { error: { code: 'unknown_method', message: 'list_dir' } }, 'Carpetas no disponibles en este escritorio.'],
])('Carpetas shows the %s state', async (_, body, message) => {
  snapshot({ git: realGit });
  openTab('Carpetas');
  await reply('3', body);
  expect(texts()).toContain(message);
  expect(texts()).not.toContain('Cargando carpeta…');
  expect(texts()).not.toContain('src');
});

test('a folder error stays on that folder; the rest of the tree keeps working', async () => {
  snapshot({ git: realGit });
  openTab('Carpetas');
  await reply('3', { result: { entries: [{ name: 'gone', kind: 'dir' }, { name: 'empty', kind: 'dir' }] } });
  press('gone');
  await reply('4', { error: { code: 'not_found', message: 'gone' } });
  expect(texts()).toEqual(expect.arrayContaining(['gone', 'empty', 'Esta carpeta ya no existe.']));
  press('empty');
  await reply('5', { result: { entries: [] } });
  expect(texts()).toContain('Carpeta vacía.');
});

test('a nested file opens a two-axis read-only preview, then returns to the open tree', async () => {
  snapshot({});
  openTab('Carpetas');
  await reply('3', { result: { entries: [{ name: 'docs', kind: 'dir' }] } });
  press('docs');
  await reply('4', { result: { entries: [{ name: 'notes.txt', kind: 'file' }] } });
  press('notes.txt');
  expect(sentAfterSubscribe()[2]).toEqual({ id: '5', method: 'read_file', params: { agentId, path: 'docs/notes.txt' } });
  const [viewer] = nodes('Modal').filter((node) => node.props.visible);
  const previewTexts = () => nodes('Modal').find((node) => node.props.visible)
    ?.queryAll((node) => node.type === 'Text').map((node) => node.children.join(''));
  expect(previewTexts()).toEqual(expect.arrayContaining(['docs/notes.txt', 'Cargando archivo…']));
  await reply('5', { result: { kind: 'text', text: 'hello\n  again\n', size: 14 } });
  expect(previewTexts()).toContain('hello\n  again\n');
  expect(previewTexts()).not.toContain('Cargando archivo…');
  const [loaded] = nodes('Modal').filter((node) => node.props.visible);
  const scrolls = loaded.queryAll((node) => node.type === 'ScrollView');
  expect(scrolls.map(({ props }) => !!props.horizontal).sort()).toEqual([false, true]);
  expect(loaded.queryAll((node) => node.type === 'TextInput')).toHaveLength(0);
  act(() => viewer.props.onRequestClose());
  expect(previewTexts()).toBeUndefined();
  expect(texts()).toContain('notes.txt');
  expect(sentAfterSubscribe()).toHaveLength(3);
});

test.each([
  ['a truncated file', { result: { kind: 'text', text: 'prefix', size: 200_000, truncated: true } },
    'Vista previa recortada. Solo se muestra el comienzo del archivo.', 'prefix'],
  ['a binary file', { result: { kind: 'binary', size: 3261 } },
    'Este archivo es binario y no se puede mostrar como texto.', undefined],
  ['a missing file', { error: { code: 'not_found', message: 'gone' } },
    'Este archivo ya no está disponible.', undefined],
  ['an old desktop', { error: { code: 'unknown_method', message: 'read_file' } },
    'Actualiza Osdy Code Desktop para leer archivos.', undefined],
  ['an unreadable file', { error: { code: 'not_ready', message: 'cannot read' } },
    'No se pudo leer el archivo.', undefined],
])('the file viewer handles %s', async (_, body, message, content) => {
  snapshot({});
  openTab('Carpetas');
  await reply('3', { result: { entries: [{ name: 'notes.txt', kind: 'file' }] } });
  press('notes.txt');
  expect(sentAfterSubscribe()[1]).toEqual({ id: '4', method: 'read_file', params: { agentId, path: 'notes.txt' } });
  await reply('4', body);
  const [viewer] = nodes('Modal').filter((node) => node.props.visible);
  const copy = viewer.queryAll((node) => node.type === 'Text').map((node) => node.children.join(''));
  expect(copy).toContain(message);
  expect(copy).not.toContain('Cargando archivo…');
  const scrolls = viewer.queryAll((node) => node.type === 'ScrollView');
  if (content) expect(copy).toContain(content);
  else expect(scrolls).toHaveLength(0);
  press('Cerrar archivo');
  expect(nodes('Modal').filter((node) => node.props.visible)).toHaveLength(0);
  expect(texts()).toContain('notes.txt');
  expect(sentAfterSubscribe()).toHaveLength(2);
});
