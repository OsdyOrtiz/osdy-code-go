import { useId } from 'react';
import Svg, { Circle, ClipPath, Defs, G, Path } from 'react-native-svg';
import { badgeLayers } from './artwork';

export type BadgeEyes = 'open' | 'closed' | 'wink';

const disc = '#15162a';
const codeEye = '#74cbfd';
const leftEye = 'M156 200 L134 213 L156 226';
const rightEye = 'M227 200 L249 213 L227 226';

export function BadgeArt({ size, eyes = 'open' }: { size: number; eyes?: BadgeEyes }) {
  const clipId = useId();
  return (
    <Svg accessible={false} width={size} height={size} viewBox="0 0 384 384">
      <Defs><ClipPath id={clipId}><Circle cx={192} cy={192} r={137} /></ClipPath></Defs>
      <Circle cx={192} cy={192} r={137} fill={disc} />
      <G clipPath={`url(#${clipId})`}>
        <G transform="translate(54.06 46.8) scale(0.22)">
          {badgeLayers.map(({ d, fill, transform }) => <Path key={fill} {...{ d, fill, transform }} />)}
        </G>
      </G>
      {eyes !== 'open' && <G fill="none" strokeLinecap="round" strokeLinejoin="round">
        <Path d={eyes === 'closed' ? `${leftEye} ${rightEye}` : leftEye} stroke={disc} strokeWidth={13} />
        <Path d={eyes === 'closed' ? 'M135 213 H155 M228 213 H248' : 'M135 219 H155'} stroke={codeEye} strokeWidth={7} />
      </G>}
    </Svg>
  );
}
