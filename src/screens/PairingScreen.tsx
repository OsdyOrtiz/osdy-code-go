import { ScrollView, Text, View } from 'react-native';
import type { ConnectionStatus } from '../connection';
import { strings } from '../strings';
import { Button } from '../ui/Button';
import { Glass } from '../ui/Glass';
import { Icon } from '../ui/Icon';
import { Breathe, PairingSky, ProgressSweep, PulseRing } from '../ui/brand/PairingArt';
import { colors, font, radii, spacing, themedStyles, typeSize } from '../ui/theme';
import { styles } from './styles';

export function PairingScreen({ name, status, saving, onCancel }: {
  name: string;
  status: ConnectionStatus;
  saving: boolean;
  onCancel: () => void;
}) {
  const progress = saving ? strings.saving : strings.status[status];
  return (
    <>
    <PairingSky />
    <ScrollView contentContainerStyle={local.content}>
      <View style={local.header}>
        <Icon name="shield" size={20} color={colors.wordmarkOsdy} />
        <Text style={local.topTitle}>{strings.pairingTitle}</Text>
        <Text style={[local.eyebrow, local.topMeta]}>{strings.pairingConfirm}</Text>
      </View>
      <View style={local.middle}>
        {!saving && <View style={local.heading}>
          <Text style={local.eyebrow}>{strings.pairingQrRead}</Text>
          <Text accessibilityRole="header" style={local.title}>{strings.pairingWaiting}</Text>
        </View>}
        <View style={saving ? local.saving : local.band}>
          <Glass style={[local.card, saving && local.savingCard]}>
            <View style={local.row}>
              <View style={local.tileWrap}><PulseRing size={44} radius={radii.card} /><View style={local.tile}><Icon name="monitor" size={22} color={colors.wordmarkOsdy} /></View></View>
              <View style={local.desktop}>
                <Text style={local.name}>{name}</Text>
                <Text style={local.meta}>{saving ? strings.pairingConfirmationReceived : strings.pairingWaitingDesktop}</Text>
              </View>
            </View>
            <View style={[local.progress, !saving && local.progressRule]} accessible accessibilityRole="progressbar" accessibilityState={{ busy: true }}
              accessibilityLabel={progress} accessibilityLiveRegion="polite">
              <View style={local.row}>
                <Breathe><Icon name="bolt" size={20} color={colors.accent} /></Breathe>
                <Text style={local.status}>{progress}</Text>
              </View>
              <ProgressSweep />
            </View>
            {saving && <Text style={local.copy}>{strings.pairingSavingHint}</Text>}
          </Glass>
        </View>
        {!saving && <View style={local.heading}>
          <Text style={local.title}>{strings.confirm(name)}</Text>
          <Text style={local.copy}>{strings.pairingConfirmHint}</Text>
        </View>}
      </View>
      <View style={local.footer}>
        <Button title={strings.cancel} variant="ghost" style={local.cancel} disabled={saving} onPress={onCancel} />
      </View>
    </ScrollView>
    </>
  );
}

const local = themedStyles(() => ({
  content: { flexGrow: 1 },
  header: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingHorizontal: spacing.xxl, paddingVertical: spacing.md },
  topTitle: { flex: 1, color: colors.fg, fontSize: typeSize.label, ...font.bold },
  topMeta: { color: colors.muted, flexShrink: 1, letterSpacing: 0.48 },
  middle: { flex: 1, justifyContent: 'center', gap: spacing.xl, paddingVertical: spacing.xxl },
  heading: { width: '100%', maxWidth: 640, alignSelf: 'center', paddingHorizontal: spacing.xxl, gap: spacing.md },
  eyebrow: { color: colors.accent, ...font.monoBold, fontSize: 12, lineHeight: 18,
    textTransform: 'uppercase', letterSpacing: 1.08, includeFontPadding: false },
  title: { ...styles.heading, lineHeight: 30, includeFontPadding: false },
  copy: { color: colors.muted, ...font.regular, fontSize: 16, lineHeight: 23, includeFontPadding: false },
  band: { backgroundColor: colors.glass, borderColor: colors.glassBorder, borderTopWidth: 1, borderBottomWidth: 1,
    paddingHorizontal: spacing.xxl, paddingVertical: spacing.xl },
  saving: { paddingHorizontal: spacing.xxl },
  card: { width: '100%', maxWidth: 600, alignSelf: 'center', gap: spacing.lg,
    padding: spacing.xl, backgroundColor: colors.surface, borderWidth: 1 },
  savingCard: { backgroundColor: colors.glass, gap: spacing.md },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.lg },
  tile: { width: 44, height: 44, borderRadius: radii.card, backgroundColor: colors.raised, alignItems: 'center', justifyContent: 'center' },
  desktop: { flex: 1, gap: spacing.xs },
  name: { color: colors.fg, fontSize: typeSize.body, ...font.extrabold },
  meta: { color: colors.muted, ...font.regular, fontSize: typeSize.small },
  progress: { gap: spacing.lg },
  progressRule: { borderTopWidth: 1, borderColor: colors.border, paddingTop: spacing.lg },
  status: { color: colors.accent, fontSize: typeSize.label, ...font.bold, flexShrink: 1 },
  tileWrap: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  footer: { width: '100%', maxWidth: 640, alignSelf: 'center', paddingHorizontal: spacing.xxl, paddingVertical: spacing.lg },
  cancel: { minHeight: 48, borderColor: colors.muted, borderWidth: 1, backgroundColor: colors.glass },
}));
