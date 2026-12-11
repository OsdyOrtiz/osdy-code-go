import type { ReactNode } from 'react';
import Svg, { Circle, Path, Rect } from 'react-native-svg';
import type { SurfaceKind } from '../../protocol';

// One glyph per surface kind, on the chat icons' 24-unit grid and stroke.
const shapes: Record<SurfaceKind | 'unknown', ReactNode> = {
  diagram: <><Rect x="3" y="4" width="7" height="5" rx="1.5" /><Rect x="14" y="15" width="7" height="5" rx="1.5" /><Path d="M6.5 9v4.5a2 2 0 002 2H14" /></>,
  table: <><Rect x="3" y="4" width="18" height="16" rx="2" /><Path d="M3 10h18M3 15h18M10 4v16" /></>,
  form: <><Rect x="4" y="4" width="16" height="5" rx="1.5" /><Rect x="4" y="12" width="16" height="5" rx="1.5" /><Path d="M7 21h5" /></>,
  checklist: <Path d="M4 6l1.5 1.5L8 5M4 12l1.5 1.5L8 11M4 18l1.5 1.5L8 17M11 6h9M11 12h9M11 18h9" />,
  kanban: <><Rect x="3" y="4" width="5" height="14" rx="1.5" /><Rect x="10" y="4" width="5" height="9" rx="1.5" /><Rect x="17" y="4" width="4" height="11" rx="1.5" /></>,
  chart: <Path d="M4 20V4M4 20h16M8 16v-5M12 16V8M16 16v-3" />,
  sequence: <Path d="M6 3v18M18 3v18M6 8h12l-3-2M18 14H6l3 2" />,
  erd: <><Rect x="3" y="4" width="7" height="7" rx="1.5" /><Rect x="14" y="13" width="7" height="7" rx="1.5" /><Path d="M10 7.5h3v9h1M12 15.5l2 1-2 1" /></>,
  state: <><Circle cx="6" cy="12" r="3" /><Circle cx="18" cy="12" r="3" /><Path d="M9 10.5c2-2 4-2 6 0M15 13.5c-2 2-4 2-6 0" /></>,
  timeline: <Path d="M4 6h8M8 12h10M6 18h6M4 3v18" />,
  html: <Path d="M9 8l-4 4 4 4M15 8l4 4-4 4M13 6l-2 12" />,
  review: <><Path d="M6 3v12M6 15a3 3 0 100 6 3 3 0 000-6zM18 9a3 3 0 100-6 3 3 0 000 6zM18 9c0 6-12 3-12 6" /></>,
  unknown: <><Rect x="4" y="4" width="16" height="16" rx="3" /><Path d="M10 10a2 2 0 113 1.7c-.6.4-1 .8-1 1.5M12 16h.01" /></>,
};

export function KindIcon({ kind, size = 16, color }: { kind: string; size?: number; color: string }) {
  const shape = kind in shapes ? shapes[kind as SurfaceKind] : shapes.unknown;
  return (
    <Svg testID="genui-icon" width={size} height={size} viewBox="0 0 24 24" fill="none" color={color} stroke={color}
      strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" accessible={false}>
      {shape}
    </Svg>
  );
}
