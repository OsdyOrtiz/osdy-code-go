import { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { fitsUtf8, RemoteError, type Connection } from '../../connection';
import type { FilePreview } from '../../protocol';
import { Icon } from '../../ui/Icon';
import { Spinner } from '../../ui/Spinner';
import { colors, font, radii, spacing, themedStyles, typeSize } from '../../ui/theme';
import { filesCopy } from './copy';
import { Touch as Pressable } from '../../ui/Touch';
import { AppModal } from '../../ui/AppModal';

type PreviewState = { file: FilePreview } | { error: string };

function isPreview(file: FilePreview): boolean {
  return !!file && Number.isSafeInteger(file.size) && file.size >= 0 &&
    (file.kind === 'binary' || (file.kind === 'text' && typeof file.text === 'string' &&
      fitsUtf8(file.text, 128 * 1024) && (file.truncated === undefined || file.truncated === true)));
}

/** A read-only preview of an entry in the current agent's file tree. */
export function FileViewer({ connection, generation, agentId, path, reducedMotion, onClose }: {
  connection: Connection; generation: number; agentId: string; path: string; reducedMotion: boolean; onClose: () => void;
}) {
  const t = filesCopy();
  const [state, setState] = useState<PreviewState>();

  useEffect(() => {
    let active = true;
    void connection.request('read_file', { agentId, path }, { generation }).then((file) => {
      if (!isPreview(file)) throw new RemoteError('bad_response');
      if (active) setState({ file });
    }).catch((error: unknown) => {
      if (active) setState({ error: error instanceof RemoteError ? error.code : 'failed' });
    });
    return () => { active = false; };
  }, [agentId, connection, generation, path]);

  const file = state && 'file' in state ? state.file : undefined;
  const error = state && 'error' in state ? state.error : undefined;
  const notice = error ? (error === 'not_found' ? t.missing : error === 'unknown_method' ? t.outdated : t.failed)
    : file?.kind === 'binary' ? t.binary : file?.truncated ? t.truncated : undefined;

  return (
    <AppModal visible animationType={reducedMotion ? 'none' : 'fade'} supportedOrientations={['portrait', 'landscape']}
      onRequestClose={onClose}>
      <View style={styles.viewer}>
        <View style={styles.header}>
          <Icon name="file" size={20} color={colors.accent} />
          <View style={styles.title}>
            <Text accessibilityRole="header" numberOfLines={2} ellipsizeMode="head" style={styles.path}>{path}</Text>
            <Text style={styles.note}>{t.readOnly}{file ? ` · ${t.bytes(file.size)}` : ''}</Text>
          </View>
          <Pressable accessibilityRole="button" accessibilityLabel={t.close} onPress={onClose}
            style={({ pressed }) => [styles.close, pressed && styles.pressed]}>
            <Icon name="left" size={20} color={colors.fg} />
          </Pressable>
        </View>
        {!state && <View style={styles.notice}>
          <Spinner size={16} />
          <Text accessibilityLiveRegion="polite" style={styles.note}>{t.loading}</Text>
        </View>}
        {notice && <View style={styles.notice}>
          <Icon name="info" size={16} color={colors.accent} />
          <Text accessibilityLiveRegion="polite" style={styles.note}>{notice}</Text>
        </View>}
        {file?.kind === 'text' && (
          <ScrollView nestedScrollEnabled style={styles.body}>
            <ScrollView horizontal nestedScrollEnabled>
              <Text selectable style={styles.code}>{file.text}</Text>
            </ScrollView>
          </ScrollView>
        )}
      </View>
    </AppModal>
  );
}

const styles = themedStyles(() => ({
  viewer: { flex: 1, backgroundColor: colors.window, padding: spacing.lg, gap: spacing.lg },
  header: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingLeft: spacing.md },
  title: { flex: 1, minWidth: 0, gap: spacing.xs },
  path: { color: colors.fg, fontSize: typeSize.label, ...font.monoBold },
  close: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center',
    borderRadius: radii.pill, backgroundColor: colors.surface },
  pressed: { opacity: 0.7 },
  notice: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, padding: spacing.lg,
    backgroundColor: colors.surface, borderRadius: radii.card },
  note: { flexShrink: 1, color: colors.muted, fontSize: typeSize.small, ...font.regular },
  body: { flex: 1, backgroundColor: colors.well, borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border, borderRadius: radii.card },
  code: { padding: spacing.lg, color: colors.fg, fontSize: typeSize.small, lineHeight: 20, ...font.mono },
}));
