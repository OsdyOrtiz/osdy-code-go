import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import Svg, { Defs, LinearGradient, Path, Rect, Stop } from 'react-native-svg';
import type { ConnectionStatus } from '../connection';
import { strings } from '../strings';
import { Badge } from '../ui/Brand';
import { Button } from '../ui/Button';
import { Glass } from '../ui/Glass';
import { Icon } from '../ui/Icon';
import { colors, font, radii, spacing, typeSize } from '../ui/theme';
import { styles } from './styles';

type Props = { name: string } & (
  | { status: ConnectionStatus; onOpen: () => void }
  | { error: string; onCancel: () => void; onRetry: () => void }
);
const paw = 'M2 0h2v2H2zM5 0h2v2H5zM0 2h2v2H0zM7 2h2v2H7zM3 4h3v1h1v2H6v1H3V7H2V5h1z';
const heart = 'M1 1h2v1h1v1h1V2h1V1h2v1h1v3H8v1H7v1H6v1H3V7H2V6H1V5H0V2h1z';

export function PairedScreen(props: Props) {
  const failed = 'error' in props;
  const action = failed ? strings.scanAgain : strings.pairingOpen;
  return (
    <ScrollView contentContainerStyle={local.content}>
      <View style={local.header}>
        <Icon name="monitor" size={20} color={colors.wordmarkOsdy} />
        <Text style={local.topTitle}>{strings.desktops}</Text>
        <Text style={[local.eyebrow, local.topMeta]}>{failed ? strings.pairingLabel : strings.pairingLinked}</Text>
      </View>
      <View style={local.middle}>
        <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={local.art}>
          <Badge size={104} />
          {!failed && <View style={local.pixels}>
            <Svg width={12} height={12} viewBox="0 0 9 9"><Path fill={colors.accent} d={paw} /></Svg>
            <Svg width={16} height={16} viewBox="0 0 9 9"><Path fill={colors.amber} d={heart} /></Svg>
            <Svg width={12} height={12} viewBox="0 0 9 9"><Path fill="#74cbfd" d={paw} /></Svg>
          </View>}
        </View>
        <Glass style={local.card}>
          <View style={local.tail} />
          {failed ? <>
            <Text accessibilityRole="header" style={[local.title, local.errorTitle]}>{strings.pairingFailed}</Text>
            <Text accessibilityLiveRegion="polite" style={local.copy}>{props.error}</Text>
          </> : <>
            <Text style={local.eyebrow}>{strings.pairingComplete}</Text>
            <Text accessibilityRole="header" style={local.title}>
              {props.status === 'connected' ? strings.pairingWelcome : strings.pairingDesktopLinked}
            </Text>
            <Text style={local.copy}>{strings.pairingWelcomeHint}</Text>
          </>}
          <View style={local.row}>
            <View style={local.tile}><Icon name="monitor" size={22} color={colors.wordmarkOsdy} /></View>
            <View style={local.desktop}>
              <Text style={local.name}>{props.name}</Text>
              {!failed && <Text accessibilityLiveRegion="polite" style={local.meta}>
                {props.status === 'connected' ? strings.pairingConnected : strings.status[props.status]}
              </Text>}
            </View>
          </View>
        </Glass>
      </View>
      <View style={local.footer}>
        <Pressable accessibilityRole="button" accessibilityLabel={action}
          style={({ pressed }) => [local.cta, pressed && local.pressed]} onPress={failed ? props.onRetry : props.onOpen}>
          <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={StyleSheet.absoluteFill}>
            <Svg width="100%" height="100%">
              <Defs>
                <LinearGradient id="pair-outcome" x1="0%" y1="0%" x2="100%" y2="100%">
                  <Stop offset="0" stopColor={colors.wordmarkOsdy} />
                  <Stop offset="1" stopColor={colors.accent} />
                </LinearGradient>
              </Defs>
              <Rect width="100%" height="100%" fill="url(#pair-outcome)" />
            </Svg>
          </View>
          <Icon name={failed ? 'grid' : 'right'} size={20} color={colors.onAccent} />
          <Text style={local.actionLabel}>{action}</Text>
        </Pressable>
        {failed && <Button title={strings.cancel} variant="ghost" style={local.cancel} onPress={props.onCancel} />}
      </View>
    </ScrollView>
  );
}

const local = StyleSheet.create({
  content: { flexGrow: 1 },
  header: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingHorizontal: spacing.xxl, paddingVertical: spacing.md },
  topTitle: { flex: 1, color: colors.fg, fontSize: typeSize.label, ...font.bold },
  topMeta: { flexShrink: 1, color: colors.muted, letterSpacing: 0.48 },
  eyebrow: { color: colors.accent, ...font.monoBold, fontSize: 12, lineHeight: 18,
    textTransform: 'uppercase', letterSpacing: 1.08, includeFontPadding: false },
  title: { ...styles.heading, lineHeight: 30, includeFontPadding: false },
  copy: { color: colors.muted, ...font.regular, fontSize: 14, lineHeight: 21, includeFontPadding: false },
  middle: { flex: 1, justifyContent: 'center', alignSelf: 'center', width: '100%', maxWidth: 640,
    gap: spacing.xl, padding: spacing.xxl },
  art: { alignItems: 'center', gap: spacing.xl },
  pixels: { flexDirection: 'row', alignItems: 'center', gap: spacing.lg, height: 24 },
  card: { marginTop: spacing.xs, padding: spacing.xl, gap: spacing.md, borderWidth: 1, backgroundColor: colors.surface },
  tail: { position: 'absolute', top: -7, left: 24, width: 12, height: 12, backgroundColor: colors.surface,
    borderTopWidth: 1, borderLeftWidth: 1, borderColor: colors.glassBorder, transform: [{ rotate: '45deg' }] },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.lg },
  tile: { width: 44, height: 44, borderRadius: radii.card, backgroundColor: colors.raised, alignItems: 'center', justifyContent: 'center' },
  desktop: { flex: 1, gap: spacing.xs },
  name: { color: colors.fg, fontSize: typeSize.body, ...font.extrabold },
  meta: { color: colors.muted, ...font.regular, fontSize: typeSize.small },
  errorTitle: { color: colors.danger },
  footer: { width: '100%', maxWidth: 640, alignSelf: 'center', paddingHorizontal: spacing.xxl,
    paddingVertical: spacing.lg, gap: spacing.md },
  cta: { minHeight: 48, paddingVertical: spacing.md, paddingHorizontal: spacing.lg,
    borderRadius: radii.card, overflow: 'hidden', backgroundColor: colors.wordmarkOsdy,
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.md },
  actionLabel: { color: colors.onAccent, fontSize: 16, ...font.extrabold, flexShrink: 1, textAlign: 'center' },
  pressed: { opacity: 0.8 },
  cancel: { minHeight: 48, borderColor: colors.muted, borderWidth: 1, backgroundColor: colors.glass },
});
