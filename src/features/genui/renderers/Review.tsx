import { memo, useState } from 'react';
import { ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { alpha } from '../../../ui/palette';
import { colors, currentTheme, font, radii, spacing, themedStyles } from '../../../ui/theme';
import { Action, EditorFooter } from '../controls';
import { genuiCopy } from '../copy';
import { decided as decide, progress, type Decision } from '../edits/review';
import { chipFill, look } from '../look';
import type { ReviewFile, ReviewHunk, ReviewSpec } from '../specs';
import type { Editor } from '../useEditor';

/** Lines drawn per hunk; the rest are counted. */
export const HUNK_LINES = 60;

const isDecided = (hunk: ReviewHunk) => hunk.applied || hunk.decision !== undefined;

/**
 * A proposed change set: each file with its hunks (+/− lines) and each hunk's decision. With an `editor`, each hunk
 * not applied yet is accepted, rejected (the same again: undecided) or commented; Send decisions sends them all.
 */
export function ReviewView({ spec, editor }: { spec: ReviewSpec; editor?: Editor }) {
  const t = genuiCopy();
  const hunks = spec.files.flatMap((file) => file.hunks);
  const counts = editor ? progress(editor.spec) : { decided: hunks.filter(isDecided).length, total: hunks.length };
  return (
    <View style={styles.review}>
      {!!spec.summary && <Text style={look.body}>{spec.summary}</Text>}
      <Text style={look.faint}>{t.decided(counts.decided, counts.total)}</Text>
      {spec.files.map((file) => <File key={file.path} file={file} editor={editor} />)}
      {editor && <EditorFooter editor={editor} count={t.decided(counts.decided, counts.total)} sendLabel={t.sendDecisions} />}
    </View>
  );
}

const File = memo(function File({ file, editor }: { file: ReviewFile; editor?: Editor }) {
  const t = genuiCopy();
  const lines = file.hunks.flatMap((hunk) => hunk.lines);
  const added = lines.filter(({ kind }) => kind === 'add').length;
  const removed = lines.filter(({ kind }) => kind === 'del').length;
  return (
    <View style={styles.file}>
      <View style={look.row}>
        <Text numberOfLines={1} style={styles.path}>{file.path}</Text>
        <Text style={[look.chip, { color: colors.muted, backgroundColor: chipFill(colors.muted) }]}>{t.fileStatus[file.status]}</Text>
        <Text style={[styles.count, { color: colors.ok }]}>{`+${added}`}</Text>
        <Text style={[styles.count, { color: colors.danger }]}>{`−${removed}`}</Text>
      </View>
      {!!file.oldPath && <Text style={look.faint}>{file.oldPath}</Text>}
      {file.hunks.map((hunk) => <Hunk key={hunk.id} hunk={hunk} editor={editor} />)}
    </View>
  );
});

const Hunk = memo(function Hunk({ hunk, editor }: { hunk: ReviewHunk; editor?: Editor }) {
  const t = genuiCopy();
  const [comment, setComment] = useState<string>();
  const [label, color] = hunk.applied ? [t.decision.applied, colors.ok] :
    hunk.decision === 'accepted' ? [t.decision.accepted, colors.ok] :
      hunk.decision === 'rejected' ? [t.decision.rejected, colors.danger] : [t.decision.undecided, colors.faint];
  const shown = hunk.lines.slice(0, HUNK_LINES);
  const busy = !!editor?.sending;
  const choose = (decision: Decision) => editor?.edit(decide(editor.spec, hunk.id, hunk.decision === decision ? null : decision));
  const keepComment = (text: string | null) => {
    if (!editor) return;
    setComment(undefined);
    editor.edit(decide(editor.spec, hunk.id, hunk.decision ?? null, text));
  };
  return (
    <View testID={`genui-hunk-${hunk.id}`} style={[look.well, styles.hunk]}>
      <View style={[look.row, styles.hunkHead]}>
        <Text numberOfLines={1} style={styles.range}>
          {`@@ -${hunk.oldStart} +${hunk.newStart} @@${hunk.header ? ` ${hunk.header}` : ''}`}
        </Text>
        <Text style={[look.chip, { color, backgroundColor: chipFill(color) }]}>{label}</Text>
      </View>
      <ScrollView horizontal nestedScrollEnabled>
        <View style={styles.lines}>
          {shown.map((line, n) => {
            const tint = line.kind === 'add' ? colors.ok : line.kind === 'del' ? colors.danger : undefined;
            return (
              <View key={n} style={[styles.line, tint !== undefined && { backgroundColor: alpha(tint, 0.08) }]}>
                <Text style={[styles.code, styles.sign, { color: tint ?? colors.faint }]}>
                  {line.kind === 'add' ? '+' : line.kind === 'del' ? '−' : ' '}
                </Text>
                <Text selectable style={[styles.code, { color: tint ? colors.fg : colors.muted }]}>{line.text}</Text>
              </View>
            );
          })}
        </View>
      </ScrollView>
      {hunk.lines.length > shown.length && <Text style={[look.faint, styles.pad]}>{t.moreLines(hunk.lines.length - shown.length)}</Text>}
      {!!hunk.note && <Text style={[look.muted, styles.pad]}>{hunk.note}</Text>}
      {!!hunk.comment && comment === undefined && <Text style={[look.body, styles.pad, styles.comment]}>{hunk.comment}</Text>}
      {editor && !hunk.applied && comment !== undefined && <View style={[styles.pad, look.gap]}>
        <TextInput testID={`genui-comment-input-${hunk.id}`} accessibilityLabel={t.commentPlaceholder} autoFocus multiline
          placeholder={t.commentPlaceholder} placeholderTextColor={colors.faint} value={comment} onChangeText={setComment}
          style={styles.input} cursorColor={colors.accent} selectionColor={alpha(colors.accent, 0.4)}
          keyboardAppearance={currentTheme().light ? 'light' : 'dark'} />
        <View style={look.row}>
          <Action testID={`genui-comment-cancel-${hunk.id}`} label={t.cancel} onPress={() => setComment(undefined)} />
          {!!hunk.comment && <Action testID={`genui-comment-remove-${hunk.id}`} label={t.removeComment} disabled={busy}
            onPress={() => keepComment(null)} />}
          <Action testID={`genui-comment-save-${hunk.id}`} label={t.save} tone="primary" disabled={busy}
            onPress={() => keepComment(comment)} />
        </View>
      </View>}
      {editor && !hunk.applied && comment === undefined && <View style={[look.row, styles.pad, styles.decide]}>
        <Action testID={`genui-accept-${hunk.id}`} label={t.accept} tone="accepted" on={hunk.decision === 'accepted'} disabled={busy}
          onPress={() => choose('accepted')} />
        <Action testID={`genui-reject-${hunk.id}`} label={t.reject} tone="rejected" on={hunk.decision === 'rejected'} disabled={busy}
          onPress={() => choose('rejected')} />
        <Action testID={`genui-comment-${hunk.id}`} label={t.comment} disabled={busy} onPress={() => setComment(hunk.comment ?? '')} />
      </View>}
    </View>
  );
});

const styles = themedStyles(() => ({
  review: { gap: spacing.md },
  file: { gap: spacing.sm },
  path: { flexShrink: 1, color: colors.fg, ...font.mono, fontSize: 12 },
  count: { ...font.mono, fontSize: 12 },
  hunk: { paddingVertical: spacing.sm, gap: spacing.xs, overflow: 'hidden' },
  hunkHead: { paddingHorizontal: spacing.md },
  range: { flex: 1, minWidth: 0, color: colors.brand, ...font.mono, fontSize: 11 },
  lines: { minWidth: '100%' },
  line: { flexDirection: 'row', gap: spacing.sm, paddingHorizontal: spacing.md },
  code: { ...font.mono, fontSize: 12, lineHeight: 18 },
  sign: { width: 10 },
  pad: { paddingHorizontal: spacing.md },
  decide: { flexWrap: 'wrap', paddingTop: spacing.xs },
  comment: { borderLeftWidth: 2, borderLeftColor: colors.accent, marginHorizontal: spacing.md, paddingLeft: spacing.md,
    paddingHorizontal: 0 },
  input: { minHeight: 72, paddingHorizontal: spacing.lg, paddingVertical: spacing.md, borderRadius: radii.well,
    borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border, backgroundColor: colors.surface, color: colors.fg,
    ...font.regular, fontSize: 13, textAlignVertical: 'top' },
}));
