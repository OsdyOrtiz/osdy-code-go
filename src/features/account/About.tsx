import { useEffect, useState, useSyncExternalStore } from 'react';
import { Animated, Easing, Linking, StyleSheet, Text, View } from 'react-native';
import type { DesktopInfo } from '../../protocol';
import { AnimatedLogo } from '../../ui/Brand';
import { Glass } from '../../ui/Glass';
import { Icon, type IconName } from '../../ui/Icon';
import { BadgeArt } from '../../ui/brand/BadgeArt';
import { PairingSky } from '../../ui/brand/PairingArt';
import { timing } from '../../ui/brand/motion';
import { backgroundMotion, motionSpeed, subscribeBackgroundMotion } from '../../ui/motionPreference';
import { alpha, mix } from '../../ui/palette';
import { colors, font, radii, spacing, themedStyles, typeSize } from '../../ui/theme';
import { useReducedMotion } from '../../ui/useReducedMotion';
import { accountCopy } from './copy';
import { Touch as Pressable } from '../../ui/Touch';

const repository = 'https://github.com/OsdyOrtiz/osdy-code-go';
const author = 'Osdy Ortiz';
const logoSize = 104;

export function About({ desktop }: { desktop?: DesktopInfo }) {
  const t = accountCopy().about;
  const motion = useSyncExternalStore(subscribeBackgroundMotion, backgroundMotion);
  const reduced = useReducedMotion();
  const speed = reduced ? 0 : motionSpeed[motion];
  const [reveal] = useState(() => new Animated.Value(0));
  const [glow] = useState(() => new Animated.Value(0));
  const [config, setConfig] = useState<typeof import('expo-constants')['default']['expoConfig']>(null);

  useEffect(() => {
    if (!speed) return;
    const entrance = timing(reveal, 1, 680 / speed);
    const ease = Easing.inOut(Easing.cubic);
    const pulse = Animated.loop(Animated.sequence([
      timing(glow, 1, 2800 / speed, 0, ease),
      timing(glow, 0, 2800 / speed, 0, ease),
    ]));
    entrance.start();
    pulse.start();
    return () => {
      entrance.stop();
      pulse.stop();
      glow.setValue(0);
    };
  }, [glow, reveal, speed]);

  useEffect(() => {
    let active = true;
    // Lazy require, as in the app's update check: Jest's VM cannot run dynamic import.
    void Promise.resolve().then(() => {
      const { default: Constants } = require('expo-constants') as typeof import('expo-constants');
      if (active) setConfig(Constants.expoConfig);
    }).catch(() => {});
    return () => { active = false; };
  }, []);

  // One clock staggers the cards without hiding any content while the OS preference loads.
  const revealCard = (index: number) => {
    if (!speed) return undefined;
    const inputRange = [index * 0.14, index * 0.14 + 0.58];
    return {
      opacity: reveal.interpolate({ inputRange, outputRange: [0.7, 1], extrapolate: 'clamp' }),
      transform: [{ translateY: reveal.interpolate({ inputRange, outputRange: [10, 0], extrapolate: 'clamp' }) }],
    };
  };
  const glowStyle = speed ? {
    opacity: glow.interpolate({ inputRange: [0, 1], outputRange: [0.45, 0.95] }),
    transform: [{ scale: glow.interpolate({ inputRange: [0, 1], outputRange: [0.94, 1.13] }) }],
  } : undefined;

  const version = config?.version;
  const build = config?.android?.versionCode;
  const versionText = version ? (build === undefined ? version : t.versionWithBuild(version, build)) : t.versionUnavailable;
  const links: { label: string; url: string; icon: IconName }[] = [
    { label: t.repository, url: repository, icon: 'branch' },
    { label: t.issues, url: `${repository}/issues`, icon: 'info' },
    { label: t.license, url: `${repository}/blob/main/LICENSE`, icon: 'shield' },
    { label: t.website, url: 'https://landing-osdy.vercel.app/', icon: 'sparkles' },
    { label: 'Osdy Code Desktop', url: 'https://github.com/OsdyOrtiz/osdy-code-desktop', icon: 'monitor' },
  ];

  return (
    <View style={styles.content}>
      <Glass style={styles.hero}>
        <View style={styles.stage} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          <PairingSky />
          <View style={styles.artwork}>
            <View style={styles.leftSpark}><Icon name="sparkles" size={22} color={colors.teal} /></View>
            <View style={styles.halo}>
              <Animated.View style={[styles.glow, glowStyle]} />
              {speed ? <AnimatedLogo size={logoSize} /> : <BadgeArt size={logoSize} />}
            </View>
            <View style={styles.rightSpark}><Icon name="sparkles" size={16} color={colors.amber} /></View>
          </View>
        </View>
        <View style={styles.heroBody}>
          <Text accessibilityRole="header" style={styles.heroTitle}>Osdy Code Go</Text>
          <Text style={[styles.note, styles.heroDescription]}>{t.description}</Text>
          <View style={[styles.wrap, styles.release]}>
            <View style={styles.chip}>
              <Text style={styles.eyebrow}>{t.version}</Text>
              <Text style={styles.chipValue}>{versionText}</Text>
            </View>
            <View style={styles.chip}>
              <Text style={styles.eyebrow}>{t.license}</Text>
              <Text style={styles.chipValue}>MIT</Text>
            </View>
          </View>
        </View>
      </Glass>

      <Animated.View style={revealCard(0)}>
        <Glass style={[styles.card, styles.lead]}>
          <View style={[styles.tile, desktop && styles.tileConnected]}>
            <Icon name="monitor" size={20} color={desktop ? colors.ok : colors.muted} />
          </View>
          <View style={styles.detail}>
            <Text style={styles.eyebrow}>{t.desktop}</Text>
            <Text style={styles.value}>{desktop ? `${desktop.name} ${desktop.version}` : t.notConnected}</Text>
          </View>
        </Glass>
      </Animated.View>

      <Animated.View style={revealCard(1)}>
        <Glass style={styles.card}>
          <Text accessibilityRole="header" style={styles.title}>{t.projectLinks}</Text>
          <View style={styles.wrap}>
            {links.map((link) => <AboutLink key={link.url} {...link} />)}
          </View>
        </Glass>
      </Animated.View>

      <Animated.View style={revealCard(2)}>
        <Glass style={styles.card}>
          <View style={styles.lead}>
            <View style={styles.tile}><Icon name="user" size={20} color={colors.accent} /></View>
            <View style={styles.detail}>
              <Text style={styles.eyebrow}>{t.author}</Text>
              <Text accessibilityRole="header" style={styles.title}>{author}</Text>
            </View>
          </View>
          <Text style={styles.note}>{t.authorRole}</Text>
          <View style={styles.motto}>
            <Icon name="heart" size={18} color={colors.danger} />
            <Text style={styles.quote}>Conocimiento de Senior, Corazón de Junior</Text>
          </View>
        </Glass>
      </Animated.View>

      <Animated.View style={revealCard(3)}>
        <Glass style={styles.card}>
          <View style={styles.lead}>
            <View style={styles.tile}><Icon name="shield" size={20} color={colors.accent} /></View>
            <Text accessibilityRole="header" style={[styles.title, styles.detail]}>{t.thirdParty}</Text>
          </View>
          <Text style={styles.note}>{t.thirdPartyNote}</Text>
          <View style={styles.wrap}>
            <AboutLink label="package.json" url={`${repository}/blob/main/package.json`} icon="file" />
          </View>
        </Glass>
      </Animated.View>
    </View>
  );
}

function AboutLink({ label, url, icon }: { label: string; url: string; icon: IconName }) {
  return (
    <Pressable accessibilityRole="link" onPress={() => { void Linking.openURL(url).catch(() => {}); }}
      style={({ pressed }) => [styles.link, pressed && styles.pressed]}>
      <Icon name={icon} size={16} color={colors.accent} />
      <Text style={styles.linkLabel}>{label}</Text>
    </Pressable>
  );
}

const styles = themedStyles(() => ({
  content: { gap: spacing.lg },
  hero: { borderRadius: radii.island, overflow: 'hidden', backgroundColor: colors.screen,
    borderColor: mix(colors.border, colors.accent, 0.4) },
  stage: { height: 150, alignItems: 'center', justifyContent: 'center', borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border },
  artwork: { width: 204, alignItems: 'center' },
  halo: { width: 120, height: 120, borderRadius: radii.pill, alignItems: 'center', justifyContent: 'center',
    backgroundColor: alpha(colors.accent, 0.12), borderWidth: 1, borderColor: alpha(colors.accent, 0.38) },
  glow: { ...StyleSheet.absoluteFill, borderRadius: radii.pill, backgroundColor: alpha(colors.accent, 0.28), opacity: 0.45 },
  leftSpark: { position: 'absolute', left: 8, top: 18 },
  rightSpark: { position: 'absolute', right: 10, bottom: 24 },
  heroBody: { alignItems: 'center', gap: spacing.md, padding: spacing.xxl },
  heroTitle: { color: colors.fg, fontSize: 30, ...font.extrabold, textAlign: 'center' },
  heroDescription: { textAlign: 'center', maxWidth: 360 },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  release: { justifyContent: 'center', marginTop: spacing.sm },
  chip: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'center', gap: spacing.sm,
    maxWidth: '100%', paddingHorizontal: spacing.lg, paddingVertical: spacing.sm, borderRadius: radii.pill,
    backgroundColor: colors.well, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
  eyebrow: { color: colors.muted, fontSize: typeSize.caption, ...font.bold, letterSpacing: 0.6, textTransform: 'uppercase' },
  chipValue: { color: colors.fg, fontSize: typeSize.small, ...font.mono, flexShrink: 1 },
  card: { gap: spacing.lg, padding: spacing.xl, backgroundColor: colors.surface, borderColor: colors.border },
  lead: { flexDirection: 'row', alignItems: 'center', gap: spacing.lg },
  tile: { width: 40, height: 40, borderRadius: radii.card, alignItems: 'center', justifyContent: 'center',
    backgroundColor: alpha(colors.accent, 0.13) },
  tileConnected: { backgroundColor: alpha(colors.ok, 0.14) },
  detail: { flex: 1, gap: spacing.xs },
  title: { color: colors.fg, fontSize: typeSize.title, ...font.bold },
  note: { color: colors.muted, fontSize: typeSize.label, ...font.regular },
  value: { color: colors.fg, fontSize: typeSize.body, ...font.semibold },
  motto: { flexDirection: 'row', gap: spacing.md, alignItems: 'center', padding: spacing.lg,
    borderRadius: radii.card, backgroundColor: alpha(colors.danger, 0.10) },
  quote: { color: colors.fg, fontSize: typeSize.label, ...font.italic, flex: 1 },
  link: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, maxWidth: '100%',
    minWidth: 44, minHeight: 44, paddingHorizontal: spacing.lg, paddingVertical: spacing.sm,
    borderRadius: radii.pill, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border,
    backgroundColor: colors.raised },
  linkLabel: { color: colors.fg, fontSize: typeSize.label, ...font.semibold, flexShrink: 1 },
  pressed: { backgroundColor: colors.hover },
}));
