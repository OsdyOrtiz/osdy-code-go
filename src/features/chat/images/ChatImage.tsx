import { createContext, useContext, useEffect, useEffectEvent, useMemo, useState, type ReactNode } from 'react';
import { Image, Pressable, StyleSheet, Text, View, type ImageLoadEvent } from 'react-native';
import { RemoteError, type Connection } from '../../../connection';
import type { ImageRef } from '../../../protocol';
import { alpha } from '../../../ui/palette';
import { Spinner } from '../../../ui/Spinner';
import { colors, font, radii, spacing, themedStyles } from '../../../ui/theme';
import { chatCopy } from '../copy';
import { ChatIcon } from '../icons';
import { imageKey, servable, transcriptImage, type ImageSource } from './download';
import { feedback } from '../../../feedback';
import { Touch } from '../../../ui/Touch';
import { AppModal } from '../../../ui/AppModal';

// The desktop's picture height cap (session/view.rs: a screenshot at most 360 high).
const MAX_HEIGHT = 360;
const MAX_IMAGES = 8;

type Images = { connection: Connection; generation: number; agentId: string };
const ImagesContext = createContext<Images | null>(null);

/** Where the chat's images come from: this agent's conversation on this connection. */
export function ChatImagesProvider({ connection, generation, agentId, children }: Images & { children: ReactNode }) {
  const value = useMemo(() => ({ connection, generation, agentId }), [connection, generation, agentId]);
  return <ImagesContext.Provider value={value}>{children}</ImagesContext.Provider>;
}

/** The well-formed references of an item's `images`, at most 8; anything else is left out. */
export function imageRefs(item: { images?: unknown }): ImageRef[] {
  if (!Array.isArray(item.images)) return [];
  return item.images.filter((ref): ref is ImageRef => !!ref && typeof ref === 'object' &&
    typeof ref.id === 'string' && /^[0-9a-f]{64}$/.test(ref.id) && typeof ref.mime === 'string' &&
    Number.isSafeInteger(ref.size) && ref.size > 0).slice(0, MAX_IMAGES);
}

type Loaded = { status: 'loading' } | { status: 'ready'; uri: string } | { status: 'failed'; outdated: boolean };

/** Loads an image while the caller is mounted; the download is shared and cached, so a re-render asks nothing again. */
function useImage(source: ImageSource): Loaded {
  const images = useContext(ImagesContext);
  const key = images && servable(source) ? `${images.generation}\n${imageKey(images.agentId, source)}` : undefined;
  const [state, setState] = useState<{ key: string; loaded: Loaded }>();
  const load = useEffectEvent((key: string) => {
    if (!images) return;
    let active = true;
    const { promise, release } = transcriptImage(images.connection, images.generation, images.agentId, source);
    promise.then(
      (uri) => { if (active) setState({ key, loaded: { status: 'ready', uri } }); },
      (error: unknown) => {
        if (active) setState({ key, loaded: { status: 'failed', outdated: error instanceof RemoteError && error.code === 'unknown_method' } });
      },
    );
    return () => { active = false; release(); };
  });
  useEffect(() => {
    // The key names the source and where it comes from, independent of object identity.
    if (key) return load(key);
  }, [key]);
  if (!key) return { status: 'failed', outdated: false };
  return state?.key === key ? state.loaded : { status: 'loading' };
}

/** A loaded picture: its own aspect ratio, the width it has room for, at most 360 high. */
function Picture({ uri, label, onError }: { uri: string; label: string; onError: () => void }) {
  const [size, setSize] = useState<{ width: number; height: number }>();
  const onLoad = ({ nativeEvent: { source } }: ImageLoadEvent) => {
    if (source.width > 0 && source.height > 0) setSize({ width: source.width, height: source.height });
  };
  return <Image accessibilityLabel={label} source={{ uri }} resizeMode="contain" onLoad={onLoad} onError={onError}
    style={[styles.picture, size && { aspectRatio: size.width / size.height, maxWidth: size.width }]} />;
}

function Unavailable({ outdated }: { outdated: boolean }) {
  const copy = chatCopy();
  return (
    <View style={styles.unavailable}>
      <ChatIcon name="alert" size={14} color={colors.faint} />
      <Text style={styles.unavailableText}>{outdated ? copy.imageOutdated : copy.imageUnavailable}</Text>
    </View>
  );
}

/** A user message's images: numbered tiles that open the picture full screen. */
export function ImageTiles({ images }: { images: ImageRef[] }) {
  const [viewing, setViewing] = useState<{ uri: string; label: string }>();
  return (
    <View style={styles.tiles}>
      {images.map((image, index) => <Tile key={index} image={image} number={index + 1} onOpen={setViewing} />)}
      {viewing && <ImageViewer {...viewing} onClose={() => setViewing(undefined)} />}
    </View>
  );
}

function Tile({ image, number, onOpen }: { image: ImageRef; number: number; onOpen: (picture: { uri: string; label: string }) => void }) {
  const loaded = useImage({ image });
  const [broken, setBroken] = useState(false);
  const label = chatCopy().imageNumber(number);
  const uri = loaded.status === 'ready' && !broken ? loaded.uri : undefined;
  return (
    <Pressable accessibilityRole="imagebutton" accessibilityLabel={label} accessibilityState={{ disabled: !uri }}
      onPress={() => {
        if (!uri) return;
        onOpen({ uri, label });
        // S1: a light tap only when the image opens.
        feedback('tap');
      }} style={({ pressed }) => [styles.tile, pressed && styles.pressed]}>
      {uri ? <Image source={{ uri }} resizeMode="cover" onError={() => setBroken(true)} style={styles.tileImage} /> :
        loaded.status === 'loading' ? <Spinner size={16} /> :
        <Unavailable outdated={loaded.status === 'failed' && loaded.outdated} />}
      <Text style={styles.badge}>{number}</Text>
    </Pressable>
  );
}

/** A tool result's images, whole, inside its card. */
export function ToolImages({ images }: { images: ImageRef[] }) {
  return <View style={styles.column}>{images.map((image, index) => <ToolImage key={index} image={image} number={index + 1} />)}</View>;
}

function ToolImage({ image, number }: { image: ImageRef; number: number }) {
  const loaded = useImage({ image });
  const [broken, setBroken] = useState(false);
  const label = chatCopy().imageNumber(number);
  if (loaded.status === 'ready' && !broken) return <Picture uri={loaded.uri} label={label} onError={() => setBroken(true)} />;
  if (loaded.status === 'loading') {
    return <View accessible accessibilityLabel={chatCopy().imageLoading} style={styles.loading}><Spinner size={16} /></View>;
  }
  return <Unavailable outdated={loaded.status === 'failed' && loaded.outdated} />;
}

/**
 * An answer's Markdown image, loaded by its source from the agent's folder. An `http(s)` source, one the desktop
 * can't serve, or one that won't decode shows its alt text instead.
 */
export function MarkdownPicture({ src, alt }: { src: string; alt: string }) {
  const loaded = useImage({ src });
  const [broken, setBroken] = useState(false);
  const copy = chatCopy();
  const label = copy.image(alt);
  if (loaded.status === 'ready' && !broken) return <Picture uri={loaded.uri} label={label} onError={() => setBroken(true)} />;
  return (
    <View accessible accessibilityRole="image" accessibilityLabel={label} style={styles.alt}>
      {loaded.status === 'loading' ? <Spinner size={14} /> : <ChatIcon name="file" size={14} color={colors.faint} />}
      <View style={styles.altBody}>
        <Text style={styles.altText}>{label}</Text>
        {loaded.status === 'failed' && loaded.outdated && <Text style={styles.unavailableText}>{copy.imageOutdated}</Text>}
      </View>
    </View>
  );
}

/** The picture full screen over the theme's window color, closed by a 44 dp button or the back gesture. */
function ImageViewer({ uri, label, onClose }: { uri: string; label: string; onClose: () => void }) {
  return (
    <AppModal visible animationType="fade" supportedOrientations={['portrait', 'landscape']} onRequestClose={onClose}>
      {/* Android lays a Modal out below the status bar; iOS waits for a test device. */}
      <View style={styles.viewer}>
        <Touch accessibilityRole="button" accessibilityLabel={chatCopy().closeImage} onPress={onClose}
          style={({ pressed }) => [styles.close, pressed && styles.pressed]}>
          <ChatIcon name="x" size={20} color={colors.fg} />
        </Touch>
        <Image accessibilityLabel={label} source={{ uri }} resizeMode="contain" style={styles.full} />
      </View>
    </AppModal>
  );
}

const styles = themedStyles(() => ({
  column: { gap: spacing.md },
  pressed: { opacity: 0.8 },
  picture: { width: '100%', maxHeight: MAX_HEIGHT, aspectRatio: 16 / 9, alignSelf: 'flex-start', borderRadius: radii.well },
  loading: { height: 120, alignItems: 'center', justifyContent: 'center', borderRadius: radii.well, backgroundColor: colors.well },
  unavailable: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, padding: spacing.sm, flexShrink: 1 },
  unavailableText: { flexShrink: 1, color: colors.faint, ...font.regular, fontSize: 11 },
  // The desktop's sent-image tiles (view.rs image_tile) at a size two fit side by side in the bubble.
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md },
  tile: { width: 128, height: 96, minHeight: 44, alignItems: 'center', justifyContent: 'center', overflow: 'hidden',
    borderRadius: radii.well, backgroundColor: colors.well, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
  tileImage: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 },
  badge: { position: 'absolute', top: spacing.xs, left: spacing.xs, minWidth: 18, textAlign: 'center', overflow: 'hidden',
    borderRadius: radii.pill, paddingHorizontal: spacing.xs, backgroundColor: alpha(colors.bg, 0.8), color: colors.fg,
    ...font.semibold, fontSize: 11 },
  alt: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, alignSelf: 'flex-start', minHeight: 44,
    paddingHorizontal: spacing.lg, borderRadius: radii.well, backgroundColor: colors.well,
    borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
  altBody: { flexShrink: 1, gap: 2 },
  altText: { color: colors.muted, ...font.italic, fontSize: 13 },
  viewer: { flex: 1, backgroundColor: colors.window, padding: spacing.lg, gap: spacing.lg },
  full: { flex: 1, width: '100%' },
  close: { alignSelf: 'flex-end', minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center',
    borderRadius: radii.pill, backgroundColor: colors.surface },
}));
