import { strings } from '../strings';

const localAuthentication = () => require('expo-local-authentication') as typeof import('expo-local-authentication');

let pending: Promise<boolean> | undefined;
/** The system prompt on screen now, resolving to whether it was approved. */
export const pendingAuthentication = () => pending;

/** The phone's own prompt, with its PIN, pattern or password as fallback. One at a time. */
async function prompt(promptMessage: string): Promise<boolean> {
  if (pending) return false;
  pending = localAuthentication().authenticateAsync({
    promptMessage,
    cancelLabel: strings.cancel,
    disableDeviceFallback: false,
  }).then(({ success }) => success, () => false);
  try {
    return await pending;
  } finally {
    pending = undefined;
  }
}

/** Policy shared by terminal entry and permission elevation. */
export async function authenticateBiometrics(promptMessage: string, isActive: () => boolean) {
  try {
    const LocalAuthentication = localAuthentication();
    const enrolled = await LocalAuthentication.hasHardwareAsync() && await LocalAuthentication.isEnrolledAsync();
    if (!isActive()) return 'failed';
    if (!enrolled) return 'enroll';
    return await prompt(promptMessage) ? 'approved' : 'failed';
  } catch {
    return 'failed';
  }
}

/** Policy of the app lock: any screen lock of the phone will do, with or without biometrics. */
export async function authenticateDevice(promptMessage: string) {
  try {
    const { getEnrolledLevelAsync, SecurityLevel } = localAuthentication();
    if (await getEnrolledLevelAsync() === SecurityLevel.NONE) return 'none';
    return await prompt(promptMessage) ? 'approved' : 'failed';
  } catch {
    return 'failed';
  }
}
