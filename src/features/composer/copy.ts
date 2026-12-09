import { language } from '../../strings';

const copy = {
  es: {
    simulated: 'Simulado', attach: 'Adjuntar archivo', attaching: 'Adjuntando archivo', remove: 'Quitar', close: 'Cerrar',
    model: 'Modelo', effort: 'Esfuerzo', modelEffort: 'Modelo y esfuerzo',
    efforts: { low: 'Bajo', medium: 'Medio', high: 'Alto', xhigh: 'Muy alto' },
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
    efforts: { low: 'Low', medium: 'Medium', high: 'High', xhigh: 'Extra high' },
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
