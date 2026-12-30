import { useEffect, useSyncExternalStore } from 'react';
import { BackHandler, Text, View } from 'react-native';
import { appLock, subscribeAppLock, unlock, useAppLock } from '../appLock';
import { strings } from '../strings';
import { Button } from './Button';
import { Icon } from './Icon';
import { colors, font, spacing, themedStyles, typeSize } from './theme';

/** Opaque cover over whatever is on screen while the app is locked; the screens below keep their state. */
export function LockCover() {
  const { locked, noScreenLock } = useSyncExternalStore(subscribeAppLock, appLock);
  useEffect(() => {
    if (!locked) return;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      BackHandler.exitApp();
      return true;
    });
    return () => subscription.remove();
  }, [locked]);
  if (!locked) return null;
  return (
    <View testID="app-lock" accessibilityViewIsModal style={styles.cover}>
      <Icon name="shield" size={48} color={colors.accent} />
      <Text accessibilityRole="header" style={styles.title}>{strings.appLock.title}</Text>
      {noScreenLock && <Text accessibilityLiveRegion="polite" style={styles.note}>{strings.appLock.noScreenLock}</Text>}
      <Button variant="primary" title={strings.appLock.unlock} onPress={() => void unlock()} />
    </View>
  );
}

/** The app's lock: its cover, and the listener that locks and asks. Rendered once, above everything. */
export function AppLock() {
  useAppLock();
  return <LockCover />;
}

const styles = themedStyles(() => ({
  // Above the intro and any elevated surface.
  cover: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, zIndex: 1000, elevation: 1000,
    alignItems: 'center', justifyContent: 'center', gap: spacing.xl, padding: spacing.xxl, backgroundColor: colors.bg },
  title: { color: colors.fg, fontSize: typeSize.title, ...font.bold, textAlign: 'center' },
  note: { color: colors.muted, fontSize: typeSize.body, ...font.regular, textAlign: 'center' },
}));
