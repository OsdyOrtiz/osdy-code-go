import { createContext, useContext, useState, useSyncExternalStore, type ReactNode } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Circle, Path } from 'react-native-svg';
import { accountPreview, type AccountPreview, type PreviewAccount } from '../../preview/account';
import { strings, type Language } from '../../strings';
import { Button } from '../../ui/Button';
import { Chip } from '../../ui/Chip';
import { Glass } from '../../ui/Glass';
import { Spinner } from '../../ui/Spinner';
import { colors, mono, radii, spacing, typeSize } from '../../ui/theme';
import { accountCopy, formatReset } from './copy';

export type AccountSwitcherProps = { source?: AccountPreview; showRdd?: boolean };
export type RddToggleProps = { source?: AccountPreview };
export type AccountSettingsSheetProps = { visible: boolean; onClose: () => void; source?: AccountPreview };

export function AccountSwitcher({ source = accountPreview, showRdd = false }: AccountSwitcherProps) {
  const { accounts } = useSyncExternalStore(source.subscribe, source.getSnapshot);
  const [open, setOpen] = useState(false);
  const active = accounts.find((account) => account.active);
  const t = accountCopy();
  return (
    <>
      <Pressable accessibilityRole="button" accessibilityState={{ expanded: open }}
        accessibilityLabel={`${t.switchProfile}: ${active?.label ?? t.accounts}, ${t.simulated}`}
        onPress={() => setOpen(true)}
        style={({ pressed }) => [styles.trigger, pressed && styles.pressed]}>
        <Text style={styles.label}>{active?.label ?? t.accounts}</Text>
        <Chip label={t.simulated} tone="need" />
        <Text accessible={false} style={styles.label}>⌄</Text>
      </Pressable>
      {showRdd ? <AccountSettingsSheet visible={open} onClose={() => setOpen(false)} source={source} /> : open && (
        <AccountSheet title={t.accounts} onClose={() => setOpen(false)} preview>
          <AccountList source={source} />
        </AccountSheet>
      )}
    </>
  );
}

export function AccountSettingsEntry() {
  const { accounts, rdd } = useSyncExternalStore(accountPreview.subscribe, accountPreview.getSnapshot);
  const [open, setOpen] = useState(false);
  const active = accounts.find((account) => account.active);
  const t = accountCopy();
  return (
    <>
      <Pressable accessibilityRole="button" accessibilityLabel="Osdy Gentle · RDD"
        accessibilityHint={[active?.label, rdd.enabled ? t.reviewOn : t.reviewOff, t.simulated].filter(Boolean).join(' · ')}
        accessibilityState={{ expanded: open }} onPress={() => setOpen(true)}
        style={({ pressed }) => [styles.entry, pressed && styles.pressed]}>
        <View style={styles.row}>
          <Text style={styles.label}>Osdy Gentle · RDD</Text>
          <Chip label={t.simulated} tone="need" />
        </View>
        <View style={styles.row}>
          {active && <Text style={styles.note}>{active.label}</Text>}
          <Chip label={rdd.enabled ? t.reviewOn : t.reviewOff} tone={rdd.enabled ? 'ok' : 'idle'} />
        </View>
      </Pressable>
      <AccountSettingsSheet visible={open} onClose={() => setOpen(false)} />
    </>
  );
}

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

export function AppSettingsEntry({ iconOnly = false }: { iconOnly?: boolean }) {
  const open = useContext(OpenAppSettings);
  if (!open) return null;
  if (!iconOnly) return <Button title={strings.appSettings} variant="ghost" onPress={open} />;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={strings.appSettings} onPress={open}
      style={({ pressed }) => [styles.settingsIcon, pressed && styles.pressed]}>
      <Svg width={19} height={19} viewBox="0 0 24 24" fill="none" stroke={colors.muted}
        strokeWidth={1.6} strokeLinejoin="round" accessible={false}>
        <Path d="M9.5 3h5l.6 2.8 2 .9 2.6-1 2.4 4.2-2.1 1.8v2.6l2.1 1.8-2.4 4.2-2.6-1-2 .9-.6 2.8h-5l-.6-2.8-2-.9-2.6 1-2.4-4.2L4 14.3v-2.6L1.9 9.9l2.4-4.2 2.6 1 2-.9z" transform="translate(0 -1)" />
        <Circle cx={12} cy={12} r={3} />
      </Svg>
    </Pressable>
  );
}

export function AccountScreen() {
  const t = accountCopy();
  return (
    <ScrollView contentContainerStyle={styles.screen}>
      <Text accessibilityRole="header" style={styles.heading}>{strings.account}</Text>
      <AppSettingsEntry />
      <Glass style={styles.previewCard}>
        <Chip label={t.simulated} tone="need" />
        <Text style={styles.note}>{t.simulation}</Text>
      </Glass>
      <Text accessibilityRole="header" style={styles.label}>{t.accounts}</Text>
      <AccountList source={accountPreview} />
      <RddToggle />
    </ScrollView>
  );
}

export function AccountSettingsSheet({ visible, onClose, source = accountPreview }: AccountSettingsSheetProps) {
  if (!visible) return null;
  const t = accountCopy();
  return (
    <AccountSheet title="Osdy Gentle" onClose={onClose} preview>
      <Text accessibilityRole="header" style={styles.label}>{t.accounts}</Text>
      <AccountList source={source} />
      <RddToggle source={source} />
    </AccountSheet>
  );
}

function AccountSheet({ title, onClose, preview, children }: {
  title: string; onClose: () => void; preview?: boolean; children: ReactNode;
}) {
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
              {preview && <>
                <Chip label={t.simulated} tone="need" />
                <Text style={styles.note}>{t.simulation}</Text>
              </>}
              {children}
            </ScrollView>
          </Glass>
        </SafeAreaView>
      </SafeAreaProvider>
    </Modal>
  );
}

type SwitchStatus = { kind: 'pending' | 'success'; label: string } | { kind: 'error' };

function AccountList({ source }: { source: AccountPreview }) {
  const { accounts } = useSyncExternalStore(source.subscribe, source.getSnapshot);
  const [status, setStatus] = useState<SwitchStatus>();
  const t = accountCopy();
  const pending = status?.kind === 'pending';
  const statusText = status?.kind === 'pending' ? t.switching(status.label)
    : status?.kind === 'success' ? t.switched(status.label)
    : status?.kind === 'error' ? t.switchFailed : '';
  async function select(account: PreviewAccount) {
    if (pending || account.active) return;
    setStatus({ kind: 'pending', label: account.label });
    const result = await source.switchAccount(account.id);
    setStatus(result.ok ? { kind: 'success', label: result.account.label } : { kind: 'error' });
  }

  return (
    <View style={styles.list}>
      {status && (
        <View style={styles.status}>
          {pending && <Spinner />}
          <Text accessibilityLiveRegion="polite" accessibilityRole={status.kind === 'error' ? 'alert' : undefined}
            style={[styles.note, status.kind === 'success' && styles.success, status.kind === 'error' && styles.error]}>
            {statusText}
          </Text>
        </View>
      )}
      {accounts.map((account) => {
        const used = t.used(account.quota.percentUsed);
        const quota = `${t.quota}: ${used}`;
        const reset = t.reset(formatReset(account.quota.resetsAt));
        const disabled = pending || account.active;
        const details = `${account.maskedEmail} · ${account.plan}`;
        return (
          <Pressable key={account.id} accessibilityRole="button"
            accessibilityLabel={account.active ? `${account.label}, ${t.active}` : t.switchTo(account.label)}
            accessibilityHint={`${details}. ${quota}. ${reset}.`}
            accessibilityState={{ selected: account.active, disabled }} disabled={disabled}
            onPress={() => { void select(account); }}
            style={({ pressed }) => [styles.account, account.active && styles.active, pressed && styles.pressed]}>
            <View style={styles.row}>
              <Text style={styles.label}>{account.label}</Text>
              {account.active && <Chip label={t.active} tone="ok" />}
            </View>
            <Text style={styles.note}>{details}</Text>
            <Text style={styles.note}>{quota}</Text>
            <View accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: 100, now: account.quota.percentUsed }}
              style={styles.track}>
              <View style={[styles.fill, { width: `${account.quota.percentUsed}%` }]} />
            </View>
            <Text style={styles.reset}>{reset}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function RddToggle({ source = accountPreview }: RddToggleProps) {
  const { rdd } = useSyncExternalStore(source.subscribe, source.getSnapshot);
  const [requested, setRequested] = useState<boolean>();
  const confirm = requested !== undefined;
  const t = accountCopy();
  const description = t.reviewDescription[rdd.description];
  return (
    <View style={styles.rdd}>
      <Pressable accessibilityRole="switch" accessibilityLabel={t.review} accessibilityHint={description}
        accessibilityState={{ checked: rdd.enabled, disabled: confirm }} disabled={confirm}
        onPress={() => setRequested(!rdd.enabled)} style={({ pressed }) => [styles.switchRow, pressed && styles.pressed]}>
        <Text style={styles.label}>{t.review}</Text>
        <Chip label={rdd.enabled ? t.reviewOn : t.reviewOff} tone={rdd.enabled ? 'ok' : 'idle'} />
      </Pressable>
      <Chip label={t.simulated} tone="need" />
      <Text style={styles.note}>{description}</Text>
      {confirm && (
        <View style={styles.confirm}>
          <Text accessibilityRole="header" accessibilityLiveRegion="polite" style={styles.label}>
            {requested ? t.confirmOn : t.confirmOff}
          </Text>
          <Text style={styles.note}>{t.simulation}</Text>
          <View style={styles.row}>
            <Button title={t.cancel} onPress={() => setRequested(undefined)} variant="ghost" />
            <Button title={requested ? t.turnOn : t.turnOff} variant="primary" onPress={() => {
              source.setRdd(requested);
              setRequested(undefined);
            }} />
          </View>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  trigger: {
    alignSelf: 'flex-start', alignItems: 'center', flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs,
    backgroundColor: colors.surface, minWidth: 44, maxWidth: '100%', minHeight: 44,
    paddingHorizontal: spacing.md, paddingVertical: spacing.xs, borderRadius: radii.pill,
  },
  entry: {
    minWidth: 44, minHeight: 44, padding: spacing.md, gap: spacing.sm,
    backgroundColor: colors.surface, borderRadius: radii.card,
  },
  pressed: { backgroundColor: colors.hover },
  scrim: { flex: 1, justifyContent: 'flex-end', alignItems: 'center', padding: spacing.lg, backgroundColor: 'rgba(0, 0, 0, 0.44)' },
  island: {
    width: '100%', maxWidth: 520, maxHeight: '100%', flexShrink: 1, backgroundColor: colors.popover,
    borderColor: colors.border, borderRadius: radii.island,
  },
  header: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.md,
    paddingHorizontal: spacing.xl, paddingTop: spacing.xs,
  },
  title: { color: colors.fg, fontSize: typeSize.title, fontWeight: '700', flexShrink: 1 },
  content: { padding: spacing.xl, paddingTop: spacing.md, gap: spacing.md },
  screen: { alignSelf: 'center', width: '100%', maxWidth: 640, gap: spacing.lg,
    paddingHorizontal: spacing.xxl, paddingTop: spacing.sm, paddingBottom: spacing.xxl },
  heading: { color: colors.fg, fontSize: typeSize.heading, fontWeight: '800' },
  previewCard: { padding: spacing.lg, gap: spacing.sm, backgroundColor: colors.surface },
  list: { gap: spacing.md },
  account: {
    gap: spacing.xs, padding: spacing.lg, minWidth: 44, minHeight: 44, borderWidth: 1,
    backgroundColor: colors.surface, borderColor: colors.border, borderRadius: radii.card,
  },
  languageOption: {
    minHeight: 44, minWidth: 44, paddingHorizontal: spacing.lg, gap: spacing.sm, flexDirection: 'row',
    justifyContent: 'space-between', alignItems: 'center', backgroundColor: colors.surface,
    borderWidth: 1, borderColor: colors.border, borderRadius: radii.card,
  },
  settingsIcon: { width: 44, height: 44, borderRadius: radii.pill, alignItems: 'center', justifyContent: 'center' },
  check: { color: colors.accent, fontSize: typeSize.label },
  active: { borderColor: colors.accent },
  row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing.md },
  label: { color: colors.fg, fontSize: typeSize.label, fontWeight: '700', flexShrink: 1 },
  note: { color: colors.muted, fontSize: typeSize.small, flexShrink: 1 },
  reset: { color: colors.muted, fontSize: typeSize.caption, fontFamily: mono },
  track: { height: 6, borderRadius: radii.pill, overflow: 'hidden', backgroundColor: colors.well },
  fill: { height: '100%', backgroundColor: colors.accent },
  status: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  success: { color: colors.ok },
  error: { color: colors.danger },
  rdd: { padding: spacing.lg, gap: spacing.sm, borderRadius: radii.card, backgroundColor: colors.well },
  switchRow: { minWidth: 44, minHeight: 44, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing.sm },
  confirm: { padding: spacing.lg, gap: spacing.sm, backgroundColor: colors.popover, borderRadius: radii.well },
});
