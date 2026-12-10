import { forgetWithPush, pushRegistrations } from '../push';

const expoToken = 'ExponentPushToken[test]';

test('registers only after connecting, using the authenticated generation', () => {
  const connected = new Map<string, number>();
  expect(pushRegistrations(connected, expoToken, 'es')).toEqual([]);
  connected.set('desktop', 1);
  expect(pushRegistrations(connected, expoToken, 'es')).toEqual([
    { desktop: 'desktop', generation: 1, params: { expoToken, language: 'es' } },
  ]);
  connected.set('desktop', 2);
  expect(pushRegistrations(connected, expoToken, 'en')).toEqual([
    { desktop: 'desktop', generation: 2, params: { expoToken, language: 'en' } },
  ]);
});

test.each(['denied permission', 'token failure'])('%s sends nothing, not a null registration', () => {
  const connected = new Map([['desktop', 1]]);
  expect(pushRegistrations(connected, undefined, 'en')).toEqual([]);
  expect([...connected]).toEqual([['desktop', 1]]);
});

test('a token change registers the new token with every connected desktop', () => {
  const connected = new Map([['first', 1], ['second', 4], ['offline', 2]]);
  connected.delete('offline');
  const rotated = 'ExponentPushToken[rotated]';
  expect(pushRegistrations(connected, rotated, 'en')).toEqual([
    { desktop: 'first', generation: 1, params: { expoToken: rotated, language: 'en' } },
    { desktop: 'second', generation: 4, params: { expoToken: rotated, language: 'en' } },
  ]);
});

test('Forget waits for the connected desktop’s null registration before removing it', async () => {
  let complete!: () => void;
  const unregister = jest.fn(() => new Promise<void>((resolve) => { complete = resolve; }));
  const remove = jest.fn(async () => {});
  const done = forgetWithPush(3, unregister, remove);
  expect(unregister.mock.calls).toEqual([[{ expoToken: null }, 3]]);
  expect(remove).not.toHaveBeenCalled();
  complete();
  await done;
  expect(remove).toHaveBeenCalledTimes(1);
});

test('Forget skips unregistering a disconnected desktop', async () => {
  const unregister = jest.fn(async () => {});
  const remove = jest.fn(async () => {});
  await forgetWithPush(undefined, unregister, remove);
  expect(unregister).not.toHaveBeenCalled();
  expect(remove).toHaveBeenCalledTimes(1);
});

test('Forget still removes the desktop if unregistering fails', async () => {
  const unregister = jest.fn(async () => { throw new Error('No answer from the desktop'); });
  const remove = jest.fn(async () => {});
  await expect(forgetWithPush(2, unregister, remove)).resolves.toBeUndefined();
  expect(unregister.mock.calls).toEqual([[{ expoToken: null }, 2]]);
  expect(remove).toHaveBeenCalledTimes(1);
});
