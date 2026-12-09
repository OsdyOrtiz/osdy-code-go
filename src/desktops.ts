import { deleteItemAsync, getItemAsync, setItemAsync } from 'expo-secure-store';

export type Desktop = { id: string; name: string; host: string; port: number };

const DESKTOPS_KEY = 'desktops';

// Escape underscores too, so distinct IDs cannot collapse to the same key.
const tokenKey = (id: string) =>
  'desktop-token.' + id.replace(/[^A-Za-z0-9.-]/g, (character) =>
    '_' + character.charCodeAt(0).toString(16).padStart(4, '0'),
  );

export async function listDesktops(): Promise<Desktop[]> {
  const saved = await getItemAsync(DESKTOPS_KEY);
  return saved === null ? [] : JSON.parse(saved);
}

export function readToken(id: string): Promise<string | null> {
  return getItemAsync(tokenKey(id));
}

export async function saveDesktop(desktop: Desktop, token: string): Promise<void> {
  const desktops = await listDesktops();
  const index = desktops.findIndex(({ host, port }) => host === desktop.host && port === desktop.port);
  const old = desktops[index];
  const { id, name, host, port } = desktop;
  if (old) desktops[index] = { id, name, host, port };
  else desktops.push({ id, name, host, port });

  await setItemAsync(tokenKey(id), token);
  await setItemAsync(DESKTOPS_KEY, JSON.stringify(desktops));
  if (old && old.id !== id) await deleteItemAsync(tokenKey(old.id));
}

export async function forgetDesktop(id: string): Promise<void> {
  const desktops = await listDesktops();
  await deleteItemAsync(tokenKey(id));
  await setItemAsync(DESKTOPS_KEY, JSON.stringify(desktops.filter((desktop) => desktop.id !== id)));
}
