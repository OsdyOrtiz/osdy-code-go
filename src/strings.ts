import type { ConnectionStatus } from './connection';
import type { QrFailure } from './qr';

const update = 'Update Osdy Code Go.';

export const strings = {
  title: 'Osdy Code Go',
  desktops: 'Desktops',
  loading: 'Loading saved desktops…',
  empty: 'No desktops paired yet.',
  pair: 'Pair a desktop',
  forget: 'Forget',
  scan: 'Scan the pairing QR',
  scanHint: 'Open Remote access on your desktop and show its pairing QR.',
  cameraLoading: 'Checking camera permission…',
  cameraPermission: 'Allow camera access to scan the pairing QR.',
  cameraDenied: 'Allow camera access in your phone’s settings, then try again.',
  allowCamera: 'Allow camera',
  cameraFailed: 'Could not open the camera.',
  scanAgain: 'Scan again',
  cancel: 'Cancel',
  confirm: (name: string) => 'Confirm this phone on ' + name,
  saving: 'Saving desktop…',
  loadFailed: 'Could not load saved desktops.',
  saveFailed: 'Could not save the desktop. Scan a new QR to pair again.',
  forgetFailed: 'Could not forget the desktop.',
  deviceFallback: 'Android phone',
  qrError: {
    not_osdy: 'This is not an Osdy Code pairing QR.',
    unsupported_version: update,
    malformed: 'This pairing QR is invalid. Show a new QR on the desktop.',
  } satisfies Record<QrFailure, string>,
  status: {
    connecting: 'Connecting…',
    connected: 'Connected',
    waiting: 'Waiting to reconnect…',
    closed: 'Not connected',
    'closed:revoked': 'This phone was removed on the desktop. Pair again.',
    'closed:pairing_failed': 'Pairing was refused or the code expired. Scan a new QR.',
    'closed:unsupported_protocol': update,
  } satisfies Record<ConnectionStatus, string>,
};
