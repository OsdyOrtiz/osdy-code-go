// Replace this simulated source with protocol events when the desktop exposes them.
export type ActivitySubagent = {
  kind: 'subagent';
  id: string;
  name: string;
  role: string;
  status: 'running' | 'done' | 'failed';
  elapsedMs: number;
  lastStep: string;
  model: string;
  lastOutputLines: readonly string[];
};

export type ActivityJob = {
  kind: 'job';
  id: string;
  command: string;
  cwd: string;
  startedAtMs: number;
  elapsedMs: number;
  lastOutputLines: readonly string[];
} & ({ status: 'running'; exitCode: null } | { status: 'exited'; exitCode: number });

export type ActivityItem = ActivitySubagent | ActivityJob;
export type ActivitySnapshot = {
  subagents: readonly ActivitySubagent[];
  jobs: readonly ActivityJob[];
};
export type ActivitySource = {
  getSnapshot: () => ActivitySnapshot;
  subscribe: (listener: () => void) => () => void;
};

const second = 1000;

function snapshotAt(startedAtMs: number, elapsedMs: number): ActivitySnapshot {
  const agentDone = elapsedMs >= 6 * second;
  const jobExited = elapsedMs >= 12 * second;
  const job = {
    kind: 'job',
    id: 'test',
    command: 'npm test',
    cwd: '/workspace/OsdyCodeGo',
    startedAtMs: startedAtMs - 41 * second,
    elapsedMs: 41 * second + Math.min(elapsedMs, 12 * second),
  } as const;

  return {
    subagents: [
      {
        kind: 'subagent',
        id: 'screens',
        name: 'src/screens',
        role: 'explore',
        status: agentDone ? 'done' : 'running',
        elapsedMs: 62 * second + Math.min(elapsedMs, 6 * second),
        model: 'GPT-5',
        lastStep: 'src/screens/AgentScreen.tsx',
        lastOutputLines: agentDone ? ['src/screens/AgentScreen.tsx', 'src/screens/DesktopScreen.tsx'] : [],
      },
      {
        kind: 'subagent',
        id: 'insets',
        name: 'App.tsx',
        role: 'verify',
        status: 'done',
        elapsedMs: 37 * second,
        model: 'GPT-5',
        lastStep: 'App.tsx',
        lastOutputLines: ['SafeAreaView'],
      },
    ],
    jobs: [jobExited
      ? { ...job, status: 'exited', exitCode: 1, lastOutputLines: ['FAIL src/screens/AgentScreen.test.tsx'] }
      : { ...job, status: 'running', exitCode: null, lastOutputLines: ['RUN  src/screens/AgentScreen.test.tsx'] }],
  };
}

export function createActivitySource(): ActivitySource {
  const startedAtMs = Date.now();
  const listeners = new Set<() => void>();
  let snapshot = snapshotAt(startedAtMs, 0);
  let elapsedMs = 0;
  let timer: ReturnType<typeof setInterval> | undefined;

  function stopTimer() {
    if (timer !== undefined) clearInterval(timer);
    timer = undefined;
  }

  function hasRunningItems() {
    return snapshot.subagents.some(({ status }) => status === 'running')
      || snapshot.jobs.some(({ status }) => status === 'running');
  }

  function refresh() {
    const next = Math.floor((Date.now() - startedAtMs) / second) * second;
    if (next <= elapsedMs) return;
    elapsedMs = next;
    snapshot = snapshotAt(startedAtMs, elapsedMs);
    if (!hasRunningItems()) stopTimer();
    for (const listener of listeners) listener();
  }

  return {
    getSnapshot: () => snapshot,
    subscribe(listener) {
      listeners.add(listener);
      if (timer === undefined && hasRunningItems()) {
        timer = setInterval(refresh, second);
        refresh();
      }
      return () => {
        listeners.delete(listener);
        if (listeners.size === 0) stopTimer();
      };
    },
  };
}
