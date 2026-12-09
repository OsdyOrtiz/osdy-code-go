import { CameraView, useCameraPermissions } from 'expo-camera';
import { useRef, useState } from 'react';
import { Button, ScrollView, StyleSheet, Text, View } from 'react-native';
import { parsePairingQr, type PairingQr } from '../qr';
import { strings } from '../strings';
import { styles } from './styles';

export function ScanScreen({ onPair, onCancel }: { onPair: (qr: PairingQr) => void; onCancel: () => void }) {
  const [permission, requestPermission] = useCameraPermissions();
  const [message, setMessage] = useState<string>();
  const handled = useRef(false);

  function scan(data: string) {
    if (handled.current) return;
    handled.current = true;
    const parsed = parsePairingQr(data);
    if (parsed.ok) onPair(parsed.value);
    else setMessage(strings.qrError[parsed.reason]);
  }

  return (
    <ScrollView contentContainerStyle={styles.content}>
      <Text style={styles.heading}>{strings.scan}</Text>
      {!permission ? <Text style={styles.text}>{strings.cameraLoading}</Text> :
        !permission.granted ? (
          <>
            <Text style={styles.text}>{permission.canAskAgain ? strings.cameraPermission : strings.cameraDenied}</Text>
            {permission.canAskAgain && (
              <Button title={strings.allowCamera} onPress={() => {
                void requestPermission().catch(() => setMessage(strings.cameraFailed));
              }} />
            )}
            {message && <Text style={styles.notice}>{message}</Text>}
          </>
        ) : message ? (
          <>
            <Text accessibilityLiveRegion="polite" style={styles.notice}>{message}</Text>
            <Button title={strings.scanAgain} onPress={() => { handled.current = false; setMessage(undefined); }} />
          </>
        ) : (
          <>
            <Text style={styles.text}>{strings.scanHint}</Text>
            <View style={styles.camera}>
              <CameraView
                style={StyleSheet.absoluteFill}
                barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
                onBarcodeScanned={({ data }) => scan(data)}
                onMountError={() => setMessage(strings.cameraFailed)}
              />
            </View>
          </>
        )}
      <Button title={strings.cancel} onPress={onCancel} />
    </ScrollView>
  );
}
