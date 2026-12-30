// Tests without a native asset loader start with the app fonts ready.
jest.mock('expo-font', () => ({ useFonts: () => [true, null] }));

// Suites with hand-built React Native mocks cannot load expo-web-browser's native bindings (via expo-constants).
jest.mock('expo-web-browser', () => ({ openBrowserAsync: jest.fn(async () => ({ type: 'opened' })) }));

// Suites with hand-built React Native mocks cannot load SVG's native bindings.
jest.mock('react-native-svg', () => ({
  __esModule: true,
  default: 'Svg',
  Circle: 'Circle',
  ClipPath: 'ClipPath',
  Defs: 'Defs',
  Ellipse: 'Ellipse',
  G: 'G',
  Path: 'Path',
  RadialGradient: 'RadialGradient',
  Rect: 'Rect',
  Stop: 'Stop',
  SvgXml: 'SvgXml',
}));

// Suites with hand-built React Native mocks cannot load the WebView's native component.
jest.mock('react-native-webview', () => ({ __esModule: true, default: 'WebView', WebView: 'WebView' }));

// Suites with hand-built React Native mocks cannot load expo-crypto's native module; Node's Web Crypto stands in.
jest.mock('expo-crypto', () => ({
  getRandomValues: jest.fn(<T extends ArrayBufferView>(array: T): T =>
    (globalThis as unknown as { crypto: { getRandomValues: (a: T) => T } }).crypto.getRandomValues(array)),
}));

// Suites without a store of their own start with nothing saved: an unreadable one would lock the app.
jest.mock('expo-secure-store', () => ({ getItem: jest.fn(() => null), getItemAsync: jest.fn(async () => null), setItemAsync: jest.fn(async () => {}) }));
