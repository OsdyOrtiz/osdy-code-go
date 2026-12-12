import { strings } from '../strings';

/** Policy shared by terminal entry and permission elevation. */
export async function authenticateBiometrics(promptMessage: string, isActive: () => boolean) {
  try {
    const LocalAuthentication = require('expo-local-authentication') as typeof import('expo-local-authentication');
    const enrolled = await LocalAuthentication.hasHardwareAsync() && await LocalAuthentication.isEnrolledAsync();
    if (!isActive()) return 'failed';
    if (!enrolled) return 'enroll';
    const authentication = await LocalAuthentication.authenticateAsync({
      promptMessage,
      cancelLabel: strings.cancel,
      disableDeviceFallback: false,
    });
    return authentication.success ? 'approved' : 'failed';
  } catch {
    return 'failed';
  }
}
