import { CameraView, useCameraPermissions } from 'expo-camera';
import { useRef, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { parsePairingQr, type PairingQr, type QrFailure } from '../qr';
import { strings } from '../strings';
import { Badge } from '../ui/Brand';
import { Button } from '../ui/Button';
import { Glass } from '../ui/Glass';
import { Icon } from '../ui/Icon';
import { Spinner } from '../ui/Spinner';
import { colors, mono, radii, spacing, typeSize } from '../ui/theme';
import { styles } from './styles';

const reticleColor = '#74cbfd'; // Pairing artboard teal, shared with the badge’s code eyes.
const reticleCorners = 'M2 23V8a6 6 0 016-6h15m54 0h15a6 6 0 016 6v15m0 54v15a6 6 0 01-6 6H77m-54 0H8a6 6 0 01-6-6V77';

export function ScanScreen({ onPair, onCancel }: { onPair: (qr: PairingQr) => void; onCancel: () => void }) {
  const [permission, requestPermission] = useCameraPermissions();
  const [failure, setFailure] = useState<QrFailure | 'cameraFailed'>();
  const handled = useRef(false);
  const scanning = permission?.granted && !failure;
  const title = !permission ? strings.scanTitle : !permission.granted
    ? permission.canAskAgain ? strings.cameraTitle : strings.cameraDeniedTitle
    : failure === 'not_osdy' ? strings.notPairingQr
    : failure === 'cameraFailed' ? strings.cameraFailed
    : failure ? strings.qrRejected : strings.scan;

  function scan(data: string) {
    if (handled.current) return;
    handled.current = true;
    const parsed = parsePairingQr(data);
    if (parsed.ok) onPair(parsed.value);
    else setFailure(parsed.reason);
  }

  return (
    <ScrollView contentContainerStyle={local.content}>
      <View style={local.header}>
        <Icon name="grid" size={20} color={colors.wordmarkOsdy} />
        <Text style={local.topTitle}>{strings.scanTitle}</Text>
        <Text style={local.eyebrow}>{strings.pairingLabel}</Text>
      </View>
      {scanning && (
        <View style={local.preview}>
          <CameraView
            style={StyleSheet.absoluteFill}
            barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
            onBarcodeScanned={({ data }) => scan(data)}
            onMountError={() => setFailure('cameraFailed')}
          />
          <View pointerEvents="none" style={[StyleSheet.absoluteFill, local.overlay]}
            accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
            <View style={local.reticle}>
              <Svg width="100%" height="100%" viewBox="0 0 100 100" fill="none" stroke={reticleColor}>
                <Path strokeWidth={3} opacity={0.2} d={reticleCorners} />
                <Path strokeWidth={1.4} d={reticleCorners} />
                <Path strokeWidth={0.5} opacity={0.55} d="M10 50h80" />
              </Svg>
            </View>
            <View style={local.peek}><Badge size={72} /></View>
          </View>
        </View>
      )}
      <View style={[local.dock, scanning ? local.caption : local.center]}>
        {scanning ? <>
          <Text accessibilityRole="header" style={styles.heading}>{title}</Text>
          <Text style={styles.text}>{strings.scanAim}</Text>
          <Text style={local.note}>{strings.scanHint}</Text>
        </> : <Glass style={local.card}>
          <View style={local.tile}><Icon name="grid" size={24} color={failure ? colors.danger : colors.wordmarkOsdy} /></View>
          <Text accessibilityRole="header" accessibilityLiveRegion="polite" style={[styles.heading, failure && local.failure]}>{title}</Text>
          {!permission ? (
            <View style={styles.badges}>
              <Spinner />
              <Text accessibilityLiveRegion="polite" style={styles.text}>{strings.cameraLoading}</Text>
            </View>
          ) : !permission.granted ? <>
            <Text accessibilityLiveRegion="polite" style={permission.canAskAgain ? styles.text : styles.notice}>
              {permission.canAskAgain ? strings.cameraPermission : strings.cameraDenied}
            </Text>
            {permission.canAskAgain && <Button title={strings.allowCamera} variant="primary" onPress={() => { void requestPermission(); }} />}
          </> : failure && <>
            {failure !== 'cameraFailed' && <Text accessibilityLiveRegion="polite" style={styles.error}>{strings.qrError[failure]}</Text>}
            <Button title={strings.scanAgain} variant="primary" onPress={() => {
              handled.current = false;
              setFailure(undefined);
            }} />
          </>}
        </Glass>}
        <Button title={strings.cancel} variant="ghost" style={local.cancel} onPress={onCancel} />
      </View>
    </ScrollView>
  );
}

const local = StyleSheet.create({
  content: { flexGrow: 1, backgroundColor: colors.bg },
  header: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingHorizontal: spacing.xxl, paddingVertical: spacing.lg },
  topTitle: { flex: 1, color: colors.fg, fontSize: typeSize.label, fontWeight: '800' },
  eyebrow: { flexShrink: 1, color: colors.muted, fontFamily: mono, fontSize: typeSize.caption, textTransform: 'uppercase' },
  preview: { flex: 1, minHeight: 352, overflow: 'hidden', backgroundColor: colors.well },
  overlay: { justifyContent: 'center', alignItems: 'center', paddingBottom: 20, backgroundColor: 'rgba(12,10,34,0.15)' },
  reticle: { width: '72%', maxWidth: 240, aspectRatio: 1 },
  peek: { position: 'absolute', bottom: 2, right: 4, transform: [{ rotate: '-16deg' }] },
  dock: { alignSelf: 'center', width: '100%', maxWidth: 640, padding: spacing.xxl, gap: spacing.md },
  caption: { marginTop: -16, backgroundColor: colors.bg, borderTopLeftRadius: radii.island, borderTopRightRadius: radii.island },
  center: { flex: 1, justifyContent: 'center', gap: spacing.xl },
  card: { padding: spacing.xl, gap: spacing.lg, backgroundColor: colors.surface },
  tile: { width: 44, height: 44, borderRadius: radii.card, backgroundColor: colors.raised, alignItems: 'center', justifyContent: 'center' },
  failure: { color: colors.danger },
  note: { color: colors.muted, fontSize: typeSize.small },
  cancel: { marginTop: spacing.md, borderColor: colors.muted, borderWidth: 1, backgroundColor: colors.glass },
});
