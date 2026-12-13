import { getItem, setItemAsync } from 'expo-secure-store';
import { DEFAULT_INTRO, introPreference, intros, setIntroPreference, subscribeIntroPreference, type IntroId } from '../introPreference';

jest.mock('expo-secure-store', () => ({ getItem: jest.fn(() => null), setItemAsync: jest.fn(() => Promise.resolve()) }));

afterEach(() => setIntroPreference(DEFAULT_INTRO));

const flush = () => new Promise<void>((resolve) => setImmediate(resolve));

test('offers Original, Voltaje and Prisma and defaults to Voltaje', () => {
  expect(intros).toEqual(['original', 'voltaje', 'prisma']);
  expect(DEFAULT_INTRO).toBe('voltaje');
  expect(introPreference()).toBe('voltaje');
});

test('setIntroPreference notifies once and saves the choice on the phone', async () => {
  const listener = jest.fn();
  const unsubscribe = subscribeIntroPreference(listener);
  setIntroPreference('prisma');
  setIntroPreference('prisma');
  unsubscribe();
  expect(introPreference()).toBe('prisma');
  expect(listener).toHaveBeenCalledTimes(1);
  await flush();
  expect(setItemAsync).toHaveBeenLastCalledWith('intro', 'prisma');
});

test('rapid choices are saved in tap order', async () => {
  jest.mocked(setItemAsync).mockClear();
  setIntroPreference('original');
  setIntroPreference('prisma');
  setIntroPreference('voltaje');
  await flush();
  expect(jest.mocked(setItemAsync).mock.calls).toEqual([['intro', 'original'], ['intro', 'prisma'], ['intro', 'voltaje']]);
});

test('an unknown value is ignored and nothing is saved', async () => {
  jest.mocked(setItemAsync).mockClear();
  const listener = jest.fn();
  const unsubscribe = subscribeIntroPreference(listener);
  setIntroPreference('disco' as IntroId);
  unsubscribe();
  await flush();
  expect(introPreference()).toBe('voltaje');
  expect(listener).not.toHaveBeenCalled();
  expect(setItemAsync).not.toHaveBeenCalled();
});

test.each([['original', 'original'], ['prisma', 'prisma'], ['voltaje', 'voltaje'], ['garbage', 'voltaje'], [null, 'voltaje']])(
  'loads a saved %s synchronously at startup as %s', (saved, expected) => {
    jest.isolateModules(() => {
      const store = jest.requireMock<{ getItem: typeof getItem }>('expo-secure-store');
      jest.mocked(store.getItem).mockReturnValueOnce(saved);
      const reloaded = jest.requireActual<typeof import('../introPreference')>('../introPreference');
      expect(reloaded.introPreference()).toBe(expected);
      expect(store.getItem).toHaveBeenLastCalledWith('intro');
    });
  });
