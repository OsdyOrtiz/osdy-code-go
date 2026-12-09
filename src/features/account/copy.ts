import { language } from '../../strings';

const copy = {
  es: {
    simulated: 'Simulado',
    simulation: 'No se enviarán cambios a Osdy Code Desktop.',
    accounts: 'Cuentas Osdy',
    switchProfile: 'Cambiar de perfil',
    switchTo: (label: string) => `Cambiar a ${label}`,
    active: 'Activa',
    quota: 'Cuota de la cuenta',
    used: (percent: number) => `${percent} % usado`,
    reset: (time: string) => `Se restablece: ${time}`,
    switching: (label: string) => `Simulación: cambiando a ${label}…`,
    switched: (label: string) => `Simulación: Se cambió a la cuenta ${label}.`,
    switchFailed: 'Simulación: No se pudo cambiar de cuenta.',
    review: 'Modo de revisión (RDD)',
    reviewDescription: {
      'Receipt-driven development': 'El desarrollo guiado por recibos (RDD) usa evidencia verificable para revisar los cambios.',
    },
    reviewOn: 'Revisión activada',
    reviewOff: 'Revisión desactivada',
    confirmOn: '¿Activar RDD?',
    confirmOff: '¿Desactivar RDD?',
    turnOn: 'Activar',
    turnOff: 'Desactivar',
    cancel: 'Cancelar',
    close: 'Cerrar',
  },
  en: {
    simulated: 'Simulated',
    simulation: 'No changes will be sent to Osdy Code Desktop.',
    accounts: 'Osdy accounts',
    switchProfile: 'Switch profile',
    switchTo: (label: string) => `Switch to ${label}`,
    active: 'Active',
    quota: 'Account quota',
    used: (percent: number) => `${percent}% used`,
    reset: (time: string) => `Resets: ${time}`,
    switching: (label: string) => `Simulation: switching to ${label}…`,
    switched: (label: string) => `Simulation: Account switched to ${label}.`,
    switchFailed: 'Simulation: Account switch failed.',
    review: 'Review mode (RDD)',
    reviewDescription: {
      'Receipt-driven development': 'Receipt-driven development (RDD) uses verifiable evidence to review changes.',
    },
    reviewOn: 'Review on',
    reviewOff: 'Review off',
    confirmOn: 'Turn on RDD?',
    confirmOff: 'Turn off RDD?',
    turnOn: 'Turn on',
    turnOff: 'Turn off',
    cancel: 'Cancel',
    close: 'Close',
  },
};

const resetFormat = {
  es: new Intl.DateTimeFormat('es-ES', { weekday: 'short', hour: 'numeric', minute: '2-digit' }),
  en: new Intl.DateTimeFormat('en-US', { weekday: 'short', hour: 'numeric', minute: '2-digit' }),
};

export const accountCopy = () => copy[language];
export const formatReset = (timestamp: number) => resetFormat[language].format(timestamp);
