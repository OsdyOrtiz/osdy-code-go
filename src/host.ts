/** How the phone reaches a computer. */
export type Route = 'tailscale' | 'local' | 'relay';

/** For the IPv4 address of a direct computer. Tailscale gives addresses in 100.64.0.0/10. */
export function hostRoute(host: string): Exclude<Route, 'relay'> {
  const [first, second] = host.split('.').map(Number);
  return first === 100 && second >= 64 && second <= 127 ? 'tailscale' : 'local';
}

/** `<DNS name>[:port]`, never an address, scheme or path. A last label starting with a letter can't be read as an IP. */
export function isRelayHost(text: string): boolean {
  const [name, port, ...rest] = text.split(':');
  const labels = name.split('.');
  return !rest.length && (port === undefined || (/^[1-9][0-9]{0,4}$/.test(port) && Number(port) <= 65535)) &&
    name.length <= 253 && labels.length >= 2 && /^[A-Za-z]/.test(labels[labels.length - 1]) &&
    labels.every((label) => /^[A-Za-z0-9]([A-Za-z0-9-]{0,61}[A-Za-z0-9])?$/.test(label));
}
