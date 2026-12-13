import { StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { strings } from '../strings';
import { Icon, type IconName } from './Icon';
import { colors, font, themedStyles } from './theme';
import { Touch } from './Touch';

export type ShellTab = 'home' | 'history' | 'desktops' | 'account';

export function TabBar({ active, onSelect, onNewSession, newSessionPending = false }: {
  active: ShellTab; onSelect: (tab: ShellTab) => void;
  /** Opens a new session in the current workspace; without it the + is disabled. */
  onNewSession?: () => void; newSessionPending?: boolean;
}) {
  const { bottom } = useSafeAreaInsets();
  const tabs: [ShellTab, IconName][] = [['home', 'paw'], ['history', 'history'], ['desktops', 'monitor'], ['account', 'user']];
  const slot = ([tab, icon]: [ShellTab, IconName]) => {
    const selected = active === tab;
    const color = selected ? colors.accent : colors.faint;
    return (
      <Touch key={tab} accessibilityRole="tab" accessibilityLabel={strings[tab]}
        accessibilityState={{ selected }} onPress={() => onSelect(tab)} style={styles.slot}>
        <Icon name={icon} color={color} size={22} />
        <Text numberOfLines={1} style={[styles.label, { color }]}>{strings[tab]}</Text>
      </Touch>
    );
  };
  const disabled = !onNewSession || newSessionPending;
  return (
    <View style={[styles.bar, { paddingBottom: Math.max(bottom, 8) }]}>
      {tabs.slice(0, 2).map(slot)}
      <View style={styles.slot}>
        <Touch disabled={disabled} accessibilityRole="button" accessibilityState={{ disabled, busy: newSessionPending }}
          accessibilityLabel={strings.newSession} onPress={onNewSession} style={[styles.add, disabled && styles.disabled]}>
          <Icon name="plus" color={colors.bg} />
        </Touch>
      </View>
      {tabs.slice(2).map(slot)}
    </View>
  );
}

const styles = themedStyles(() => ({
  bar: { flexDirection: 'row', backgroundColor: colors.glass, borderTopWidth: StyleSheet.hairlineWidth,
    borderColor: colors.glassBorder, paddingHorizontal: 8, paddingTop: 8 },
  slot: { flex: 1, minWidth: 0, minHeight: 50, alignItems: 'center', justifyContent: 'center', gap: 3 },
  label: { ...font.regular, fontSize: 11 },
  add: { width: 56, height: 56, borderRadius: 18, backgroundColor: colors.wordmarkOsdy,
    marginTop: -26, justifyContent: 'center', alignItems: 'center', elevation: 6 },
  disabled: { opacity: 0.65 },
}));
