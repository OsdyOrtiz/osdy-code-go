import { useState } from 'react';
import { Linking, ScrollView, StyleSheet, Text, TextInput, View, useWindowDimensions } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import type { ConnectionStatus } from '../connection';
import type { Desktop } from '../desktops';
import { ComposerSheet, inputColors } from '../features/composer/parts';
import type { DesktopInfo } from '../protocol';
import { strings } from '../strings';
import { Button } from '../ui/Button';
import { AnimatedBanner, AnimatedLogo } from '../ui/Brand';
import { PairingSky, PixelTrio } from '../ui/brand/PairingArt';
import { Glass } from '../ui/Glass';
import { Icon } from '../ui/Icon';
import { Spinner } from '../ui/Spinner';
import type { Update } from '../update';
import { colors, font, radii, spacing, themed, themedStyles, typeSize } from '../ui/theme';
import { styles } from './styles';
import { Touch as Pressable } from '../ui/Touch';
import { AppModal } from '../ui/AppModal';

const statusColor = themed((): Record<ConnectionStatus, string> => ({
  connected: colors.ok,
  connecting: colors.warn,
  waiting: colors.warn,
  closed: colors.faint,
  'closed:revoked': colors.danger,
  'closed:pairing_failed': colors.danger,
  'closed:unsupported_protocol': colors.danger,
}));

export type DesktopState = { status: ConnectionStatus; info?: DesktopInfo };
type Props = {
  desktops: Desktop[];
  states: ReadonlyMap<string, DesktopState>;
  currentDesktop?: { id: string; tabCount?: number };
  loading: boolean;
  busy: boolean;
  message?: string;
  notificationsOff: boolean;
  update?: Update;
  onPair: () => void;
  onForget: (id: string) => void;
  onRename: (id: string, name: string) => void;
  onOpen: (id: string) => void;
};

export function DesktopsScreen({
  desktops, states, currentDesktop, loading, busy, message, notificationsOff, update, onPair, onForget, onRename, onOpen,
}: Props) {
  const { width } = useWindowDimensions();
  const firstTitleSize = Math.max(20, Math.min(26, 26 - (390 - width) / 10));
  const disabled = loading || busy;
  const [forgetting, setForgetting] = useState<Desktop>();
  const [renaming, setRenaming] = useState<{ id: string; name: string }>();
  const newName = renaming?.name.trim();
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
        <View style={[local.brand, empty && local.firstBrand]}>
          <AnimatedLogo size={empty ? 100 : 120} interactive />
          <AnimatedBanner width={empty ? 210 : 200} />
        </View>
      </View>
      {message && <Glass style={local.pane}>
        <Text accessibilityLiveRegion="polite" style={styles.error}>{message}</Text>
      </Glass>}
      {!empty && notificationsOff && <Glass style={local.pane}>
        <Text accessibilityLiveRegion="polite" style={styles.notice}>{strings.notificationsOff}</Text>
      </Glass>}
      {update && <Glass style={local.pane}>
        <Text accessibilityLiveRegion="polite" style={styles.text}>{strings.updateAvailable(update.tag)}</Text>
        <Button variant="primary" title={strings.updateDownload} onPress={() => void Linking.openURL(update.url).catch(() => {})} />
      </Glass>}
      {loading && <Glass style={[local.pane, styles.badges]}>
        <Spinner />
        <Text accessibilityLiveRegion="polite" style={styles.text}>{strings.loading}</Text>
      </Glass>}
      {desktops.map((desktop) => {
        const name = desktop.alias ?? desktop.name;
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
            <Text style={local.title}>{name}</Text>
            <View style={local.status}>
              <View style={[local.dot, { backgroundColor: statusColor[status] }]} />
              <Text accessibilityLiveRegion="polite" style={local.statusLabel}>{statusLabel}</Text>
            </View>
          </View>
        </>;
        return (
          <View key={desktop.id} style={local.desk}>
            {connected ? <Pressable accessibilityRole="button" accessibilityLabel={name}
              accessibilityHint={`${strings.sessionOpen} · ${statusLabel}`} accessibilityState={{ disabled }} disabled={disabled}
              style={({ pressed }) => [local.details, pressed && local.pressed]} onPress={() => onOpen(desktop.id)}>
              {details}
              <Icon name="right" size={17} color={colors.faint} />
            </Pressable> : <View style={local.details}>{details}</View>}
            <Pressable accessibilityRole="button" accessibilityLabel={strings.renameDesktop(name)}
              accessibilityState={{ disabled }} disabled={disabled}
              onPress={() => setRenaming({ id: desktop.id, name })}
              style={({ pressed }) => [local.forget, disabled && local.disabled, pressed && local.pressed]}>
              <Icon name="pen" size={17} color={colors.muted} />
            </Pressable>
            <Pressable accessibilityRole="button" accessibilityLabel={strings.forgetDesktop(name)}
              accessibilityState={{ disabled }} disabled={disabled}
              onPress={() => setForgetting(desktop)}
              style={({ pressed }) => [local.forget, disabled && local.disabled, pressed && local.pressed]}>
              <Text style={local.forgetLabel}>{strings.forget}</Text>
            </Pressable>
          </View>
        );
      })}
      {empty && <View style={local.instructions}>
        <PixelTrio />
        <View style={local.firstHeading}>
          <Text style={local.eyebrow}>{strings.pairingEyebrow}</Text>
          <Text accessibilityRole="header" style={[local.firstTitle, { fontSize: firstTitleSize }]}>{strings.pairingWelcomeTitle}</Text>
          <Text style={local.subtitle}>{strings.pairingIntro}</Text>
        </View>
        <Text style={local.guideHint}>{guideLead}<Text style={local.guideAction}>{guideAction}</Text>{guideTail}</Text>
        {pairAction}
      </View>}
      {!empty && pairAction}
    </ScrollView>
    {renaming && <ComposerSheet centered title={strings.desktopName} onClose={() => setRenaming(undefined)}>
      <TextInput autoFocus accessibilityLabel={strings.desktopName} value={renaming.name}
        onChangeText={(name) => setRenaming({ ...renaming, name })} style={local.input} {...inputColors()} />
      <Button variant="primary" title={strings.saveName} disabled={!newName} onPress={() => {
        if (!newName) return;
        setRenaming(undefined);
        onRename(renaming.id, newName);
      }} />
    </ComposerSheet>}
    {forgetting && <AppModal transparent animationType="fade" supportedOrientations={['portrait', 'landscape']}
      onRequestClose={() => setForgetting(undefined)}>
      <SafeAreaProvider>
        <SafeAreaView style={local.scrim}>
          <Glass accessibilityViewIsModal style={local.dialog}>
            <Text accessibilityRole="header" style={local.dialogTitle}>{strings.confirmForget(forgetting.alias ?? forgetting.name)}</Text>
            <Text style={local.dialogMessage}>{strings.forgetMessage}</Text>
            <View style={local.dialogActions}>
              <Button variant="secondary" style={local.dialogAction} title={strings.cancel}
                onPress={() => setForgetting(undefined)} />
              <Button variant="primary" style={[local.dialogAction, local.destructive]} title={strings.forget}
                onPress={() => { setForgetting(undefined); onForget(forgetting.id); }} />
            </View>
          </Glass>
        </SafeAreaView>
      </SafeAreaProvider>
    </AppModal>}
    </>
  );
}

const local = themedStyles(() => ({
  content: { alignSelf: 'center', width: '100%', maxWidth: 640, paddingHorizontal: spacing.xl,
    paddingTop: spacing.sm, paddingBottom: spacing.xxl, gap: spacing.md },
  heading: { ...styles.heading, ...font.extrabold, ...styles.onBackdrop, paddingHorizontal: spacing.xs },
  hero: { alignItems: 'center', paddingTop: spacing.lg, paddingBottom: spacing.xl, gap: spacing.md },
  brand: { alignItems: 'center', gap: spacing.md },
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
  input: { minHeight: 44, color: colors.fg, backgroundColor: colors.well, ...font.regular,
    borderRadius: radii.well, borderWidth: 1, borderColor: colors.border, paddingHorizontal: spacing.lg },
  pressed: { backgroundColor: colors.hover },
  disabled: { opacity: 0.6 },
  firstContent: { flexGrow: 1, gap: 0, paddingHorizontal: spacing.xxl, paddingTop: spacing.xxl, paddingBottom: spacing.lg },
  firstHero: { gap: spacing.sm, paddingTop: spacing.lg, paddingBottom: 28 },
  firstBrand: { gap: spacing.sm },
  instructions: { flexGrow: 1, gap: 16 },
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
  scrim: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: spacing.lg, backgroundColor: 'rgba(0, 0, 0, 0.6)' },
  dialog: { width: '100%', maxWidth: 440, padding: spacing.xxl, gap: spacing.lg, borderRadius: radii.island,
    backgroundColor: colors.popover, borderColor: colors.border },
  dialogTitle: { color: colors.fg, fontSize: typeSize.title, ...font.bold },
  dialogMessage: { ...font.regular, color: colors.muted, fontSize: typeSize.body, lineHeight: 23 },
  dialogActions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.lg, marginTop: spacing.sm },
  dialogAction: { flexGrow: 1, flexBasis: 128, minHeight: 48 },
  destructive: { backgroundColor: colors.danger },
  ctaLabel: { color: colors.onAccent, fontSize: typeSize.body, ...font.extrabold, flexShrink: 1, textAlign: 'center' },
}));
