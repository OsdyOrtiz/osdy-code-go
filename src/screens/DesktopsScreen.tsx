import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import type { ConnectionStatus } from '../connection';
import type { Desktop } from '../desktops';
import { AccountSettingsEntry } from '../features/account';
import type { DesktopInfo } from '../protocol';
import { strings, type Language } from '../strings';
import { Badge, Wordmark } from '../ui/Brand';
import { Button } from '../ui/Button';
import { Chip, type ChipTone } from '../ui/Chip';
import { Glass } from '../ui/Glass';
import { Spinner } from '../ui/Spinner';
import { colors, radii, spacing } from '../ui/theme';
import { useWideLayout } from '../ui/useWideLayout';
import { styles } from './styles';

const statusTone: Record<ConnectionStatus, ChipTone> = {
  connected: 'ok',
  connecting: 'work',
  waiting: 'work',
  closed: 'idle',
  'closed:revoked': 'danger',
  'closed:pairing_failed': 'danger',
  'closed:unsupported_protocol': 'danger',
};

export type DesktopState = { status: ConnectionStatus; info?: DesktopInfo };

type Props = {
  desktops: Desktop[];
  states: ReadonlyMap<string, DesktopState>;
  loading: boolean;
  busy: boolean;
  message?: string;
  notificationsOff: boolean;
  language: Language;
  onLanguageChange: (language: Language) => void;
  onPair: () => void;
  onForget: (id: string) => void;
  onOpen: (id: string) => void;
};

export function DesktopsScreen({
  desktops, states, loading, busy, message, notificationsOff, language, onLanguageChange, onPair, onForget, onOpen,
}: Props) {
  const wide = useWideLayout();
  const disabled = loading || busy;
  const empty = !loading && !message && !desktops.length;
  const pair = <Button title={strings.pair} variant="primary" disabled={disabled} onPress={onPair} />;
  return (
    <ScrollView contentContainerStyle={[local.content, wide && local.wide]}>
      <Glass style={local.pane}>
        <View accessible accessibilityLabel={strings.title}>
          <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={styles.badges}>
            <Badge />
            <Wordmark />
          </View>
        </View>
        <View style={local.toolbar}>
          <Text accessibilityRole="header" style={styles.heading}>{strings.desktops}</Text>
          {!empty && pair}
        </View>
        <View accessibilityRole="radiogroup" accessibilityLabel={strings.languageSelector} style={styles.badges}>
          <Text style={styles.text}>{strings.languageSelector}</Text>
          <View style={local.segments}>
            {(['es', 'en'] as const).map((option) => {
              const selected = language === option;
              return (
                <Pressable key={option} accessibilityRole="radio" accessibilityLabel={strings.languageName[option]}
                  accessibilityState={{ selected, checked: selected }} style={[local.segment, selected && local.selected]}
                  onPress={() => onLanguageChange(option)}>
                  <Text style={selected ? local.selectedLabel : styles.text}>{strings.languageCode[option]}</Text>
                </Pressable>
              );
            })}
          </View>
        </View>
        <AccountSettingsEntry />
      </Glass>
      {message && <Glass style={local.pane}>
        <Text accessibilityLiveRegion="polite" style={styles.error}>{message}</Text>
      </Glass>}
      {notificationsOff && <Glass style={local.pane}>
        <Text accessibilityLiveRegion="polite" style={styles.notice}>{strings.notificationsOff}</Text>
      </Glass>}
      {loading && <Glass style={[local.pane, styles.badges]}>
        <Spinner />
        <Text accessibilityLiveRegion="polite" style={styles.text}>{strings.loading}</Text>
      </Glass>}
      {!!desktops.length && <View style={[local.grid, wide && local.wideGrid]}>
        {desktops.map((desktop) => {
          const { status, info } = states.get(desktop.id) ?? { status: 'closed' };
          const open = () => onOpen(desktop.id);
          const details = <>
            <Text style={styles.title}>{desktop.name}</Text>
            <Text style={styles.code}>{desktop.host}:{desktop.port}</Text>
            {status === 'connected' && info && <Text style={styles.code}>{info.name} · {info.version}</Text>}
            <View accessibilityLiveRegion="polite">
              <Chip label={strings.status[status]} tone={statusTone[status]} />
            </View>
          </>;
          return (
            <Glass key={desktop.id} style={[local.pane, wide && local.gridCard]}>
              {status === 'connected' ? (
                <Pressable accessible={false} importantForAccessibility="no" disabled={disabled}
                  style={local.details} onPress={open}>{details}</Pressable>
              ) : <View style={styles.stack}>{details}</View>}
              <View style={styles.badges}>
                {status === 'connected' && <Button title={strings.sessionOpen} variant="primary"
                  disabled={disabled} onPress={open} />}
                <Button title={strings.forget} variant="ghost" disabled={disabled} onPress={() => onForget(desktop.id)} />
              </View>
            </Glass>
          );
        })}
      </View>}
      {empty && <Glass style={local.pane}>
        <Text style={styles.text}>{strings.empty}</Text>
        {pair}
      </Glass>}
    </ScrollView>
  );
}

const local = StyleSheet.create({
  content: { alignSelf: 'center', width: '100%', maxWidth: 520, padding: spacing.md, gap: spacing.lg },
  wide: { maxWidth: 950 },
  pane: { padding: spacing.lg, gap: spacing.md, borderRadius: radii.card },
  toolbar: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: spacing.md },
  grid: { gap: spacing.lg },
  wideGrid: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-start' },
  gridCard: { width: '48.5%' },
  segments: { flexDirection: 'row', backgroundColor: colors.well, borderRadius: radii.card },
  segment: { minWidth: 44, minHeight: 44, justifyContent: 'center', alignItems: 'center', borderRadius: radii.card },
  selected: { backgroundColor: colors.accent },
  selectedLabel: { ...styles.text, color: colors.onAccent, fontWeight: 'bold' },
  details: { minWidth: 44, minHeight: 44, gap: spacing.md },
});
