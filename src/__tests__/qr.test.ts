import { parsePairingQr } from '../qr';

const CODE = 'q0mDlR6s9b8pX3m1Zk7Vt2Hc4Yw5Nf6Ja0Lr8Ue9Gi_'; // 43 base64url chars = 32 bytes

const url = (query: string) => `osdy-remote://pair?${query}`;

describe('parsePairingQr', () => {
  it('reads the example from the protocol doc', () => {
    const result = parsePairingQr(
      url(`v=1&host=100.101.102.103&port=47615&name=Osdy%E2%80%99s%20MacBook&code=${CODE}`),
    );
    expect(result).toEqual({
      ok: true,
      value: { host: '100.101.102.103', port: 47615, name: 'Osdy’s MacBook', code: CODE },
    });
  });

  it('accepts the fields in any order', () => {
    const result = parsePairingQr(url(`code=${CODE}&name=Mac&port=1&host=100.64.0.1&v=1`));
    expect(result).toEqual({
      ok: true,
      value: { host: '100.64.0.1', port: 1, name: 'Mac', code: CODE },
    });
  });

  it('rejects a QR that is not an Osdy Code pairing QR', () => {
    expect(parsePairingQr('https://example.com/?v=1')).toEqual({ ok: false, reason: 'not_osdy' });
    expect(parsePairingQr(`osdy-remote://other?v=1&code=${CODE}`)).toEqual({
      ok: false,
      reason: 'not_osdy',
    });
  });

  it('asks for an update when the desktop speaks another protocol version', () => {
    expect(
      parsePairingQr(url(`v=2&host=100.64.0.1&port=47615&name=Mac&code=${CODE}`)),
    ).toEqual({ ok: false, reason: 'unsupported_version' });
  });

  it.each([
    ['missing host', `v=1&port=47615&name=Mac&code=${CODE}`],
    ['host not IPv4', `v=1&host=mac.local&port=47615&name=Mac&code=${CODE}`],
    ['host octet over 255', `v=1&host=100.64.0.256&port=47615&name=Mac&code=${CODE}`],
    ['missing port', `v=1&host=100.64.0.1&name=Mac&code=${CODE}`],
    ['port 0', `v=1&host=100.64.0.1&port=0&name=Mac&code=${CODE}`],
    ['port over 65535', `v=1&host=100.64.0.1&port=65536&name=Mac&code=${CODE}`],
    ['port not a number', `v=1&host=100.64.0.1&port=47a&name=Mac&code=${CODE}`],
    ['missing name', `v=1&host=100.64.0.1&port=47615&code=${CODE}`],
    ['missing code', `v=1&host=100.64.0.1&port=47615&name=Mac`],
    ['code too short', `v=1&host=100.64.0.1&port=47615&name=Mac&code=${CODE.slice(1)}`],
    ['code with padding', `v=1&host=100.64.0.1&port=47615&name=Mac&code=${CODE.slice(1)}=`],
    ['bad percent-encoding', `v=1&host=100.64.0.1&port=47615&name=%E2%80&code=${CODE}`],
  ])('rejects a malformed QR: %s', (_case, query) => {
    expect(parsePairingQr(url(query))).toEqual({ ok: false, reason: 'malformed' });
  });
});

const ROUTE = '3b6a27bcceb6a42d62a3a8d02a6f0d73653215771de243a63ac048a18b59da29';
const KEY = 'pQ0s2Bv8XyZ1mN4kL7jH5gF3dS6aP9oI2uY8tR4eW1A'; // canonical: the last char carries no extra bits
const INVITE = 'Zm9vYmFyYmF6cXV4cXV1eGZvb2JhcmJhenF1eHF1dXg';
const relay = (query: string) => `osdy-remote://relay?${query}`;
const relayFields = `v=1&relay=relay.example.com&route=${ROUTE}&key=${KEY}&invite=${INVITE}&code=${CODE}`;
const withRelay = (host: string) => relayFields.replace('relay.example.com', encodeURIComponent(host));
const relayQr = { relay: 'relay.example.com', route: ROUTE, key: KEY, invite: INVITE, code: CODE };

describe('parsePairingQr with an internet relay QR', () => {
  it('reads its fields, in any order', () => {
    expect(parsePairingQr(relay(relayFields))).toEqual({ ok: true, value: relayQr });
    expect(parsePairingQr(relay(relayFields.split('&').reverse().join('&')))).toEqual({ ok: true, value: relayQr });
  });

  it.each(['osdy-relay.someone.workers.dev', 'relay.example.com:8443', 'xn--bcher-kva.example:1', 'a.b:65535'])(
    'accepts the relay host %s', (host) => {
      expect(parsePairingQr(relay(withRelay(host)))).toEqual({ ok: true, value: { ...relayQr, relay: host } });
    });

  it.each([
    '', '127.0.0.1', '127.0.0.1:8787', '100.64.0.1', '1.2', '1.0x7f', '[::1]', '::1', 'localhost', 'localhost:8787',
    'wss://relay.example.com', 'https://relay.example.com', 'relay.example.com/', 'relay.example.com/v1', 'relay.example.com?x',
    'relay.example.com#x', 'user@relay.example.com', 'relay.example.com:', 'relay.example.com:0', 'relay.example.com:65536',
    'relay.example.com:080', 'relay.example.com:1:2', 'relay.example.com.', '.example.com', '-a.example.com', 'a-.example.com',
    'relay example.com', 'relay.example.com\n', 'relay.exámple.com', `${'a'.repeat(64)}.com`, `${'a.'.repeat(126)}com`,
  ])('refuses the relay host %j', (host) => {
    expect(parsePairingQr(relay(withRelay(host)))).toEqual({ ok: false, reason: 'malformed' });
  });

  it('asks for an update for another relay version', () => {
    expect(parsePairingQr(relay(relayFields.replace('v=1', 'v=2')))).toEqual({ ok: false, reason: 'unsupported_version' });
  });

  it.each([
    ['no query', ''],
    ['missing relay', relayFields.replace('relay=relay.example.com&', '')],
    ['missing route', relayFields.replace(`route=${ROUTE}&`, '')],
    ['uppercase route', relayFields.replace(ROUTE, ROUTE.toUpperCase())],
    ['short route', relayFields.replace(ROUTE, ROUTE.slice(2))],
    ['missing key', relayFields.replace(`key=${KEY}&`, '')],
    ['short key', relayFields.replace(KEY, KEY.slice(1))],
    ['padded key', relayFields.replace(KEY, `${KEY.slice(1)}=`)],
    ['noncanonical key', relayFields.replace(KEY, `${KEY.slice(0, -1)}B`)],
    ['missing invite', relayFields.replace(`invite=${INVITE}&`, '')],
    ['noncanonical invite', relayFields.replace(INVITE, `${INVITE.slice(0, -1)}h`)],
    ['missing code', relayFields.replace(`&code=${CODE}`, '')],
    ['short code', relayFields.replace(CODE, CODE.slice(1))],
    ['duplicate field', `${relayFields}&relay=other.example.com`],
    ['another address', `${relayFields}&host=100.64.0.1&port=47615`],
    ['fragment', `${relayFields}#x`],
  ])('rejects a malformed relay QR: %s', (_case, query) => {
    expect(parsePairingQr(query ? relay(query) : 'osdy-remote://relay')).toEqual({ ok: false, reason: 'malformed' });
  });
});
