import { useEffect, useState, type ReactNode } from 'react';
import { Image, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import type { Connection } from '../../connection';
import type { Pal } from '../../protocol';
import { palRows } from '../../screens/remoteEvents';
import { useReducedMotion } from '../../ui/useReducedMotion';
import { palCopy } from './copy';
import { palSheet } from './sprites';

const cellWidth = 192;
const cellHeight = 208;
const columns = 8;

type Props = {
  /** The desktop's Pal from its last `pal` event; null or absent shows `fallback`. */
  pal?: Pal | null;
  connection: Connection;
  /** Height of the shown cell; its width keeps the cell's aspect. */
  size: number;
  style?: StyleProp<ViewStyle>;
  /** Shown while there is no Pal or its sheet can't be fetched or decoded. */
  fallback: ReactNode;
};

/** The Pal the desktop has on screen, animated and read-only, or `fallback`. */
export function PalLogo({ pal, connection, size, style, fallback }: Props) {
  const generation = connection.generation;
  const sprite = pal?.sprite;
  const [sheet, setSheet] = useState<{ sprite: string; uri?: string }>();

  useEffect(() => {
    if (!sprite) return;
    let active = true;
    palSheet(connection, generation, sprite).then(
      (uri) => { if (active) setSheet({ sprite, uri }); },
      // not_found: the Pal changed and its event follows; unknown_method: an older desktop. Either way, the fallback.
      () => { if (active) setSheet({ sprite }); },
    );
    return () => { active = false; };
  }, [connection, generation, sprite]);

  const uri = sheet?.sprite === sprite ? sheet?.uri : undefined;
  if (!pal || !uri) return fallback;
  return <PalSprite key={uri} pal={pal} uri={uri} size={size} style={style}
    onError={() => setSheet({ sprite: pal.sprite })} />;
}

function PalSprite({ pal, uri, size, style, onError }: {
  pal: Pal; uri: string; size: number; style?: StyleProp<ViewStyle>; onError: () => void;
}) {
  const reduced = useReducedMotion();
  const row = reduced ? 0 : pal.row;
  const frames = pal.frames;
  const [frame, setFrame] = useState({ frames, column: 0 });
  // A new pose starts from its first column.
  const column = reduced || frame.frames !== frames ? 0 : frame.column;

  useEffect(() => {
    if (reduced) return;
    const timer = setTimeout(() => setFrame({ frames, column: (column + 1) % frames.length }), frames[column]);
    return () => clearTimeout(timer);
  }, [column, frames, reduced]);

  const scale = size / cellHeight;
  const width = cellWidth * scale;
  return (
    <View testID="pal-logo" accessible accessibilityRole="image" accessibilityLabel={palCopy().label(pal.name)}
      pointerEvents="none" style={style}>
      <View style={[local.cell, { width, height: size }]}>
        <Image source={{ uri }} resizeMode="stretch" onError={onError} style={[local.sheet, {
          width: width * columns, height: size * palRows[pal.version], left: -column * width, top: -row * size,
        }]} />
      </View>
    </View>
  );
}

const local = StyleSheet.create({
  cell: { overflow: 'hidden' },
  sheet: { position: 'absolute' },
});
