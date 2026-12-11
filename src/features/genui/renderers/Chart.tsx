import { useMemo, type ReactNode } from 'react';
import { Text, View } from 'react-native';
import Svg, { Circle, Path, Rect, SvgXml } from 'react-native-svg';
import { alpha } from '../../../ui/palette';
import { colors, font, radii, spacing, themedStyles } from '../../../ui/theme';
import { genuiCopy } from '../copy';
import { look, seriesColors, svgBackground } from '../look';
import type { ChartSpec } from '../specs';

const W = 320;
const H = 160;
const PAD = 6;

/** An SVG's width/height ratio from its viewBox (or width and height); 2 when it says neither. */
export function svgRatio(svg: string): number {
  const box = /viewBox\s*=\s*["']\s*[-\d.]+[\s,]+[-\d.]+[\s,]+([\d.]+)[\s,]+([\d.]+)/i.exec(svg);
  const size = (name: string) => Number(new RegExp(`<svg[^>]*\\s${name}\\s*=\\s*["']([\\d.]+)`, 'i').exec(svg)?.[1]);
  const [width, height] = box ? [Number(box[1]), Number(box[2])] : [size('width'), size('height')];
  return width > 0 && height > 0 ? width / height : 2;
}

/** The desktop's SVG drawing of a chart (light colors), at its own proportions on a light surface. */
export function ChartSvg({ svg }: { svg: string }) {
  const ratio = useMemo(() => svgRatio(svg), [svg]);
  return (
    <View style={[styles.svg, { aspectRatio: ratio, backgroundColor: svgBackground() }]}>
      <SvgXml xml={svg} width="100%" height="100%" />
    </View>
  );
}

const number = (value: number) => Number.isInteger(value) ? String(value) : value.toFixed(2).replace(/\.?0+$/, '');

/** A simple native chart for a desktop that sent no SVG: bars, lines and areas, points, or pie and donut shares. */
export function ChartView({ spec }: { spec: ChartSpec }) {
  const t = genuiCopy();
  const palette = seriesColors();
  const color = (n: number) => palette[n % palette.length];
  const values = spec.type === 'scatter' ? spec.series.flatMap(({ points }) => points.map(([, y]) => y)) :
    spec.series.flatMap(({ values: v }) => v);
  if (!values.length) return <Text style={look.faint}>{t.noData}</Text>;
  const unit = (value: number) => spec.unit ? `${number(value)} ${spec.unit}` : number(value);

  if (spec.type === 'pie' || spec.type === 'donut') {
    const series = spec.series[0];
    const total = series.values.reduce((sum, value) => sum + Math.max(0, value), 0) || 1;
    return (
      <View style={look.gap}>
        {spec.labels.map((label, n) => {
          const share = Math.max(0, series.values[n] ?? 0) / total;
          return <View key={`${label}:${n}`} style={look.row}>
            <Text numberOfLines={1} style={[look.body, styles.shareLabel]}>{label}</Text>
            <View style={styles.shareTrack}><View style={[styles.shareFill, { width: `${share * 100}%`, backgroundColor: color(n) }]} /></View>
            <Text style={look.mono}>{`${Math.round(share * 100)}%`}</Text>
          </View>;
        })}
      </View>
    );
  }

  const max = Math.max(0, ...values);
  const min = Math.min(0, ...values);
  const span = max - min || 1;
  const y = (value: number) => PAD + (H - 2 * PAD) * (1 - (value - min) / span);
  const count = Math.max(1, spec.labels.length);
  let marks: ReactNode;
  if (spec.type === 'bar') {
    const group = (W - 2 * PAD) / count;
    const bar = Math.max(2, (group * 0.75) / Math.max(1, spec.series.length));
    marks = spec.series.flatMap((series, s) => series.values.map((value, n) => {
      const top = y(Math.max(0, value));
      const bottom = y(Math.min(0, value));
      return <Rect key={`${s}:${n}`} x={PAD + n * group + group * 0.125 + s * bar} y={top} width={bar - 1}
        height={Math.max(1, bottom - top)} rx={2} fill={color(s)} />;
    }));
  } else if (spec.type === 'scatter') {
    const xs = spec.series.flatMap(({ points }) => points.map(([x]) => x));
    const xMin = Math.min(...xs);
    const xSpan = Math.max(...xs) - xMin || 1;
    marks = spec.series.flatMap((series, s) => series.points.map(([px, py], n) =>
      <Circle key={`${s}:${n}`} cx={PAD + (W - 2 * PAD) * ((px - xMin) / xSpan)} cy={y(py)} r={3} fill={color(s)} />));
  } else {
    const x = (n: number) => count === 1 ? W / 2 : PAD + ((W - 2 * PAD) * n) / (count - 1);
    marks = spec.series.map((series, s) => {
      const line = series.values.map((value, n) => `${n ? 'L' : 'M'}${x(n).toFixed(1)} ${y(value).toFixed(1)}`).join(' ');
      const area = spec.type === 'area' && series.values.length > 1 ?
        `${line} L${x(series.values.length - 1).toFixed(1)} ${y(Math.max(min, 0))} L${x(0).toFixed(1)} ${y(Math.max(min, 0))} Z` : undefined;
      return <Path key={s} testID="genui-series" d={area ?? line} stroke={color(s)} strokeWidth={2}
        fill={area ? alpha(color(s), 0.18) : 'none'} strokeLinejoin="round" strokeLinecap="round" />;
    });
  }

  return (
    <View style={look.gap}>
      <View style={styles.legend}>
        {spec.series.map((series, s) => <View key={series.name} style={look.row}>
          <View style={[styles.swatch, { backgroundColor: color(s) }]} />
          <Text style={look.muted}>{series.name}</Text>
        </View>)}
      </View>
      <View style={look.row}>
        <View style={styles.axis}>
          <Text style={styles.tick}>{unit(max)}</Text>
          <Text style={styles.tick}>{unit(min)}</Text>
        </View>
        <View style={styles.plot}>
          <Svg width="100%" height="100%" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" accessible={false}>
            <Rect x={0} y={y(0)} width={W} height={1} fill={colors.border} />
            {marks}
          </Svg>
        </View>
      </View>
      {spec.type !== 'scatter' && <View style={styles.labels}>
        {spec.labels.map((label, n) => <Text key={`${label}:${n}`} numberOfLines={1} style={[styles.tick, styles.label]}>{label}</Text>)}
      </View>}
    </View>
  );
}

const styles = themedStyles(() => ({
  svg: { width: '100%', borderRadius: radii.well, overflow: 'hidden' },
  legend: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.lg },
  swatch: { width: 10, height: 10, borderRadius: 3 },
  axis: { height: H, justifyContent: 'space-between' },
  plot: { flex: 1, height: H },
  tick: { color: colors.faint, ...font.mono, fontSize: 10 },
  labels: { flexDirection: 'row', marginLeft: 40 },
  label: { flex: 1, textAlign: 'center' },
  shareLabel: { width: 96 },
  shareTrack: { flex: 1, height: 8, borderRadius: radii.pill, backgroundColor: colors.raised, overflow: 'hidden' },
  shareFill: { height: 8 },
}));
