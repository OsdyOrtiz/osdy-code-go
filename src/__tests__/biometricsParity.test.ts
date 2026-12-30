import { authenticateBiometrics } from '../screens/biometrics';
import { strings } from '../strings';
import * as LocalAuthentication from 'expo-local-authentication';

jest.mock('expo-local-authentication', () => ({
  hasHardwareAsync: jest.fn(), isEnrolledAsync: jest.fn(), authenticateAsync: jest.fn(),
}));
const hardware = jest.mocked(LocalAuthentication.hasHardwareAsync);
const enrolled = jest.mocked(LocalAuthentication.isEnrolledAsync);
const prompt = jest.mocked(LocalAuthentication.authenticateAsync);

beforeEach(() => {
  hardware.mockReset().mockResolvedValue(true);
  enrolled.mockReset().mockResolvedValue(true);
  prompt.mockReset().mockResolvedValue({ success: true });
});

test.each(['terminal', 'permission', 'git'])('keeps the %s callers’ biometric policy', async (label) => {
  expect(await authenticateBiometrics(label, () => true)).toBe('approved');
  expect(prompt.mock.calls).toEqual([[{ promptMessage: label, cancelLabel: strings.cancel, disableDeviceFallback: false }]]);
  prompt.mockResolvedValueOnce({ success: false, error: 'user_cancel' });
  expect(await authenticateBiometrics(label, () => true)).toBe('failed');
  prompt.mockRejectedValueOnce(new Error('unavailable'));
  expect(await authenticateBiometrics(label, () => true)).toBe('failed');
  enrolled.mockResolvedValueOnce(false);
  expect(await authenticateBiometrics(label, () => true)).toBe('enroll');
  expect(await authenticateBiometrics(label, () => false)).toBe('failed');
  expect(prompt).toHaveBeenCalledTimes(3);
});
