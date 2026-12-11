import { customLook } from '../custom';

const job = (gentleJobs: Record<string, unknown>) => ({ gentleJobs });

test('a background job notice reads like the desktop card: its label, an exit badge and its output tail', () => {
  expect(customLook('gentle-jobs.notice', job({ label: 'API backend :5092', command: 'dotnet run', status: 'exited', exitCode: 134 })))
    .toEqual({ icon: 'code', title: 'API backend :5092', tone: 'danger', badge: 'exit 134', body: 'tail' });
  expect(customLook('gentle-jobs.notice', job({ command: 'npm run dev', status: 'exited', exitCode: 0 })))
    .toEqual({ icon: 'code', title: 'npm run dev', tone: 'success', badge: 'exit 0', body: 'tail' });
  expect(customLook('gentle-jobs.notice', job({ status: 'killed' })))
    .toEqual({ icon: 'code', title: 'Trabajo en segundo plano', tone: 'danger', badge: 'killed', body: 'tail' });
  expect(customLook('gentle-jobs.notice', job({ kind: 'monitor', event: 'events', exitCode: 1 })))
    .toEqual({ icon: 'code', title: 'Monitor', tone: 'info', badge: undefined, body: 'tail' });
  expect(customLook('gentle-jobs.notice', undefined))
    .toEqual({ icon: 'code', title: 'Trabajo en segundo plano', tone: 'muted', badge: undefined, body: 'tail' });
});

test('helper messages and known Gentle Shell notes get the desktop titles and tones', () => {
  expect(customLook('gentle-agents.result', { gentleAgents: { agent: 'explorer', status: 'completed' } }))
    .toEqual({ icon: 'users', title: 'explorer', tone: 'success', badge: 'completed', body: 'markdown' });
  expect(customLook('gentle-agents.result', { gentleAgents: { status: 'failed_run' } }))
    .toEqual({ icon: 'users', title: 'Respuesta del agente', tone: 'danger', badge: 'failed run', body: 'markdown' });
  expect(customLook('gentle-agents.message', { gentleAgents: { agent: 'worker' } }))
    .toEqual({ icon: 'info', title: 'Mensaje de worker', tone: 'info', badge: undefined, body: 'head' });
  expect(customLook('gentle-pi.verifier-settle-reminder', undefined))
    .toEqual({ icon: 'alert', title: 'Recordatorio de verificación', tone: 'warning', badge: undefined, body: 'head' });
  expect(customLook('some-extension.thing', undefined))
    .toEqual({ icon: 'info', title: 'some-extension.thing', tone: 'muted', badge: undefined, body: 'head' });
});

test('a message without a type (a command\'s output) has no card look', () => {
  expect(customLook(undefined, undefined)).toBeUndefined();
  expect(customLook('', undefined)).toBeUndefined();
});
