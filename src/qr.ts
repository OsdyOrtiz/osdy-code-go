import { PROTOCOL_VERSION } from './protocol';

export type PairingQr = { host: string; port: number; name: string; code: string };
export type QrFailure = 'not_osdy' | 'unsupported_version' | 'malformed';
type QrResult = { ok: true; value: PairingQr } | { ok: false; reason: QrFailure };

export function parsePairingQr(text: string): QrResult {
  const prefix = 'osdy-remote://pair';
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
  if (version !== String(PROTOCOL_VERSION)) return { ok: false, reason: 'unsupported_version' };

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
      !name?.trim() || code?.length !== 43 || /[^A-Za-z0-9_-]/.test(code)) {
    return malformed;
  }
  return { ok: true, value: { host, port, name, code } };
}
