import { useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import type { Connection } from '../../connection';
import type { Activity } from '../../protocol';
import { formatElapsed } from '../activity';
import { Icon } from '../../ui/Icon';
import { Spinner } from '../../ui/Spinner';
import { colors, font, themedStyles } from '../../ui/theme';
import { previewsCopy } from './copy';
import type { Problem } from './model';
import { useJobCancel } from './useJobCancel';
import { Touch as Pressable } from '../../ui/Touch';

const problemText = (problem: Problem) => problem === 'outdated' ? previewsCopy().stopOutdated : problem.text;
const noJobs: [] = [];

/** The agent's running background jobs (dev servers and the like), each stopped through the desktop. */
export function JobsSection({ activity, ...props }: {
  agentId: string; connection: Connection; generation: number; activity: Activity | null | undefined;
}) {
  const t = previewsCopy();
  const jobs = activity?.jobs ?? noJobs;
  const { rows, stop } = useJobCancel({ ...props, jobs });
  const running = jobs.filter(({ status }) => status === 'running');
  const timed = running.some(({ startedAt }) => startedAt !== undefined);
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (!timed) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [timed]);
  return (
    <View style={styles.section}>
      <Text accessibilityRole="header" style={styles.label}>{t.jobsTitle}</Text>
      {!running.length && <Text style={styles.meta}>{t.jobsEmpty}</Text>}
      {running.map((job) => {
        const row = rows[job.id];
        const busy = row?.busy === true;
        return (
          <View key={job.id} testID={`job-${job.id}`}>
            <View style={styles.row}>
              <Icon name="activity" size={14} color={colors.muted} />
              <Text numberOfLines={1} ellipsizeMode="middle" style={[styles.code, styles.flex]}>{job.label}</Text>
              {job.startedAt !== undefined && (
                <Text style={styles.meta}>{formatElapsed(Math.max(0, now - job.startedAt))}</Text>
              )}
              <Pressable accessibilityRole="button" accessibilityLabel={t.stopLabel(job.label)}
                accessibilityState={{ busy, disabled: busy }} disabled={busy} onPress={() => void stop(job.id)}
                style={({ pressed }) => [styles.stop, pressed && styles.pressed]}>
                {busy && <Spinner />}
                <Text style={busy ? styles.stopping : styles.stopLabel}>{busy ? t.stopping : t.stop}</Text>
              </Pressable>
            </View>
            {row?.problem && (
              <Text accessibilityLiveRegion="polite" style={[styles.error, styles.rowError]}>{problemText(row.problem)}</Text>
            )}
          </View>
        );
      })}
    </View>
  );
}

const styles = themedStyles(() => ({
  section: { gap: 6 },
  label: { color: colors.muted, fontSize: 12, ...font.semibold, textTransform: 'uppercase', letterSpacing: 0.7 },
  row: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 8, paddingLeft: 8 },
  stop: { minWidth: 44, minHeight: 44, paddingHorizontal: 8, flexDirection: 'row', gap: 6, alignItems: 'center', justifyContent: 'center' },
  stopLabel: { color: colors.danger, fontSize: 13, ...font.semibold },
  stopping: { color: colors.muted, fontSize: 13, ...font.semibold },
  rowError: { paddingHorizontal: 8, paddingBottom: 4 },
  pressed: { opacity: 0.7 },
  flex: { flex: 1, minWidth: 0 },
  meta: { color: colors.muted, ...font.regular, fontSize: 13 },
  error: { color: colors.danger, ...font.regular, fontSize: 13 },
  code: { color: colors.fg, ...font.mono, fontSize: 12 },
}));
