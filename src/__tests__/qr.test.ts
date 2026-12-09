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
