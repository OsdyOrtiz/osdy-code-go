import { isRelayHost } from './host';
import { PROTOCOL_VERSION } from './protocol';
import { decodeKey, isRoute } from './relay/keys';

export type PairingQr = { host: string; port: number; name: string; code: string };
/** `osdy-remote://relay`: the relay's host, the Desktop's route and Noise key, the phone's admission seed and the pairing code. */
export type RelayQr = { relay: string; route: string; key: string; invite: string; code: string };
export type QrFailure = 'not_osdy' | 'unsupported_version' | 'malformed';
type QrResult = { ok: true; value: PairingQr | RelayQr } | { ok: false; reason: QrFailure };

const RELAY_VERSION = 1;
const RELAY_FIELDS = ['v', 'relay', 'route', 'key', 'invite', 'code'];
const isCode = (value: string | undefined): value is string => value?.length === 43 && !/[^A-Za-z0-9_-]/.test(value);

export function parsePairingQr(text: string): QrResult {
  const isRelay = text.startsWith('osdy-remote://relay');
  const prefix = isRelay ? 'osdy-remote://relay' : 'osdy-remote://pair';
  const malformed = { ok: false, reason: 'malformed' } as const;
  if (text === prefix) return malformed;
  if (!text.startsWith(prefix + '?')) return { ok: false, reason: 'not_osdy' };

  // React Native's URL does not provide searchParams.
  const fields = new Map<string, string>();
  const query = text.slice(prefix.length + 1);
  if (query.includes('#')) return malformed;
  try {
    for (const field of query.split('&')) {
      const separator = field.indexOf('=');
      if (separator < 1) return malformed;
      const key = decodeURIComponent(field.slice(0, separator));
      if (fields.has(key)) return malformed;
      fields.set(key, decodeURIComponent(field.slice(separator + 1)));
    }
  } catch {
    return malformed;
  }

  const version = fields.get('v');
  if (!version || /[^0-9]/.test(version)) return malformed;
  if (version !== String(isRelay ? RELAY_VERSION : PROTOCOL_VERSION)) return { ok: false, reason: 'unsupported_version' };

  if (isRelay) {
    // Nothing else belongs here: another field could name a second address.
    if ([...fields.keys()].some((field) => !RELAY_FIELDS.includes(field))) return malformed;
    const [relay, route, key, invite] = ['relay', 'route', 'key', 'invite'].map((field) => fields.get(field) ?? '');
    const code = fields.get('code');
    if (!isRelayHost(relay) || !isRoute(route) || !decodeKey(key) || !decodeKey(invite) || !isCode(code)) return malformed;
    return { ok: true, value: { relay, route, key, invite, code } };
  }

  const host = fields.get('host');
  const octets = host?.split('.');
  if (!host || octets?.length !== 4 ||
      octets.some((octet) => !/^(0|[1-9][0-9]{0,2})$/.test(octet) || /\s/.test(octet) || Number(octet) > 255)) {
    return malformed;
  }

  const portText = fields.get('port');
  const port = Number(portText);
  const name = fields.get('name');
  const code = fields.get('code');
  if (!portText || /[^0-9]/.test(portText) || port < 1 || port > 65535 ||
      !name?.trim() || !isCode(code)) {
    return malformed;
  }
  return { ok: true, value: { host, port, name, code } };
}
