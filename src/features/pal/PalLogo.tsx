import { useEffect, useState, type ReactNode } from 'react';
import { Image, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import type { Connection } from '../../connection';
import type { Pal, PalChoice } from '../../protocol';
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
  const { uri, onError } = usePalSheet(connection, pal?.sprite);
  if (!pal || !uri) return fallback;
  return <PalSprite key={uri} pal={pal} uri={uri} size={size} style={style} onError={onError} />;
}

/** A catalog thumbnail is always the first idle cell; it does not represent the live Pal. */
export function PalPreview({ preview, connection, size, fallback }: {
  preview: PalChoice['preview']; connection: Connection; size: number; fallback: ReactNode;
}) {
  const { uri, onError } = usePalSheet(connection, preview?.sprite);
  if (!preview || !uri) return fallback;
  return <SpriteCell version={preview.version} uri={uri} size={size} row={0} column={0} onError={onError} />;
}

function usePalSheet(connection: Connection, sprite: string | undefined) {
  const generation = connection.generation;
  const [sheet, setSheet] = useState<{ sprite: string; uri?: string }>();

  useEffect(() => {
    if (!sprite) return;
    let active = true;
    palSheet(connection, generation, sprite).then(
      (uri) => { if (active) setSheet({ sprite, uri }); },
      // A missing sheet or an older desktop leaves the fallback in place.
      () => { if (active) setSheet({ sprite }); },
    );
    return () => { active = false; };
  }, [connection, generation, sprite]);

  return {
    uri: sheet?.sprite === sprite ? sheet?.uri : undefined,
    onError: () => { if (sprite) setSheet({ sprite }); },
  };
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

  return (
    <View testID="pal-logo" accessible accessibilityRole="image" accessibilityLabel={palCopy().label(pal.name)}
      pointerEvents="none" style={style}>
      <SpriteCell version={pal.version} uri={uri} size={size} row={row} column={column} onError={onError} />
    </View>
  );
}

function SpriteCell({ version, uri, size, row, column, onError }: {
  version: Pal['version']; uri: string; size: number; row: number; column: number; onError: () => void;
}) {
  const width = cellWidth * size / cellHeight;
  return (
    <View style={[local.cell, { width, height: size }]}>
      <Image source={{ uri }} resizeMode="stretch" onError={onError} style={[local.sheet, {
        width: width * columns, height: size * palRows[version], left: -column * width, top: -row * size,
      }]} />
    </View>
  );
}

const local = StyleSheet.create({
  cell: { overflow: 'hidden' },
  sheet: { position: 'absolute' },
});
