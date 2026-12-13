import { memo, useEffect, useState } from 'react';
import { Animated } from 'react-native';
import Svg, { Rect } from 'react-native-svg';
import { timing } from './motion';

// Desktop core/paw.rs and shared/kisses.rs: # is the body, o the darker edge.
const paw = ['..oo.oo..', '..##.##..', 'oo.....oo', '#o..o..o#', '...o#o...', '..o###o..', '.o#####o.', '..ooooo..'];
const eighth = ['...o..', '...#o.', '...##o', '...#.o', '...#..', '.oo#..', 'o###..', '.oo...'];
const beamed = ['.....oooo', '..o######', '..###o..#', '..#.....#', '..#...oo#', 'oo#..o###', '###...oo.', '.oo......'];
const ages = [...Array.from({ length: 21 }, (_, i) => i / 20), 1 / 3].sort((a, b) => a - b);

function noise(index: number, salt: number) {
  let x = Math.imul(index, 0x9e3779b9) ^ Math.imul(salt, 0x85ebca6b);
  x = Math.imul(x ^ (x >>> 15), 0x2c1b3c6d);
  return ((x ^ (x >>> 12)) & 0xffff) / 65535;
}

function travel(age: number) {
  return 1 - (1 - age) ** 3;
}

export const BrandParticle = memo(function BrandParticle({ index, x, y, scale, delay, mouth = false, burstAngle }: {
  index: number; x: number; y: number; scale: number; delay: number; mouth?: boolean; burstAngle?: number;
}) {
  const life = burstAngle === undefined ? 1400 : 720;
  const [visible, setVisible] = useState(delay === 0);
  const [age] = useState(() => new Animated.Value(0));
  useEffect(() => {
    const birth = delay > 0 ? setTimeout(() => setVisible(true), delay) : undefined;
    const end = setTimeout(() => setVisible(false), delay + life);
    return () => { clearTimeout(birth); clearTimeout(end); };
  }, [delay, life]);
  useEffect(() => {
    if (!visible) return;
    const flight = timing(age, 1, life);
    flight.start();
    return () => flight.stop();
  }, [age, life, visible]);
  if (!visible) return null;

  const isPaw = index % 2 === 0;
  const grid = isPaw ? paw : index % 4 === 1 ? eighth : beamed;
  const body = isPaw ? '#bb9af7' : '#7dcfff';
  const edge = isPaw ? '#7652a4' : '#386b92';
  const dot = (.65 + .47 * noise(index, 3)) * scale;
  const width = grid[0].length * dot;
  const height = grid.length * dot;
  const spread = noise(index, 1);
  const distance = 32 + 16 * spread;
  const drift = burstAngle !== undefined ? Math.cos(burstAngle) * distance
    : mouth ? (isPaw ? 1 : -1) * (8 + 16 * spread) : (spread - .5) * 14;
  const rise = burstAngle !== undefined ? -Math.sin(burstAngle) * distance : (mouth ? 14 : 12) + 12 * noise(index, 2);
  const track = (sample: (t: number) => number) => age.interpolate({ inputRange: ages, outputRange: ages.map(sample) });
  return (
    <Animated.View style={{ position: 'absolute', left: x - width / 2, top: y - height / 2,
      opacity: age.interpolate({ inputRange: [0, .7, 1], outputRange: [1, 1, 0] }),
      transform: [
        { translateX: track((t) => (drift + Math.sin(t * 9 + index) * 1.8) * travel(t) * scale) },
        { translateY: track((t) => -rise * travel(t) * scale) },
        { scale: track((t) => {
          const s = Math.min(t * 3, 1) - 1;
          return .4 + .6 * (1 + 1.7 * s ** 3 + .7 * s ** 2);
        }) },
      ],
    }}>
      <Svg width={width} height={height} viewBox={`0 0 ${grid[0].length} ${grid.length}`}>
        {grid.flatMap((row, y) => [...row].map((cell, x) => cell === '.' ? null : (
          <Rect key={`${x}:${y}`} x={x} y={y} width={.9} height={.9} fill={cell === '#' ? body : edge} />
        )))}
      </Svg>
    </Animated.View>
  );
});
