import { useMinuteClock } from '../../ui/useMinuteClock';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Text, View } from 'react-native';
import Svg, { Rect } from 'react-native-svg';
import { RemoteError, type Connection } from '../../connection';
import type {
  Results, Stats, StatsRange, Subscription, UsageLimit, UsageProvider, UsageWindow,
} from '../../protocol';
import { isUsageStats } from '../../screens/remoteEvents';
import { Button } from '../../ui/Button';
import { colors, font, radii, spacing, themed, themedStyles, typeSize } from '../../ui/theme';
import { untilReset } from '../composer/copy';
import { ComposerSheet, textStyles } from '../composer/parts';
import { compactNumber, dollars, elapsed, lastSegment, usageCopy } from './copy';
import { Touch as Pressable } from '../../ui/Touch';

export type UsageSheetProps = {
  visible: boolean;
  connection: Connection;
  generation: number;
  onClose: () => void;
};

type Problem = 'outdated' | 'notReady' | 'failed';

/** The desktop's Usage & stats overlay: Subscription and Local stats, read with `usage_stats`. */
export function UsageSheet({ visible, ...props }: UsageSheetProps) {
  return visible ? <UsageDetails {...props} /> : null;
}

const ASK_AGAIN_MS = 3000;
/** Bounds the re-asks of a sheet left open on a Shell that never finishes reading. */
const ASK_AGAIN_LIMIT = 5;

function UsageDetails({ connection, generation, onClose }: Omit<UsageSheetProps, 'visible'>) {
  const t = usageCopy();
  const [tab, setTab] = useState<'subscription' | 'stats'>('subscription');
  const [range, setRange] = useState<StatsRange>('all');
  const [state, setState] = useState<{
    data?: Results['usage_stats']; loading: boolean; problem?: Problem;
  }>({ loading: true });
  // Only the latest request's answer is shown; closing the sheet drops any answer still on its way.
  const latest = useRef(0);
  // While the desktop is still reading the subscription it says `loading`; the phone asks again (remote-protocol.md, Usage).
  const again = useRef<ReturnType<typeof setTimeout>>(undefined);

  const load = useCallback((next: StatsRange, refresh = false): Promise<void> => {
    const ask = async (attempt: number): Promise<void> => {
      const id = ++latest.current;
      clearTimeout(again.current);
      setState((current) => ({ ...current, loading: true, problem: undefined }));
      try {
        const result = await connection.request('usage_stats', { range: next, ...(refresh && { refresh: true }) },
          { generation });
        if (id !== latest.current) return;
        if (!isUsageStats(result)) throw new RemoteError('bad_response');
        setState({ data: result, loading: false });
        if (result.subscription.loading && attempt < ASK_AGAIN_LIMIT) {
          again.current = setTimeout(() => void ask(attempt + 1), ASK_AGAIN_MS);
        }
      } catch (error) {
        if (id !== latest.current) return;
        const code = error instanceof RemoteError ? error.code : undefined;
        setState((current) => ({ ...current, loading: false,
          problem: code === 'unknown_method' ? 'outdated' : code === 'not_ready' ? 'notReady' : 'failed' }));
      }
    };
    return ask(0);
  }, [connection, generation]);

  useEffect(() => {
    void load('all');
    return () => { latest.current += 1; clearTimeout(again.current); };
  }, [load]);

  function selectRange(next: StatsRange) {
    if (next === range) return;
    setRange(next);
    void load(next);
  }

  const { data, loading, problem } = state;
  const outdated = problem === 'outdated';
  return (
    <ComposerSheet title={t.title} onClose={onClose} actions={!outdated &&
      <Button title={t.refresh} variant="ghost" disabled={loading} onPress={() => void load(range, true)} />}>
      {!outdated && <View accessibilityRole="tablist" style={styles.segments}>
        {(['subscription', 'stats'] as const).map((key) => (
          <Segment key={key} role="tab" label={t.tabs[key]} selected={tab === key} onPress={() => setTab(key)} />
        ))}
      </View>}
      {problem && <View style={styles.group}>
        <Text accessibilityLiveRegion="polite" style={outdated ? textStyles.label : styles.error}>{t[problem]}</Text>
        {!outdated && <Button title={t.retry} onPress={() => void load(range)} />}
      </View>}
      {loading && <Text accessibilityLiveRegion="polite" style={textStyles.meta}>{t.loading}</Text>}
      {data && !outdated && (tab === 'subscription'
        ? <SubscriptionTab subscription={data.subscription} />
        : <StatsTab stats={data.stats} range={range} onRange={selectRange} />)}
    </ComposerSheet>
  );
}

function Segment({ label, selected, role, onPress }: {
  label: string; selected: boolean; role: 'tab' | 'radio'; onPress: () => void;
}) {
  return (
    <Pressable accessibilityRole={role} accessibilityLabel={label}
      accessibilityState={role === 'tab' ? { selected } : { checked: selected }} onPress={onPress}
      style={({ pressed }) => [styles.segment, selected && styles.segmentSelected, pressed && styles.pressed]}>
      <Text numberOfLines={1} style={[styles.segmentLabel, selected && styles.segmentLabelSelected]}>{label}</Text>
    </Pressable>
  );
}

function SubscriptionTab({ subscription }: { subscription: Subscription }) {
  const now = useMinuteClock();
  const t = usageCopy();
  const { providers, others = [], loading, error, truncated } = subscription;
  return (
    <View style={styles.group}>
      {error && <Text accessibilityLiveRegion="polite" style={styles.error}>{error}</Text>}
      {loading && <Text accessibilityLiveRegion="polite" style={textStyles.meta}>{t.reading}</Text>}
      {!error && !loading && !providers.length && !others.length &&
        <Text style={textStyles.meta}>{t.noProviders}</Text>}
      {providers.map((provider, index) => <ProviderCard key={`${index}:${provider.id}`} provider={provider} now={now} />)}
      {others.map((name, index) => (
        <View key={`${index}:${name}`} style={[styles.card, textStyles.row]}>
          <Text style={[textStyles.label, styles.shrink]}>{name}</Text>
          <Text style={textStyles.meta}>{t.noData}</Text>
        </View>
      ))}
      {truncated && <Text style={textStyles.meta}>{t.cut}</Text>}
    </View>
  );
}

const statusColors = themed((): Record<string, string> => ({
  ok: colors.ok, loading: colors.accent, pending: colors.accent, stale: colors.warn,
  signed_out: colors.muted, failed: colors.danger, unavailable: colors.faint,
}));

function ProviderCard({ provider, now }: { provider: UsageProvider; now: number }) {
  const t = usageCopy();
  // A status this phone doesn't know shows as the desktop named it.
  const status = Object.prototype.hasOwnProperty.call(t.status, provider.status)
    ? t.status[provider.status] : provider.status;
  const ago = provider.fetchedAt === undefined ? undefined : elapsed(provider.fetchedAt, now);
  return (
    <View style={styles.card}>
      <View style={textStyles.row}>
        <View style={styles.shrink}>
          <Text style={textStyles.label}>{provider.title}</Text>
          {provider.plan && <Text style={textStyles.meta}>{provider.plan}</Text>}
        </View>
        <View style={styles.chip}>
          <View style={[styles.dot, { backgroundColor: statusColors[provider.status] ?? colors.faint }]} />
          <Text style={styles.chipLabel}>{status}</Text>
        </View>
      </View>
      {provider.message && <Text style={textStyles.meta}>{provider.message}</Text>}
      {ago !== undefined && <Text style={textStyles.meta}>{t.updatedAgo(ago ?? t.moments)}</Text>}
      {provider.limits.map((limit, index) => <Limit key={`${index}:${limit.name}`} limit={limit} now={now} />)}
    </View>
  );
}

function Limit({ limit, now }: { limit: UsageLimit; now: number }) {
  const t = usageCopy();
  return (
    <View style={styles.group}>
      <View style={textStyles.row}>
        <Text style={[textStyles.label, styles.shrink]}>{limit.name}</Text>
        {limit.limitReached && <Text style={styles.reached}>{t.limitReached}</Text>}
      </View>
      {limit.windows.map((window, index) => <Window key={`${index}:${window.label}`} window={window} now={now} />)}
    </View>
  );
}

function Window({ window: { label, percent, resetsAt, used, budget }, now }: { window: UsageWindow; now: number }) {
  const t = usageCopy();
  const left = resetsAt === undefined ? undefined : untilReset(resetsAt, now);
  const amount = used === undefined && budget === undefined ? undefined
    : [used, budget].map((value) => value === undefined ? '–' : compactNumber(value)).join(' / ');
  return (
    <View style={styles.window}>
      <View style={textStyles.row}>
        <Text style={[textStyles.meta, styles.shrink]}>{label}</Text>
        <Text style={styles.metric}>{`${percent}%`}</Text>
      </View>
      <View style={styles.track} accessible={false}>
        {/* The bar stops at 100; the number above keeps the real percent. */}
        <View testID="usage-window-fill" style={[styles.fill, { width: `${Math.min(100, percent)}%` },
          percent >= 100 && styles.full]} />
      </View>
      <View style={textStyles.row}>
        {left !== undefined && <Text style={textStyles.meta}>{left ? t.resetsIn(left) : t.resetsSoon}</Text>}
        {amount && <Text style={textStyles.meta}>{amount}</Text>}
      </View>
    </View>
  );
}

const ranges: StatsRange[] = ['all', '30d', '7d'];

function StatsTab({ stats, range, onRange }: { stats: Stats; range: StatsRange; onRange: (range: StatsRange) => void }) {
  const t = usageCopy();
  const { totals } = stats;
  const totalRows: [string, string][] = [
    [t.totals.tokens, compactNumber(totals.tokens)], [t.totals.cost, dollars(totals.cost)],
    [t.totals.sessions, compactNumber(totals.sessions)], [t.totals.messages, compactNumber(totals.messages)],
    [t.totals.activeDays, compactNumber(totals.activeDays)],
  ];
  const breakdown = (['input', 'output', 'cacheRead', 'cacheWrite'] as const)
    .map((key) => [t.breakdown[key], compactNumber(totals[key])]);
  return (
    <View style={styles.group}>
      <View accessibilityRole="radiogroup" accessibilityLabel={t.range} style={styles.segments}>
        {ranges.map((key) => (
          <Segment key={key} role="radio" label={t.ranges[key]} selected={range === key} onPress={() => onRange(key)} />
        ))}
      </View>
      <View style={styles.grid}>
        {totalRows.map(([label, value]) => (
          <View key={label} style={styles.total}>
            <Text style={textStyles.meta}>{label}</Text>
            <Text style={styles.metric}>{value}</Text>
          </View>
        ))}
      </View>
      <View style={styles.card}>
        {breakdown.map(([label, value]) => (
          <View key={label} style={textStyles.row}>
            <Text style={textStyles.meta}>{label}</Text>
            <Text style={styles.metric}>{value}</Text>
          </View>
        ))}
      </View>
      {!!stats.daily.length && <DailyChart daily={stats.daily} />}
      {!totals.tokens && !stats.models.length && <Text style={textStyles.meta}>{t.empty}</Text>}
      {!!stats.models.length && <Table title={t.models} columns={[t.columns.tokens, t.columns.cost, t.columns.share]}
        rows={stats.models.map(({ name, provider, tokens, cost, share }) => ({
          name, meta: provider, cells: [compactNumber(tokens), dollars(cost), `${Math.round(share * 100)}%`],
        }))} />}
      {!!stats.providers?.length && <Table title={t.providers}
        columns={[t.columns.tokens, t.columns.cost, t.columns.share]}
        rows={stats.providers.map(({ name, tokens, cost, share }) => ({
          name, cells: [compactNumber(tokens), dollars(cost), `${Math.round(share * 100)}%`],
        }))} />}
      {!!stats.projects.length && <Table title={t.projects} columns={[t.columns.sessions, t.columns.tokens, t.columns.cost]}
        rows={stats.projects.map(({ name, sessions, tokens, cost }) => ({
          name: lastSegment(name), fullName: name, cells: [compactNumber(sessions), compactNumber(tokens), dollars(cost)],
        }))} />}
      {stats.notes?.map((note, index) => <Text key={`${index}:${note}`} style={textStyles.meta}>{`ⓘ ${note}`}</Text>)}
      {stats.truncated && <Text style={textStyles.meta}>{t.cut}</Text>}
    </View>
  );
}

function DailyChart({ daily }: { daily: Stats['daily'] }) {
  const t = usageCopy();
  const hasCost = daily.some(({ cost }) => cost !== undefined);
  const [metric, setMetric] = useState<'tokens' | 'cost'>('tokens');
  const showCost = hasCost && metric === 'cost';
  const values = daily.map(({ tokens, cost }) => showCost ? cost ?? 0 : tokens);
  const peak = Math.max(0, ...values);
  const format = showCost ? dollars : compactNumber;
  const metricLabel = showCost ? t.chartCost : t.chartTokens;
  return (
    <View style={styles.card}>
      <View style={textStyles.row}>
        <Text accessibilityRole="header" style={textStyles.label}>{t.daily}</Text>
        {hasCost && <View style={styles.segments}>
          {(['tokens', 'cost'] as const).map((key) => (
            <Segment key={key} role="radio" label={key === 'tokens' ? t.chartTokens : t.chartCost}
              selected={metric === key} onPress={() => setMetric(key)} />
          ))}
        </View>}
      </View>
      <View accessible accessibilityLabel={t.chartLabel(metricLabel, daily.length, format(peak))}>
        <Svg width="100%" height={88} viewBox={`0 0 ${daily.length * 10} 100`} preserveAspectRatio="none">
          {values.map((value, index) => {
            const height = peak ? Math.max(value ? 2 : 0, (value / peak) * 100) : 0;
            return <Rect key={daily[index].date} x={index * 10 + 1.5} y={100 - height} width={7} height={height}
              rx={1.5} fill={colors.accent} />;
          })}
        </Svg>
      </View>
      <View style={textStyles.row}>
        <Text style={textStyles.meta}>{daily[0].date}</Text>
        {daily.length > 1 && <Text style={textStyles.meta}>{daily[daily.length - 1].date}</Text>}
      </View>
    </View>
  );
}

function Table({ title, columns, rows }: {
  title: string; columns: string[];
  rows: { name: string; fullName?: string; meta?: string; cells: string[] }[];
}) {
  return (
    <View style={styles.card}>
      <View style={styles.tableRow}>
        <Text accessibilityRole="header" style={[textStyles.label, styles.nameCell]}>{title}</Text>
        {columns.map((column) => <Text key={column} style={[textStyles.meta, styles.cell]}>{column}</Text>)}
      </View>
      {rows.map(({ name, fullName, meta, cells }, index) => (
        <View key={`${index}:${fullName ?? name}`} accessible
          accessibilityLabel={[fullName ?? name, meta, ...cells.map((cell, column) => `${columns[column]} ${cell}`)]
            .filter(Boolean).join(', ')} style={styles.tableRow}>
          <View style={styles.nameCell}>
            <Text numberOfLines={1} style={styles.name}>{name}</Text>
            {meta && <Text numberOfLines={1} style={textStyles.meta}>{meta}</Text>}
          </View>
          {cells.map((cell, column) => <Text key={column} style={[styles.metric, styles.cell]}>{cell}</Text>)}
        </View>
      ))}
    </View>
  );
}

const styles = themedStyles(() => ({
  group: { gap: spacing.md },
  error: { ...textStyles.meta, color: colors.danger },
  shrink: { flexShrink: 1 },
  segments: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  segment: { minHeight: 44, minWidth: 44, paddingHorizontal: spacing.md, justifyContent: 'center', alignItems: 'center',
    borderRadius: radii.well, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, flexShrink: 1 },
  segmentSelected: { borderColor: colors.accent, backgroundColor: colors.raised },
  pressed: { backgroundColor: colors.hover },
  segmentLabel: { color: colors.muted, fontSize: typeSize.small, ...font.medium },
  segmentLabelSelected: { color: colors.fg },
  card: { padding: spacing.lg, gap: spacing.md, borderRadius: radii.card, backgroundColor: colors.well },
  chip: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs, borderRadius: radii.pill, borderWidth: 1, borderColor: colors.border },
  dot: { width: 8, height: 8, borderRadius: 4 },
  chipLabel: { color: colors.fg, fontSize: typeSize.caption, ...font.medium },
  reached: { color: colors.danger, fontSize: typeSize.caption, ...font.semibold },
  window: { gap: spacing.xs },
  metric: { ...textStyles.label, ...font.monoBold },
  track: { height: 6, backgroundColor: colors.raised, borderRadius: radii.pill, overflow: 'hidden' },
  fill: { height: '100%', backgroundColor: colors.accent },
  full: { backgroundColor: colors.danger },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  total: { flexGrow: 1, flexBasis: '30%', minWidth: 90, padding: spacing.md, gap: spacing.xs,
    borderRadius: radii.card, backgroundColor: colors.well },
  tableRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: 32 },
  nameCell: { flex: 1, minWidth: 0 },
  name: { color: colors.fg, fontSize: typeSize.small, ...font.medium },
  cell: { width: 58, textAlign: 'right' },
}));
