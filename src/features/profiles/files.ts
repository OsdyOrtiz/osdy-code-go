import { Share } from 'react-native';

/** The text of a profile export the user picked; null when cancelled. Throws when it can't be read. */
export async function pickProfileText(): Promise<string | null> {
  // Loaded when used, so the Cuenta screen doesn't pull the native picker and file modules in up front.
  const [{ getDocumentAsync }, { File }] = await Promise.all([import('expo-document-picker'), import('expo-file-system')]);
  // Copied to the cache so expo-file-system can read it right away.
  const result = await getDocumentAsync({ copyToCacheDirectory: true });
  return result.canceled ? null : new File(result.assets[0].uri).text();
}

/** Hands a profile export to the system share sheet, to save or send it; false when the user dismissed it. */
export async function shareProfileExport({ fileName, text }: { fileName: string; text: string }): Promise<boolean> {
  const { action } = await Share.share({ title: fileName, message: text });
  return action !== Share.dismissedAction;
}
