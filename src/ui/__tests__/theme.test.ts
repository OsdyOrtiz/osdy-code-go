import { setItemAsync } from 'expo-secure-store';
import { colors, currentTheme, DEFAULT_THEME, setTheme, subscribeTheme, themedStyles, themes } from '../theme';

jest.mock('react-native', () => ({ StyleSheet: { create: (styles: object) => styles } }));
jest.mock('expo-secure-store', () => ({ getItem: jest.fn(() => null), setItemAsync: jest.fn(() => Promise.resolve()) }));

afterEach(() => setTheme(DEFAULT_THEME));

test('the default is Mapache Neon Tokyo with the Neon Console colors', () => {
  expect(currentTheme().name).toBe('Mapache Neon Tokyo');
  expect(colors.bg).toBe('#15112b');
  expect(colors.accent).toBe('#bb9af7');
  expect(colors.sky).toEqual(['#0c0a22', '#1a1240', '#2a1a52', '#45206a', '#6a2a78']);
});

test('setTheme switches the colors, rebuilds themed sheets, notifies and saves the choice', async () => {
  const sheet = themedStyles(() => ({ screen: { backgroundColor: colors.bg } }));
  expect(sheet.screen.backgroundColor).toBe('#15112b');
  const listener = jest.fn();
  const unsubscribe = subscribeTheme(listener);
  setTheme('Dracula');
  unsubscribe();
  expect(currentTheme().name).toBe('Dracula');
  expect(colors.bg).toBe('#282a36');
  expect(sheet.screen.backgroundColor).toBe('#282a36');
  expect(listener).toHaveBeenCalledTimes(1);
  await Promise.resolve();
  await Promise.resolve();
  expect(setItemAsync).toHaveBeenLastCalledWith('theme', 'Dracula');
});

test('an unknown theme name is ignored', () => {
  const listener = jest.fn();
  const unsubscribe = subscribeTheme(listener);
  setTheme('No such theme');
  unsubscribe();
  expect(currentTheme().name).toBe(DEFAULT_THEME);
  expect(colors.bg).toBe('#15112b');
  expect(listener).not.toHaveBeenCalled();
});

test('the catalog has the 37 desktop themes with unique names', () => {
  const names = themes.map(({ name }) => name);
  expect(names).toHaveLength(37);
  expect(new Set(names).size).toBe(37);
});
