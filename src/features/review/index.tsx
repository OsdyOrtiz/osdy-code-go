import { useState } from 'react';
import { Text, View } from 'react-native';
import { RemoteError, type Connection } from '../../connection';
import type { Review, ReviewChangeScope } from '../../protocol';
import { isReviewChange } from '../../screens/remoteEvents';
import { Button } from '../../ui/Button';
import { Chip } from '../../ui/Chip';
import { colors, font, radii, spacing, themedStyles, typeSize } from '../../ui/theme';
import { reviewCopy } from './copy';
import { Touch as Pressable } from '../../ui/Touch';

type Step =
  | { kind: 'scope'; enabled: boolean }
  | { kind: 'sending' }
  | { kind: 'confirm'; text: string; token: string };

/**
 * The desktop's review mode (docs/remote-protocol.md#requests: set_review_mode, confirm_review_mode):
 * pick the scope, show Gentle Shell's confirmation, then confirm with its token. The state comes from the feed.
 */
export function ReviewSection({ review, agentId, connection, generation }: {
  review: Review; agentId: string; connection: Connection; generation: number;
}) {
  const t = reviewCopy();
  const [step, setStep] = useState<Step>();
  const [error, setError] = useState<string>();
  const enabled = review.state === 'enabled';
  const busy = !!review.changing || step?.kind === 'sending';

  async function send(run: () => Promise<unknown>, stale: boolean) {
    setStep({ kind: 'sending' });
    setError(undefined);
    try {
      const result = await run();
      setStep(isReviewChange(result) && 'confirm' in result ? { kind: 'confirm', ...result.confirm } : undefined);
    } catch (cause) {
      const code = cause instanceof RemoteError ? cause.code : undefined;
      setStep(undefined);
      // A stale token: nothing was written; start over with set_review_mode.
      setError(stale && code === 'bad_request' ? t.stale : code === 'not_ready' ? t.busy : t.failed);
    }
  }

  const change = (next: boolean, scope: ReviewChangeScope) => send(() =>
    connection.request('set_review_mode', { agentId, enabled: next, scope }, { generation }), false);
  const confirm = (token: string) => send(() =>
    connection.request('confirm_review_mode', { agentId, token }, { generation }), true);

  return (
    <View style={styles.section}>
      <Pressable accessibilityRole="switch" accessibilityLabel={t.title} accessibilityHint={t.description}
        accessibilityState={{ checked: enabled, disabled: busy || !!step }} disabled={busy || !!step}
        onPress={() => { setError(undefined); setStep({ kind: 'scope', enabled: !enabled }); }}
        style={({ pressed }) => [styles.switchRow, pressed && styles.pressed]}>
        <Text style={styles.label}>{t.title}</Text>
        <Chip label={t.state[review.state]} tone={enabled ? 'ok' : review.state === 'unknown' ? 'need' : 'idle'} />
      </Pressable>
      {review.scope && <Text style={styles.note}>{t.scope[review.scope]}</Text>}
      {busy && <Text accessibilityLiveRegion="polite" style={styles.note}>{t.changing}</Text>}
      {step?.kind === 'scope' && <View style={styles.confirm}>
        <Text accessibilityRole="header" accessibilityLiveRegion="polite" style={styles.label}>
          {step.enabled ? t.askOn : t.askOff}
        </Text>
        <Button title={t.here} onPress={() => { void change(step.enabled, 'repository'); }} />
        <Button title={t.everywhere} onPress={() => { void change(step.enabled, 'global'); }} />
        <Button title={t.cancel} variant="ghost" onPress={() => setStep(undefined)} />
      </View>}
      {step?.kind === 'confirm' && <View accessibilityRole="alert" style={styles.confirm}>
        <Text accessibilityLiveRegion="polite" style={styles.label}>{step.text}</Text>
        <View style={styles.actions}>
          <Button title={t.cancel} variant="ghost" onPress={() => setStep(undefined)} />
          <Button title={t.confirm} variant="primary" onPress={() => { void confirm(step.token); }} />
        </View>
      </View>}
      {error && <Text accessibilityLiveRegion="polite" style={[styles.note, styles.error]}>{error}</Text>}
    </View>
  );
}

const styles = themedStyles(() => ({
  section: { padding: spacing.lg, gap: spacing.sm, borderRadius: radii.card, backgroundColor: colors.well },
  switchRow: { minWidth: 44, minHeight: 44, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing.sm },
  pressed: { backgroundColor: colors.hover },
  label: { color: colors.fg, fontSize: typeSize.label, ...font.bold, flexShrink: 1 },
  note: { color: colors.muted, ...font.regular, fontSize: typeSize.small, flexShrink: 1 },
  error: { color: colors.danger },
  confirm: { padding: spacing.lg, gap: spacing.sm, backgroundColor: colors.popover, borderRadius: radii.well },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md },
}));
