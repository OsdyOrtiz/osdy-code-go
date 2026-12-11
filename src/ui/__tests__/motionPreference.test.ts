import { getItem, setItemAsync } from 'expo-secure-store';
import {
  backgroundMotion, DEFAULT_BACKGROUND_MOTION, motionSpeed, setBackgroundMotion, subscribeBackgroundMotion,
  type BackgroundMotion,
} from '../motionPreference';

jest.mock('expo-secure-store', () => ({ getItem: jest.fn(() => null), setItemAsync: jest.fn(() => Promise.resolve()) }));

afterEach(() => setBackgroundMotion(DEFAULT_BACKGROUND_MOTION));

const flush = async () => { for (let i = 0; i < 3; i++) await Promise.resolve(); };

test('defaults to normal, today\'s speed, and scales slow and fast around it', () => {
  expect(backgroundMotion()).toBe('normal');
  expect(motionSpeed).toEqual({ off: 0, slow: 0.5, normal: 1, fast: 1.6 });
});

test('setBackgroundMotion notifies and saves the choice on the phone', async () => {
  const listener = jest.fn();
  const unsubscribe = subscribeBackgroundMotion(listener);
  setBackgroundMotion('off');
  setBackgroundMotion('off');
  unsubscribe();
  expect(backgroundMotion()).toBe('off');
  expect(listener).toHaveBeenCalledTimes(1);
  await flush();
  expect(setItemAsync).toHaveBeenLastCalledWith('backgroundMotion', 'off');
});

test('an unknown value is ignored', () => {
  setBackgroundMotion('turbo' as BackgroundMotion);
  expect(backgroundMotion()).toBe('normal');
});

test.each([['fast', 'fast'], ['slow', 'slow'], ['off', 'off'], ['garbage', 'normal'], [null, 'normal']])(
  'loads a saved %s synchronously at startup as %s', (saved, expected) => {
    jest.isolateModules(() => {
      const store = require('expo-secure-store') as { getItem: typeof getItem };
      jest.mocked(store.getItem).mockReturnValueOnce(saved);
      expect(require('../motionPreference').backgroundMotion()).toBe(expected);
      expect(store.getItem).toHaveBeenLastCalledWith('backgroundMotion');
    });
  });
