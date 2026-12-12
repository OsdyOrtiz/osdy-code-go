import * as LocalAuthentication from 'expo-local-authentication';
import { act } from 'react';
import { Text } from 'react-native';
import { createRoot, type Root } from 'test-renderer';
import type { Connection } from '../../connection';
import { setLanguage, strings } from '../../strings';
import { PermissionPicker } from '../PermissionPicker';

jest.mock('expo-local-authentication', () => ({
  hasHardwareAsync: jest.fn(), isEnrolledAsync: jest.fn(), authenticateAsync: jest.fn(),
}));
jest.mock('react-native', () => ({
  Modal: 'Modal', Pressable: 'Pressable', ScrollView: 'ScrollView', Text: 'Text', View: 'View',
  StyleSheet: { create: (styles: object) => styles, absoluteFill: {}, hairlineWidth: 1 },
  Platform: { OS: 'android' }, useWindowDimensions: () => ({ width: 360 }),
}));
jest.mock('react-native-safe-area-context', () => ({
  SafeAreaProvider: 'SafeAreaProvider', SafeAreaView: 'SafeAreaView',
}));

const generation = 7;
const agentId = 'agent-1';
const request = jest.fn();
const connection = { generation, request } as unknown as Connection;
let root: Root;

beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  setLanguage('es');
  request.mockReset();
  jest.clearAllMocks();
  root = createRoot({ textComponentTypes: ['Text'] });
});
afterEach(() => act(() => root.unmount()));

const props = { agentId, generation, connection, mode: 'normal' } as const;
const nodes = (type: string) => root.container.queryAll((node) => node.type === type);
const texts = () => nodes('Text').map((node) => node.children.join(''));
const buttons = (label: string) => nodes('Pressable').filter((node) =>
  node.props.accessibilityLabel === label || node.props.accessibilityLabel == null &&
    node.queryAll((child) => child.type === 'Text' && child.children.join('') === label).length > 0);
function press(label: string) {
  const matches = buttons(label);
  expect(matches).toHaveLength(1);
  expect(matches[0].props.disabled).not.toBe(true);
  act(() => matches[0].props.onPress());
}

const triggerLabel = () => strings.currentMode(strings.mode.normal);

test('the summary-less picker keeps only the mode chip in the composer row and sends the selected mode', async () => {
  let finish!: (result: { mode: 'auto'; persisted: boolean }) => void;
  request.mockReturnValueOnce(new Promise((resolve) => { finish = resolve; }));
  act(() => root.render(<PermissionPicker {...props} />));
  expect(texts()).toEqual([strings.mode.normal]);
  expect(nodes('Pressable')).toHaveLength(1);
  expect(buttons(triggerLabel())[0].props.accessibilityState.expanded).toBe(false);
  expect(request).not.toHaveBeenCalled();

  press(triggerLabel());
  expect(nodes('Modal')).toHaveLength(1);
  expect(buttons(triggerLabel())[0].props.accessibilityState.expanded).toBe(true);
  for (const label of Object.values(strings.mode)) expect(buttons(label)).toHaveLength(1);
  expect(request).not.toHaveBeenCalled();

  press(strings.mode.auto);
  expect(request.mock.calls).toEqual([['set_permission_mode', { agentId, mode: 'auto' }, { generation }]]);
  expect(LocalAuthentication.authenticateAsync).not.toHaveBeenCalled();
  expect(buttons(triggerLabel())[0].props.disabled).toBe(true);
  for (const label of Object.values(strings.mode)) expect(buttons(label)[0].props.disabled).toBe(true);

  await act(async () => finish({ mode: 'auto', persisted: true }));
  expect(buttons(triggerLabel())[0].props.accessibilityState.expanded).toBe(false);
  expect(buttons(strings.mode.auto)).toHaveLength(0);
  expect(texts()).toContain(`${strings.mode.auto} · ${strings.savedAsDefault}`);
  press('Cerrar');
  expect(nodes('Modal')).toHaveLength(0);
  expect(texts()).toEqual([strings.mode.normal]);
});

test('YOLO still requires enrollment, keeps device fallback after enrollment, and only changes mode on success', async () => {
  jest.mocked(LocalAuthentication.hasHardwareAsync).mockResolvedValue(true);
  jest.mocked(LocalAuthentication.isEnrolledAsync).mockResolvedValueOnce(false).mockResolvedValue(true);
  const authenticate = jest.mocked(LocalAuthentication.authenticateAsync);
  authenticate.mockResolvedValueOnce({ success: false, error: 'user_cancel' }).mockResolvedValueOnce({ success: true });
  request.mockResolvedValue({ mode: 'yolo', persisted: false });
  act(() => root.render(<PermissionPicker {...props} />));
  press(triggerLabel());

  await act(async () => press(strings.mode.yolo));
  expect(texts()).toContain(strings.enrollBiometrics);
  expect(authenticate).not.toHaveBeenCalled();
  expect(request).not.toHaveBeenCalled();

  await act(async () => press(strings.mode.yolo));
  expect(texts()).toContain(strings.authenticationFailed);
  expect(authenticate.mock.calls).toEqual([[{
    promptMessage: strings.authenticateMode(strings.mode.yolo), cancelLabel: strings.cancel, disableDeviceFallback: false,
  }]]);
  expect(request).not.toHaveBeenCalled();

  await act(async () => press(strings.mode.yolo));
  expect(request.mock.calls).toEqual([['set_permission_mode', { agentId, mode: 'yolo' }, { generation }]]);
  expect(texts()).toContain(`${strings.mode.yolo} · ${strings.notSavedAsDefault}`);
});

test('the existing summary layout still shows permission choices inline', () => {
  act(() => root.render(<PermissionPicker {...props} summary={<Text>Caller status summary</Text>} />));
  expect(texts()).toContain('Caller status summary');
  press(triggerLabel());
  expect(nodes('Modal')).toHaveLength(0);
  expect(buttons(strings.mode.auto)).toHaveLength(1);
});
