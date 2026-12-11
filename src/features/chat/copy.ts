import { language } from '../../strings';

// Tool titles as the desktop translates them (core i18n es/agent_session.rs); names without a translation stay as they are.
const copy = {
  es: {
    tools: {
      Bash: 'Bash', Edit: 'Editar', Write: 'Escribir', Read: 'Leer', Grep: 'Grep', Find: 'Buscar', List: 'Lista',
      Todo: 'Tareas', Browser: 'Navegador', Screen: 'Pantalla',
    },
    thinkingLive: 'Pensando…',
    moreLines: (count: number) => `Mostrar ${count} ${count === 1 ? 'línea más' : 'líneas más'}`,
    earlierLines: (count: number) => `Mostrar ${count} ${count === 1 ? 'línea anterior' : 'líneas anteriores'}`,
    fewerLines: 'Mostrar menos',
    image: (alt: string) => alt ? `Imagen: ${alt}` : 'Imagen',
    imageNumber: (n: number) => `Imagen ${n}`,
    imageLoading: 'Cargando imagen',
    imageUnavailable: 'Imagen no disponible',
    imageOutdated: 'Actualiza Osdy Code Desktop para ver imágenes',
    closeImage: 'Cerrar imagen',
    diff: (added: number, removed: number) => `${added} añadidas, ${removed} quitadas`,
    // Extension message cards (desktop session/view/cards.rs `custom_look`).
    custom: {
      agentAnswer: 'Respuesta del agente',
      message: 'Mensaje',
      agentMessage: (agent: string) => `Mensaje de ${agent}`,
      monitor: 'Monitor',
      backgroundJob: 'Trabajo en segundo plano',
      reviewPreflight: 'Comprobación previa a la revisión',
      explorationBudget: 'Presupuesto de exploración',
      verificationReminder: 'Recordatorio de verificación',
    },
  },
  en: {
    tools: {
      Bash: 'Bash', Edit: 'Edit', Write: 'Write', Read: 'Read', Grep: 'Grep', Find: 'Find', List: 'List',
      Todo: 'Todo', Browser: 'Browser', Screen: 'Screen',
    },
    thinkingLive: 'Thinking…',
    moreLines: (count: number) => `Show ${count} more ${count === 1 ? 'line' : 'lines'}`,
    earlierLines: (count: number) => `Show ${count} earlier ${count === 1 ? 'line' : 'lines'}`,
    fewerLines: 'Show less',
    image: (alt: string) => alt ? `Image: ${alt}` : 'Image',
    imageNumber: (n: number) => `Image ${n}`,
    imageLoading: 'Loading image',
    imageUnavailable: 'Image unavailable',
    imageOutdated: 'Update Osdy Code Desktop to see images',
    closeImage: 'Close image',
    diff: (added: number, removed: number) => `${added} added, ${removed} removed`,
    custom: {
      agentAnswer: 'Agent answer',
      message: 'Message',
      agentMessage: (agent: string) => `${agent} message`,
      monitor: 'Monitor',
      backgroundJob: 'Background job',
      reviewPreflight: 'Review preflight',
      explorationBudget: 'Exploration budget',
      verificationReminder: 'Verification reminder',
    },
  },
};

export type ToolTitle = keyof typeof copy.en.tools;

export function chatCopy() {
  return copy[language];
}
