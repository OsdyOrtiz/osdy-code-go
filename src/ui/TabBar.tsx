import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { strings } from '../strings';
import { Icon, type IconName } from './Icon';
import { colors, font } from './theme';

export type ShellTab = 'home' | 'history' | 'desktops' | 'account';

export function TabBar({ active, onSelect }: { active: ShellTab; onSelect: (tab: ShellTab) => void }) {
  const { bottom } = useSafeAreaInsets();
  const tabs: [ShellTab, IconName][] = [['home', 'paw'], ['history', 'history'], ['desktops', 'monitor'], ['account', 'user']];
  const slot = ([tab, icon]: [ShellTab, IconName]) => {
    const selected = active === tab;
    const color = selected ? colors.accent : colors.faint;
    return (
      <Pressable key={tab} accessibilityRole="tab" accessibilityLabel={strings[tab]}
        accessibilityState={{ selected }} onPress={() => onSelect(tab)} style={styles.slot}>
        <Icon name={icon} color={color} size={22} />
        <Text numberOfLines={1} style={[styles.label, { color }]}>{strings[tab]}</Text>
      </Pressable>
    );
  };
  return (
    <View style={[styles.bar, { paddingBottom: Math.max(bottom, 8) }]}>
      {tabs.slice(0, 2).map(slot)}
      <View style={styles.slot}>
        <Pressable disabled accessibilityRole="button" accessibilityState={{ disabled: true }}
          accessibilityLabel={strings.newSession} accessibilityHint={strings.newSessionOnDesktop} style={styles.add}>
          <Icon name="plus" color={colors.bg} />
        </Pressable>
      </View>
      {tabs.slice(2).map(slot)}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { flexDirection: 'row', backgroundColor: colors.glass, borderTopWidth: StyleSheet.hairlineWidth,
    borderColor: colors.glassBorder, paddingHorizontal: 8, paddingTop: 8 },
  slot: { flex: 1, minWidth: 0, minHeight: 50, alignItems: 'center', justifyContent: 'center', gap: 3 },
  label: { ...font.regular, fontSize: 11 },
  add: { width: 56, height: 56, borderRadius: 18, backgroundColor: colors.wordmarkOsdy, opacity: 0.65,
    marginTop: -26, justifyContent: 'center', alignItems: 'center', elevation: 6 },
});
