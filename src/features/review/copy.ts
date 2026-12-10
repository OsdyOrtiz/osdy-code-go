import { language } from '../../strings';

const copy = {
  es: {
    title: 'Modo de revisión (RDD)',
    description: 'El desarrollo guiado por recibos (RDD) usa evidencia verificable para revisar los cambios.',
    state: { enabled: 'Activado', disabled: 'Desactivado', unknown: 'Desconocido' },
    scope: { default: 'Predeterminado', global: 'Todos los repositorios', repository: 'Este repositorio' },
    changing: 'Cambiando…',
    askOn: '¿Activar RDD?',
    askOff: '¿Desactivar RDD?',
    here: 'En este repositorio',
    everywhere: 'En todos los repositorios',
    cancel: 'Cancelar',
    confirm: 'Confirmar',
    stale: 'La confirmación venció. Probá de nuevo.',
    busy: 'RDD no está disponible ahora o ya hay un cambio en curso.',
    failed: 'No se pudo cambiar el modo de revisión.',
  },
  en: {
    title: 'Review mode (RDD)',
    description: 'Receipt-driven development (RDD) uses verifiable evidence to review changes.',
    state: { enabled: 'On', disabled: 'Off', unknown: 'Unknown' },
    scope: { default: 'Default', global: 'Every repository', repository: 'This repository' },
    changing: 'Changing…',
    askOn: 'Turn on RDD?',
    askOff: 'Turn off RDD?',
    here: 'In this repository',
    everywhere: 'In every repository',
    cancel: 'Cancel',
    confirm: 'Confirm',
    stale: 'The confirmation expired. Try again.',
    busy: 'RDD is not available right now or another change is running.',
    failed: 'Could not change the review mode.',
  },
};

export const reviewCopy = () => copy[language];
