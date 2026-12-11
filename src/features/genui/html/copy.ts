import { language } from '../../../strings';

// The desktop's html card copy (osdy-code-desktop crates/core/src/i18n/es/genui.rs).
const copy = {
  es: {
    isolated: 'aislado · sin acceso a la red',
    mayReach: (origins: string) => `puede conectarse a ${origins}`,
    cantShow: 'No se puede mostrar esta página:',
    idle: 'Se ejecuta sin acceso a tus archivos ni a la app · el agente recibe los mensajes de la página',
    sending: 'Enviando al agente el mensaje de la página…',
    sent: 'El agente recibió tu mensaje de la página',
    linkTitle: 'La página quiere abrir un enlace',
    open: 'Abrir',
    cancel: 'Cancelar',
    page: (title: string) => `Página interactiva: ${title}`,
    navigated: 'La página salió de su documento y se detuvo.',
    crashed: 'La página dejó de responder varias veces y se detuvo.',
    noSecureRandom: 'Este teléfono no puede generar un código seguro para aislar la página.',
  },
  en: {
    isolated: 'isolated · no network',
    mayReach: (origins: string) => `may reach ${origins}`,
    cantShow: "This page can't be shown:",
    idle: 'Runs isolated from your files and the app · messages from the page go to the agent',
    sending: "Sending the page's message to the agent…",
    sent: 'Your message from the page reached the agent',
    linkTitle: 'The page wants to open a link',
    open: 'Open',
    cancel: 'Cancel',
    page: (title: string) => `Interactive page: ${title}`,
    navigated: 'The page left its document and was stopped.',
    crashed: 'The page stopped responding several times and was stopped.',
    noSecureRandom: "This phone can't generate a secure code to isolate the page.",
  },
};

export const htmlCopy = () => copy[language];
