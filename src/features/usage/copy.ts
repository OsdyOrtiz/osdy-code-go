import { language } from '../../strings';

const copy = {
  es: {
    title: 'Consumo', refresh: 'Actualizar', close: 'Cerrar', retry: 'Reintentar',
    tabs: { subscription: 'Suscripción', stats: 'Estadísticas locales' },
    loading: 'Cargando consumo…', reading: 'Leyendo el consumo de la suscripción…',
    outdated: 'Actualiza Osdy Code Desktop para ver el consumo',
    notReady: 'El escritorio aún no está listo. Vuelve a intentarlo en un momento.',
    failed: 'No se pudo leer el consumo.',
    noProviders: 'Ningún proveedor informó consumo.', noData: 'Sin datos de uso',
    status: { ok: 'Al día', loading: 'Cargando', pending: 'Pendiente', stale: 'Desactualizado',
      signed_out: 'Sesión cerrada', failed: 'Error', unavailable: 'No disponible' },
    updatedAgo: (ago: string) => `Actualizado hace ${ago}`, moments: 'un momento',
    limitReached: 'Límite alcanzado', resetsIn: (time: string) => `Se restablece en ${time}`,
    resetsSoon: 'Se restablece en breve',
    ranges: { all: 'Todo', '30d': '30 días', '7d': '7 días' }, range: 'Periodo',
    totals: { tokens: 'Tokens', cost: 'Costo', sessions: 'Sesiones', messages: 'Mensajes', activeDays: 'Días activos' },
    breakdown: { input: 'Entrada', output: 'Salida', cacheRead: 'Lectura de caché', cacheWrite: 'Escritura de caché' },
    daily: 'Por día', chartTokens: 'Tokens', chartCost: 'Costo',
    chartLabel: (metric: string, days: number, peak: string) => `${metric} de ${days} días; máximo ${peak}`,
    models: 'Modelos', providers: 'Proveedores', projects: 'Proyectos',
    columns: { tokens: 'Tokens', cost: 'Costo', share: 'Parte', sessions: 'Ses.' },
    empty: 'Sin uso en este periodo.', cut: 'Lista recortada por el escritorio.',
  },
  en: {
    title: 'Usage', refresh: 'Refresh', close: 'Close', retry: 'Retry',
    tabs: { subscription: 'Subscription', stats: 'Local stats' },
    loading: 'Loading usage…', reading: 'Reading subscription usage…',
    outdated: 'Update Osdy Code Desktop to see usage',
    notReady: 'The desktop is not ready. Try again in a moment.',
    failed: 'Could not read usage.',
    noProviders: 'No provider reported usage.', noData: 'No usage data',
    status: { ok: 'Up to date', loading: 'Loading', pending: 'Pending', stale: 'Stale',
      signed_out: 'Signed out', failed: 'Failed', unavailable: 'Unavailable' },
    updatedAgo: (ago: string) => `Updated ${ago} ago`, moments: 'moments',
    limitReached: 'Limit reached', resetsIn: (time: string) => `Resets in ${time}`,
    resetsSoon: 'Resets shortly',
    ranges: { all: 'All time', '30d': '30 days', '7d': '7 days' }, range: 'Range',
    totals: { tokens: 'Tokens', cost: 'Cost', sessions: 'Sessions', messages: 'Messages', activeDays: 'Active days' },
    breakdown: { input: 'Input', output: 'Output', cacheRead: 'Cache read', cacheWrite: 'Cache write' },
    daily: 'Per day', chartTokens: 'Tokens', chartCost: 'Cost',
    chartLabel: (metric: string, days: number, peak: string) => `${metric} over ${days} days; peak ${peak}`,
    models: 'Models', providers: 'Providers', projects: 'Projects',
    columns: { tokens: 'Tokens', cost: 'Cost', share: 'Share', sessions: 'Sess.' },
    empty: 'No usage in this range.', cut: 'List cut by the desktop.',
  },
};

export const usageCopy = () => copy[language];

/** 1.2M, 3.4K, 155: one decimal at most. */
export function compactNumber(value: number) {
  const units: [number, string][] = [[1e9, 'B'], [1e6, 'M'], [1e3, 'K']];
  for (const [size, unit] of units) {
    if (Math.abs(value) >= size) return `${(value / size).toFixed(1).replace(/\.0$/, '')}${unit}`;
  }
  return `${Math.round(value)}`;
}

/** $3.45; under a cent but not zero shows <$0.01. */
export function dollars(value: number) {
  return value > 0 && value < 0.005 ? '<$0.01' : `$${value.toFixed(2)}`;
}

/** "5 min", "2 h", "3 d" since `then`; null within the last minute. */
export function elapsed(then: number, now: number) {
  const minutes = Math.floor((now - then) / 60_000);
  if (minutes < 1) return null;
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  return hours < 24 ? `${hours} h` : `${Math.floor(hours / 24)} d`;
}

/** The folder's own name for a path; the whole name when it has no separators. */
export const lastSegment = (name: string) => name.split(/[\\/]/).filter(Boolean).at(-1) ?? name;
