import { forgetDesktop, listDesktops, readToken, saveDesktop } from '../desktops';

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

});
