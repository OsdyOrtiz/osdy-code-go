import { language } from '../../strings';

const copy = {
  es: {
    attach: 'Adjuntar archivo', attaching: 'Adjuntando archivo', remove: 'Quitar', close: 'Cerrar', viewImage: 'Ver',
    attachFrom: 'Adjuntar', sources: { library: 'Fotos', camera: 'Cámara', files: 'Archivos' },
    attachUnavailable: 'Adjuntos no disponibles en este escritorio.',
    tooMany: (limit: number) => `Hasta ${limit} adjuntos a la vez.`,
    tooLarge: (name: string) => `${name} supera los 100 MiB.`,
    readFailed: (name: string) => `No se pudo leer ${name}.`,
    pickFailed: 'No se pudo abrir el selector.', cameraDenied: 'Sin permiso para usar la cámara.',
    uploadFailed: 'No se pudo subir el adjunto.',
    attachmentsLost: 'Se reconectó con el escritorio: vuelve a adjuntar los archivos.',
    uploading: (percent: number) => `Subiendo ${percent}%`, kinds: { image: 'Imagen', file: 'Archivo' },
    model: 'Modelo', effort: 'Esfuerzo',
    searchModels: 'Buscar modelo', clearSearch: 'Borrar búsqueda', noResults: 'Sin resultados', otherModels: 'Otros modelos',
    unavailable: 'Modelos y esfuerzo no disponibles en este escritorio.',
    modelFailed: 'El escritorio no cambió el modelo.', levelFailed: 'El escritorio no aceptó el esfuerzo.',
    efforts: { off: 'Desactivado', minimal: 'Mínimo', low: 'Bajo', medium: 'Medio', high: 'Alto', xhigh: 'Muy alto', max: 'Máximo' },
    effortSlider: {
      off: { stop: 'no', title: 'Sin razonamiento', detail: 'Responde al instante: la opción más rápida y la que menos consume' },
      minimal: { stop: 'mín', title: 'Un vistazo rápido', detail: 'Apenas razona antes de responder' },
      low: { stop: 'bajo', title: 'Razonamiento ligero', detail: 'Razonamiento rápido para tareas sencillas' },
      medium: { stop: 'med', title: 'Equilibrado', detail: 'Razona sin demorarse' },
      high: { stop: 'alto', title: 'Razonamiento profundo', detail: 'Mejor para problemas difíciles; consume más rápido la cuota' },
      xhigh: { stop: 'm.alto', title: 'Razonamiento muy profundo', detail: 'Razonamiento prolongado; consume más rápido la cuota' },
      max: { stop: 'máx', title: 'A fondo', detail: 'Todo el razonamiento posible; consume la cuota muy rápido' },
    },
    usage: 'Consumo', context: 'Contexto', contextUsage: 'Uso del contexto', used: 'Tokens usados',
    remaining: 'Tokens disponibles', limit: 'Límite de tokens',
    compact: 'Compactar conversación',
    confirmation: '¿Compactar la conversación? El agente resumirá el historial en el escritorio.',
    confirm: 'Confirmar compactación', cancel: 'Cancelar', compacting: 'Compactando…',
    compactBusy: 'Ya hay una compactación en curso.', compactFailed: 'No se pudo compactar la conversación.',
    quota: 'Límites del plan', resetsIn: (time: string) => `Se restablece en ${time}`, resetsSoon: 'Se restablece en breve',
    locale: 'es-ES',
  },
  en: {
    attach: 'Attach file', attaching: 'Attaching file', remove: 'Remove', close: 'Close', viewImage: 'View',
    attachFrom: 'Attach', sources: { library: 'Photos', camera: 'Camera', files: 'Files' },
    attachUnavailable: 'Attachments are not available on this desktop.',
    tooMany: (limit: number) => `Up to ${limit} attachments at a time.`,
    tooLarge: (name: string) => `${name} is over 100 MiB.`,
    readFailed: (name: string) => `Could not read ${name}.`,
    pickFailed: 'Could not open the picker.', cameraDenied: 'Camera permission denied.',
    uploadFailed: 'Could not upload the attachment.',
    attachmentsLost: 'Reconnected to the desktop: attach the files again.',
    uploading: (percent: number) => `Uploading ${percent}%`, kinds: { image: 'Image', file: 'File' },
    model: 'Model', effort: 'Effort',
    searchModels: 'Search models', clearSearch: 'Clear search', noResults: 'No results', otherModels: 'Other models',
    unavailable: 'Models and effort are not available on this desktop.',
    modelFailed: 'The desktop did not change the model.', levelFailed: 'The desktop did not accept the effort.',
    efforts: { off: 'Off', minimal: 'Minimal', low: 'Low', medium: 'Medium', high: 'High', xhigh: 'Extra high', max: 'Max' },
    effortSlider: {
      off: { stop: 'off', title: 'No thinking', detail: 'Answers right away: fastest, lightest on limits' },
      minimal: { stop: 'min', title: 'A quick glance', detail: 'Barely thinks before answering' },
      low: { stop: 'low', title: 'Light thinking', detail: 'Quick reasoning for simple tasks' },
      medium: { stop: 'med', title: 'Balanced', detail: 'Thinks it through without dragging' },
      high: { stop: 'high', title: 'Deep thinking', detail: 'Better on hard problems; uses limits faster' },
      xhigh: { stop: 'xhigh', title: 'Extra deep', detail: 'Long reasoning; consumes usage limits faster' },
      max: { stop: 'max', title: 'All in', detail: 'Every bit of reasoning; consumes usage limits fastest' },
    },
    usage: 'Usage', context: 'Context', contextUsage: 'Context usage', used: 'Tokens used',
    remaining: 'Tokens available', limit: 'Token limit',
    compact: 'Compact conversation',
    confirmation: 'Compact the conversation? The agent will summarize its history on the desktop.',
    confirm: 'Confirm compaction', cancel: 'Cancel', compacting: 'Compacting…',
    compactBusy: 'A compaction is already running.', compactFailed: 'Could not compact the conversation.',
    quota: 'Plan limits', resetsIn: (time: string) => `Resets in ${time}`, resetsSoon: 'Resets shortly',
    locale: 'en-US',
  },
};

export const composerCopy = () => copy[language];

export type KnownEffort = keyof typeof copy.es.efforts;

const isKnown = (level: string): level is KnownEffort => Object.prototype.hasOwnProperty.call(copy.es.efforts, level);

/** A level's display name; a level the phone doesn't know shows as the desktop sent it. */
export function effortName(level: string) {
  return isKnown(level) ? composerCopy().efforts[level] : level;
}

export function effortStop(level: string) {
  return isKnown(level) ? composerCopy().effortSlider[level] : { stop: level, title: level, detail: '' };
}

/** "2 h 5 min" until a plan window resets (`resetsAt` in Unix ms), or null once it is due. */
export function untilReset(resetsAt: number, now: number) {
  const minutes = Math.ceil((resetsAt - now) / 60_000);
  if (minutes <= 0) return null;
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return minutes % 60 ? `${hours} h ${minutes % 60} min` : `${hours} h`;
  const days = Math.floor(hours / 24);
  return hours % 24 ? `${days} d ${hours % 24} h` : `${days} d`;
}
