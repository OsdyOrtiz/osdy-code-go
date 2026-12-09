type ConnectedDesktop<T> = readonly [desktop: T, generation: number];

export function pushRegistrations<T>(connected: Iterable<ConnectedDesktop<T>>, expoToken: string | undefined) {
  if (!expoToken) return [];
  return Array.from(connected, ([desktop, generation]) => ({ desktop, generation, params: { expoToken } }));
}

export async function forgetWithPush(
  generation: number | undefined,
  unregister: (params: { expoToken: null }, generation: number) => Promise<unknown>,
  remove: () => Promise<void>,
): Promise<void> {
  if (generation !== undefined) {
    try {
      await unregister({ expoToken: null }, generation);
    } catch {
      // A disconnected or unresponsive desktop must not prevent local removal.
    }
  }
  await remove();
}
