import * as LocalAuthentication from 'expo-local-authentication';
import { useLayoutEffect, useRef, useState } from 'react';
import { Button, Pressable, Text, View } from 'react-native';
import { RemoteError, type Connection } from '../connection';
import type { PermissionMode, Results } from '../protocol';
import { strings } from '../strings';
import { styles } from './styles';

const modes = ['normal', 'auto', 'yolo', 'super-yolo'] as const;

export function PermissionPicker({ agentId, mode, generation, connection }: {
  agentId: string;
  mode: PermissionMode | null;
  generation: number;
  connection: Connection;
}) {
  const [expanded, setExpanded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<Results['set_permission_mode']>();
  const [problem, setProblem] = useState<string>();
  const active = useRef(false);
  const changing = useRef(false);

  useLayoutEffect(() => {
    active.current = true;
    return () => { active.current = false; };
  }, []);

  async function choose(next: PermissionMode) {
    if (changing.current || generation !== connection.generation) return;
    changing.current = true;
    setBusy(true);
    setResult(undefined);
    setProblem(undefined);
    try {
      if (next === 'yolo' || next === 'super-yolo') {
        try {
          const enrolled = await LocalAuthentication.hasHardwareAsync() && await LocalAuthentication.isEnrolledAsync();
          if (!active.current) return;
          if (!enrolled) {
            setProblem(strings.enrollBiometrics);
            return;
          }
          const authentication = await LocalAuthentication.authenticateAsync({
            promptMessage: strings.authenticateMode(strings.mode[next]),
            cancelLabel: strings.cancel,
            disableDeviceFallback: false,
          });
          if (!active.current) return;
          if (!authentication.success) {
            setProblem(strings.authenticationFailed);
            return;
          }
        } catch {
          if (active.current) setProblem(strings.authenticationFailed);
          return;
        }
      }
      const changed = await connection.request('set_permission_mode', { agentId, mode: next }, { generation });
      if (!active.current) return;
      if (!changed || !modes.includes(changed.mode) || typeof changed.persisted !== 'boolean') {
        setProblem(strings.modeFailed);
        return;
      }
      setResult(changed);
      setExpanded(false);
    } catch (error) {
      if (!active.current) return;
      const code = error instanceof RemoteError ? error.code : undefined;
      setProblem(code === 'not_found' ? strings.agentGone : code === 'not_ready' ? strings.agentNotReady :
        code === 'unsupported' ? strings.modeUnsupported : strings.modeFailed);
    } finally {
      changing.current = false;
      if (active.current) setBusy(false);
    }
  }

  return (
    <View style={styles.stack}>
      <View style={styles.badges}>
        <Pressable accessibilityRole="button" accessibilityState={{ expanded, disabled: busy }} disabled={busy}
          style={styles.option} onPress={() => setExpanded(!expanded)}>
          <Text style={styles.text}>{mode ? strings.currentMode(strings.mode[mode]) : strings.permissionMode}</Text>
        </Pressable>
      </View>
      {expanded && <View style={styles.badges}>
        {modes.map((option) => <Button key={option} title={strings.mode[option]} disabled={busy}
          onPress={() => void choose(option)} />)}
      </View>}
      {result && <Text accessibilityLiveRegion="polite" style={styles.text}>
        {strings.mode[result.mode]} · {result.persisted ? strings.savedAsDefault : strings.notSavedAsDefault}
      </Text>}
      {problem && <Text accessibilityLiveRegion="polite" style={styles.error}>{problem}</Text>}
    </View>
  );
}
