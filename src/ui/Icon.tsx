import Svg, { Circle, Ellipse, Path, Rect } from 'react-native-svg';
import { colors } from './theme';

const lightning = <Path d="M13 3L5 13.5h6L10 21l8-10.5h-6z" />;

const shapes = {
  paw: (
    <>
      <Ellipse cx="6" cy="10" rx="2" ry="2.6" fill="currentColor" stroke="none" />
      <Ellipse cx="10" cy="6" rx="2" ry="2.6" fill="currentColor" stroke="none" />
      <Ellipse cx="14.5" cy="6" rx="2" ry="2.6" fill="currentColor" stroke="none" />
      <Ellipse cx="18.5" cy="10" rx="2" ry="2.6" fill="currentColor" stroke="none" />
      <Path d="M12 11c-3 0-6 4.5-6 7 0 1.7 1.4 2.5 3 2 1.2-.4 2-.8 3-.8s1.8.4 3 .8c1.6.5 3-.3 3-2 0-2.5-3-7-6-7z" fill="currentColor" stroke="none" />
    </>
  ),
  check: <Path d="M5 12.5l4.5 4.5L19 7.5" />,
  plus: <Path d="M12 5v14M5 12h14" />,
  clip: <Path d="M20 11.5l-8.2 8.2a5 5 0 01-7.1-7.1L13 4.3a3.4 3.4 0 014.8 4.8l-8.3 8.3a1.7 1.7 0 01-2.4-2.4l7.6-7.6" />,
  up: <Path d="M12 19V5M6 11l6-6 6 6" />,
  stop: <Rect x="7" y="7" width="10" height="10" rx="2" fill="currentColor" />,
  down: <Path d="M6 9l6 6 6-6" />,
  right: <Path d="M9 6l6 6-6 6" />,
  left: <Path d="M15 6l-6 6 6 6" />,
  menu: <Path d="M4 7h16M4 12h16M4 17h10" />,
  info: (
    <>
      <Circle cx="12" cy="12" r="9" />
      <Path d="M12 11v5m0-8h.01" />
    </>
  ),
  heart: <Path d="M12 21l-8-8a5 5 0 0 1 7-7l1 1 1-1a5 5 0 0 1 7 7z" fill="currentColor" stroke="none" />,
  term: <Path d="M5 7l5 5-5 5M12 17h7" />,
  file: (
    <>
      <Path d="M14 3H7a2 2 0 00-2 2v14a2 2 0 002 2h10a2 2 0 002-2V8z" />
      <Path d="M14 3v5h5" />
    </>
  ),
  folder: <Path d="M3 7a2 2 0 012-2h5l2 2h7a2 2 0 012 2v8a2 2 0 01-2 2H5a2 2 0 01-2-2z" />,
  branch: (
    <>
      <Path d="M6 8v8m12-8a7 7 0 01-7 7H6" />
      <Circle cx="6" cy="5" r="3" />
      <Circle cx="6" cy="19" r="3" />
      <Circle cx="18" cy="5" r="3" />
    </>
  ),
  pen: (
    <>
      <Path d="M4 20h4L19 9l-4-4L4 16z" />
      <Path d="M13.5 6.5l4 4" />
    </>
  ),
  search: (
    <>
      <Circle cx="11" cy="11" r="6.5" />
      <Path d="M20 20l-4.3-4.3" />
    </>
  ),
  history: (
    <>
      <Path d="M4 12a8 8 0 102.3-5.6L4 8.7" />
      <Path d="M4 4v4.7h4.7M12 8v4l3 2" />
    </>
  ),
  monitor: (
    <>
      <Rect x="3" y="4" width="18" height="12" rx="2" />
      <Path d="M8 20h8M12 16v4" />
    </>
  ),
  user: (
    <>
      <Circle cx="12" cy="8" r="3.6" />
      <Path d="M5 20c1.2-3.6 4-5.2 7-5.2s5.8 1.6 7 5.2" />
    </>
  ),
  activity: <Path d="M2 12h5l3-8 4 16 3-8h5" />,
  users: (
    <>
      <Circle cx="9" cy="7" r="3.5" />
      <Path d="M2 20v-2a4 4 0 014-4h6a4 4 0 014 4v2m6 0v-2a4 4 0 00-3-3.9M16 3.6a3.5 3.5 0 010 6.8" />
    </>
  ),
  eye: (
    <>
      <Path d="M2 12s3.6-6 10-6 10 6 10 6-3.6 6-10 6-10-6-10-6Z" />
      <Circle cx="12" cy="12" r="2.5" />
    </>
  ),
  'eye-off': <Path d="M3 3l18 18M10 6.2a10 10 0 012-.2c6.4 0 10 6 10 6a15 15 0 01-3 3.2M6.2 7.7A16 16 0 002 12s3.6 6 10 6c1.3 0 2.5-.3 3.6-.7" />,
  flame: <Path d="M12 22a7 7 0 007-7c0-3-1.5-5-3-6.5 0 2-1 3-2 3.5C14 7 11 4 9 2c1 5-4 8-4 13a7 7 0 007 7Zm0 0a3 3 0 003-3c0-2-1.5-3.5-3-5-1.5 1.5-3 3-3 5a3 3 0 003 3Z" />,
  bolt: lightning,
  zap: lightning,
  shield: <Path d="M12 3l7 3v5.5c0 4.4-3 8-7 9.5-4-1.5-7-5.1-7-9.5V6z" />,
  sparkles: <Path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9zM19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z" />,
  grid: (
    <>
      <Rect x="4" y="4" width="7" height="7" rx="1.6" />
      <Rect x="13" y="4" width="7" height="7" rx="1.6" />
      <Rect x="4" y="13" width="7" height="7" rx="1.6" />
      <Rect x="13" y="13" width="7" height="7" rx="1.6" />
    </>
  ),
  brain: <Path d="M9 4a3 3 0 00-3 3 3 3 0 00-2 5 3 3 0 002 5 3 3 0 006 0V5a2 2 0 00-3-1zM15 4a3 3 0 013 3 3 3 0 012 5 3 3 0 01-2 5 3 3 0 01-6 0" />,
  moon: <Path d="M20.9 13.4A9 9 0 0110.6 3.1a9 9 0 1010.3 10.3z" />,
  feather: <Path d="M20 4a5.5 5.5 0 010 7.8L12 20H4v-8l8.2-8A5.5 5.5 0 0120 4ZM3 21l13-13M8 16h8" />,
  leaf: <Path d="M19.5 4c-3.2 2.2-7.7.6-11.6 3.5A6 6 0 0011.5 18c6.4 0 8-5.9 8-14ZM4 21c0-4 2.6-7 8-9" />,
  'brain-circuit': (
    <>
      <Path d="M12 6a3 3 0 00-6 1 3 3 0 00-2 5 3 3 0 002 5 3 3 0 006 0V6ZM12 7h4m-4 5h7m-7 5h4" />
      <Circle cx="17.5" cy="7" r="1.5" />
      <Circle cx="20.5" cy="12" r="1.5" />
      <Circle cx="17.5" cy="17" r="1.5" />
    </>
  ),
  dots: (
    <>
      <Circle cx="6" cy="12" r="1.3" fill="currentColor" />
      <Circle cx="12" cy="12" r="1.3" fill="currentColor" />
      <Circle cx="18" cy="12" r="1.3" fill="currentColor" />
    </>
  ),
};

export type IconName = keyof typeof shapes;

export function Icon({ name, size = 24, color = colors.fg }: { name: IconName; size?: number; color?: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" color={color} stroke={color} strokeWidth={1.8}
      strokeLinecap="round" strokeLinejoin="round" accessible={false}>
      {shapes[name]}
    </Svg>
  );
}
