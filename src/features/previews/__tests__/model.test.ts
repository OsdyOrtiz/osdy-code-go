import { RemoteError } from '../../../connection';
import { setLanguage } from '../../../strings';
import { isOpened, isPreviews, previewLabel, previewProblem } from '../model';

afterEach(() => setLanguage('es'));

test('labels a preview by host:port and path, without scheme, query or a root slash', () => {
  expect(previewLabel('http://localhost:5173/')).toBe('localhost:5173');
  expect(previewLabel('http://localhost:5173')).toBe('localhost:5173');
  expect(previewLabel('http://127.0.0.1:3000/admin/users?tab=1#top')).toBe('127.0.0.1:3000/admin/users');
  expect(previewLabel('http://[::1]:8080/docs/')).toBe('[::1]:8080/docs/');
  expect(previewLabel('not a url')).toBe('not a url');
});

test('accepts the desktop shapes and ignores unknown fields', () => {
  expect(isPreviews({ previews: [{ id: 'p1', url: 'http://localhost:5173/', title: 'x' }], extra: 1 })).toBe(true);
  expect(isPreviews({ previews: [] })).toBe(true);
  expect(isPreviews({ previews: [{ id: '', url: 'http://localhost/' }] })).toBe(false);
  expect(isPreviews({ previews: [{ id: 'p1' }] })).toBe(false);
  expect(isPreviews({})).toBe(false);
  expect(isOpened({ url: 'http://100.1.2.3:5000/__osdy_preview?token=t&next=%2F' })).toBe(true);
  expect(isOpened({ url: '' })).toBe(false);
  expect(isOpened(null)).toBe(false);
});

test('a computer reached over the internet says previews are unavailable, in the app language', () => {
  const refused = new RemoteError('unsupported', 'Previews are not available over Relay');
  const spanish = { text: 'Las vistas previas no están disponibles por internet. Usá Tailscale o la red local para abrirlas.' };
  expect(previewProblem(refused, 'open')).toEqual(spanish);
  expect(previewProblem(refused, 'list')).toEqual(spanish);
  setLanguage('en');
  expect(previewProblem(refused, 'open'))
    .toEqual({ text: 'Previews are not available over the internet. Use Tailscale or the local network to open them.' });
});

test('maps errors: old desktop, dev server down with its message, missing agent or preview, anything else', () => {
  expect(previewProblem(new RemoteError('unknown_method'), 'list')).toBe('outdated');
  expect(previewProblem(new RemoteError('unknown_method'), 'open')).toBe('outdated');
  expect(previewProblem(new RemoteError('not_ready', 'The dev server is not running'), 'open'))
    .toEqual({ text: 'The dev server is not running' });
  expect(previewProblem(new RemoteError('not_found', 'No preview p1'), 'open'))
    .toEqual({ text: 'Esta vista previa ya no está disponible. Actualiza la lista.' });
  expect(previewProblem(new RemoteError('not_found', 'No agent a3'), 'list'))
    .toEqual({ text: 'Este agente ya no está en el escritorio.' });
  expect(previewProblem(new RemoteError('disconnected'), 'list')).toEqual({ text: 'No se pudieron leer las vistas previas.' });
  expect(previewProblem(new Error('boom'), 'open')).toEqual({ text: 'No se pudo abrir la vista previa.' });
  setLanguage('en');
  expect(previewProblem(new RemoteError('not_found'), 'open'))
    .toEqual({ text: 'This preview is no longer available. Refresh the list.' });
});
