import { useEffect, useState, type ReactNode } from 'react';
import { Animated, BackHandler, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ActivityPanel, SimulatedChip } from '../features/activity';
import type { ActivitySnapshot } from '../preview/activity';
import { gitChangesPreview, projectFoldersPreview } from '../preview/project';
import { strings } from '../strings';
import { Icon } from '../ui/Icon';
import { colors, font } from '../ui/theme';
import { useReducedMotion } from '../ui/useReducedMotion';

const width = 318;
const statusColors = { M: colors.warn, A: colors.ok, D: colors.danger };
const tabs = ['subagents', 'jobs', 'folders', 'git'] as const;

/** Right-side mirror of the workspace drawer with simulated agent and project activity. */
export function AgentPanel({ activity, onClose }: { activity: ActivitySnapshot; onClose: () => void }) {
  const [slide] = useState(() => new Animated.Value(width));
  const [tab, setTab] = useState<(typeof tabs)[number]>('subagents');
  const { subagents, jobs } = strings.light;
  const tabLabels = { subagents, jobs, ...strings.agentPanelTabs };
  const reducedMotion = useReducedMotion();
  const { bottom } = useSafeAreaInsets();

  useEffect(() => {
    if (reducedMotion) { slide.setValue(0); return; }
    const animation = Animated.timing(slide, { toValue: 0, duration: 220, useNativeDriver: true });
    animation.start();
    return () => animation.stop();
  }, [reducedMotion, slide]);

  useEffect(() => {
    // Added after the app's handler, so Android back closes the panel before leaving the agent.
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => { onClose(); return true; });
    return () => subscription.remove();
  }, [onClose]);

  return (
    <View style={StyleSheet.absoluteFill} accessibilityViewIsModal>
      <Pressable accessibilityRole="button" accessibilityLabel={strings.closeAgentPanel} onPress={onClose} style={styles.dim} />
      <Animated.View style={[styles.panel, { transform: [{ translateX: slide }] }]}>
        <View style={styles.header}>
          <Text accessibilityRole="header" style={styles.heading}>{strings.agentPanel}</Text>
          <Pressable accessibilityRole="button" accessibilityLabel={strings.closeAgentPanel} onPress={onClose} style={styles.close}>
            <Icon name="right" size={18} color={colors.muted} />
          </Pressable>
        </View>
        <View accessibilityRole="tablist" style={styles.tabs}>
          {tabs.map((id) => {
            const selected = id === tab;
            return (
              <Pressable key={id} accessibilityRole="tab" accessibilityLabel={tabLabels[id]}
                accessibilityState={{ selected }} onPress={() => setTab(id)}
                style={({ pressed }) => [styles.tab, selected && styles.selectedTab, pressed && styles.pressed]}>
                <Text style={[styles.tabLabel, selected && styles.selectedLabel]}>{tabLabels[id]}</Text>
              </Pressable>
            );
          })}
        </View>
        <ScrollView key={tab} contentContainerStyle={[styles.content, { paddingBottom: bottom + 16 }]}
          keyboardShouldPersistTaps="handled">
          {(tab === 'subagents' || tab === 'jobs') && <ActivityPanel activity={activity} group={tab} embedded />}
          {tab === 'folders' && (
            <Section title={strings.projectFolders}>
              {projectFoldersPreview.map((entry) => (
                <View key={`${entry.depth}:${entry.name}`} style={[styles.row, { paddingLeft: 8 + entry.depth * 16 }]}>
                  <Icon name={entry.kind === 'folder' ? 'grid' : 'file'} size={14}
                    color={entry.kind === 'folder' ? colors.amber : colors.muted} />
                  <Text numberOfLines={1} style={[styles.text, styles.flex]}>{entry.name}</Text>
                </View>
              ))}
            </Section>
          )}
          {tab === 'git' && (
            <Section title={`${strings.gitChanges} · ${gitChangesPreview.length}`}>
              {gitChangesPreview.map((change) => (
                <View key={change.path} accessible accessibilityLabel={`${change.status} ${change.path} +${change.added} −${change.removed}`}
                  style={styles.row}>
                  <Text style={[styles.status, { color: statusColors[change.status] }]}>{change.status}</Text>
                  <Text numberOfLines={1} ellipsizeMode="head" style={[styles.code, styles.flex]}>{change.path}</Text>
                  <Text style={[styles.code, { color: colors.ok }]}>+{change.added}</Text>
                  <Text style={[styles.code, { color: colors.danger }]}>−{change.removed}</Text>
                </View>
              ))}
            </Section>
          )}
        </ScrollView>
      </Animated.View>
    </View>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View style={styles.section}>
      <View style={styles.sectionHeader}>
        <Text accessibilityRole="header" style={[styles.label, styles.flex]}>{title}</Text>
        <SimulatedChip />
      </View>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  dim: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(8,6,20,.62)' },
  panel: { position: 'absolute', top: 0, right: 0, width, maxWidth: '92%', height: '100%', backgroundColor: colors.panel,
    borderLeftWidth: 1, borderColor: colors.glassBorder, elevation: 16 },
  header: { paddingLeft: 16, paddingRight: 4, paddingTop: 12, paddingBottom: 8, flexDirection: 'row', alignItems: 'center' },
  heading: { flex: 1, color: colors.fg, fontSize: 18, ...font.extrabold },
  close: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  tabs: { flexDirection: 'row', marginHorizontal: 12, padding: 2, gap: 2, borderRadius: 12,
    backgroundColor: colors.well, borderWidth: 1, borderColor: colors.border },
  tab: { flexGrow: 1, flexShrink: 1, minWidth: 44, minHeight: 44, paddingHorizontal: 4, paddingVertical: 4,
    justifyContent: 'center', borderRadius: 8 },
  tabLabel: { color: colors.muted, fontSize: 12, ...font.semibold, textAlign: 'center' },
  selectedTab: { backgroundColor: colors.raised },
  selectedLabel: { color: colors.accent },
  pressed: { opacity: 0.7 },
  content: { paddingHorizontal: 12, paddingTop: 12 },
  section: { gap: 6 },
  sectionHeader: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  label: { color: colors.muted, fontSize: 12, ...font.semibold, textTransform: 'uppercase', letterSpacing: 0.7 },
  row: { minHeight: 32, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 8 },
  flex: { flex: 1, minWidth: 0 },
  text: { color: colors.fg, ...font.regular, fontSize: 13 },
  status: { width: 14, ...font.monoBold, fontSize: 12 },
  code: { color: colors.muted, ...font.mono, fontSize: 12 },
});
