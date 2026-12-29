// Opt-in: the app's own QR reading, Connection and relay link against a running relay and Osdy Code Desktop.
//
//   RELAY_E2E_URL=ws://127.0.0.1:8787 RELAY_E2E_QR='osdy-remote://relay?…' npx jest src/relay/__tests__/endToEnd.test.ts
//
// Approve the phone on the desktop when it asks. The app only accepts a DNS name and only dials wss://, so this test
// (never the app) puts a DNS name in the QR and sends that name's socket to RELAY_E2E_URL.
import { Connection } from '../../connection';
import type { Results } from '../../protocol';
import { parsePairingQr } from '../../qr';
import { createRelayEndpoint } from '..';

const relayUrl = process.env.RELAY_E2E_URL;
const qrText = process.env.RELAY_E2E_QR;
const stand = 'relay.invalid';

(relayUrl && qrText ? test : test.skip)('pairs through a real relay with a real desktop and gets an answer', async () => {
  if (!/^ws:\/\/127\.0\.0\.1:\d+$/.test(relayUrl!)) throw new Error('RELAY_E2E_URL must be ws://127.0.0.1:<port>');
  const Socket = globalThis.WebSocket;
  globalThis.WebSocket = class extends Socket {
    constructor(url: string) {
      if (!url.startsWith(`wss://${stand}/`)) throw new Error('The app dialed something else');
      super(url.replace(`wss://${stand}`, relayUrl!));
    }
  } as typeof WebSocket;
  let connection: Connection | undefined;
  try {
    const parsed = parsePairingQr(qrText!.replace(/([?&]relay=)[^&]*/, `$1${stand}`));
    if (!parsed.ok || !('relay' in parsed.value)) throw new Error('RELAY_E2E_QR is not an internet pairing QR');
    const qr = parsed.value;
    const pair = await new Promise<Results['pair']>((resolve, reject) => {
      connection = new Connection({ relay: createRelayEndpoint(qr) },
        { pairing: { code: qr.code, device: { name: 'Relay end-to-end test', platform: 'android' } } }, {
          onPaired: (_token, result) => resolve(result),
          onStatus: (status) => { if (status.startsWith('closed')) reject(new Error(`Pairing ended: ${status}`)); },
        });
      connection.start();
    });
    // The token is a credential even here: print that it came, not its value.
    console.log('pair', JSON.stringify({ ...pair, token: `<${pair.token.length} characters>` }, null, 2));
    const agents = await connection!.request('list_agents');
    console.log('list_agents', JSON.stringify(agents, null, 2));
    expect(Array.isArray(agents.workspaces)).toBe(true);
  } finally {
    connection?.close();
    globalThis.WebSocket = Socket;
  }
}, 180_000);
