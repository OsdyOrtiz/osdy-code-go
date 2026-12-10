import { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import type { ActivitySnapshot } from '../../preview/activity';
import { Button } from '../../ui/Button';
import { Glass } from '../../ui/Glass';
import { colors, font, radii, spacing, typeSize } from '../../ui/theme';
import { useReducedMotion } from '../../ui/useReducedMotion';
import { ActivityDetail, ActivityRows, selectedItem, SimulatedChip, type ActivityGroup, type ActivitySelection } from './Activity';
import { activityCopy } from './copy';

type SheetContentProps = { activity: ActivitySnapshot; onClose: () => void };
const groups: readonly ActivityGroup[] = ['subagents', 'jobs'];

export function ActivitySheet({ visible, ...content }: SheetContentProps & { visible: boolean }) {
  return visible ? <OpenActivitySheet {...content} /> : null;
}

function OpenActivitySheet({ activity, onClose }: SheetContentProps) {
  const copy = activityCopy();
  const reduced = useReducedMotion();
  const [group, setGroup] = useState<ActivityGroup>('subagents');
  const [selection, setSelection] = useState<ActivitySelection | null>(null);
  const item = selectedItem(activity, selection);
  const backToList = () => setSelection(null);

  return (
    <Modal transparent visible animationType={reduced ? 'none' : 'slide'} supportedOrientations={['portrait', 'landscape']}
      statusBarTranslucent navigationBarTranslucent onRequestClose={item ? backToList : onClose}>
      <SafeAreaProvider style={styles.scrim}>
        <SafeAreaView style={styles.overlay}>
          <Glass accessibilityViewIsModal style={styles.sheet}>
            {item ? (
              <ScrollView contentContainerStyle={styles.content}>
                <ActivityDetail item={item} onBack={backToList} />
              </ScrollView>
            ) : (
              <>
                <View style={styles.header}>
                  <Text accessibilityRole="header" style={styles.title}>{copy.activity}</Text>
                  <SimulatedChip />
                  <Button title={copy.close} variant="ghost" onPress={onClose} />
                </View>
                <View accessibilityRole="tablist" style={styles.segmented}>
                  {groups.map((tab) => {
                    const selected = tab === group;
                    return (
                      <Pressable key={tab} accessibilityRole="tab" accessibilityState={{ selected }}
                        onPress={() => setGroup(tab)} style={[styles.tab, selected && styles.selected]}>
                        <Text style={[styles.tabLabel, selected && styles.selectedLabel]}>{copy.groups[tab]}</Text>
                      </Pressable>
                    );
                  })}
                </View>
                <ScrollView contentContainerStyle={styles.content}>
                  <ActivityRows group={group} items={activity[group]} onSelect={setSelection} />
                </ScrollView>
              </>
            )}
          </Glass>
        </SafeAreaView>
      </SafeAreaProvider>
    </Modal>
  );
}

const styles = StyleSheet.create({
  scrim: { flex: 1, backgroundColor: 'rgba(0, 0, 0, 0.5)' },
  overlay: { flex: 1, justifyContent: 'flex-end' },
  sheet: { height: '72%', borderTopLeftRadius: radii.island, borderTopRightRadius: radii.island },
  header: {
    flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing.md,
    paddingHorizontal: spacing.xl, paddingTop: spacing.sm,
  },
  title: { color: colors.fg, fontSize: typeSize.title, ...font.bold, marginEnd: 'auto' },
  segmented: {
    flexDirection: 'row', gap: spacing.xs, padding: spacing.xs, marginHorizontal: spacing.xl,
    backgroundColor: colors.well, borderRadius: radii.card,
  },
  tab: { flex: 1, minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center', borderRadius: radii.well },
  selected: { backgroundColor: colors.accent },
  tabLabel: { color: colors.fg, ...font.regular, fontSize: typeSize.label, paddingHorizontal: spacing.xs, textAlign: 'center' },
  selectedLabel: { color: colors.onAccent, ...font.bold },
  content: { padding: spacing.xl },
});
