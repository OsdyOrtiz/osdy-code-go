import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { RemoteError, type Connection, type ConnectionStatus } from '../../connection';
import type { Listen } from '../../screens/remoteEvents';
import { strings, type Language } from '../../strings';
import { Button } from '../../ui/Button';
import { Chip } from '../../ui/Chip';
import { Glass } from '../../ui/Glass';
import { Spinner } from '../../ui/Spinner';
import { colors, font, radii, spacing, typeSize } from '../../ui/theme';
import { ProfilesSection } from '../profiles';
import { accountCopy } from './copy';
import { useLiveAccounts } from './useLiveAccounts';

/** The `not_ready` message that means the extension is missing (docs/remote-protocol.md); others are generic. */
const EXTENSION_MISSING = 'The Osdy Gentle extension is not available';

const OpenAppSettings = createContext<(() => void) | null>(null);

export function AppSettingsProvider({ language, onLanguageChange, children }: {
  language: Language; onLanguageChange: (language: Language) => void; children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return (
    <OpenAppSettings.Provider value={() => setOpen(true)}>
      {children}
      {open && <AccountSheet title={strings.appSettings} onClose={() => setOpen(false)}>
        <View accessibilityRole="radiogroup" accessibilityLabel={strings.languageSelector} style={styles.list}>
          <Text accessibilityRole="header" style={styles.label}>{strings.languageSelector}</Text>
          {(['es', 'en'] as const).map((option) => {
            const selected = language === option;
            const name = strings.languageName[option];
            return <Pressable key={option} accessibilityRole="radio" accessibilityLabel={name}
              accessibilityState={{ selected, checked: selected }} onPress={() => onLanguageChange(option)}
              style={({ pressed }) => [styles.languageOption, selected && styles.active, pressed && styles.pressed]}>
              <Text style={styles.label}>{name}</Text>
              {selected && <Text accessible={false} style={styles.check}>✓</Text>}
            </Pressable>;
          })}
        </View>
      </AccountSheet>}
    </OpenAppSettings.Provider>
  );
}

function AppSettingsEntry() {
  const open = useContext(OpenAppSettings);
  return open ? <Button title={strings.appSettings} variant="ghost" onPress={open} /> : null;
}

export type AccountScreenProps = {
  /** The chat the accounts are read from: the open one, else the last one opened. */
  agentId?: string;
  status: ConnectionStatus;
  connection: Connection;
  listen: Listen;
  /** The agent's pending dialog (the extension's switch confirmation arrives as one). */
  dialog?: ReactNode;
};

type Switching = { name: string; sawDialog: boolean };

export function AccountScreen({ agentId, status, connection, listen, dialog }: AccountScreenProps) {
  const t = accountCopy();
  const { accounts, failed } = useLiveAccounts({ agentId, status, connection, listen });
  const generation = connection.generation;
  const [switching, setSwitching] = useState<Switching>();
  const [refreshing, setRefreshing] = useState<string | null>();
  const [error, setError] = useState<string>();
  const [section, setSection] = useState<'accounts' | 'profiles'>('accounts');
  // Pending until a patch shows the account active, or until the extension's dialog closes without it.
  if (switching && accounts?.active === switching.name) setSwitching(undefined);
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
    accounts.accounts.length ? undefined : t.empty;
  return (
    <ScrollView contentContainerStyle={styles.screen}>
      <Text accessibilityRole="header" style={styles.heading}>{strings.account}</Text>
      <AppSettingsEntry />
      <View accessibilityRole="tablist" style={styles.row}>
        {(['accounts', 'profiles'] as const).map((key) => {
          const selected = section === key;
          return <Pressable key={key} accessibilityRole="tab" accessibilityLabel={t.sections[key]}
            accessibilityState={{ selected }} onPress={() => setSection(key)}
            style={({ pressed }) => [styles.tab, selected && styles.active, pressed && styles.pressed]}>
            <Text style={[styles.tabLabel, selected && styles.tabSelected]}>{t.sections[key]}</Text>
          </Pressable>;
        })}
      </View>
      {/* A modal over the screen (DialogCard `modal`), not a card at the top of the list. */}
      {accounts && dialog}
      {section === 'profiles'
        ? <ProfilesSection agentId={agentId} status={status} connection={connection} />
        : accountsSection()}
    </ScrollView>
  );

  // A plain render helper, not a component: it reads this render's state.
  function accountsSection() {
    return <>
      <View style={styles.row}>
        <Text accessibilityRole="header" style={[styles.label, styles.grow]}>{t.accounts}</Text>
        {!!accounts?.accounts.length && <Button title={t.refresh} variant="ghost"
          disabled={refreshing !== undefined} onPress={() => { void refresh(); }} />}
      </View>
      {notice && <Text accessibilityLiveRegion="polite" style={styles.note}>{notice}</Text>}
      {accounts && switching && <View style={styles.status}>
        <Spinner />
        <Text accessibilityLiveRegion="polite" style={styles.note}>{t.switching(switching.name)}</Text>
      </View>}
      {accounts && error && <Text accessibilityRole="alert" accessibilityLiveRegion="polite"
        style={[styles.note, styles.error]}>{error}</Text>}
      {accounts?.accounts.map((account, index) => (
        <View key={`${index}:${account.name}`} style={[styles.account, account.active && styles.active]}>
          <View style={styles.row}>
            <Text style={styles.label}>{account.name}</Text>
            {account.active && <Chip label={t.active} tone="ok" />}
          </View>
          {account.binding !== undefined && <Text style={styles.note}>{t.binding(account.binding)}</Text>}
          {/* The extension's own usage text: no bars or percentages of our own. */}
          <Text style={account.usage !== undefined ? styles.usage : styles.note}>{account.usage ?? t.noUsage}</Text>
          <View style={styles.row}>
            <ActionLink title={t.refresh} label={t.refreshOne(account.name)} disabled={refreshing !== undefined}
              onPress={() => { void refresh(account.name); }} />
            {!account.active && <ActionLink title={t.use} label={t.useOne(account.name)} disabled={!!switching}
              onPress={() => { void use(account.name); }} />}
          </View>
        </View>
      ))}
      {accounts?.truncated && <Text style={styles.note}>{t.truncated}</Text>}
    </>;
  }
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

function AccountSheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const t = accountCopy();
  return (
    <Modal transparent animationType="none" supportedOrientations={['portrait', 'landscape']}
      onRequestClose={onClose}>
      <SafeAreaProvider>
        <SafeAreaView style={styles.scrim}>
          <Glass accessibilityViewIsModal style={styles.island}>
            <View style={styles.header}>
              <Text accessibilityRole="header" style={styles.title}>{title}</Text>
              <Button title={t.close} variant="ghost" onPress={onClose} />
            </View>
            <ScrollView contentContainerStyle={styles.content}>
              {children}
            </ScrollView>
          </Glass>
        </SafeAreaView>
      </SafeAreaProvider>
    </Modal>
  );
}

const styles = StyleSheet.create({
  pressed: { backgroundColor: colors.hover },
  disabled: { opacity: 0.5 },
  scrim: { flex: 1, justifyContent: 'flex-end', alignItems: 'center', padding: spacing.lg, backgroundColor: 'rgba(0, 0, 0, 0.44)' },
  island: {
    width: '100%', maxWidth: 520, maxHeight: '100%', flexShrink: 1, backgroundColor: colors.popover,
    borderColor: colors.border, borderRadius: radii.island,
  },
  header: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.md,
    paddingHorizontal: spacing.xl, paddingTop: spacing.xs,
  },
  title: { color: colors.fg, fontSize: typeSize.title, ...font.bold, flexShrink: 1 },
  content: { padding: spacing.xl, paddingTop: spacing.md, gap: spacing.md },
  screen: { alignSelf: 'center', width: '100%', maxWidth: 640, gap: spacing.lg,
    paddingHorizontal: spacing.xxl, paddingTop: spacing.sm, paddingBottom: spacing.xxl },
  heading: { color: colors.fg, fontSize: typeSize.heading, ...font.extrabold },
  list: { gap: spacing.md },
  account: {
    gap: spacing.xs, padding: spacing.lg, borderWidth: 1,
    backgroundColor: colors.surface, borderColor: colors.border, borderRadius: radii.card,
  },
  languageOption: {
    minHeight: 44, minWidth: 44, paddingHorizontal: spacing.lg, gap: spacing.sm, flexDirection: 'row',
    justifyContent: 'space-between', alignItems: 'center', backgroundColor: colors.surface,
    borderWidth: 1, borderColor: colors.border, borderRadius: radii.card,
  },
  check: { color: colors.accent, ...font.regular, fontSize: typeSize.label },
  tab: { minHeight: 44, minWidth: 44, flexGrow: 1, paddingHorizontal: spacing.md, justifyContent: 'center',
    alignItems: 'center', borderRadius: radii.well, borderWidth: 1, borderColor: colors.border,
    backgroundColor: colors.surface },
  tabLabel: { color: colors.muted, fontSize: typeSize.small, ...font.semibold },
  tabSelected: { color: colors.fg },
  active: { borderColor: colors.accent },
  row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing.md },
  grow: { flex: 1 },
  label: { color: colors.fg, fontSize: typeSize.label, ...font.bold, flexShrink: 1 },
  note: { color: colors.muted, ...font.regular, fontSize: typeSize.small, flexShrink: 1 },
  usage: { color: colors.fg, fontSize: typeSize.small, ...font.mono, flexShrink: 1 },
  action: { minWidth: 44, minHeight: 44, justifyContent: 'center', paddingHorizontal: spacing.sm, borderRadius: radii.well },
  actionLabel: { color: colors.accent, fontSize: typeSize.small, ...font.semibold },
  status: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  error: { color: colors.danger },
});
