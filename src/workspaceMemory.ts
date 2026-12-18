// Secure store keys allow only letters, digits, '.', '-' and '_'.
const keyFor = (desktopId: string) => `workspace.${desktopId.replace(/[^A-Za-z0-9._-]/g, '_')}`;
let pendingWrite = Promise.resolve();

export async function loadGroupFolds(desktopId: string): Promise<Record<string, boolean>> {
  try {
    const raw = await secureStore().getItemAsync('groups.' + keyFor(desktopId));
    const value: unknown = raw && JSON.parse(raw);
    if (value && typeof value === 'object' && !Array.isArray(value) &&
        Object.values(value).every(item => typeof item === 'boolean')) return value as Record<string, boolean>;
  } catch {
    // Fall back to the desktop's initial fold choices.
  }
  return {};
}

export function saveGroupFolds(desktopId: string, folds: Record<string, boolean>) {
  pendingWrite = pendingWrite.then(() =>
    secureStore().setItemAsync('groups.' + keyFor(desktopId), JSON.stringify(folds))).catch(() => {});
}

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
