// Replace these simulated samples when the desktop exposes the file tree and Git details.
export type PreviewFolderEntry = { name: string; kind: 'folder' | 'file'; depth: number };
export type PreviewGitChange = { path: string; status: 'M' | 'A' | 'D'; added: number; removed: number };

export const projectFoldersPreview: readonly PreviewFolderEntry[] = [
  { name: 'src', kind: 'folder', depth: 0 },
  { name: 'screens', kind: 'folder', depth: 1 },
  { name: 'ui', kind: 'folder', depth: 1 },
  { name: 'assets', kind: 'folder', depth: 0 },
  { name: 'docs', kind: 'folder', depth: 0 },
  { name: 'package.json', kind: 'file', depth: 0 },
  { name: 'README.md', kind: 'file', depth: 0 },
];

export const branchPreview = 'feat/desktop-parity-ui';

export const gitChangesPreview: readonly PreviewGitChange[] = [
  { path: 'src/screens/AgentScreen.tsx', status: 'M', added: 42, removed: 18 },
  { path: 'src/ui/TabBar.tsx', status: 'M', added: 6, removed: 2 },
  { path: 'src/preview/project.ts', status: 'A', added: 24, removed: 0 },
];
