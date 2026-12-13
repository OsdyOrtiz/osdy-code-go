import { memo, useEffect, useState } from 'react';
import { Animated } from 'react-native';
import Svg, { Path, Rect } from 'react-native-svg';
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

const horizontalTravel = (index: number, dx: number, t: number) => (dx + Math.sin(t * 9 + index) * 1.8) * travel(t);

type ParticleOrigin = { index: number; x: number; y: number; scale: number };
function Particle({ index, x, y, scale, age, dx, dy, opacity }: ParticleOrigin & {
  age: Pick<Animated.AnimatedInterpolation<number>, 'interpolate'>; dx: number; dy: number;
  opacity?: Animated.AnimatedInterpolation<number>;
}) {
  const isPaw = index % 2 === 0;
  const grid = isPaw ? paw : index % 4 === 1 ? eighth : beamed;
  const body = isPaw ? '#bb9af7' : '#7dcfff';
  const edge = isPaw ? '#7652a4' : '#386b92';
  const dot = (.65 + .47 * noise(index, 3)) * scale;
  const width = grid[0].length * dot;
  const height = grid.length * dot;
  const track = (sample: (t: number) => number) => age.interpolate({ inputRange: ages, outputRange: ages.map(sample) });
  return (
    <Animated.View style={{ position: 'absolute', left: x - width / 2, top: y - height / 2, opacity,
      transform: [
        { translateX: track((t) => horizontalTravel(index, dx, t) * scale) },
        { translateY: track((t) => dy * travel(t) * scale) },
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
}

export const BrandParticle = memo(function BrandParticle({ index, x, y, scale, delay, mouth = false }: ParticleOrigin & {
  delay: number; mouth?: boolean;
}) {
  const life = 1400;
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

  const spread = noise(index, 1);
  const dx = mouth ? (index % 2 === 0 ? 1 : -1) * (8 + 16 * spread) : (spread - .5) * 14;
  const dy = -((mouth ? 14 : 12) + 12 * noise(index, 2));
  return <Particle index={index} x={x} y={y} scale={scale} age={age} dx={dx} dy={dy}
    opacity={age.interpolate({ inputRange: [0, .7, 1], outputRange: [1, 1, 0] })} />;
});

export const goBurstLandsAt = 720;
export const goBurstEndsAt = 1300;
const burstExtent = 56;
const burstParticles = Array.from({ length: 8 }, (_, i) => {
  const index = 20 + i;
  const angle = (i + .5) * Math.PI / 4;
  const distance = 32 + 16 * noise(index, 1);
  return { index, dx: Math.cos(angle) * distance, dy: Math.sin(angle) * distance };
});
// Link adjacent particles at their final endpoints. The lines and particles then drift as one layer.
const links = burstParticles.map(({ index, dx, dy }, i) =>
  `${i === 0 ? 'M' : 'L'}${burstExtent + horizontalTravel(index, dx, 1)} ${burstExtent + dy}`).join(' ') + 'Z';

export const GoBurst = memo(function GoBurst({ x, y, scale, progress, connected }: {
  x: number; y: number; scale: number; progress: Animated.Value; connected: boolean;
}) {
  const half = burstExtent * scale;
  const size = half * 2;
  const age = progress.interpolate({ inputRange: [0, goBurstLandsAt], outputRange: [0, 1], extrapolate: 'clamp' });
  return (
    <Animated.View style={{ position: 'absolute', left: x - half, top: y - half, width: size, height: size,
      opacity: progress.interpolate({ inputRange: [0, 1050, goBurstEndsAt], outputRange: [1, 1, 0] }),
      transform: [{ translateY: progress.interpolate({ inputRange: [0, goBurstLandsAt, goBurstEndsAt], outputRange: [0, 0, -5 * scale] }) }],
    }}>
      {connected && (
        <Animated.View style={{ position: 'absolute', left: 0, top: 0,
          opacity: progress.interpolate({ inputRange: [goBurstLandsAt, 820], outputRange: [0, .65], extrapolate: 'clamp' }),
        }}>
          <Svg width={size} height={size} viewBox={`0 0 ${2 * burstExtent} ${2 * burstExtent}`}>
            <Path testID="intro-go-constellation" d={links} fill="none" stroke="#7dcfff" strokeWidth={.75} />
          </Svg>
        </Animated.View>
      )}
      {burstParticles.map(({ index, dx, dy }) => (
        <Particle key={index} index={index} x={half} y={half} scale={scale} age={age} dx={dx} dy={dy} />
      ))}
    </Animated.View>
  );
});
