// Secure store keys allow only letters, digits, '.', '-' and '_'.
const keyFor = (desktopId: string) => `workspace.${desktopId.replace(/[^A-Za-z0-9._-]/g, '_')}`;
let pendingWrite = Promise.resolve();

// Required lazily like the theme store: suites with hand-built React Native mocks cannot load the native store.
const secureStore = () => require('expo-secure-store') as typeof import('expo-secure-store');

async function load(key: string): Promise<string | undefined> {
  try {
    return await secureStore().getItemAsync(key) ?? undefined;
  } catch {
    return undefined;
  }
}

function save(key: string, value: string): Promise<void> {
  // Keep rapid selections in tap order even if native writes take different amounts of time.
  pendingWrite = pendingWrite.then(() => secureStore().setItemAsync(key, value)).catch(() => {});
  return pendingWrite;
}

/** The workspace last chosen on this desktop, if any. */
export const loadWorkspace = (desktopId: string) => load(keyFor(desktopId));
export const saveWorkspace = (desktopId: string, workspaceId: string) => save(keyFor(desktopId), workspaceId);

// Escape rather than replace separators: group IDs are opaque and must not collide.
const groupKey = (desktopId: string, groupId: string) => `workspace-group.${JSON.stringify([desktopId, groupId])
  .replace(/[^A-Za-z0-9-]/g, (character) => `_${character.charCodeAt(0).toString(16)}_`)}`;

export async function loadGroupCollapsed(desktopId: string, groupId: string): Promise<boolean | undefined> {
  // A drawer can remount while its latest toggle is still being written.
  await pendingWrite;
  const saved = await load(groupKey(desktopId, groupId));
  return saved === '1' ? true : saved === '0' ? false : undefined;
}

export const saveGroupCollapsed = (desktopId: string, groupId: string, collapsed: boolean) =>
  save(groupKey(desktopId, groupId), collapsed ? '1' : '0');
