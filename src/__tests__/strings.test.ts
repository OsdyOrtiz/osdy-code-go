import * as copy from '../strings';

function shape(value: object): object {
  return Object.fromEntries(Object.entries(value).map(([key, entry]) =>
    [key, typeof entry === 'object' ? shape(entry) : typeof entry]));
}

test('defaults to Spanish and provides the same copy keys in English', () => {
  expect(copy.strings.desktops).toBe('Escritorios');
  expect(copy.language).toBe('es');
  const spanish = shape(copy.strings);
  const instant = '2026-12-09T12:00:00Z';
  try {
    copy.setLanguage('en');
    expect(copy.language).toBe('en');
    expect(copy.strings.desktops).toBe('Desktops');
    expect(shape(copy.strings)).toEqual(spanish);
    expect(copy.strings.historyAllProjects).toBe('All projects');
    expect(copy.strings.desktopTabs(1)).toBe('1 tab');
    expect(copy.strings.desktopTabs(0)).toBe('0 tabs');
    expect(copy.strings.sessionMessages(10000)).toBe('10,000 messages');
    expect(copy.strings.sessionDate(instant)).toBe(new Date(instant).toLocaleString('en-US'));
  } finally {
    copy.setLanguage('es');
  }
  expect(copy.strings.historyAllProjects).toBe('Todos los proyectos');
  expect(copy.strings.desktopTabs(1)).toBe('1 pestaña');
  expect(copy.strings.desktopTabs(0)).toBe('0 pestañas');
  expect(copy.strings.sessionMessages(10000)).toBe('10.000 mensajes');
  expect(copy.strings.sessionDate(instant)).toBe(new Date(instant).toLocaleString('es-ES'));
});
