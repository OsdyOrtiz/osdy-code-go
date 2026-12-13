import { useState } from 'react';
import { Animated, Pressable, StyleSheet, View, type ViewStyle } from 'react-native';
import { feedback } from '../../feedback';
import { language as appLanguage, type Language } from '../../strings';
import { useReducedMotion } from '../useReducedMotion';
import { Badge, badgeLift } from './Badge';
import { BrandParticle } from './BrandParticle';

const decorative = { accessibilityElementsHidden: true, importantForAccessibility: 'no-hide-descendants' } as const;
export const badgeMinTarget = 44;
const badgeLabel = { es: 'Mapache: soltar huellitas y notas', en: 'Raccoon: release paws and notes' };

function MouthBurst({ size, landingAt, hopTime = Infinity }: {
  size: number; landingAt?: number; hopTime?: number;
}) {
  return Array.from({ length: 6 }, (_, i) => {
    const spread = i * 60;
    const afterKey = landingAt === undefined ? hopTime + spread : 50 + spread;
    const delay = landingAt === undefined ? spread : landingAt + afterKey;
    return <BrandParticle key={i} index={9 + i} x={size / 2}
      y={size * 260 / 384 - badgeLift(afterKey)} scale={size / 48} delay={delay} mouth />;
  });
}

export function InteractiveBadge({ size, language = appLanguage, artStyle, onLoadEnd, landingAt, landedOn, staticArt = false }: {
  size: number;
  language?: Language;
  artStyle?: Animated.WithAnimatedValue<ViewStyle>;
  onLoadEnd?: () => void;
  landingAt?: number;
  landedOn?: number;
  staticArt?: boolean;
}) {
  const systemReduced = useReducedMotion();
  const reduced = systemReduced || staticArt;
  const [burst, setBurst] = useState<{ id: number; hopTime: number }>();
  const [winkKey, setWinkKey] = useState(0);
  return (
    <Pressable accessible accessibilityRole="button" accessibilityLabel={badgeLabel[language]} style={styles.button}
      onPress={() => {
        feedback('badge');
        if (reduced) return;
        const hopTime = landedOn === undefined ? Infinity : Date.now() - landedOn;
        setBurst((previous) => ({ id: (previous?.id ?? 0) + 1, hopTime }));
        setWinkKey((key) => key + 1);
      }}
      onPressOut={() => { if (!reduced) setWinkKey((key) => key + 1); }}>
      <Animated.View pointerEvents="none" {...decorative} style={artStyle}>
        <Badge size={size} onLoadEnd={onLoadEnd} landed={landedOn !== undefined} comet winkKey={winkKey} staticArt={staticArt} />
      </Animated.View>
      {!reduced && <View pointerEvents="none" {...decorative} style={{ position: 'absolute', top: 0, width: size, height: size }}>
        {landingAt !== undefined && <MouthBurst size={size} landingAt={landingAt} />}
        {burst && <MouthBurst key={burst.id} size={size} hopTime={burst.hopTime} />}
      </View>}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: { minWidth: badgeMinTarget, minHeight: badgeMinTarget, alignItems: 'center' },
});
