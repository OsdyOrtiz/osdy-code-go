import { useEffect, useState } from 'react';
import { Animated, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { ConnectionStatus } from '../connection';
import type { Agent, Workspace } from '../protocol';
import { strings } from '../strings';
import { Badge } from '../ui/Brand';
import { Icon } from '../ui/Icon';
import { colors, font } from '../ui/theme';
import { useReducedMotion } from '../ui/useReducedMotion';

export type DrawerOpener = { onOpenDrawer?: () => void };

type Props = {
  name: string;
  status: ConnectionStatus;
  workspaces?: Workspace[];
  currentWorkspaceId?: string;
  activeAgentId?: string;
  activeTabId?: string;
  loadFailed: boolean;
  starting: Record<string, boolean>;
  startErrors: Partial<Record<string, 'tabGone' | 'tabNotReady' | 'startFailed'>>;
  onClose: () => void;
  onDesktops: () => void;
  onSelectWorkspace: (id: string) => void;
  onStartTab: (tabId: string) => void;
  onOpen: (agent: Pick<Agent, 'id' | 'title'>) => void;
};

const width = 318;
const avatarColors = [colors.wordmarkOsdy, colors.accent, colors.amber, colors.ok];

export function WorkspaceDrawer({ name, status, workspaces, currentWorkspaceId, activeAgentId, activeTabId,
  loadFailed, starting, startErrors, onClose, onDesktops, onSelectWorkspace, onStartTab, onOpen }: Props) {
  const [query, setQuery] = useState('');
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [slide] = useState(() => new Animated.Value(-width));
  const reducedMotion = useReducedMotion();
  const { bottom } = useSafeAreaInsets();
  const connected = status === 'connected';
  const term = query.trim().toLocaleLowerCase();
  const visible = (workspaces ?? []).flatMap((workspace, index) => {
    const tabs = term ? workspace.tabs.filter(({ title }) => title.toLocaleLowerCase().includes(term)) : workspace.tabs;
    return !term || tabs.length ? [{ workspace, index, tabs }] : [];
  });

  useEffect(() => {
    if (reducedMotion) { slide.setValue(0); return; }
    const animation = Animated.timing(slide, { toValue: 0, duration: 220, useNativeDriver: true });
    animation.start();
    return () => animation.stop();
  }, [reducedMotion, slide]);

  return (
    <View style={StyleSheet.absoluteFill} accessibilityViewIsModal>
      <Pressable accessibilityRole="button" accessibilityLabel={strings.closeDrawer} onPress={onClose} style={styles.dim} />
      <Animated.View style={[styles.panel, { transform: [{ translateX: slide }] }]}>
        <View style={styles.header}>
          <Badge size={44} />
          <Text accessibilityRole="header" style={styles.wordmark}>Osdy <Text style={styles.code}>Code</Text><Text style={styles.cursor}>_</Text></Text>
        </View>
        <Pressable accessibilityRole="button" onPress={onDesktops} style={styles.desktop}>
          <Icon name="monitor" size={18} color={colors.wordmarkOsdy} />
          <View style={styles.flex}>
            <Text numberOfLines={1} style={styles.title}>{name}</Text>
            <Text style={styles.meta}>{connected ? strings.connectedTailnet : strings.status[status]}</Text>
          </View>
          <Icon name="right" size={14} color={colors.faint} />
        </Pressable>
        <View style={styles.search}>
          <Icon name="search" size={16} color={colors.faint} />
          <TextInput accessibilityLabel={strings.searchTabs} placeholder={strings.searchTabs} placeholderTextColor={colors.faint}
            value={query} onChangeText={setQuery} autoCapitalize="none" autoCorrect={false} style={styles.input} />
        </View>
        <ScrollView contentContainerStyle={[styles.list, { paddingBottom: bottom }]} keyboardShouldPersistTaps="handled">
          {connected && (!workspaces?.length || !visible.length) && (
            <Text accessibilityLiveRegion="polite" style={styles.meta}>{loadFailed ? strings.workspacesFailed :
              !workspaces ? strings.workspacesLoading : !workspaces.length ? strings.workspacesEmpty : strings.noMatchingTabs}</Text>
          )}
          {connected && visible.map(({ workspace, index, tabs }) => {
            const open = !!term || (expanded[workspace.id] ?? workspace.id === currentWorkspaceId);
            return (
              <View key={workspace.id}>
                <View style={styles.group}>
                  <Pressable accessibilityRole="button" accessibilityState={{ expanded: open }}
                    style={styles.workspace} onPress={() => {
                      setExpanded((previous) => ({ ...previous, [workspace.id]: !open }));
                      if (!open) onSelectWorkspace(workspace.id);
                    }}>
                    <View style={[styles.avatar, { backgroundColor: avatarColors[index % avatarColors.length] }]}>
                      <Text style={styles.avatarLetter}>{Array.from(workspace.name.trim())[0]?.toUpperCase()}</Text>
                    </View>
                    <Text numberOfLines={1} style={[styles.title, styles.flex]}>{workspace.name}</Text>
                    <Text style={styles.count}>{workspace.tabs.length}</Text>
                    <Icon name={open ? 'down' : 'right'} size={14} color={colors.faint} />
                  </Pressable>
                  <Pressable disabled accessibilityRole="button" accessibilityState={{ disabled: true }}
                    accessibilityLabel={strings.newSession} accessibilityHint={strings.newSessionOnDesktop} style={styles.add}>
                    <Icon name="plus" size={16} color={colors.muted} />
                  </Pressable>
                </View>
                {open && tabs.map((tab) => {
                  const currentAgent = tab.agents.find(({ id }) => id === activeAgentId);
                  const next = currentAgent ?? tab.agents[0];
                  const selected = !!currentAgent || activeTabId === tab.id || (!activeAgentId && !activeTabId &&
                    workspace.id === currentWorkspaceId && workspace.tabs[0]?.id === tab.id);
                  const waiting = tab.agents.some(({ light }) => light === 'needs_you');
                  const live = tab.agents.some(({ light }) => light === 'working' || light === 'subagents' || light === 'jobs');
                  const busy = !!starting[tab.id];
                  const disabled = busy || (tab.started && !next);
                  const error = startErrors[tab.id];
                  const action = busy ? strings.startingTab : strings.startTab;
                  return (
                    <View key={tab.id}>
                      <Pressable accessibilityRole="button" accessibilityLabel={tab.started ? tab.title : `${tab.title} · ${action}`}
                        accessibilityState={{ selected, disabled }} disabled={disabled}
                        style={[styles.tab, selected && styles.selectedTab]} onPress={() => {
                          onSelectWorkspace(workspace.id);
                          if (!tab.started) onStartTab(tab.id);
                          else if (next) onOpen({ id: next.id, title: next.title });
                        }}>
                        {selected && <View style={styles.stripe} />}
                        {waiting || live ? <View style={[styles.dot, { backgroundColor: waiting ? colors.warn : colors.wordmarkOsdy }]} /> :
                          <Icon name="paw" size={15} color={colors.faint} />}
                        <Text numberOfLines={1} style={[styles.tabTitle, selected && styles.selectedText]}>{tab.title}</Text>
                        {!tab.started && <Text style={styles.start}>{action}</Text>}
                      </Pressable>
                      {tab.started && tab.agents.length > 1 && tab.agents.map((item) => {
                        const current = item.id === activeAgentId;
                        const itemLive = item.light === 'working' || item.light === 'subagents' || item.light === 'jobs';
                        return (
                          <Pressable key={item.id} accessibilityRole="button" accessibilityLabel={item.title}
                            accessibilityState={{ selected: current }} style={[styles.tab, styles.agentRow, current && styles.selectedTab]}
                            onPress={() => {
                              onSelectWorkspace(workspace.id);
                              onOpen({ id: item.id, title: item.title });
                            }}>
                            {item.light === 'needs_you' || itemLive ?
                              <View style={[styles.dot, { backgroundColor: item.light === 'needs_you' ? colors.warn : colors.wordmarkOsdy }]} /> :
                              <Icon name="paw" size={13} color={colors.faint} />}
                            <Text numberOfLines={1} style={[styles.tabTitle, current && styles.selectedText]}>{item.title}</Text>
                          </Pressable>
                        );
                      })}
                      {error && <Text accessibilityLiveRegion="polite" style={styles.error}>{strings[error]}</Text>}
                    </View>
                  );
                })}
              </View>
            );
          })}
        </ScrollView>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  dim: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(8,6,20,.62)' },
  panel: { width, maxWidth: '92%', height: '100%', backgroundColor: colors.panel, borderRightWidth: 1,
    borderColor: colors.glassBorder, elevation: 16 },
  header: { paddingHorizontal: 16, paddingTop: 16, paddingBottom: 14, gap: 10, flexDirection: 'row', alignItems: 'center' },
  wordmark: { color: colors.wordmarkOsdy, fontSize: 22, ...font.extrabold },
  code: { color: colors.accent }, cursor: { color: colors.amber },
  desktop: { marginHorizontal: 12, marginBottom: 10, paddingHorizontal: 12, paddingVertical: 10, gap: 10,
    flexDirection: 'row', alignItems: 'center', borderRadius: 12, backgroundColor: colors.surface,
    borderWidth: 1, borderColor: colors.border },
  flex: { flex: 1, minWidth: 0 },
  title: { color: colors.fg, fontSize: 13.5, ...font.semibold },
  meta: { color: colors.muted, ...font.regular, fontSize: 11.5 },
  search: { marginHorizontal: 12, marginBottom: 12, minHeight: 44, paddingHorizontal: 12, gap: 8,
    flexDirection: 'row', alignItems: 'center', borderRadius: 10, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.well },
  input: { flex: 1, color: colors.fg, ...font.regular, fontSize: 13, paddingVertical: 6 },
  list: { paddingHorizontal: 8 },
  group: { flexDirection: 'row', alignItems: 'center' },
  workspace: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 44, paddingLeft: 8 },
  avatar: { width: 26, height: 26, borderRadius: 8, justifyContent: 'center', alignItems: 'center' },
  avatarLetter: { color: colors.onAccent, fontSize: 12, ...font.extrabold },
  count: { color: colors.faint, ...font.regular, fontSize: 11 },
  add: { width: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center', opacity: 0.6 },
  tab: { flexDirection: 'row', alignItems: 'center', gap: 9, minHeight: 44, paddingLeft: 22, paddingRight: 10,
    marginLeft: 12, borderRadius: 10 },
  selectedTab: { backgroundColor: colors.raised },
  tabTitle: { flex: 1, color: colors.muted, ...font.regular, fontSize: 12.5 },
  agentRow: { marginLeft: 28, minHeight: 40 },
  selectedText: { color: colors.fg },
  stripe: { position: 'absolute', top: 12, bottom: 12, left: 6, width: 2, borderRadius: 2, backgroundColor: colors.accent },
  dot: { width: 8, height: 8, borderRadius: 4, marginHorizontal: 3.5 },
  start: { color: colors.accent, ...font.regular, fontSize: 11.5 },
  error: { color: colors.danger, ...font.regular, fontSize: 12, marginLeft: 34 },
});
