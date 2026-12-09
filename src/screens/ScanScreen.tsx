import { CameraView, useCameraPermissions } from 'expo-camera';
import { useRef, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { parsePairingQr, type PairingQr, type QrFailure } from '../qr';
import { strings } from '../strings';
import { Button } from '../ui/Button';
import { Glass } from '../ui/Glass';
import { Icon } from '../ui/Icon';
import { Spinner } from '../ui/Spinner';
import { colors, radii, spacing } from '../ui/theme';
import { useWideLayout } from '../ui/useWideLayout';
import { styles } from './styles';

export function ScanScreen({ onPair, onCancel }: { onPair: (qr: PairingQr) => void; onCancel: () => void }) {
  const [permission, requestPermission] = useCameraPermissions();
  const [failure, setFailure] = useState<QrFailure | 'cameraFailed'>();
  const message = failure === 'cameraFailed' ? strings.cameraFailed : failure && strings.qrError[failure];
  const handled = useRef(false);
  const wide = useWideLayout();

  function scan(data: string) {
    if (handled.current) return;
    handled.current = true;
    const parsed = parsePairingQr(data);
    if (parsed.ok) onPair(parsed.value);
    else setFailure(parsed.reason);
  }

  return (
    <ScrollView contentContainerStyle={[local.content, wide && local.wide]}>
      <Glass style={local.pane}>
        <View style={local.header}>
          <View style={local.tile}><Icon name="grid" size={20} color={colors.wordmarkOsdy} /></View>
          <Text accessibilityRole="header" style={local.heading}>{strings.scan}</Text>
        </View>
        {!permission ? (
          <View style={styles.badges}>
            <Spinner />
            <Text accessibilityLiveRegion="polite" style={styles.text}>{strings.cameraLoading}</Text>
          </View>
        ) : !permission.granted ? (
          <>
            <Text accessibilityLiveRegion="polite" style={permission.canAskAgain ? styles.text : styles.notice}>
              {permission.canAskAgain ? strings.cameraPermission : strings.cameraDenied}
            </Text>
            {permission.canAskAgain && (
              <Button title={strings.allowCamera} variant="primary" onPress={() => {
                void requestPermission().catch(() => setFailure('cameraFailed'));
              }} />
            )}
            {message && <Text accessibilityLiveRegion="polite" style={styles.error}>{message}</Text>}
          </>
        ) : message ? (
          <>
            <Text accessibilityLiveRegion="polite" style={styles.error}>{message}</Text>
            <Button title={strings.scanAgain} variant="primary" onPress={() => {
              handled.current = false;
              setFailure(undefined);
            }} />
          </>
        ) : (
          <>
            <Text style={local.hint}>{strings.scanHint}</Text>
            <View style={[styles.camera, local.frame, wide && local.wideCamera]}>
              <CameraView
                style={StyleSheet.absoluteFill}
                barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
                onBarcodeScanned={({ data }) => scan(data)}
                onMountError={() => setFailure('cameraFailed')}
              />
            </View>
          </>
        )}
        <Button title={strings.cancel} variant="ghost" onPress={onCancel} />
      </Glass>
    </ScrollView>
  );
}

const local = StyleSheet.create({
  content: { padding: spacing.xxl },
  wide: { alignSelf: 'center', width: '100%', maxWidth: 640 },
  pane: { padding: spacing.xl, gap: spacing.lg, backgroundColor: colors.surface, borderColor: colors.border },
  header: { flexDirection: 'row', alignItems: 'center', gap: spacing.lg },
  heading: { ...styles.heading, fontWeight: '800', flexShrink: 1 },
  hint: { ...styles.text, color: colors.muted },
  tile: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center',
    backgroundColor: colors.raised, borderRadius: radii.card },
  frame: { borderRadius: radii.pane, borderWidth: 1, borderColor: colors.accent },
  wideCamera: { alignSelf: 'center', width: '100%', maxWidth: 420 },
});
