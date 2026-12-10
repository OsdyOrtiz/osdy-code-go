import { language } from '../../strings';

const copy = {
  es: {
    simulated: 'Simulado', attach: 'Adjuntar archivo', attaching: 'Adjuntando archivo', remove: 'Quitar', close: 'Cerrar',
    model: 'Modelo', effort: 'Esfuerzo', modelEffort: 'Modelo y esfuerzo',
    efforts: { off: 'Desactivado', minimal: 'Mínimo', low: 'Bajo', medium: 'Medio', high: 'Alto', xhigh: 'Muy alto' },
    effortSlider: {
      off: { stop: 'no', title: 'Sin razonamiento', detail: 'Responde al instante: la opción más rápida y la que menos consume' },
      minimal: { stop: 'mín', title: 'Un vistazo rápido', detail: 'Apenas razona antes de responder' },
      low: { stop: 'bajo', title: 'Razonamiento ligero', detail: 'Razonamiento rápido para tareas sencillas' },
      medium: { stop: 'med', title: 'Equilibrado', detail: 'Razona sin demorarse' },
      high: { stop: 'alto', title: 'Razonamiento profundo', detail: 'Mejor para problemas difíciles; consume más rápido la cuota' },
      xhigh: { stop: 'm.alto', title: 'Razonamiento muy profundo', detail: 'Razonamiento prolongado; consume más rápido la cuota' },
    },
    context: 'Contexto', contextUsage: 'Uso del contexto', used: 'Tokens usados',
    remaining: 'Tokens disponibles', limit: 'Límite de tokens',
    compact: 'Compactar conversación',
    confirmation: '¿Simular la compactación? No se cambiará la conversación en el escritorio.',
    confirm: 'Confirmar compactación', cancel: 'Cancelar', compacting: 'Simulando compactación…',
    compacted: 'Compactación simulada. No se modificó el escritorio.',
    quota: 'Límites del plan', fiveHour: 'Límite de 5 horas', weekly: 'Límite semanal', reset: 'Se restablece',
    locale: 'es-ES',
  },
  en: {
    simulated: 'Simulated', attach: 'Attach file', attaching: 'Attaching file', remove: 'Remove', close: 'Close',
    model: 'Model', effort: 'Effort', modelEffort: 'Model and effort',
    efforts: { off: 'Off', minimal: 'Minimal', low: 'Low', medium: 'Medium', high: 'High', xhigh: 'Extra high' },
    effortSlider: {
      off: { stop: 'off', title: 'No thinking', detail: 'Answers right away: fastest, lightest on limits' },
      minimal: { stop: 'min', title: 'A quick glance', detail: 'Barely thinks before answering' },
      low: { stop: 'low', title: 'Light thinking', detail: 'Quick reasoning for simple tasks' },
      medium: { stop: 'med', title: 'Balanced', detail: 'Thinks it through without dragging' },
      high: { stop: 'high', title: 'Deep thinking', detail: 'Better on hard problems; uses limits faster' },
      xhigh: { stop: 'xhigh', title: 'Extra deep', detail: 'Long reasoning; consumes usage limits faster' },
    },
    context: 'Context', contextUsage: 'Context usage', used: 'Tokens used',
    remaining: 'Tokens available', limit: 'Token limit',
    compact: 'Compact conversation',
    confirmation: 'Simulate compaction? The conversation on the desktop will not change.',
    confirm: 'Confirm compaction', cancel: 'Cancel', compacting: 'Simulating compaction…',
    compacted: 'Compaction simulated. The desktop was not changed.',
    quota: 'Plan limits', fiveHour: '5-hour limit', weekly: 'Weekly limit', reset: 'Resets',
    locale: 'en-US',
  },
};

export const composerCopy = () => copy[language];
