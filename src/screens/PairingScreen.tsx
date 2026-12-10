import { ScrollView, StyleSheet, Text, View } from 'react-native';
import type { ConnectionStatus } from '../connection';
import { strings } from '../strings';
import { Button } from '../ui/Button';
import { Glass } from '../ui/Glass';
import { Icon } from '../ui/Icon';
import { Spinner } from '../ui/Spinner';
import { colors, mono, radii, spacing, typeSize } from '../ui/theme';
import { styles } from './styles';

export function PairingScreen({ name, status, saving, onCancel }: {
  name: string;
  status: ConnectionStatus;
  saving: boolean;
  onCancel: () => void;
}) {
  const progress = saving ? strings.saving : strings.status[status];
  return (
    <ScrollView contentContainerStyle={local.content}>
      <View style={local.header}>
        <Icon name="shield" size={20} color={colors.wordmarkOsdy} />
        <Text style={local.topTitle}>{strings.pair}</Text>
        <Text style={[local.eyebrow, local.topMeta]}>{strings.pairingSteps[2]}</Text>
      </View>
      <View style={local.middle}>
        <View style={local.heading}>
          {!saving && <Text style={local.eyebrow}>{strings.pairingQrRead}</Text>}
          <Text accessibilityRole="header" style={styles.heading}>{saving ? strings.pairingQrRead : strings.pairingWaiting}</Text>
        </View>
        <View style={local.band}>
          <Glass style={local.card}>
            <View style={local.row}>
              <View style={local.tile}><Icon name="monitor" size={22} color={colors.wordmarkOsdy} /></View>
              <View style={local.desktop}>
                <Text style={local.name}>{name}</Text>
                {!saving && <Text style={local.meta}>{strings.pairingWaitingDesktop}</Text>}
              </View>
            </View>
            <View style={local.progress} accessible accessibilityRole="progressbar" accessibilityState={{ busy: true }}
              accessibilityLabel={progress} accessibilityLiveRegion="polite">
              <View style={local.row}>
                <Spinner />
                <Text style={local.status}>{progress}</Text>
              </View>
              <View style={local.track}><View style={local.bar} /></View>
            </View>
          </Glass>
        </View>
        {!saving && <View style={local.heading}>
          <Text style={styles.heading}>{strings.confirm(name)}</Text>
          <Text style={styles.text}>{strings.pairingConfirmHint}</Text>
        </View>}
      </View>
      <View style={local.footer}>
        <Button title={strings.cancel} variant="ghost" style={local.cancel} disabled={saving} onPress={onCancel} />
      </View>
    </ScrollView>
  );
}

const local = StyleSheet.create({
  content: { flexGrow: 1 },
  header: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingHorizontal: spacing.xxl, paddingVertical: spacing.lg },
  topTitle: { flex: 1, color: colors.fg, fontSize: typeSize.label, fontWeight: '800' },
  topMeta: { color: colors.muted, flexShrink: 1 },
  middle: { flex: 1, justifyContent: 'center', gap: spacing.xl, paddingVertical: spacing.xxl },
  heading: { width: '100%', maxWidth: 640, alignSelf: 'center', paddingHorizontal: spacing.xxl, gap: spacing.md },
  eyebrow: { color: colors.accent, fontFamily: mono, fontSize: typeSize.caption, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 1 },
  band: { backgroundColor: colors.glass, borderColor: colors.glassBorder, borderTopWidth: 1, borderBottomWidth: 1, padding: spacing.xxl },
  card: { width: '100%', maxWidth: 600, alignSelf: 'center', gap: spacing.lg, padding: spacing.xl, backgroundColor: colors.surface },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.lg },
  tile: { width: 44, height: 44, borderRadius: radii.card, backgroundColor: colors.raised, alignItems: 'center', justifyContent: 'center' },
  desktop: { flex: 1, gap: spacing.xs },
  name: { color: colors.fg, fontSize: typeSize.body, fontWeight: '800' },
  meta: { color: colors.muted, fontSize: typeSize.small },
  progress: { borderTopWidth: 1, borderColor: colors.border, paddingTop: spacing.lg, gap: spacing.lg },
  status: { color: colors.accent, fontSize: typeSize.label, fontWeight: '700', flexShrink: 1 },
  track: { height: 4, borderRadius: radii.pill, backgroundColor: colors.raised },
  bar: { height: '100%', width: '35%', borderRadius: radii.pill, backgroundColor: colors.accent },
  footer: { width: '100%', maxWidth: 640, alignSelf: 'center', padding: spacing.xxl },
  cancel: { borderColor: colors.muted, borderWidth: 1, backgroundColor: colors.glass },
});
