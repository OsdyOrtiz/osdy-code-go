import { CameraView, useCameraPermissions } from 'expo-camera';
import { useRef, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { parsePairingQr, type PairingQr, type QrFailure, type RelayQr } from '../qr';
import { strings } from '../strings';
import { AnimatedLogo } from '../ui/Brand';
import { Button } from '../ui/Button';
import { Glass } from '../ui/Glass';
import { Icon } from '../ui/Icon';
import { Spinner } from '../ui/Spinner';
import { colors, font, radii, spacing, themedStyles, typeSize } from '../ui/theme';
import { styles } from './styles';

const reticleColor = '#74cbfd'; // Pairing artboard teal, shared with the badge’s code eyes.
const reticleCorners = 'M2 23V8a6 6 0 016-6h15m54 0h15a6 6 0 016 6v15m0 54v15a6 6 0 01-6 6H77m-54 0H8a6 6 0 01-6-6V77';

export function ScanScreen({ onPair, onCancel }: { onPair: (qr: PairingQr | RelayQr) => void; onCancel: () => void }) {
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
        <Text style={[local.eyebrow, local.topMeta]}>{strings.cameraLabel}</Text>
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
            <View style={local.peek}><AnimatedLogo size={72} /></View>
          </View>
        </View>
      )}
      {scanning ? (
        <View style={local.caption}>
          <View style={local.heading}>
            <Text style={local.eyebrow}>{strings.pairingLabel}</Text>
            <Text accessibilityRole="header" style={local.title}>{title}</Text>
            <Text style={local.copy}>{strings.scanAim}</Text>
          </View>
          <Text style={local.note}>{strings.scanHint}</Text>
        </View>
      ) : (
        <View style={local.center}>
          <Glass style={local.card}>
            <View style={styles.badges}>
              <Icon name={failure ? 'bolt' : 'shield'} size={20} color={failure ? colors.danger : colors.accent} />
              <Text style={[local.state, failure && local.failure]}>
                {!failure ? strings.cameraPermissionLabel : failure === 'cameraFailed' ? strings.cameraLabel : strings.qrRejected}
              </Text>
            </View>
            <Text accessibilityRole="header" accessibilityLiveRegion="polite" style={local.title}>
              {title}
            </Text>
            {!permission ? (
              <View style={styles.badges}>
                <Spinner />
                <Text accessibilityLiveRegion="polite" style={local.copy}>{strings.cameraLoading}</Text>
              </View>
            ) : !permission.granted ? (
              <Text accessibilityLiveRegion="polite" style={local.copy}>
                {permission.canAskAgain ? strings.cameraPermission : strings.cameraDenied}
              </Text>
            ) : failure && failure !== 'cameraFailed' && (
              <Text accessibilityLiveRegion="polite" style={local.copy}>{strings.qrError[failure]}</Text>
            )}
          </Glass>
        </View>
      )}
      <View style={[local.footer, scanning && local.scannerFooter]}>
        {!permission?.granted && permission?.canAskAgain && (
          <Button title={strings.allowCamera} variant="primary" style={local.action} onPress={() => { void requestPermission(); }} />
        )}
        {failure && (
          <Button title={strings.scanAgain} variant="primary" style={local.action} onPress={() => {
            handled.current = false;
            setFailure(undefined);
          }} />
        )}
        <Button title={strings.cancel} variant="ghost" style={local.cancel} onPress={onCancel} />
      </View>
    </ScrollView>
  );
}

const local = themedStyles(() => ({
  content: { flexGrow: 1 },
  header: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingHorizontal: spacing.xxl, paddingVertical: spacing.md },
  topTitle: { flex: 1, color: colors.fg, fontSize: typeSize.label, ...font.bold },
  topMeta: { color: colors.muted, flexShrink: 1, letterSpacing: 0.48 },
  eyebrow: { color: colors.accent, ...font.monoBold, fontSize: 12, lineHeight: 18,
    textTransform: 'uppercase', letterSpacing: 1.08, includeFontPadding: false },
  preview: { flex: 1, minHeight: 352, overflow: 'hidden', backgroundColor: colors.sky[1] },
  overlay: { justifyContent: 'center', alignItems: 'center', paddingBottom: 20, backgroundColor: 'rgba(12,10,34,0.15)' },
  reticle: { width: '72%', maxWidth: 240, aspectRatio: 1 },
  peek: { position: 'absolute', bottom: 16, right: 4, transform: [{ rotate: '-16deg' }] },
  caption: { marginTop: -16, padding: spacing.xxl, backgroundColor: colors.bg,
    borderTopLeftRadius: radii.island, borderTopRightRadius: radii.island, gap: spacing.md },
  heading: { gap: spacing.md },
  title: { ...styles.heading, lineHeight: 30, includeFontPadding: false },
  copy: { color: colors.muted, ...font.regular, fontSize: 16, lineHeight: 23, includeFontPadding: false },
  note: { color: colors.muted, ...font.regular, fontSize: 13, lineHeight: 19, includeFontPadding: false },
  center: { flex: 1, alignSelf: 'center', width: '100%', maxWidth: 640, justifyContent: 'center', padding: spacing.xxl },
  card: { padding: spacing.xl, gap: spacing.md, borderWidth: 1 },
  state: { color: colors.accent, fontSize: typeSize.label, ...font.bold },
  failure: { color: colors.danger },
  footer: { width: '100%', alignSelf: 'center', paddingHorizontal: spacing.xxl,
    paddingVertical: spacing.lg, gap: spacing.md },
  scannerFooter: { backgroundColor: colors.bg },
  action: { minHeight: 48, width: '100%', maxWidth: 600, alignSelf: 'center' },
  cancel: { minHeight: 48, width: '100%', maxWidth: 600, alignSelf: 'center',
    borderColor: colors.muted, borderWidth: 1, backgroundColor: colors.glass },
}));
