// Secure store keys allow only letters, digits, '.', '-' and '_'.
const keyFor = (desktopId: string) => `workspace.${desktopId.replace(/[^A-Za-z0-9._-]/g, '_')}`;
let pendingWrite = Promise.resolve();

// Required lazily like the theme store: suites with hand-built React Native mocks cannot load the native store.
const secureStore = () => require('expo-secure-store') as typeof import('expo-secure-store');

/** The workspace last chosen on this desktop, if any. */
export async function loadWorkspace(desktopId: string): Promise<string | undefined> {
  try {
    return await secureStore().getItemAsync(keyFor(desktopId)) ?? undefined;
  } catch {
    return undefined;
  }
}

export function saveWorkspace(desktopId: string, workspaceId: string): Promise<void> {
  // Keep rapid selections in tap order even if native writes take different amounts of time.
  pendingWrite = pendingWrite.then(() => secureStore().setItemAsync(keyFor(desktopId), workspaceId)).catch(() => {});
  return pendingWrite;
}
