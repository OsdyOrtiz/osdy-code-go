import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import type { ConnectionStatus } from '../connection';
import type { Desktop } from '../desktops';
import { AccountSettingsEntry } from '../features/account';
import type { DesktopInfo } from '../protocol';
import { strings, type Language } from '../strings';
import { Badge } from '../ui/Brand';
import { wordmarkGlyphs } from '../ui/brand/artwork';
import { GlyphWordmark } from '../ui/brand/GlyphWordmark';
import { Glass } from '../ui/Glass';
import { Icon } from '../ui/Icon';
import { Spinner } from '../ui/Spinner';
import { colors, mono, radii, spacing, typeSize } from '../ui/theme';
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
  language: Language;
  onLanguageChange: (language: Language) => void;
  onPair: () => void;
  onForget: (id: string) => void;
  onOpen: (id: string) => void;
};

export function DesktopsScreen({
  desktops, states, currentDesktop, loading, busy, message, notificationsOff, language, onLanguageChange, onPair, onForget, onOpen,
}: Props) {
  const disabled = loading || busy;
  const empty = !loading && !message && !desktops.length;
  return (
    <ScrollView contentContainerStyle={local.content}>
      {empty ? <>
        <View style={local.top}>
          <Icon name="monitor" size={20} color={colors.wordmarkOsdy} />
          <Text accessibilityRole="header" style={local.topTitle}>{strings.desktops}</Text>
          <Text style={[local.eyebrow, local.topMeta]}>{strings.pairingLabel}</Text>
        </View>
        <View style={local.steps}>
          {strings.pairingSteps.map((step, index) => (
            <View style={local.step} key={step}>
              <Text accessible={false} style={[local.stepNumber, index === 0 && local.currentNumber]}>0{index + 1}</Text>
              <Text style={[local.stepLabel, index === 0 && local.currentStep]}>{step}</Text>
            </View>
          ))}
        </View>
      </> : <Text accessibilityRole="header" style={local.heading}>{strings.desktops}</Text>}
      <View style={[local.hero, empty && local.firstHero]}>
        <View accessible accessibilityLabel={strings.title} style={local.brand}>
          <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={local.brand}>
            <Badge size={empty ? 100 : 120} />
            <GlyphWordmark width={empty ? 210 : 200} visibleGlyphs={wordmarkGlyphs.length} />
          </View>
        </View>
        <View style={local.tagline}>
          {strings.desktopTagline.map((line) => <Text key={line} style={[local.taglineText, empty && local.amberTagline]}>{line}</Text>)}
        </View>
      </View>
      {message && <Glass style={local.pane}>
        <Text accessibilityLiveRegion="polite" style={styles.error}>{message}</Text>
      </Glass>}
      {notificationsOff && <Glass style={local.pane}>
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
        <Text style={local.eyebrow}>{strings.pairingFirst}</Text>
        <Text accessibilityRole="header" style={local.heading}>{strings.empty}</Text>
        <Text style={styles.text}>{strings.pairingIntro}</Text>
        <Glass style={local.guide}>
          <Text style={local.guideTitle}>{strings.pairingGuide}</Text>
          <Text style={styles.text}>{strings.pairingGuideHint}</Text>
        </Glass>
      </View>}
      <Pressable accessibilityRole="button" accessibilityLabel={strings.pair} accessibilityState={{ disabled }}
        disabled={disabled} onPress={onPair}
        style={({ pressed }) => [local.cta, (pressed || disabled) && local.disabled]}>
        <View pointerEvents="none" style={StyleSheet.absoluteFill}>
          <Svg width="100%" height="100%" accessible={false}>
            <Defs>
              <LinearGradient id="pair-desktop" x1="0%" y1="0%" x2="100%" y2="100%">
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
      <View accessibilityRole="radiogroup" accessibilityLabel={strings.languageSelector} style={local.language}>
        <Text style={local.languageLabel}>{strings.languageSelector}</Text>
        <View style={local.segments}>
          {(['es', 'en'] as const).map((option) => {
            const selected = language === option;
            return (
              <Pressable key={option} accessibilityRole="radio" accessibilityLabel={strings.languageName[option]}
                accessibilityState={{ selected, checked: selected }} style={[local.segment, selected && local.selected]}
                onPress={() => onLanguageChange(option)}>
                <Text style={[local.languageLabel, selected && local.selectedLabel]}>{strings.languageCode[option]}</Text>
              </Pressable>
            );
          })}
        </View>
      </View>
      {!currentDesktop && <AccountSettingsEntry />}
    </ScrollView>
  );
}

const local = StyleSheet.create({
  content: { alignSelf: 'center', width: '100%', maxWidth: 640, paddingHorizontal: spacing.xl,
    paddingTop: spacing.sm, paddingBottom: spacing.xxl, gap: spacing.md },
  heading: { ...styles.heading, fontWeight: '800', paddingHorizontal: spacing.xs },
  hero: { alignItems: 'center', paddingTop: spacing.lg, paddingBottom: spacing.xl, gap: spacing.md },
  brand: { alignItems: 'center', gap: spacing.md },
  tagline: { alignItems: 'center' },
  taglineText: { color: colors.accent, fontSize: 17, fontWeight: '800', textAlign: 'center' },
  pane: { padding: spacing.lg, gap: spacing.md },
  desk: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, paddingRight: spacing.sm, backgroundColor: colors.surface,
    borderRadius: radii.pane, borderColor: colors.border, borderWidth: 1 },
  details: { flex: 1, flexDirection: 'row', alignItems: 'center', minHeight: 44, gap: spacing.lg,
    paddingHorizontal: spacing.lg, paddingVertical: spacing.md, borderRadius: radii.pane },
  tile: { width: 40, height: 40, borderRadius: radii.card, alignItems: 'center', justifyContent: 'center',
    backgroundColor: 'rgba(122,162,247,0.14)' },
  offlineTile: { backgroundColor: 'rgba(110,113,148,0.15)' },
  body: { flex: 1, minWidth: 0, gap: 2 },
  title: { color: colors.fg, fontSize: 15, fontWeight: '700' },
  status: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  dot: { width: 6, height: 6, borderRadius: 3 },
  statusLabel: { flexShrink: 1, color: colors.muted, fontSize: typeSize.caption },
  forget: { maxWidth: '32%', minHeight: 44, minWidth: 44, paddingHorizontal: spacing.xs,
    alignItems: 'center', justifyContent: 'center', borderRadius: radii.card },
  forgetLabel: { textAlign: 'center', color: colors.muted, fontSize: typeSize.caption, fontWeight: '600' },
  pressed: { backgroundColor: colors.hover },
  disabled: { opacity: 0.6 },
  top: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: spacing.md },
  topTitle: { flex: 1, color: colors.fg, fontSize: typeSize.label, fontWeight: '800' },
  topMeta: { color: colors.muted, flexShrink: 1 },
  eyebrow: { color: colors.accent, fontFamily: mono, fontSize: typeSize.caption, fontWeight: '700',
    letterSpacing: 1, textTransform: 'uppercase' },
  steps: { flexDirection: 'row', borderBottomColor: colors.border, borderBottomWidth: 1, paddingBottom: spacing.lg },
  step: { flex: 1, alignItems: 'center', gap: spacing.xs },
  stepNumber: { overflow: 'hidden', minWidth: 26, padding: spacing.xs, borderRadius: radii.pill, textAlign: 'center',
    color: colors.fg, backgroundColor: colors.raised, fontFamily: mono, fontSize: typeSize.small, fontWeight: '700' },
  currentNumber: { backgroundColor: colors.accent, color: colors.onAccent },
  stepLabel: { color: colors.muted, fontSize: typeSize.caption, textAlign: 'center' },
  currentStep: { color: colors.accent, fontWeight: '700' },
  firstHero: { gap: spacing.sm },
  amberTagline: { color: colors.amber, fontSize: typeSize.label },
  instructions: { gap: spacing.md },
  guide: { padding: spacing.xl, gap: spacing.sm, borderLeftWidth: 2, borderLeftColor: colors.amber,
    borderTopLeftRadius: 0, borderBottomLeftRadius: 0, marginTop: spacing.md },
  guideTitle: { color: colors.amber, fontSize: typeSize.body, fontWeight: '800' },
  cta: { minHeight: 54, marginTop: spacing.lg, padding: spacing.lg, borderRadius: radii.pane, overflow: 'hidden',
    backgroundColor: colors.wordmarkOsdy, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.md },
  ctaLabel: { color: colors.onAccent, fontSize: typeSize.body, fontWeight: '800', flexShrink: 1, textAlign: 'center' },
  language: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'center', gap: spacing.md },
  languageLabel: { color: colors.muted, fontSize: typeSize.small, fontWeight: '600' },
  segments: { flexDirection: 'row', backgroundColor: colors.well, borderRadius: radii.card },
  segment: { minWidth: 44, minHeight: 44, justifyContent: 'center', alignItems: 'center', borderRadius: radii.card },
  selected: { backgroundColor: colors.raised },
  selectedLabel: { color: colors.fg },
});
