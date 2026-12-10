import { Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import Svg, { Defs, LinearGradient, Path, RadialGradient, Rect, Stop } from 'react-native-svg';
import type { ConnectionStatus } from '../connection';
import type { Desktop } from '../desktops';
import { AccountSettingsEntry } from '../features/account';
import type { DesktopInfo } from '../protocol';
import { strings } from '../strings';
import { Badge } from '../ui/Brand';
import { wordmarkGlyphs } from '../ui/brand/artwork';
import { GlyphWordmark } from '../ui/brand/GlyphWordmark';
import { InteractiveBadge } from '../ui/brand/InteractiveBadge';
import { Glass } from '../ui/Glass';
import { Icon } from '../ui/Icon';
import { Spinner } from '../ui/Spinner';
import { colors, font, radii, spacing, typeSize } from '../ui/theme';
import { styles } from './styles';

const statusColor: Record<ConnectionStatus, string> = {
  connected: colors.ok,
  connecting: colors.warn,
  waiting: colors.warn,
  closed: colors.faint,
  'closed:revoked': colors.danger,
  'closed:pairing_failed': colors.danger,
  'closed:unsupported_protocol': colors.danger,
};

export type DesktopState = { status: ConnectionStatus; info?: DesktopInfo };
type Props = {
  desktops: Desktop[];
  states: ReadonlyMap<string, DesktopState>;
  currentDesktop?: { id: string; tabCount?: number };
  loading: boolean;
  busy: boolean;
  message?: string;
  notificationsOff: boolean;
  onPair: () => void;
  onForget: (id: string) => void;
  onOpen: (id: string) => void;
};

export function DesktopsScreen({
  desktops, states, currentDesktop, loading, busy, message, notificationsOff, onPair, onForget, onOpen,
}: Props) {
  const { width } = useWindowDimensions();
  const firstTitleSize = Math.max(20, Math.min(26, 26 - (390 - width) / 10));
  const disabled = loading || busy;
  const empty = !loading && !message && !desktops.length;
  const [guideLead, guideAction, guideTail] = strings.pairingGuide;
  const pairAction = (
    <Pressable accessibilityRole="button" accessibilityLabel={strings.pair} accessibilityState={{ disabled }}
      disabled={disabled} onPress={onPair}
      style={({ pressed }) => [local.cta, empty && local.firstCta, (pressed || disabled) && local.disabled]}>
      <View pointerEvents="none" style={StyleSheet.absoluteFill}>
        <Svg width="100%" height="100%" accessible={false}>
          <Defs>
            <LinearGradient id="pair-desktop" x1="0%" y1={empty ? '100%' : '0%'} x2="100%" y2={empty ? '0%' : '100%'}>
              <Stop offset="0" stopColor={colors.wordmarkOsdy} />
              <Stop offset="1" stopColor={colors.accent} />
            </LinearGradient>
          </Defs>
          <Rect width="100%" height="100%" fill="url(#pair-desktop)" />
        </Svg>
      </View>
      <Icon name="grid" size={20} color={colors.onAccent} />
      <Text style={local.ctaLabel}>{strings.pair}</Text>
    </Pressable>
  );
  return (
    <>
    {empty && <PairingSky />}
    <ScrollView contentContainerStyle={[local.content, empty && local.firstContent]}>
      {!empty && <Text accessibilityRole="header" style={local.heading}>{strings.desktops}</Text>}
      <View style={[local.hero, empty && local.firstHero]}>
        {empty ? (
          <View style={[local.brand, local.firstBrand]}>
            <InteractiveBadge size={100} />
            <View accessible accessibilityLabel={strings.title}>
              <GlyphWordmark width={210} visibleGlyphs={wordmarkGlyphs.length} cursorMode="breathe" />
            </View>
          </View>
        ) : <>
          <View accessible accessibilityLabel={strings.title} style={local.brand}>
            <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={local.brand}>
              <Badge size={120} />
              <GlyphWordmark width={200} visibleGlyphs={wordmarkGlyphs.length} />
            </View>
          </View>
          <View style={local.tagline}>
            {strings.desktopTagline.map((line) => <Text key={line} style={local.taglineText}>{line}</Text>)}
          </View>
        </>}
      </View>
      {message && <Glass style={local.pane}>
        <Text accessibilityLiveRegion="polite" style={styles.error}>{message}</Text>
      </Glass>}
      {!empty && notificationsOff && <Glass style={local.pane}>
        <Text accessibilityLiveRegion="polite" style={styles.notice}>{strings.notificationsOff}</Text>
      </Glass>}
      {loading && <Glass style={[local.pane, styles.badges]}>
        <Spinner />
        <Text accessibilityLiveRegion="polite" style={styles.text}>{strings.loading}</Text>
      </Glass>}
      {desktops.map((desktop) => {
        const status = states.get(desktop.id)?.status ?? 'closed';
        const connected = status === 'connected';
        const count = connected && currentDesktop?.id === desktop.id ? currentDesktop.tabCount : undefined;
        const statusLabel = count === undefined ? strings.status[status]
          : `${strings.status[status]} · ${strings.desktopTabs(count)}`;
        const details = <>
          <View style={[local.tile, !connected && local.offlineTile]}>
            <Icon name="monitor" size={20} color={connected ? colors.wordmarkOsdy : colors.faint} />
          </View>
          <View style={local.body}>
            <Text style={local.title}>{desktop.name}</Text>
            <View style={local.status}>
              <View style={[local.dot, { backgroundColor: statusColor[status] }]} />
              <Text accessibilityLiveRegion="polite" style={local.statusLabel}>{statusLabel}</Text>
            </View>
          </View>
        </>;
        return (
          <View key={desktop.id} style={local.desk}>
            {connected ? <Pressable accessibilityRole="button" accessibilityLabel={desktop.name}
              accessibilityHint={`${strings.sessionOpen} · ${statusLabel}`} accessibilityState={{ disabled }} disabled={disabled}
              style={({ pressed }) => [local.details, pressed && local.pressed]} onPress={() => onOpen(desktop.id)}>
              {details}
              <Icon name="right" size={17} color={colors.faint} />
            </Pressable> : <View style={local.details}>{details}</View>}
            <Pressable accessibilityRole="button" accessibilityLabel={strings.forgetDesktop(desktop.name)}
              accessibilityState={{ disabled }} disabled={disabled} onPress={() => onForget(desktop.id)}
              style={({ pressed }) => [local.forget, disabled && local.disabled, pressed && local.pressed]}>
              <Text style={local.forgetLabel}>{strings.forget}</Text>
            </Pressable>
          </View>
        );
      })}
      {empty && <View style={local.instructions}>
        <View style={local.pixels} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          <PixelSprite path={pixelPaw} size={12} color={colors.accent} />
          <PixelSprite path={pixelHeart} size={16} color={colors.amber} top />
          <PixelSprite path={pixelPaw} size={12} color={colors.teal} />
        </View>
        <View style={local.firstHeading}>
          <Text style={local.eyebrow}>{strings.pairingEyebrow}</Text>
          <Text accessibilityRole="header" style={[local.firstTitle, { fontSize: firstTitleSize }]}>{strings.pairingWelcomeTitle}</Text>
          <Text style={local.subtitle}>{strings.pairingIntro}</Text>
        </View>
        <Text style={local.guideHint}>{guideLead}<Text style={local.guideAction}>{guideAction}</Text>{guideTail}</Text>
        {pairAction}
      </View>}
      {!empty && pairAction}
      {!empty && !currentDesktop && <AccountSettingsEntry />}
    </ScrollView>
    </>
  );
}

const pixelPaw = 'M2 0h2v2H2zM5 0h2v2H5zM0 2h2v2H0zM7 2h2v2H7zM3 4h3v1h1v2H6v1H3V7H2V5h1z';
const pixelHeart = 'M1 1h2v1h1v1h1V2h1V1h2v1h1v3H8v1H7v1H6v1H3V7H2V6H1V5H0V2h1z';

function PixelSprite({ path, size, color, top }: { path: string; size: number; color: string; top?: boolean }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 9 9" style={top ? local.pixelTop : undefined}>
      <Path d={path} fill={color} />
    </Svg>
  );
}

// design/go-pairing .phone: radial-gradient(ellipse at 50% 125%, sky3, sky2 33%, bg 68%).
function PairingSky() {
  return (
    <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
      style={StyleSheet.absoluteFill}>
      <Svg width="100%" height="100%">
        <Defs>
          <RadialGradient id="pairing-sky" cx="50%" cy="125%" rx="71%" ry="177%">
            <Stop offset="0" stopColor={colors.sky[3]} />
            <Stop offset="0.33" stopColor={colors.sky[2]} />
            <Stop offset="0.68" stopColor={colors.bg} />
          </RadialGradient>
        </Defs>
        <Rect width="100%" height="100%" fill="url(#pairing-sky)" />
      </Svg>
    </View>
  );
}

const local = StyleSheet.create({
  content: { alignSelf: 'center', width: '100%', maxWidth: 640, paddingHorizontal: spacing.xl,
    paddingTop: spacing.sm, paddingBottom: spacing.xxl, gap: spacing.md },
  heading: { ...styles.heading, ...font.extrabold, paddingHorizontal: spacing.xs },
  hero: { alignItems: 'center', paddingTop: spacing.lg, paddingBottom: spacing.xl, gap: spacing.md },
  brand: { alignItems: 'center', gap: spacing.md },
  tagline: { alignItems: 'center' },
  taglineText: { color: colors.accent, fontSize: 17, ...font.extrabold, textAlign: 'center' },
  pane: { padding: spacing.lg, gap: spacing.md },
  desk: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, paddingRight: spacing.sm, backgroundColor: colors.surface,
    borderRadius: radii.pane, borderColor: colors.border, borderWidth: 1 },
  details: { flex: 1, flexDirection: 'row', alignItems: 'center', minHeight: 44, gap: spacing.lg,
    paddingHorizontal: spacing.lg, paddingVertical: spacing.md, borderRadius: radii.pane },
  tile: { width: 40, height: 40, borderRadius: radii.card, alignItems: 'center', justifyContent: 'center',
    backgroundColor: 'rgba(122,162,247,0.14)' },
  offlineTile: { backgroundColor: 'rgba(110,113,148,0.15)' },
  body: { flex: 1, minWidth: 0, gap: 2 },
  title: { color: colors.fg, fontSize: 15, ...font.bold },
  status: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  dot: { width: 6, height: 6, borderRadius: 3 },
  statusLabel: { ...font.regular, flexShrink: 1, color: colors.muted, fontSize: typeSize.caption },
  forget: { maxWidth: '32%', minHeight: 44, minWidth: 44, paddingHorizontal: spacing.xs,
    alignItems: 'center', justifyContent: 'center', borderRadius: radii.card },
  forgetLabel: { textAlign: 'center', color: colors.muted, fontSize: typeSize.caption, ...font.semibold },
  pressed: { backgroundColor: colors.hover },
  disabled: { opacity: 0.6 },
  firstContent: { flexGrow: 1, gap: 0, paddingHorizontal: spacing.xxl, paddingTop: spacing.xxl, paddingBottom: spacing.lg },
  firstHero: { gap: spacing.sm, paddingTop: spacing.lg, paddingBottom: 28 },
  firstBrand: { gap: spacing.sm },
  instructions: { flexGrow: 1, gap: 16 },
  pixels: { height: 24, flexDirection: 'row', alignItems: 'center', gap: 12 },
  pixelTop: { alignSelf: 'flex-start' },
  firstHeading: { gap: 8, marginHorizontal: -spacing.xxl, paddingHorizontal: spacing.xxl, paddingVertical: 16,
    backgroundColor: colors.glass, borderColor: colors.glassBorder, borderTopWidth: 1, borderBottomWidth: 1 },
  eyebrow: { ...font.monoBold, color: colors.accent, fontSize: 12, lineHeight: 18,
    includeFontPadding: false, letterSpacing: 1.08, textTransform: 'uppercase' },
  firstTitle: { ...font.bold, color: colors.fg, letterSpacing: -0.5, lineHeight: 30, includeFontPadding: false },
  subtitle: { ...font.regular, color: colors.muted, fontSize: 16, lineHeight: 23, includeFontPadding: false },
  guideHint: { ...font.regular, color: colors.muted, fontSize: 13, lineHeight: 19, includeFontPadding: false },
  guideAction: font.bold,
  cta: { minHeight: 54, marginTop: spacing.lg, padding: spacing.lg, borderRadius: radii.pane, overflow: 'hidden',
    backgroundColor: colors.wordmarkOsdy, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.md },
  firstCta: { marginTop: 'auto', minHeight: 48, paddingHorizontal: spacing.lg, paddingVertical: spacing.md, borderRadius: radii.card },
  ctaLabel: { color: colors.onAccent, fontSize: typeSize.body, ...font.extrabold, flexShrink: 1, textAlign: 'center' },
});
