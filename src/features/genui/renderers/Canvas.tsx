import { useMemo, useState } from 'react';
import { Text, View } from 'react-native';
import { WebView, type WebViewMessageEvent } from 'react-native-webview';
import { colors, currentTheme, radii, themedStyles } from '../../../ui/theme';
import { genuiCopy } from '../copy';
import { look, svgBackground } from '../look';
import { mermaidHtml, svgHtml, type WebTheme } from '../mermaid';
import { mermaidScript } from '../mermaidScript';

const MIN_HEIGHT = 120;
const MAX_HEIGHT = 640;
const START_HEIGHT = 240;

const webTheme = (): WebTheme => ({
  light: currentTheme().light, background: colors.surface, foreground: colors.fg, muted: colors.muted,
  border: colors.border, accent: colors.accent, raised: colors.raised,
});

const nonce = () => Array.from({ length: 4 }, () => Math.random().toString(36).slice(2, 10)).join('');

/** A size report from the page; anything else is ignored. */
function reportedHeight(data: string): number | undefined {
  try {
    const message: unknown = JSON.parse(data);
    if (message && typeof message === 'object' && 'type' in message && message.type === 'size' && 'height' in message &&
      typeof message.height === 'number' && Number.isFinite(message.height)) return message.height;
  } catch {
    // Not a report.
  }
  return undefined;
}

/**
 * A canvas kind drawn by the desktop: its SVG (preferred, diagram only) or its Mermaid with the bundled Mermaid, in a
 * WebView with no network and no navigation, the app's theme, pinch zoom, and the height its page reports.
 */
export function CanvasView({ svg, mermaid }: { svg?: string; mermaid?: string }) {
  const t = genuiCopy();
  const [height, setHeight] = useState(START_HEIGHT);
  const [failed, setFailed] = useState(false);
  const themeKey = JSON.stringify([webTheme(), svgBackground()]);
  const html = useMemo(() => {
    const page = { theme: (JSON.parse(themeKey) as [WebTheme, string])[0], nonce: nonce() };
    // The desktop draws its SVG in light colors.
    if (svg) return svgHtml({ svg, ...page, theme: { ...page.theme, light: true, background: svgBackground() } });
    if (mermaid) return mermaidHtml({ source: mermaid, script: mermaidScript(), ...page });
    return undefined;
  }, [svg, mermaid, themeKey]);
  if (!html) return <Text style={look.faint}>{t.noDrawing}</Text>;

  function onMessage({ nativeEvent }: WebViewMessageEvent) {
    const reported = reportedHeight(nativeEvent.data);
    if (reported !== undefined) setHeight(Math.min(MAX_HEIGHT, Math.max(MIN_HEIGHT, Math.ceil(reported))));
    else if (nativeEvent.data.includes('"error"')) setFailed(true);
  }

  return (
    <View style={styles.frame}>
      <WebView
        source={{ html }}
        style={[styles.web, { height }]}
        // Every navigation reaches the handler below (none open outside the app), which keeps the page where it is.
        originWhitelist={['*']}
        onShouldStartLoadWithRequest={({ url }) => url.startsWith('about:') || url.startsWith('data:')}
        javaScriptEnabled
        domStorageEnabled={false}
        incognito
        cacheEnabled={false}
        allowFileAccess={false}
        allowsLinkPreview={false}
        setSupportMultipleWindows={false}
        javaScriptCanOpenWindowsAutomatically={false}
        scalesPageToFit
        setBuiltInZoomControls
        setDisplayZoomControls={false}
        nestedScrollEnabled
        onMessage={onMessage}
      />
      {failed && <Text style={look.faint}>{t.drawFailed}</Text>}
    </View>
  );
}

const styles = themedStyles(() => ({
  frame: { borderRadius: radii.well, overflow: 'hidden', gap: 4 },
  web: { width: '100%', backgroundColor: colors.surface },
}));
