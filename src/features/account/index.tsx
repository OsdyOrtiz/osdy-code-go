import { createContext, useContext, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { Animated, BackHandler, Easing, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { RemoteError, type Connection, type ConnectionStatus } from '../../connection';
import type { Listen } from '../../screens/remoteEvents';
import type { Account, DesktopInfo } from '../../protocol';
import { styles as screenStyles } from '../../screens/styles';
import { language as currentLanguage, strings, type Language } from '../../strings';
import { Button } from '../../ui/Button';
import { Chip } from '../../ui/Chip';
import { Icon, type IconName } from '../../ui/Icon';
import { timing } from '../../ui/brand/motion';
import { backgroundMotion, setBackgroundMotion, subscribeBackgroundMotion } from '../../ui/motionPreference';
import { Spinner } from '../../ui/Spinner';
import { colors, currentTheme, font, radii, setTheme, spacing, subscribeTheme, themedStyles, themes, typeSize,
  type Theme } from '../../ui/theme';
import { themeCatalog } from '../../ui/themeCatalog';
import { useReducedMotion } from '../../ui/useReducedMotion';
import { useWideLayout } from '../../ui/useWideLayout';
import { ProfilesSection } from '../profiles';
import { About } from './About';
import { accountCopy } from './copy';
import { MotionBar } from './MotionBar';
import { useLiveAccounts } from './useLiveAccounts';

/** The `not_ready` message that means the extension is missing (docs/remote-protocol.md); others are generic. */
const EXTENSION_MISSING = 'The Osdy Gentle extension is not available';

type AppSettings = { language: Language; onLanguageChange: (language: Language) => void };
const AppSettingsContext = createContext<AppSettings | null>(null);

export function AppSettingsProvider({ language, onLanguageChange, children }: AppSettings & { children: ReactNode }) {
  const value = useMemo(() => ({ language, onLanguageChange }), [language, onLanguageChange]);
  return <AppSettingsContext.Provider value={value}>{children}</AppSettingsContext.Provider>;
}

/** A setting's own screen; `null` is the list of settings. */
type Setting = 'accounts' | 'profiles' | 'language' | 'themes' | 'about';
// A theme change remounts every screen: reopen the screen that was showing under the previous theme.
let remembered: { setting: Setting | null; theme: string } | undefined;

export type AccountScreenProps = {
  /** The chat the accounts are read from: the open one, else the last one opened. */
  agentId?: string;
  status: ConnectionStatus;
  desktop?: DesktopInfo;
  connection: Connection;
  listen: Listen;
  /** The agent's pending dialog (the extension's switch confirmation arrives as one). */
  dialog?: ReactNode;
};

type Switching = { name: string; sawDialog: boolean };

export function AccountScreen({ agentId, status, desktop, connection, listen, dialog }: AccountScreenProps) {
  const t = accountCopy();
  const { accounts, failed } = useLiveAccounts({ agentId, status, connection, listen });
  const generation = connection.generation;
  const [switching, setSwitching] = useState<Switching>();
  const [refreshing, setRefreshing] = useState<string | null>();
  const [error, setError] = useState<string>();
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
  // Pending until a patch shows the account active, or until the extension's dialog closes without it.
  const claudeRows = accounts?.claudeAccounts ?? [];
  const rows = [...accounts?.accounts ?? [], ...claudeRows];
  // The row itself, not the Codex-only `active`: a Claude switch shows on its own row.
  if (switching && rows.some((account) => account.active && account.name === switching.name)) setSwitching(undefined);
  else if (switching && dialog && !switching.sawDialog) setSwitching({ ...switching, sawDialog: true });
  else if (switching?.sawDialog && !dialog) setSwitching(undefined);
  const dialogOpen = useRef(false);
  useEffect(() => { dialogOpen.current = !!dialog; }, [dialog]);

  function problem(cause: unknown, fallback: string) {
    const code = cause instanceof RemoteError ? cause.code : undefined;
    return code === 'bad_request' ? t.unknownAccount :
      code === 'not_ready' && (cause as RemoteError).message === EXTENSION_MISSING ? t.extensionMissing : fallback;
  }

  async function use(name: string) {
    if (!agentId || switching) return;
    setSwitching({ name, sawDialog: false });
    setError(undefined);
    try {
      await connection.request('switch_account', { agentId, name }, { generation });
    } catch (cause) {
      // The extension's confirmation is open, so the switch is in its hands: its outcome ends the wait.
      if (dialogOpen.current) return;
      setSwitching(undefined);
      setError(problem(cause, t.switchFailed));
    }
  }

  async function refresh(name?: string) {
    if (!agentId || refreshing !== undefined) return;
    setRefreshing(name ?? null);
    setError(undefined);
    try {
      await connection.request('account_usage', { agentId, ...(name !== undefined && { name }) }, { generation });
    } catch (cause) {
      setError(problem(cause, t.refreshFailed));
    } finally {
      setRefreshing(undefined);
    }
  }

  const notice = agentId === undefined ? t.noAgent : status !== 'connected' ? strings.status[status] :
    failed ? t.loadFailed : accounts === undefined ? t.loading : accounts === null ? t.unavailable :
    rows.length ? undefined : t.empty;
  return (
    <ScrollView contentContainerStyle={styles.screen}>
      {/* A modal over the screen (DialogCard `modal`), not a card at the top of the list. */}
      {accounts && dialog}
      <Enter key={setting ?? 'list'} from={setting ? 24 : -24} reduced={reduced}>
        {setting ? <>
          <View style={styles.title}>
            <Pressable accessibilityRole="button" accessibilityLabel={t.backLabel} onPress={() => setSetting(null)}
              style={({ pressed }) => [styles.back, pressed && styles.pressed]}>
              <Icon name="left" size={20} color={colors.accent} />
              <Text style={[styles.backLabel, styles.onBackdrop]}>{t.back}</Text>
            </Pressable>
            <Text accessibilityRole="header" style={styles.heading}>{t.screens[setting]}</Text>
          </View>
          {setting === 'language' ? <LanguageSection /> : setting === 'themes' ? <ThemesSection reduced={reduced} />
            : setting === 'profiles' ? <ProfilesSection agentId={agentId} status={status} connection={connection} />
            : setting === 'about' ? <About desktop={status === 'connected' ? desktop : undefined} />
            : accountsSection()}
        </> : <>
          <Text accessibilityRole="header" style={styles.heading}>{strings.account}</Text>
          <SettingsList account={accounts?.active ?? claudeRows.find((account) => account.active)?.name ?? notice ?? t.noActive}
            onOpen={setSetting} />
        </>}
      </Enter>
    </ScrollView>
  );

  // A plain render helper, not a component: it reads this render's state.
  function accountsSection() {
    return <View style={styles.list}>
      <View style={styles.sectionRow}>
        <SectionTitle title={t.accounts} />
        {!!accounts?.accounts.length && <Button title={t.refresh} variant="ghost"
          disabled={refreshing !== undefined} onPress={() => { void refresh(); }} />}
      </View>
      {notice && <Text accessibilityLiveRegion="polite" style={[styles.note, styles.onBackdrop]}>{notice}</Text>}
      {accounts && switching && <View style={styles.status}>
        <Spinner />
        <Text accessibilityLiveRegion="polite" style={[styles.note, styles.onBackdrop]}>{t.switching(switching.name)}</Text>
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
  }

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
            {usage && <ActionLink title={t.refresh} label={t.refreshOne(account.name)} disabled={refreshing !== undefined}
              onPress={() => { void refresh(account.name); }} />}
            {!account.active && <ActionLink title={t.use} label={t.useOne(account.name)} disabled={!!switching}
              onPress={() => { void use(account.name); }} />}
          </View>}
        </View>
      ))}
    </View>;
  }
}

const settingIcons: Record<Setting, IconName> = {
  accounts: 'user', profiles: 'brain', language: 'feather', themes: 'sparkles', about: 'info',
};
const settingGroups: { group: 'accounts' | 'preferences'; settings: Setting[] }[] = [
  { group: 'accounts', settings: ['accounts', 'profiles'] }, { group: 'preferences', settings: ['language', 'themes', 'about'] }];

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

/** The settings as grouped rows: icon, title, the current value and a chevron to its own screen. */
function SettingsList({ account, onOpen }: { account: string; onOpen: (setting: Setting) => void }) {
  const t = accountCopy();
  const language = useContext(AppSettingsContext)?.language ?? currentLanguage;
  const theme = useSyncExternalStore(subscribeTheme, currentTheme);
  const motion = useSyncExternalStore(subscribeBackgroundMotion, backgroundMotion);
  const values: Record<Setting, string> = {
    accounts: account,
    profiles: t.profilesValue,
    language: strings.languageName[language],
    themes: `${theme.name} · ${t.motionValues[motion]}`,
    about: t.aboutValue,
  };
  return <>{settingGroups.map(({ group, settings }) => (
    <View key={group} style={styles.list}>
      <SectionTitle title={t.groups[group]} />
      <View style={styles.group}>
        {settings.map((setting, index) => (
          <Pressable key={setting} accessibilityRole="button" accessibilityLabel={t.screens[setting]}
            accessibilityValue={{ text: values[setting] }} onPress={() => onOpen(setting)}
            style={({ pressed }) => [styles.option, index > 0 && styles.divider, pressed && styles.pressed]}>
            <View style={[styles.tile, styles.tileActive]}>
              <Icon name={settingIcons[setting]} size={18} color={colors.accent} />
            </View>
            <View style={styles.grow}>
              <Text style={styles.label}>{t.screens[setting]}</Text>
              <Text numberOfLines={1} style={styles.note}>{values[setting]}</Text>
            </View>
            <Icon name="right" size={18} color={colors.faint} />
          </Pressable>
        ))}
      </View>
    </View>
  ))}</>;
}

function SectionTitle({ title }: { title: string }) {
  return <Text accessibilityRole="header" style={styles.sectionTitle}>{title}</Text>;
}

function ActionLink({ title, label, disabled, onPress }: {
  title: string; label: string; disabled: boolean; onPress: () => void;
}) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled }}
      disabled={disabled} onPress={onPress}
      style={({ pressed }) => [styles.action, pressed && styles.pressed, disabled && styles.disabled]}>
      <Text style={styles.actionLabel}>{title}</Text>
    </Pressable>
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
          return <Pressable key={option} accessibilityRole="radio" accessibilityLabel={strings.languageName[option]}
            accessibilityState={{ selected, checked: selected }} onPress={() => settings.onLanguageChange(option)}
            style={({ pressed }) => [styles.option, index > 0 && styles.divider, pressed && styles.pressed]}>
            <View style={[styles.tile, selected && styles.tileActive]}>
              <Text accessible={false} style={[styles.code, selected && styles.codeActive]}>{option.toUpperCase()}</Text>
            </View>
            <Text style={[styles.label, styles.grow]}>{strings.languageName[option]}</Text>
            {selected && <Icon name="check" size={20} color={colors.accent} />}
          </Pressable>;
        })}
      </View>
    </View>
  );
}

const infoOf = new Map(themeCatalog.map((source) => [source.name, source.info]));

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
    {([false, true] as const).map((light) => {
      const group = t.themeGroups[light ? 'light' : 'dark'];
      return <View key={group} accessibilityRole="radiogroup" accessibilityLabel={group} style={styles.list}>
        <SectionTitle title={group} />
        <View style={styles.grid}>
          {themes.filter((theme) => theme.light === light).map(({ name, palette }) => {
            const selected = active.name === name;
            return <View key={name} style={cell}>
              <Pressable accessibilityRole="radio" accessibilityLabel={name}
                accessibilityState={{ selected, checked: selected }} onPress={() => setTheme(name)}
                style={({ pressed }) => [styles.themeTile, selected && styles.themeSelected, pressed && styles.pressed]}>
                <ThemePreview palette={palette} info={infoOf.get(name) ?? palette.brand} />
                <View style={styles.themeName}>
                  <Text numberOfLines={2} style={[styles.themeLabel, styles.grow]}>{name}</Text>
                  {selected && <Icon name="check" size={16} color={colors.accent} />}
                </View>
              </Pressable>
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
  code: { color: colors.muted, fontSize: typeSize.caption, ...font.bold, letterSpacing: 0.5 },
  codeActive: { color: colors.accent },
  grid: { flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: -spacing.xs },
  cell: { width: '50%', padding: spacing.xs },
  cellWide: { width: '33.333%', padding: spacing.xs },
  themeTile: { minHeight: 44, gap: spacing.sm, padding: spacing.sm, borderRadius: radii.pane, borderWidth: 2,
    borderColor: 'transparent', backgroundColor: colors.surface },
  themeSelected: { borderColor: colors.accent, backgroundColor: colors.raised },
  themeName: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, paddingHorizontal: 2, minHeight: 20 },
  themeLabel: { color: colors.fg, fontSize: typeSize.small, ...font.semibold },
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
