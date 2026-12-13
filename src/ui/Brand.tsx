import { View } from 'react-native';
import { Badge } from './brand/Badge';
import { GlyphWordmark } from './brand/GlyphWordmark';
import { InteractiveBadge } from './brand/InteractiveBadge';

export function AnimatedLogo({ size, interactive = false }: { size: number; interactive?: boolean }) {
  return (
    <View testID="animated-logo" pointerEvents={interactive ? undefined : 'none'}
      accessibilityElementsHidden={!interactive} importantForAccessibility={interactive ? 'auto' : 'no-hide-descendants'}>
      {interactive ? <InteractiveBadge size={size} /> : <Badge size={size} comet />}
    </View>
  );
}

/** The Pulso lockup: types Osdy Code, then draws Go. */
export function AnimatedBanner({ width, heading = false }: { width: number; heading?: boolean }) {
  return (
    <View testID="animated-banner" accessible accessibilityLabel="Osdy Code Go" accessibilityRole={heading ? 'header' : undefined}>
      <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <GlyphWordmark width={width} />
      </View>
    </View>
  );
}
