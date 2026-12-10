import * as LocalAuthentication from 'expo-local-authentication';
import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { RemoteError, type Connection } from '../connection';
import { ComposerSheet } from '../features/composer/parts';
import type { PermissionMode, Results } from '../protocol';
import { strings } from '../strings';
import { Button } from '../ui/Button';
import { Icon } from '../ui/Icon';
import { colors, font, radii, spacing, themedStyles } from '../ui/theme';
import { styles } from './styles';

const modes = ['normal', 'auto', 'yolo', 'super-yolo'] as const;

export function PermissionPicker({ agentId, mode, generation, connection, summary, inline = false }: {
  agentId: string;
  mode: PermissionMode | null;
  generation: number;
  connection: Connection;
  /** Omit in the composer to use the standalone chip and keep its choices off the toolbar. */
  summary?: ReactNode;
  /** Always show the choices under a heading, e.g. inside the model and effort sheet. */
  inline?: boolean;
}) {
  const [expanded, setExpanded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<Results['set_permission_mode']>();
  const [problem, setProblem] = useState<
    'enrollBiometrics' | 'authenticationFailed' | 'modeFailed' | 'agentGone' | 'agentNotReady' | 'modeUnsupported'
  >();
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
            setProblem('enrollBiometrics');
            return;
          }
          const authentication = await LocalAuthentication.authenticateAsync({
            promptMessage: strings.authenticateMode(strings.mode[next]),
            cancelLabel: strings.cancel,
            disableDeviceFallback: false,
          });
          if (!active.current) return;
          if (!authentication.success) {
            setProblem('authenticationFailed');
            return;
          }
        } catch {
          if (active.current) setProblem('authenticationFailed');
          return;
        }
      }
      const changed = await connection.request('set_permission_mode', { agentId, mode: next }, { generation });
      if (!active.current) return;
      if (!changed || !modes.includes(changed.mode) || typeof changed.persisted !== 'boolean') {
        setProblem('modeFailed');
        return;
      }
      setResult(changed);
      setExpanded(false);
    } catch (error) {
      if (!active.current) return;
      const code = error instanceof RemoteError ? error.code : undefined;
      setProblem(code === 'not_found' ? 'agentGone' : code === 'not_ready' ? 'agentNotReady' :
        code === 'unsupported' ? 'modeUnsupported' : 'modeFailed');
    } finally {
      changing.current = false;
      if (active.current) setBusy(false);
    }
  }

  const compact = summary === undefined;
  const trigger = (
    <Pressable accessibilityRole="button" accessibilityState={{ expanded, disabled: busy }} disabled={busy}
      accessibilityLabel={mode ? strings.currentMode(strings.mode[mode]) : strings.permissionMode}
      style={[pickerStyles.trigger, !compact && pickerStyles.headerTrigger]} onPress={() => setExpanded(!expanded)}>
      <View style={pickerStyles.chip}>
        <Icon name="shield" size={12} color={colors.muted} />
        <Text numberOfLines={1} style={pickerStyles.text}>{mode ? strings.mode[mode] : strings.permissionMode}</Text>
      </View>
    </Pressable>
  );
  const details = <>
    {(expanded || inline) && <View style={styles.badges}>
      {modes.map((option) => <Button key={option} title={strings.mode[option]} disabled={busy}
        variant={mode === option ? 'primary' : 'secondary'}
        onPress={() => void choose(option)} />)}
    </View>}
    {result && <Text accessibilityLiveRegion="polite" style={styles.text}>
      {strings.mode[result.mode]} · {result.persisted ? strings.savedAsDefault : strings.notSavedAsDefault}
    </Text>}
    {problem && <Text accessibilityLiveRegion="polite" style={styles.error}>{strings[problem]}</Text>}
  </>;

  if (inline) return (
    <View style={styles.stack}>
      <Text accessibilityRole="header" style={pickerStyles.heading}>{strings.permissionMode}</Text>
      {details}
    </View>
  );

  if (compact) return <>
    {trigger}
    {(expanded || result) && <ComposerSheet title={strings.permissionMode} closingDisabled={busy} onClose={() => {
      setExpanded(false);
      setResult(undefined);
      setProblem(undefined);
    }}>
      {details}
    </ComposerSheet>}
  </>;

  return (
    <View style={styles.stack}>
      <View style={pickerStyles.row}>
        {summary}
        {trigger}
      </View>
      {details}
    </View>
  );
}

const pickerStyles = themedStyles(() => ({
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  heading: { color: colors.muted, ...font.semibold, fontSize: 12 },
  trigger: { minHeight: 44, minWidth: 44, justifyContent: 'center' },
  headerTrigger: { maxWidth: '44%' },
  chip: { minHeight: 24, flexDirection: 'row', alignItems: 'center', gap: spacing.xs, paddingHorizontal: spacing.md,
    borderRadius: radii.pill, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
  text: { color: colors.muted, ...font.regular, fontSize: 11.5, flexShrink: 1 },
}));
