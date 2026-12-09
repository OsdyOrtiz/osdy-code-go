import { ScrollView, StyleSheet, Text } from 'react-native';
import type { ConnectionStatus } from '../connection';
import { strings } from '../strings';
import { Badge } from '../ui/Brand';
import { Button } from '../ui/Button';
import { Glass } from '../ui/Glass';
import { colors, spacing } from '../ui/theme';
import { useWideLayout } from '../ui/useWideLayout';
import { styles } from './styles';

export function PairingScreen({ name, status, saving, onCancel }: {
  name: string;
  status: ConnectionStatus;
  saving: boolean;
  onCancel: () => void;
}) {
  const wide = useWideLayout();
  return (
    <ScrollView contentContainerStyle={local.content}>
      <Glass style={[local.card, wide && local.wide]}>
        <Badge size={88} />
        <Text accessibilityRole="header" style={local.heading}>{strings.confirm(name)}</Text>
        <Text style={local.status} accessibilityLiveRegion="polite">
          {saving ? strings.saving : strings.status[status]}
        </Text>
        <Button title={strings.cancel} variant="ghost" disabled={saving} onPress={onCancel} />
      </Glass>
    </ScrollView>
  );
}

const local = StyleSheet.create({
  content: { flexGrow: 1, justifyContent: 'center', padding: spacing.xxl },
  card: { alignItems: 'center', padding: spacing.xxl, gap: spacing.xl,
    backgroundColor: colors.surface, borderColor: colors.border },
  wide: { alignSelf: 'center', width: '100%', maxWidth: 640 },
  heading: { ...styles.heading, fontWeight: '800', textAlign: 'center' },
  status: { ...styles.text, color: colors.muted, textAlign: 'center' },
});
