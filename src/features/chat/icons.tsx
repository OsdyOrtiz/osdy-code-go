import Svg, { Circle, Path } from 'react-native-svg';
import { Icon, type IconName } from '../../ui/Icon';
import type { ToolIcon } from './tools';

// The desktop's transcript icons the shared set lacks, drawn on the same 24-unit grid and stroke.
const shapes = {
  info: <><Circle cx="12" cy="12" r="9" /><Path d="M12 11v5M12 8h.01" /></>,
  alert: <Path d="M12 4l9 16H3zM12 10v4M12 17h.01" />,
  'x-circle': <><Circle cx="12" cy="12" r="9" /><Path d="M9 9l6 6M15 9l-6 6" /></>,
  x: <Path d="M6 6l12 12M18 6L6 18" />,
  globe: <><Circle cx="12" cy="12" r="9" /><Path d="M3 12h18M12 3c2.5 2.6 3.7 5.6 3.7 9s-1.2 6.4-3.7 9c-2.5-2.6-3.7-5.6-3.7-9S9.5 5.6 12 3z" /></>,
  wrench: <Path d="M14.7 6.3a4 4 0 005 5L13 18a2.1 2.1 0 01-3-3zM14.7 6.3L17 4a4 4 0 00-5.3 5.3L4 17a2.1 2.1 0 003 3" />,
  code: <Path d="M9 8l-4 4 4 4M15 8l4 4-4 4" />,
  list: <Path d="M9 7h11M9 12h11M9 17h11M4.5 7h.01M4.5 12h.01M4.5 17h.01" />,
  'chevron-up': <Path d="M6 15l6-6 6 6" />,
};

const shared = { file: 'file', pen: 'pen', search: 'search', folder: 'folder', users: 'users', monitor: 'monitor',
  check: 'check', 'chevron-down': 'down' } satisfies Record<string, IconName>;

export type ChatIconName = keyof typeof shapes | keyof typeof shared | ToolIcon;

export function ChatIcon({ name, size = 16, color }: { name: ChatIconName; size?: number; color: string }) {
  if (name in shared) return <Icon name={shared[name as keyof typeof shared]} size={size} color={color} />;
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" color={color} stroke={color} strokeWidth={1.8}
      strokeLinecap="round" strokeLinejoin="round" accessible={false}>
      {shapes[name as keyof typeof shapes]}
    </Svg>
  );
}
