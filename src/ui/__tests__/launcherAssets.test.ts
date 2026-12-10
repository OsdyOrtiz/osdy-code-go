import { colors } from '../theme';

const { read } = jest.requireActual('jimp-compact') as {
  read(path: string): Promise<{ bitmap: { width: number; height: number; data: Uint8Array } }>;
};
// This runs under Jest in Node, not Metro's asset loader.
const { resolve } = jest.requireActual('node:path') as { resolve(...paths: string[]): string };
const process = jest.requireActual('node:process') as { cwd(): string };

test('the Android notification plugin uses a 96×96 icon with the brand accent and default channel', async () => {
  const { expo } = jest.requireActual('../../../app.json') as {
    expo: { plugins: (string | [string, Record<string, string>])[] };
  };
  const plugin = expo.plugins.find((entry) => Array.isArray(entry) && entry[0] === 'expo-notifications');
  expect(plugin).toEqual(['expo-notifications', {
    icon: './assets/notification-icon.png', color: colors.accent, defaultChannel: 'default',
  }]);
  const { bitmap } = await read(resolve(process.cwd(), (plugin as [string, { icon: string }])[1].icon));
  expect([bitmap.width, bitmap.height]).toEqual([96, 96]);
});

test.each(['foreground', 'monochrome'])('Android adaptive icon %s stays inside its circular safe zone', async (layer) => {
  const { bitmap: { width, height, data } } = await read(resolve(process.cwd(), `assets/android-icon-${layer}.png`));
  expect([width, height]).toEqual([1024, 1024]);
  const radiusSquared = (width * 33 / 108) ** 2;
  let opaqueOutside = 0;
  let opaqueInside = 0;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (data[(y * width + x) * 4 + 3] < 128) continue;
      if ((x + 0.5 - width / 2) ** 2 + (y + 0.5 - height / 2) ** 2 > radiusSquared) opaqueOutside++;
      else opaqueInside++;
    }
  }
  expect(opaqueInside).toBeGreaterThan(0);
  expect(opaqueOutside).toBe(0);
});
