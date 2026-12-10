import { useState } from 'react';
import { StyleSheet, View, type LayoutRectangle } from 'react-native';
import Svg, { Defs, RadialGradient, Rect, Stop } from 'react-native-svg';
import { colors } from './theme';

export function Backdrop() {
  const [layout, setLayout] = useState<LayoutRectangle>();
  return (
    <View accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
      pointerEvents="none" style={[StyleSheet.absoluteFill, styles.canvas]}
      onLayout={({ nativeEvent }) => setLayout(nativeEvent.layout)}>
      {/* Recreate the SVG so Android drops percentage geometry cached at the old size. */}
      <Svg key={layout && `${layout.width}x${layout.height}`}
        width={layout?.width ?? '100%'} height={layout?.height ?? '100%'}>
        <Defs>
          {/* Matches the desktop parity canvas .phone::before. */}
          <RadialGradient id="canvas-glow" cx="50%" cy="115%" rx="120%" ry="55%">
            <Stop offset="0" stopColor={colors.sky[4]} stopOpacity={0.45} />
            <Stop offset="0.45" stopColor={colors.sky[2]} stopOpacity={0.25} />
            <Stop offset="0.75" stopColor={colors.sky[2]} stopOpacity={0} />
          </RadialGradient>
        </Defs>
        <Rect width="100%" height="100%" fill="url(#canvas-glow)" />
      </Svg>
    </View>
  );
}

const styles = StyleSheet.create({
  canvas: { backgroundColor: colors.bg },
});
