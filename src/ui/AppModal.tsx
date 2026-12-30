import { useSyncExternalStore } from 'react';
import { BackHandler, Modal, StyleSheet, View, type ModalProps } from 'react-native';
import { appLock, subscribeAppLock } from '../appLock';
import { LockCover } from './LockCover';

/** Every modal of the app: a native modal draws over the app's own lock cover, so it carries one too. */
export function AppModal({ children, onRequestClose, ...props }: ModalProps) {
  const { locked } = useSyncExternalStore(subscribeAppLock, appLock);
  return (
    <Modal {...props} onRequestClose={locked ? () => BackHandler.exitApp() : onRequestClose}>
      <View style={styles.fill} accessibilityElementsHidden={locked}
        importantForAccessibility={locked ? 'no-hide-descendants' : 'auto'}>{children}</View>
      <LockCover />
    </Modal>
  );
}

const styles = StyleSheet.create({ fill: { flex: 1 } });
