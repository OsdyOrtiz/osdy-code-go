import { getItemAsync, setItemAsync } from 'expo-secure-store';
import { loadLanguage, saveLanguage } from '../language';

jest.mock('expo-secure-store', () => ({ getItemAsync: jest.fn(), setItemAsync: jest.fn() }));

test('defaults to Spanish without writing when a saved choice is missing, invalid, or unreadable', async () => {
  jest.mocked(getItemAsync).mockResolvedValueOnce(null).mockResolvedValueOnce('fr')
    .mockRejectedValueOnce(new Error('Storage unavailable'));
  await expect(loadLanguage()).resolves.toBe('es');
  await expect(loadLanguage()).resolves.toBe('es');
  await expect(loadLanguage()).resolves.toBe('es');
  expect(setItemAsync).not.toHaveBeenCalled();
});

test('the last selection is saved even if an earlier write is pending and fails', async () => {
  let saved: string | null = null;
  let rejectFirst!: (error: Error) => void;
  jest.mocked(getItemAsync).mockImplementation(async () => saved);
  jest.mocked(setItemAsync).mockImplementationOnce(() => new Promise((_, reject) => { rejectFirst = reject; }))
    .mockImplementationOnce(async (_key, value) => { saved = value; });
  const first = saveLanguage('en');
  const last = saveLanguage('es');
  await Promise.resolve();
  expect(setItemAsync).toHaveBeenCalledTimes(1);
  rejectFirst(new Error('Storage unavailable'));
  await Promise.all([first, last]);
  expect(setItemAsync).toHaveBeenCalledTimes(2);
  expect(saved).toBe('es');
});
