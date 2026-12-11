import { memo } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { alpha } from '../../../ui/palette';
import { colors, font, spacing, themedStyles } from '../../../ui/theme';
import { genuiCopy } from '../copy';
import { chipFill, look } from '../look';
import type { ReviewFile, ReviewHunk, ReviewSpec } from '../specs';

/** Lines drawn per hunk; the rest are counted. */
export const HUNK_LINES = 60;

const decided = (hunk: ReviewHunk) => hunk.applied || hunk.decision !== undefined;

/** A proposed change set: each file with its hunks (+/− lines) and each hunk's decision, read-only. */
export function ReviewView({ spec }: { spec: ReviewSpec }) {
  const t = genuiCopy();
  const hunks = spec.files.flatMap((file) => file.hunks);
  return (
    <View style={styles.review}>
      {!!spec.summary && <Text style={look.body}>{spec.summary}</Text>}
      <Text style={look.faint}>{t.decided(hunks.filter(decided).length, hunks.length)}</Text>
      {spec.files.map((file) => <File key={file.path} file={file} />)}
    </View>
  );
}

const File = memo(function File({ file }: { file: ReviewFile }) {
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
      {file.hunks.map((hunk) => <Hunk key={hunk.id} hunk={hunk} />)}
    </View>
  );
});

const Hunk = memo(function Hunk({ hunk }: { hunk: ReviewHunk }) {
  const t = genuiCopy();
  const [label, color] = hunk.applied ? [t.decision.applied, colors.ok] :
    hunk.decision === 'accepted' ? [t.decision.accepted, colors.ok] :
      hunk.decision === 'rejected' ? [t.decision.rejected, colors.danger] : [t.decision.undecided, colors.faint];
  const shown = hunk.lines.slice(0, HUNK_LINES);
  return (
    <View style={[look.well, styles.hunk]}>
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
      {!!hunk.comment && <Text style={[look.body, styles.pad, styles.comment]}>{hunk.comment}</Text>}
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
  comment: { borderLeftWidth: 2, borderLeftColor: colors.accent, marginHorizontal: spacing.md, paddingLeft: spacing.md,
    paddingHorizontal: 0 },
}));
