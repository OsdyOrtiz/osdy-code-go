import type { Item } from '../../protocol';
import { alpha } from '../../ui/palette';
import { colors } from '../../ui/theme';

export type Severity = Extract<Item, { kind: 'notice' }>['severity'];

/** The desktop's `notice_card`: icon and tint per severity; info stays muted on the plain card border. */
export function noticeLook(severity: Severity) {
  if (severity === 'info') return { icon: 'info', color: colors.muted, text: colors.muted, border: colors.border } as const;
  const color = severity === 'warning' ? colors.warn : colors.danger;
  return { icon: severity === 'warning' ? 'alert' : 'x-circle', color, text: color, border: alpha(color, 0.35) } as const;
}
