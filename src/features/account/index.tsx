import { createContext, useContext, useEffect, useMemo, useState, useSyncExternalStore, type ReactNode } from 'react';
import { Animated, BackHandler, Easing, ScrollView, StyleSheet, Text, View } from 'react-native';
import { appLock, setAppLock, subscribeAppLock } from '../../appLock';
import type { Connection, ConnectionStatus } from '../../connection';
import { setFeedbackPreference, useFeedbackPreferences, type FeedbackChannel } from '../../feedback';
import type { Account, Accounts, DesktopInfo } from '../../protocol';
import { styles as screenStyles } from '../../screens/styles';
import { language as currentLanguage, strings, type Language } from '../../strings';
import { Button } from '../../ui/Button';
import { Chip } from '../../ui/Chip';
import { Icon, type IconName } from '../../ui/Icon';
import { timing } from '../../ui/brand/motion';
import { introPreference, intros, setIntroPreference, subscribeIntroPreference, type IntroId } from '../../ui/introPreference';
import { backgroundMotion, setBackgroundMotion, subscribeBackgroundMotion } from '../../ui/motionPreference';
import { Spinner } from '../../ui/Spinner';
import { colors, currentTheme, font, radii, setTheme, spacing, subscribeTheme, themedStyles, themes, typeSize,
  type Theme } from '../../ui/theme';
import { originalThemeNames, themeCatalog } from '../../ui/themeCatalog';
import { Touch } from '../../ui/Touch';
import { useReducedMotion } from '../../ui/useReducedMotion';
import { useWideLayout } from '../../ui/useWideLayout';
import { palCopy } from '../pal/copy';
import { PalPicker } from '../pal/PalPicker';
import { About } from './About';
import { accountCopy } from './copy';
import { MotionBar } from './MotionBar';
import type { useAccountActions } from './useLiveAccounts';

type AppSettings = { language: Language; onLanguageChange: (language: Language) => void };
const AppSettingsContext = createContext<AppSettings | null>(null);

export function AppSettingsProvider({ language, onLanguageChange, children }: AppSettings & { children: ReactNode }) {
  const value = useMemo(() => ({ language, onLanguageChange }), [language, onLanguageChange]);
  return <AppSettingsContext.Provider value={value}>{children}</AppSettingsContext.Provider>;
}

/** A setting's own screen; `null` is the list of settings. */
type Setting = 'language' | 'themes' | 'intros' | 'pal' | 'about';
// A theme change remounts every screen: reopen the screen that was showing under the previous theme.
let remembered: { setting: Setting | null; theme: string } | undefined;

export type AccountScreenProps = { status: ConnectionStatus; connection: Connection; desktop?: DesktopInfo };

export function AccountScreen({ status, connection, desktop }: AccountScreenProps) {
  const t = accountCopy();
  const pal = palCopy();
  const [setting, setSetting] = useState<Setting | null>(() =>
    remembered && remembered.theme !== currentTheme().name ? remembered.setting : null);
  useEffect(() => { remembered = { setting, theme: currentTheme().name }; }, [setting]);
  // Read here, not in the entering screen: the hook reports reduced until the OS answers.
  const reduced = useReducedMotion();
  // Android back on a setting returns to the list; on the list the app's back handles it.
  useEffect(() => {
    if (!setting) return;
    let subscription: ReturnType<typeof BackHandler.addEventListener> | undefined;
    let active = true;
    // Registered after the app's own listener (also after a theme remount), so this one answers first.
    void Promise.resolve().then(() => {
      if (active) subscription = BackHandler.addEventListener('hardwareBackPress', () => {
        setSetting(null);
        return true;
      });
    });
    return () => { active = false; subscription?.remove(); };
  }, [setting]);

  return (
    <ScrollView contentContainerStyle={styles.screen}>
      <Enter key={setting ?? 'list'} from={setting ? 24 : -24} reduced={reduced}>
        {setting ? <>
          <View style={styles.title}>
            <Touch accessibilityRole="button" accessibilityLabel={t.backLabel} onPress={() => setSetting(null)}
              style={({ pressed }) => [styles.back, pressed && styles.pressed]}>
              <Icon name="left" size={20} color={colors.accent} />
              <Text style={[styles.backLabel, styles.onBackdrop]}>{t.back}</Text>
            </Touch>
            <Text accessibilityRole="header" style={styles.heading}>{setting === 'pal' ? pal.title : t.screens[setting]}</Text>
          </View>
          {setting === 'language' ? <LanguageSection /> : setting === 'themes' ? <ThemesSection reduced={reduced} />
            : setting === 'intros' ? <IntrosSection />
            : setting === 'pal' ? (status === 'connected'
              ? <PalPicker key={connection.generation} connection={connection} generation={connection.generation} />
              : <Text style={[styles.note, styles.onBackdrop]}>{pal.offline}</Text>)
              : <About desktop={status === 'connected' ? desktop : undefined} />}
        </> : <>
          <Text accessibilityRole="header" style={styles.heading}>{strings.account}</Text>
          <SettingsList onOpen={setSetting} />
        </>}
      </Enter>
    </ScrollView>
  );
}

/** The agent's account feed and actions, embedded in the chat panel. */
export function AccountsSection({ accounts, notice: problem, actions }: {
  accounts: Accounts | null | undefined; notice?: string; actions: ReturnType<typeof useAccountActions>;
}) {
  const t = accountCopy();
  const { switching, refreshing, error, switchTo, refresh } = actions;
  const claudeRows = accounts?.claudeAccounts ?? [];
  const notice = problem ?? (accounts === undefined ? t.loading : accounts === null ? t.unavailable :
    accounts.accounts.length || claudeRows.length ? undefined : t.empty);

  return <View style={styles.list}>
    <View style={styles.sectionRow}>
      <SectionTitle title={t.accounts} />
      {!!accounts?.accounts.length && <Button title={t.refresh} variant="ghost"
        disabled={refreshing} onPress={() => { void refresh(); }} />}
    </View>
    {notice && <Text accessibilityLiveRegion="polite" style={[styles.note, styles.onBackdrop]}>{notice}</Text>}
    {accounts && switching && <View style={styles.status}>
      <Spinner />
      <Text accessibilityLiveRegion="polite" style={[styles.note, styles.onBackdrop]}>{t.switching(switching)}</Text>
    </View>}
    {accounts && error && <Text accessibilityRole="alert" accessibilityLiveRegion="polite"
      style={[styles.note, styles.error, styles.onBackdrop]}>{error}</Text>}
    {/* Provider headers only once a Claude account exists, as in the desktop picker. */}
    {claudeRows.length > 0 && !!accounts?.accounts.length && <SectionTitle title={t.codex} />}
    {!!accounts?.accounts.length && accountRows(accounts.accounts, true)}
    {claudeRows.length > 0 && <SectionTitle title={t.claude} />}
    {claudeRows.length > 0 && accountRows(claudeRows, false)}
    {accounts?.truncated && <Text style={[styles.note, styles.onBackdrop]}>{t.truncated}</Text>}
  </View>;

  /** One provider's rows. Only Codex has usage: the desktop has no usage lookup for Claude accounts. */
  function accountRows(list: Account[], usage: boolean) {
    return <View style={styles.group}>
      {list.map((account, index) => (
        <View key={`${index}:${account.name}`} style={[styles.account, index > 0 && styles.divider]}>
          <View style={styles.rowHead}>
            <View style={[styles.tile, account.active && styles.tileActive]}>
              <Icon name="user" size={18} color={account.active ? colors.accent : colors.muted} />
            </View>
            <View style={styles.grow}>
              <Text style={styles.label}>{account.name}</Text>
              {account.binding !== undefined && <Text style={styles.note}>{t.binding(account.binding)}</Text>}
            </View>
            {account.active && <Chip label={t.active} tone="ok" />}
          </View>
          {/* The extension's own usage text: no bars or percentages of our own. */}
          {usage && <Text style={[styles.indent, account.usage !== undefined ? styles.usage : styles.note]}>
            {account.usage ?? t.noUsage}</Text>}
          {(usage || !account.active) && <View style={[styles.indent, styles.actions]}>
            {usage && <ActionLink title={t.refresh} label={t.refreshOne(account.name)} disabled={refreshing}
              onPress={() => { void refresh(account.name); }} />}
            {!account.active && <ActionLink title={t.use} label={t.useOne(account.name)} disabled={!!switching}
              onPress={() => { void switchTo(account.name); }} />}
          </View>}
        </View>
      ))}
    </View>;
  }
}

const settingIcons: Record<Setting, IconName> = {
  language: 'feather', themes: 'sparkles', intros: 'monitor', pal: 'paw', about: 'info',
};
const settings = ['language', 'themes', 'intros', 'pal'] as const;
const introNames: Record<IntroId, string> = { original: 'Original', voltaje: 'Voltaje', prisma: 'Prisma' };
const feedbackIcons: Record<FeedbackChannel, IconName> = { sound: 'activity', haptics: 'zap' };
const feedbackChannels = ['sound', 'haptics'] as const;

/** Each screen slides and fades in from its side; with reduced motion it simply appears. */
function Enter({ from, reduced, children }: { from: number; reduced: boolean; children: ReactNode }) {
  const [progress] = useState(() => new Animated.Value(reduced ? 1 : 0));
  useEffect(() => {
    if (reduced) {
      progress.setValue(1);
      return;
    }
    const run = timing(progress, 1, 220, 0, Easing.out(Easing.cubic));
    run.start();
    return () => run.stop();
  }, [progress, reduced]);
  return <Animated.View style={[styles.enter, !reduced && {
    opacity: progress, transform: [{ translateX: progress.interpolate({ inputRange: [0, 1], outputRange: [from, 0] }) }],
  }]}>{children}</Animated.View>;
}

/** The preference rows: icon, title, the current value and a chevron to its own screen. */
function SettingsList({ onOpen }: { onOpen: (setting: Setting) => void }) {
  const t = accountCopy();
  const pal = palCopy();
  const titles = { ...t.screens, pal: pal.title };
  const language = useContext(AppSettingsContext)?.language ?? currentLanguage;
  const theme = useSyncExternalStore(subscribeTheme, currentTheme);
  const motion = useSyncExternalStore(subscribeBackgroundMotion, backgroundMotion);
  const intro = useSyncExternalStore(subscribeIntroPreference, introPreference);
  const feedback = useFeedbackPreferences();
  const values: Record<Setting, string> = {
    language: strings.languageName[language],
    themes: `${theme.name} · ${t.motionValues[motion]}`,
    intros: introNames[intro],
    pal: pal.subtitle,
    about: t.aboutValue,
  };
  const renderSetting = (setting: Setting, index = 0) => (
    <Touch key={setting} accessibilityRole="button" accessibilityLabel={titles[setting]}
      accessibilityValue={{ text: values[setting] }} onPress={() => onOpen(setting)}
      style={({ pressed }) => [styles.option, index > 0 && styles.divider, pressed && styles.pressed]}>
      <View style={[styles.tile, styles.tileActive]}>
        <Icon name={settingIcons[setting]} size={18} color={colors.accent} />
      </View>
      <View style={styles.grow}>
        <Text style={styles.label}>{titles[setting]}</Text>
        <Text numberOfLines={1} style={styles.note}>{values[setting]}</Text>
      </View>
      <Icon name="right" size={18} color={colors.faint} />
    </Touch>
  );
  return (
    <View style={styles.list}>
      <SectionTitle title={t.preferences} />
      <View style={styles.group}>
        {settings.map(renderSetting)}
      </View>
      <LockSection />
      <SectionTitle title={t.feedbackTitle} />
      <View style={styles.group}>
        {feedbackChannels.map((channel, index) => {
          const on = feedback[channel];
          return <SwitchRow key={channel} label={t.feedback[channel]} icon={feedbackIcons[channel]} on={on}
            divider={index > 0} onPress={() => setFeedbackPreference(channel, !on)} />;
        })}
      </View>
      <View style={styles.group}>{renderSetting('about')}</View>
    </View>
  );
}

function LockSection() {
  const t = accountCopy().lock;
  const { enabled } = useSyncExternalStore(subscribeAppLock, appLock);
  const [problem, setProblem] = useState<'none' | 'saveFailed'>();
  async function toggle() {
    const result = await setAppLock(!enabled);
    setProblem(result === 'none' || result === 'saveFailed' ? result : undefined);
  }
  return <>
    <SectionTitle title={t.title} />
    <View style={styles.group}>
      <SwitchRow label={t.label} icon="shield" on={enabled} onPress={() => void toggle()} />
    </View>
    <Text accessibilityLiveRegion="polite" style={[styles.note, problem && styles.error, styles.onBackdrop]}>
      {problem ? t[problem] : t.hint}</Text>
  </>;
}

function SwitchRow({ label, icon, on, divider, onPress }: {
  label: string; icon: IconName; on: boolean; divider?: boolean; onPress: () => void;
}) {
  return <Touch accessibilityRole="switch" accessibilityLabel={label}
    accessibilityState={{ checked: on }} onPress={onPress}
    style={({ pressed }) => [styles.option, divider && styles.divider, pressed && styles.pressed]}>
    <View style={[styles.tile, styles.tileActive]}>
      <Icon name={icon} size={18} color={colors.accent} />
    </View>
    <Text style={[styles.label, styles.grow]}>{label}</Text>
    <View accessible={false} style={[styles.track, on && styles.trackOn]}>
      <View style={[styles.thumb, on && styles.thumbOn]} />
    </View>
  </Touch>;
}

function SectionTitle({ title }: { title: string }) {
  return <Text accessibilityRole="header" style={styles.sectionTitle}>{title}</Text>;
}

function ActionLink({ title, label, disabled, onPress }: {
  title: string; label: string; disabled: boolean; onPress: () => void;
}) {
  return (
    <Touch accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled }}
      disabled={disabled} onPress={onPress}
      style={({ pressed }) => [styles.action, pressed && styles.pressed, disabled && styles.disabled]}>
      <Text style={styles.actionLabel}>{title}</Text>
    </Touch>
  );
}

function LanguageSection() {
  const settings = useContext(AppSettingsContext);
  if (!settings) return null;
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={strings.languageSelector} style={styles.list}>
      <SectionTitle title={strings.languageSelector} />
      <View style={styles.group}>
        {(['es', 'en'] as const).map((option, index) => {
          const selected = settings.language === option;
          return <Touch key={option} accessibilityRole="radio" accessibilityLabel={strings.languageName[option]}
            accessibilityState={{ selected, checked: selected }} onPress={() => settings.onLanguageChange(option)}
            style={({ pressed }) => [styles.option, index > 0 && styles.divider, pressed && styles.pressed]}>
            <View style={[styles.tile, selected && styles.tileActive]}>
              <Text accessible={false} style={[styles.code, selected && styles.codeActive]}>{option.toUpperCase()}</Text>
            </View>
            <Text style={[styles.label, styles.grow]}>{strings.languageName[option]}</Text>
            {selected && <Icon name="check" size={20} color={colors.accent} />}
          </Touch>;
        })}
      </View>
    </View>
  );
}

/** The launch intro: one radio per sequence, with its length; the choice plays at the next launch. */
function IntrosSection() {
  const t = accountCopy();
  const active = useSyncExternalStore(subscribeIntroPreference, introPreference);
  return (
    <View style={styles.list}>
      <View accessibilityRole="radiogroup" accessibilityLabel={t.introGroup} style={styles.list}>
        <SectionTitle title={t.introGroup} />
        <View style={styles.group}>
          {intros.map((intro, index) => {
            const selected = active === intro;
            return <Touch key={intro} accessibilityRole="radio" accessibilityLabel={introNames[intro]}
              accessibilityValue={{ text: t.introDurations[intro] }} accessibilityState={{ selected, checked: selected }}
              onPress={() => setIntroPreference(intro)}
              style={({ pressed }) => [styles.option, index > 0 && styles.divider, pressed && styles.pressed]}>
              <View style={styles.grow}>
                <Text style={styles.label}>{introNames[intro]}</Text>
                <Text style={styles.note}>{t.introDurations[intro]}</Text>
              </View>
              {selected && <Icon name="check" size={20} color={colors.accent} />}
            </Touch>;
          })}
        </View>
      </View>
      <Text style={[styles.note, styles.onBackdrop]}>{t.introHint}</Text>
    </View>
  );
}

const infoOf = new Map(themeCatalog.map((source) => [source.name, source.info]));
const themeSections = [
  { id: 'originals', icon: 'sparkles', entries: themes.filter(({ name }) => originalThemeNames.has(name)) },
  { id: 'classics', icon: 'grid', entries: themes.filter(({ name }) => !originalThemeNames.has(name)) },
] as const;

function ThemesSection({ reduced }: { reduced: boolean }) {
  const t = accountCopy();
  const active = useSyncExternalStore(subscribeTheme, currentTheme);
  // Two tiles a row on phones, three on the unfolded or tablet layout.
  const cell = useWideLayout() ? styles.cellWide : styles.cell;
  const motion = useSyncExternalStore(subscribeBackgroundMotion, backgroundMotion);
  return <View style={styles.list}>
    <View style={styles.list}>
      <SectionTitle title={t.backgroundMotion} />
      <MotionBar value={motion} onChange={setBackgroundMotion} reduced={reduced} />
    </View>
    <Text style={[styles.note, styles.onBackdrop]}>{t.themeHint}</Text>
    {themeSections.map(({ id, icon, entries }) => {
      const group = t.themeGroups[id];
      return <View key={id} accessibilityRole="radiogroup" accessibilityLabel={group} style={styles.list}>
        <View style={styles.themeGroupHeader}>
          <View accessible={false} style={styles.themeGroupIcon}>
            <Icon name={icon} size={14} color={colors.accent} />
          </View>
          <Text accessibilityRole="header" style={[styles.label, styles.onBackdrop]}>{group}</Text>
        </View>
        <View style={styles.grid}>
          {entries.map(({ name, light, palette }) => {
            const selected = active.name === name;
            const tone = t.themeTone[light ? 'light' : 'dark'];
            return <View key={name} style={cell}>
              <Touch accessibilityRole="radio" accessibilityLabel={name} accessibilityValue={{ text: tone }}
                accessibilityState={{ selected, checked: selected }} onPress={() => setTheme(name)}
                style={({ pressed }) => [styles.themeTile, selected && styles.themeSelected, pressed && styles.pressed]}>
                <ThemePreview palette={palette} info={infoOf.get(name) ?? palette.brand} />
                <View style={styles.themeName}>
                  <View style={styles.grow}>
                    <Text numberOfLines={2} style={styles.themeLabel}>{name}</Text>
                    <Text style={styles.themeTone}>{tone}</Text>
                  </View>
                  {selected && <Icon name="check" size={16} color={colors.accent} />}
                </View>
              </Touch>
            </View>;
          })}
        </View>
      </View>;
    })}
  </View>;
}

/** A tiny window in the theme's own colors: a surface bar, then accent, foreground and muted strokes. */
function ThemePreview({ palette, info }: { palette: Theme['palette']; info: string }) {
  return (
    <View accessible={false} style={[styles.preview, { backgroundColor: palette.bg, borderColor: palette.border }]}>
      <View style={[styles.previewBar, { backgroundColor: palette.surface }]}>
        {[palette.danger, palette.warn, palette.ok].map((color, index) => (
          <View key={index} style={[styles.previewDot, { backgroundColor: color }]} />
        ))}
      </View>
      <View style={styles.previewBody}>
        <View style={styles.previewLine}>
          <View style={[styles.stroke, { width: '38%', backgroundColor: palette.accent }]} />
          <View style={[styles.stroke, { width: '22%', backgroundColor: info }]} />
        </View>
        <View style={[styles.stroke, { width: '78%', backgroundColor: palette.fg }]} />
        <View style={styles.previewLine}>
          <View style={[styles.stroke, styles.grow, { backgroundColor: palette.muted }]} />
          <View style={[styles.previewSend, { backgroundColor: palette.accent }]} />
        </View>
      </View>
    </View>
  );
}

const styles = themedStyles(() => ({
  pressed: { backgroundColor: colors.hover },
  disabled: { opacity: 0.5 },
  screen: { alignSelf: 'center', width: '100%', maxWidth: 680, gap: spacing.xl,
    paddingHorizontal: spacing.xl, paddingTop: spacing.sm, paddingBottom: 28 },
  heading: { color: colors.fg, fontSize: typeSize.heading, ...font.extrabold, ...screenStyles.onBackdrop, paddingHorizontal: spacing.xs },
  onBackdrop: screenStyles.onBackdrop,
  list: { gap: spacing.md },
  sectionRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.md,
    minHeight: 44 },
  sectionTitle: { flexShrink: 1, paddingHorizontal: spacing.xs, color: colors.muted, ...screenStyles.onBackdrop, textTransform: 'uppercase',
    fontSize: typeSize.caption, ...font.bold, letterSpacing: 0.7 },
  enter: { gap: spacing.xl },
  title: { gap: spacing.xs },
  back: { alignSelf: 'flex-start', minHeight: 44, minWidth: 44, flexDirection: 'row', alignItems: 'center',
    gap: spacing.xs, paddingRight: spacing.md, marginLeft: -spacing.xs, borderRadius: radii.well },
  backLabel: { color: colors.accent, fontSize: typeSize.label, ...font.semibold },
  group: { overflow: 'hidden', borderRadius: radii.pane, borderWidth: 1, borderColor: colors.border,
    backgroundColor: colors.surface },
  divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  account: { gap: spacing.sm, paddingVertical: spacing.lg, paddingHorizontal: 14 },
  rowHead: { flexDirection: 'row', alignItems: 'center', gap: spacing.lg },
  // Under the name: tile (34) + gap (12).
  indent: { marginLeft: 46 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs, marginTop: -spacing.xs },
  option: { minHeight: 56, paddingVertical: spacing.md, paddingHorizontal: 14, gap: spacing.lg, flexDirection: 'row',
    alignItems: 'center' },
  tile: { width: 34, height: 34, borderRadius: 10, alignItems: 'center', justifyContent: 'center',
    backgroundColor: colors.raised },
  tileActive: { borderWidth: 1, borderColor: colors.accent },
  track: { width: 44, height: 26, padding: 3, borderRadius: 13, justifyContent: 'center', backgroundColor: colors.raised,
    borderWidth: 1, borderColor: colors.border },
  trackOn: { backgroundColor: colors.accent, borderColor: colors.accent },
  thumb: { width: 18, height: 18, borderRadius: 9, backgroundColor: colors.muted },
  thumbOn: { alignSelf: 'flex-end', backgroundColor: colors.bg },
  code: { color: colors.muted, fontSize: typeSize.caption, ...font.bold, letterSpacing: 0.5 },
  codeActive: { color: colors.accent },
  themeGroupHeader: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, marginTop: spacing.sm,
    paddingBottom: spacing.sm, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
  themeGroupIcon: { width: 24, height: 24, borderRadius: radii.well, alignItems: 'center', justifyContent: 'center',
    backgroundColor: colors.raised },
  grid: { flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: -spacing.xs },
  cell: { width: '50%', padding: spacing.xs },
  cellWide: { width: '33.333%', padding: spacing.xs },
  themeTile: { minHeight: 44, gap: spacing.sm, padding: spacing.sm, borderRadius: radii.pane, borderWidth: 2,
    borderColor: 'transparent', backgroundColor: colors.surface },
  themeSelected: { borderColor: colors.accent, backgroundColor: colors.raised },
  themeName: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, paddingHorizontal: 2, minHeight: 20 },
  themeLabel: { color: colors.fg, fontSize: typeSize.small, ...font.semibold },
  themeTone: { color: colors.muted, fontSize: typeSize.caption, ...font.medium },
  preview: { height: 68, overflow: 'hidden', borderRadius: radii.well, borderWidth: 1 },
  previewBar: { height: 13, flexDirection: 'row', alignItems: 'center', gap: 3, paddingHorizontal: spacing.sm },
  previewDot: { width: 5, height: 5, borderRadius: 3 },
  previewBody: { flex: 1, justifyContent: 'center', gap: 6, paddingHorizontal: spacing.sm },
  previewLine: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  stroke: { height: 4, borderRadius: 2 },
  previewSend: { width: 12, height: 12, borderRadius: 6 },
  grow: { flex: 1, minWidth: 0 },
  label: { color: colors.fg, fontSize: typeSize.label, ...font.bold, flexShrink: 1 },
  note: { color: colors.muted, ...font.regular, fontSize: typeSize.small, flexShrink: 1 },
  usage: { color: colors.fg, fontSize: typeSize.small, ...font.mono, flexShrink: 1 },
  action: { minWidth: 44, minHeight: 44, justifyContent: 'center', paddingHorizontal: spacing.sm, borderRadius: radii.well },
  actionLabel: { color: colors.accent, fontSize: typeSize.small, ...font.semibold },
  status: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  error: { color: colors.danger },
}));
