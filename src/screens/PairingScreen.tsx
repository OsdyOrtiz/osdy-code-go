import { Button, ScrollView, Text } from 'react-native';
import type { ConnectionStatus } from '../connection';
import { strings } from '../strings';
import { styles } from './styles';

export function PairingScreen({ name, status, saving, onCancel }: {
  name: string;
  status: ConnectionStatus;
  saving: boolean;
  onCancel: () => void;
}) {
  return (
    <ScrollView contentContainerStyle={styles.content}>
      <Text style={styles.heading}>{strings.confirm(name)}</Text>
      <Text style={styles.text} accessibilityLiveRegion="polite">
        {saving ? strings.saving : strings.status[status]}
      </Text>
      <Button title={strings.cancel} disabled={saving} onPress={onCancel} />
    </ScrollView>
  );
}
