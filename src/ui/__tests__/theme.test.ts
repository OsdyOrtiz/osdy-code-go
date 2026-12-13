import { setItemAsync } from 'expo-secure-store';
import { originalThemeNames } from '../themeCatalog';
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

test('Tokyo Night OLED combines a black background with Tokyo Night colors', () => {
  setTheme('Tokyo Night OLED');
  expect(currentTheme().name).toBe('Tokyo Night OLED');
  expect(colors.bg).toBe('#000000');
  expect(colors.accent).toBe('#7aa2f7');
  expect(colors.magenta).toBe('#bb9af7');
  expect(colors.teal).toBe('#7dcfff');
});

test('Tokyo Night OLED is an Osdy Code original listed right after Mapache Neon Tokyo', () => {
  const names = themes.map(({ name }) => name);
  expect(originalThemeNames.has('Tokyo Night OLED')).toBe(true);
  expect(names.filter((name) => originalThemeNames.has(name)).slice(2, 4)).toEqual(['Mapache Neon Tokyo', 'Tokyo Night OLED']);
  expect(names.indexOf('Tokyo Night OLED')).toBe(names.indexOf('Mapache Neon Tokyo') + 1);
});

test('the catalog has 38 themes with unique names', () => {
  const names = themes.map(({ name }) => name);
  expect(names).toHaveLength(38);
  expect(new Set(names).size).toBe(38);
});
