import { deleteItemAsync, getItemAsync, setItemAsync } from 'expo-secure-store';
import type { RelayEndpoint } from './relay';

/** `name` is the computer's own; `alias` is the one chosen on this phone, shown instead. */
type Named = { id: string; name: string; alias?: string };
export type DirectDesktop = Named & { host: string; port: number };
/** Reached over the internet relay. `relayRoute`: the Desktop's public relay identity; its keys live in their own secure item. */
export type RelayDesktop = Named & { relayRoute: string };
export type Desktop = DirectDesktop | RelayDesktop;
export type RelayCredentials = { token: string; endpoint: RelayEndpoint };

const DESKTOPS_KEY = 'desktops';

// Escape underscores too, so distinct IDs cannot collapse to the same key.
const escapeId = (id: string) => id.replace(/[^A-Za-z0-9.-]/g, (character) =>
  '_' + character.charCodeAt(0).toString(16).padStart(4, '0'),
);
const tokenKey = (id: string) => 'desktop-token.' + escapeId(id);
const relayKey = (id: string) => 'desktop-relay.' + escapeId(id);

export async function listDesktops(): Promise<Desktop[]> {
  const saved = await getItemAsync(DESKTOPS_KEY);
  return saved === null ? [] : JSON.parse(saved);
}

export function readToken(id: string): Promise<string | null> {
  return getItemAsync(tokenKey(id));
}

/** A relay computer's credentials; null when missing or damaged. */
export async function readRelay(id: string): Promise<RelayCredentials | null> {
  const saved = await getItemAsync(relayKey(id));
  if (saved === null) return null;
  try {
    const { token, endpoint: { relay, route, key, invite, privateKey } } = JSON.parse(saved) as RelayCredentials;
    if (![token, relay, route, key, invite, privateKey].every((value) => typeof value === 'string' && value)) return null;
    return { token, endpoint: { relay, route, key, invite, privateKey } };
  } catch {
    return null;
  }
}

export async function saveDesktop(desktop: DirectDesktop, token: string): Promise<void> {
  const desktops = await listDesktops();
  const index = desktops.findIndex((saved) =>
    'host' in saved && saved.host === desktop.host && saved.port === desktop.port);
  const old = desktops[index];
  const { id, name, host, port } = desktop;
  if (old) desktops[index] = { id, name, alias: old.alias, host, port };
  else desktops.push({ id, name, host, port });

  await setItemAsync(tokenKey(id), token);
  await setItemAsync(DESKTOPS_KEY, JSON.stringify(desktops));
  if (old && old.id !== id) await deleteItemAsync(tokenKey(old.id));
}

/** Pairing the same computer again by relay replaces its entry, as `saveDesktop` does for an address. */
export async function saveRelayDesktop({ id, name }: Pick<Desktop, 'id' | 'name'>, credentials: RelayCredentials): Promise<void> {
  const desktops = await listDesktops();
  const relayRoute = credentials.endpoint.route;
  const index = desktops.findIndex((saved) => 'relayRoute' in saved && saved.relayRoute === relayRoute);
  const old = desktops[index];
  if (old) desktops[index] = { id, name, alias: old.alias, relayRoute };
  else desktops.push({ id, name, relayRoute });

  await setItemAsync(relayKey(id), JSON.stringify(credentials));
  await setItemAsync(DESKTOPS_KEY, JSON.stringify(desktops));
  if (old && old.id !== id) await deleteItemAsync(relayKey(old.id));
}

export async function renameDesktop(id: string, alias: string): Promise<void> {
  const desktops = await listDesktops();
  await setItemAsync(DESKTOPS_KEY, JSON.stringify(desktops.map((desktop) => desktop.id === id ? { ...desktop, alias } : desktop)));
}

export async function forgetDesktop(id: string): Promise<void> {
  const desktops = await listDesktops();
  await deleteItemAsync(tokenKey(id));
  await deleteItemAsync(relayKey(id));
  await setItemAsync(DESKTOPS_KEY, JSON.stringify(desktops.filter((desktop) => desktop.id !== id)));
}
