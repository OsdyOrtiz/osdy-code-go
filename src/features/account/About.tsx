import { useEffect, useState } from 'react';
import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import type { DesktopInfo } from '../../protocol';
import { Icon } from '../../ui/Icon';
import { colors, font, radii, spacing, themedStyles, typeSize } from '../../ui/theme';
import { accountCopy } from './copy';

const repository = 'https://github.com/OsdyOrtiz/osdy-code-go';
const author = 'Osdy Ortiz';

export function About({ desktop }: { desktop?: DesktopInfo }) {
  const t = accountCopy().about;
  const [config, setConfig] = useState<typeof import('expo-constants')['default']['expoConfig']>(null);
  useEffect(() => {
    let active = true;
    // Lazy require, as in the app's update check: Jest's VM cannot run dynamic import.
    void Promise.resolve().then(() => {
      const { default: Constants } = require('expo-constants') as typeof import('expo-constants');
      if (active) setConfig(Constants.expoConfig);
    }).catch(() => {});
    return () => { active = false; };
  }, []);

  const version = config?.version;
  const build = config?.android?.versionCode;
  const rows = [
    [t.version, version ? (build === undefined ? version : t.versionWithBuild(version, build)) : t.versionUnavailable],
    [t.license, 'MIT'],
    [t.author, author],
    [t.desktop, desktop ? `${desktop.name} ${desktop.version}` : t.notConnected],
  ];
  const links = [
    [t.repository, repository],
    [t.issues, `${repository}/issues`],
    [t.license, `${repository}/blob/main/LICENSE`],
    [t.website, 'https://landing-osdy.vercel.app/'],
    ['Osdy Code Desktop', 'https://github.com/OsdyOrtiz/osdy-code-desktop'],
  ];
  return <View style={styles.content}>
    <View style={styles.card}>
      <Text accessibilityRole="header" style={styles.title}>Osdy Code Go</Text>
      <Text style={styles.note}>{t.description}</Text>
      <View>
        {rows.map(([label, value]) => (
          <View key={label} style={styles.row}>
            <Text style={[styles.note, styles.column]}>{label}</Text>
            <Text style={[styles.value, styles.column]}>{value}</Text>
          </View>
        ))}
      </View>
      <View style={styles.links}>
        {links.map(([label, url]) => <AboutLink key={url} label={label} url={url} />)}
      </View>
    </View>
    <View style={styles.card}>
      <Text accessibilityRole="header" style={styles.title}>{author}</Text>
      <Text style={styles.note}>{t.authorRole}</Text>
      <View style={styles.motto}>
        <Icon name="heart" size={14} color={colors.danger} />
        <Text style={[styles.note, styles.column]}>Conocimiento de Senior, Corazón de Junior</Text>
      </View>
    </View>
    <View style={styles.card}>
      <Text accessibilityRole="header" style={styles.title}>{t.thirdParty}</Text>
      <Text style={styles.note}>{t.thirdPartyNote}</Text>
      <View style={styles.links}>
        <AboutLink label="package.json" url={`${repository}/blob/main/package.json`} />
      </View>
    </View>
  </View>;
}

function AboutLink({ label, url }: { label: string; url: string }) {
  return <Pressable accessibilityRole="link" onPress={() => { void Linking.openURL(url).catch(() => {}); }}
    style={({ pressed }) => [styles.link, pressed && styles.pressed]}>
    <Text style={styles.linkLabel}>{label}</Text>
  </Pressable>;
}

const styles = themedStyles(() => ({
  content: { gap: spacing.lg },
  card: { gap: spacing.md, padding: spacing.lg, borderWidth: 1, borderColor: colors.border,
    borderRadius: radii.pane, backgroundColor: colors.surface },
  title: { color: colors.fg, fontSize: typeSize.title, ...font.bold },
  note: { color: colors.muted, fontSize: typeSize.label, ...font.regular },
  row: { flexDirection: 'row', justifyContent: 'space-between', gap: spacing.lg, paddingVertical: spacing.md,
    borderTopWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
  column: { flex: 1 },
  value: { color: colors.fg, fontSize: typeSize.label, ...font.semibold, textAlign: 'right' },
  motto: { flexDirection: 'row', gap: spacing.sm, alignItems: 'center' },
  links: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  link: { minWidth: 44, minHeight: 44, justifyContent: 'center', paddingHorizontal: spacing.md,
    borderRadius: radii.well, backgroundColor: colors.raised },
  linkLabel: { color: colors.accent, fontSize: typeSize.label, ...font.semibold },
  pressed: { backgroundColor: colors.hover },
}));
