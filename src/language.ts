import { getItemAsync, setItemAsync } from 'expo-secure-store';
import type { Language } from './strings';

const LANGUAGE_KEY = 'language';
let pendingWrite = Promise.resolve();

export async function loadLanguage(): Promise<Language> {
  try {
    return await getItemAsync(LANGUAGE_KEY) === 'en' ? 'en' : 'es';
  } catch {
    return 'es';
  }
}

export function saveLanguage(language: Language): Promise<void> {
  // Keep rapid selections in tap order even if native writes take different amounts of time.
  pendingWrite = pendingWrite.then(() => setItemAsync(LANGUAGE_KEY, language)).catch(() => {});
  return pendingWrite;
}
