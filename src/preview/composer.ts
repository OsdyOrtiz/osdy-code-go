// Replace this simulated capability source with protocol requests when the desktop exposes them.
export type ComposerEffort = 'off' | 'minimal' | 'low' | 'medium' | 'high' | 'xhigh';
export type ComposerSelection = { model: string; effort: ComposerEffort };
export type ComposerModel = { readonly id: string; readonly label: string; readonly simulated: true };
export type ContextUsage = { usedTokens: number; limitTokens: number; percent: number };
export type QuotaWindow = { percent: number; resetsAt: string };
export type QuotaUsage = { fiveHour: QuotaWindow; weekly: QuotaWindow };
export type ComposerCapabilities = {
  simulated: true;
  models: readonly ComposerModel[];
  efforts: readonly ComposerEffort[];
  selection: ComposerSelection;
  context: ContextUsage;
  quota: QuotaUsage;
};
export type PreviewAttachment = { id: string; name: string; simulated: true };
export type CompactResult = { context: ContextUsage; simulated: true };

function contextUsage(usedTokens: number, limitTokens: number): ContextUsage {
  return { usedTokens, limitTokens, percent: Math.round(usedTokens / limitTokens * 100) };
}

export const composerCapabilities = {
  simulated: true,
  models: [
    { id: 'gpt-5.5', label: 'gpt-5.5', simulated: true },
    { id: 'gpt-5.4-mini', label: 'gpt-5.4-mini', simulated: true },
    { id: 'claude-opus-4.7', label: 'claude-opus-4.7', simulated: true },
  ],
  efforts: ['off', 'minimal', 'low', 'medium', 'high', 'xhigh'],
  selection: { model: 'gpt-5.5', effort: 'medium' },
  context: contextUsage(54_400, 128_000),
  quota: {
    fiveHour: { percent: 64, resetsAt: '2026-07-15T22:30:00Z' },
    weekly: { percent: 27, resetsAt: '2026-07-19T15:00:00Z' },
  },
} as const satisfies ComposerCapabilities;

const wait = () => new Promise<void>((resolve) => setTimeout(resolve, 250));

export const composerPreview = {
  async compact(context: ContextUsage): Promise<CompactResult> {
    await wait();
    return { context: contextUsage(Math.round(context.usedTokens / 2), context.limitTokens), simulated: true };
  },
  async attach(): Promise<PreviewAttachment> {
    await wait();
    return { id: 'preview-sample', name: 'ejemplo.txt', simulated: true };
  },
};
