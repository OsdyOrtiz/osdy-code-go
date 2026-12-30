import { setItemAsync } from 'expo-secure-store';
import { forgetDesktop, listDesktops, readRelay, readToken, renameDesktop, saveDesktop, saveRelayDesktop } from '../desktops';

jest.mock('expo-secure-store', () => {
  const items = new Map<string, string>();
  return {
    __items: items,
    getItemAsync: jest.fn(async (key: string) => items.get(key) ?? null),
    setItemAsync: jest.fn(async (key: string, value: string) => {
      if (!/^[A-Za-z0-9._-]+$/.test(key)) throw new Error(`invalid key ${key}`);
      items.set(key, value);
    }),
    deleteItemAsync: jest.fn(async (key: string) => {
      items.delete(key);
    }),
  };
});

const store = jest.requireMock('expo-secure-store') as { __items: Map<string, string> };

const mac = { id: 'd-1/x', name: 'Osdy’s MacBook', host: '100.64.0.1', port: 47615 };

beforeEach(() => store.__items.clear());

describe('saved desktops', () => {
  it('starts empty', async () => {
    expect(await listDesktops()).toEqual([]);
  });

  it('lists a saved desktop and keeps its token apart', async () => {
    await saveDesktop(mac, 'secret-token');
    expect(await listDesktops()).toEqual([mac]);
    expect(await readToken(mac.id)).toBe('secret-token');
    for (const value of store.__items.values()) {
      if (value.includes('"host"')) expect(value).not.toContain('secret-token');
    }
  });

  it('replaces a desktop paired again at the same address', async () => {
    await saveDesktop(mac, 'old');
    const again = { ...mac, id: 'd-2', name: 'Renamed' };
    await saveDesktop(again, 'new');
    expect(await listDesktops()).toEqual([again]);
    expect(await readToken('d-2')).toBe('new');
    expect(await readToken(mac.id)).toBeNull();
  });

  it('keeps desktops at different addresses', async () => {
    const other = { id: 'd-3', name: 'Office', host: '100.64.0.2', port: 47615 };
    await saveDesktop(mac, 'a');
    await saveDesktop(other, 'b');
    expect(await listDesktops()).toEqual([mac, other]);
  });

  it('forgets a desktop and its token', async () => {
    await saveDesktop(mac, 'secret-token');
    await forgetDesktop(mac.id);
    expect(await listDesktops()).toEqual([]);
    expect(await readToken(mac.id)).toBeNull();
  });

  it('renames only the chosen desktop and keeps the name when it is paired again', async () => {
    const other = { id: 'd-3', name: 'Office', host: '100.64.0.2', port: 47615 };
    await saveDesktop(mac, 'a');
    await saveDesktop(other, 'b');
    await renameDesktop(mac.id, 'Casa');
    expect(await listDesktops()).toEqual([{ ...mac, alias: 'Casa' }, other]);
    expect(await readToken(mac.id)).toBe('a');
    await saveDesktop({ ...mac, id: 'd-2' }, 'c');
    expect(await listDesktops()).toEqual([{ ...mac, id: 'd-2', alias: 'Casa' }, other]);
  });
});

describe('computers reached over the internet', () => {
  const endpoint = {
    relay: 'relay.example.com', route: 'ab'.repeat(32), key: 'desktop-key-fixture', invite: 'seed-fixture', privateKey: 'phone-private-fixture',
  };
  const grant = { token: 'relay-token', endpoint };
  const saved = { id: 'r-1/x', name: 'Mac', relayRoute: endpoint.route };
  const items = () => new Map(store.__items);

  it('saves one as its own entry, with its keys and token apart from the list', async () => {
    await saveDesktop(mac, 'secret-token');
    await saveRelayDesktop({ id: saved.id, name: saved.name }, grant);
    expect(await listDesktops()).toEqual([mac, saved]);
    expect(await readRelay(saved.id)).toEqual(grant);
    expect(await readToken(saved.id)).toBeNull();
    for (const secret of ['relay-token', 'seed-fixture', 'phone-private-fixture']) {
      expect(store.__items.get('desktops')).not.toContain(secret);
    }
  });

  it('replaces the entry and the credentials of the same computer paired again, wherever its relay is', async () => {
    await saveRelayDesktop({ id: saved.id, name: saved.name }, grant);
    await saveDesktop(mac, 'secret-token');
    const again = { token: 'token-2', endpoint: { ...endpoint, relay: 'other.example.com', privateKey: 'phone-private-2' } };
    await saveRelayDesktop({ id: 'r-2', name: 'Renamed' }, again);
    expect(await listDesktops()).toEqual([{ id: 'r-2', name: 'Renamed', relayRoute: endpoint.route }, mac]);
    expect(await readRelay('r-2')).toEqual(again);
    expect(await readRelay(saved.id)).toBeNull();
    expect(await readToken(mac.id)).toBe('secret-token');
  });

  it('keeps the earlier entry usable when the new one cannot be written', async () => {
    await saveRelayDesktop({ id: saved.id, name: saved.name }, grant);
    jest.mocked(setItemAsync).mockRejectedValueOnce(new Error('storage unavailable'));
    const before = items();
    await expect(saveRelayDesktop({ id: 'r-2', name: 'Mac' }, { ...grant, token: 'token-2' })).rejects.toThrow('storage unavailable');
    expect(items()).toEqual(before);
  });

  it('never replaces it when a direct computer is paired', async () => {
    await saveRelayDesktop({ id: saved.id, name: saved.name }, grant);
    await saveDesktop(mac, 'secret-token');
    expect(await listDesktops()).toEqual([saved, mac]);
    expect(await readRelay(saved.id)).toEqual(grant);
  });

  it('keeps a chosen name when it is paired again', async () => {
    await saveRelayDesktop({ id: saved.id, name: saved.name }, grant);
    await renameDesktop(saved.id, 'Casa');
    await saveRelayDesktop({ id: 'r-2', name: 'Mac' }, grant);
    expect(await listDesktops()).toEqual([{ ...saved, id: 'r-2', alias: 'Casa' }]);
  });

  it('forgets it with its keys and token', async () => {
    await saveRelayDesktop({ id: saved.id, name: saved.name }, grant);
    await forgetDesktop(saved.id);
    expect(items()).toEqual(new Map([['desktops', '[]']]));
  });

  it.each(['{', 'null', '{"token":1}', '{"token":"t"}', '{"token":"t","endpoint":{"route":1}}'])(
    'reads damaged credentials as missing: %s', async (damaged) => {
      await saveRelayDesktop({ id: saved.id, name: saved.name }, grant);
      for (const key of store.__items.keys()) if (key !== 'desktops') store.__items.set(key, damaged);
      expect(await readRelay(saved.id)).toBeNull();
      expect(await listDesktops()).toEqual([saved]);
    });
});
