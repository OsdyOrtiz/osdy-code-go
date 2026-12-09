// Replace this simulated source with protocol requests when the desktop exposes them.

export type PreviewAccount = Readonly<{
  id: string;
  label: string;
  maskedEmail: string;
  plan: string;
  active: boolean;
  quota: Readonly<{ percentUsed: number; resetsAt: number }>;
}>;

export type PreviewRdd = Readonly<{
  enabled: boolean;
  description: 'Receipt-driven development';
  simulated: true;
}>;

type AccountSnapshot = Readonly<{
  simulated: true;
  accounts: readonly PreviewAccount[];
  rdd: PreviewRdd;
}>;

type SwitchResult =
  | { simulated: true; ok: true; account: PreviewAccount }
  | { simulated: true; ok: false; reason: 'unknown-account' | 'unavailable' };

export function createAccountPreview() {
  const now = Date.now();
  const hour = 60 * 60 * 1000;
  let snapshot: AccountSnapshot = {
    simulated: true,
    accounts: [
      {
        id: 'personal', label: 'Osdy-Personal', maskedEmail: 'o***@gmail.com',
        plan: 'Plus', active: true, quota: { percentUsed: 38, resetsAt: now + 2 * hour },
      },
      {
        id: 'work', label: 'Osdy-Work', maskedEmail: 'w***@example.com',
        plan: 'Pro', active: false, quota: { percentUsed: 61, resetsAt: now + 4 * hour },
      },
      {
        id: 'backup', label: 'Osdy-Backup', maskedEmail: 'b***@example.com',
        plan: 'Plus', active: false, quota: { percentUsed: 92, resetsAt: now + 5 * hour },
      },
    ],
    rdd: { simulated: true, enabled: true, description: 'Receipt-driven development' },
  };

  const listeners = new Set<() => void>();
  function publish(next: AccountSnapshot) {
    snapshot = next;
    listeners.forEach((listener) => listener());
  }

  return {
    getSnapshot: () => snapshot,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    async switchAccount(id: string): Promise<SwitchResult> {
      await new Promise<void>((resolve) => setTimeout(resolve, 550));
      const selected = snapshot.accounts.find((account) => account.id === id);
      if (!selected) return { simulated: true, ok: false, reason: 'unknown-account' };
      // The backup account demonstrates a deterministic, non-mutating failure.
      if (id === 'backup') return { simulated: true, ok: false, reason: 'unavailable' };
      if (selected.active) return { simulated: true, ok: true, account: selected };

      const account = { ...selected, active: true };
      const accounts = snapshot.accounts.map((entry) =>
        entry.id === id ? account : entry.active ? { ...entry, active: false } : entry);
      publish({ ...snapshot, accounts });
      return { simulated: true, ok: true, account };
    },
    setRdd(enabled: boolean): PreviewRdd {
      if (enabled === snapshot.rdd.enabled) return snapshot.rdd;
      const rdd = { ...snapshot.rdd, enabled };
      publish({ ...snapshot, rdd });
      return rdd;
    },
  };
}

export type AccountPreview = ReturnType<typeof createAccountPreview>;
export const accountPreview = createAccountPreview();
