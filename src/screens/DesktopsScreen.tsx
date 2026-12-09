import { Button, Pressable, ScrollView, Text, View } from 'react-native';
import type { ConnectionStatus } from '../connection';
import type { Desktop } from '../desktops';
import type { DesktopInfo } from '../protocol';
import { strings } from '../strings';
import { styles } from './styles';

export type DesktopState = { status: ConnectionStatus; info?: DesktopInfo };

type Props = {
  desktops: Desktop[];
  states: ReadonlyMap<string, DesktopState>;
  loading: boolean;
  busy: boolean;
  message?: string;
  notificationsOff: boolean;
  onPair: () => void;
  onForget: (id: string) => void;
  onOpen: (id: string) => void;
};

export function DesktopsScreen({ desktops, states, loading, busy, message, notificationsOff, onPair, onForget, onOpen }: Props) {
  return (
    <ScrollView contentContainerStyle={styles.content}>
      <Text style={styles.heading}>{strings.title}</Text>
      <Text style={styles.title}>{strings.desktops}</Text>
      {message && <Text accessibilityLiveRegion="polite" style={styles.notice}>{message}</Text>}
      {notificationsOff && <Text accessibilityLiveRegion="polite" style={styles.notice}>{strings.notificationsOff}</Text>}
      {loading && <Text style={styles.text}>{strings.loading}</Text>}
      {!loading && !message && !desktops.length && <Text style={styles.text}>{strings.empty}</Text>}
      {desktops.map((desktop) => {
        const { status, info } = states.get(desktop.id) ?? { status: 'closed' };
        const details = (
          <>
            <Text style={styles.title}>{desktop.name}</Text>
            <Text style={styles.text}>{desktop.host}:{desktop.port}</Text>
            {status === 'connected' && info &&
              <Text style={styles.text}>{info.name} · {info.version}</Text>}
            <Text style={styles.text}>{strings.status[status]}</Text>
          </>
        );
        return (
          <View key={desktop.id} style={styles.row}>
            {status === 'connected' ? (
              <Pressable accessibilityRole="button" disabled={loading || busy} style={styles.stack}
                onPress={() => onOpen(desktop.id)}>
                {details}
              </Pressable>
            ) : <View style={styles.stack}>{details}</View>}
            <Button title={strings.forget} disabled={loading || busy} onPress={() => onForget(desktop.id)} />
          </View>
        );
      })}
      <Button title={strings.pair} disabled={loading || busy} onPress={onPair} />
    </ScrollView>
  );
}
