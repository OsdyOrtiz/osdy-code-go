import { language } from '../../strings';

const copy = {
  es: {
    title: 'Servidores de desarrollo',
    button: 'Vistas previas',
    refresh: 'Actualizar',
    loading: 'Buscando servidores…',
    empty: 'Sin servidores de desarrollo detectados. Cuando el agente inicie uno (por ejemplo con npm run dev), su dirección aparecerá aquí para abrirla en el navegador.',
    open: (label: string) => `Abrir ${label} en el navegador`,
    outdated: 'Actualiza Osdy Code Desktop para abrir las vistas previas.',
    loadFailed: 'No se pudieron leer las vistas previas.',
    openFailed: 'No se pudo abrir la vista previa.',
    agentMissing: 'Este agente ya no está en el escritorio.',
    previewMissing: 'Esta vista previa ya no está disponible. Actualiza la lista.',
    browserFailed: 'No se pudo abrir el navegador.',
  },
  en: {
    title: 'Dev servers',
    button: 'Previews',
    refresh: 'Refresh',
    loading: 'Looking for servers…',
    empty: 'No dev servers detected. When the agent starts one (for example with npm run dev), its address shows up here to open in the browser.',
    open: (label: string) => `Open ${label} in the browser`,
    outdated: 'Update Osdy Code Desktop to open previews.',
    loadFailed: 'Could not read the previews.',
    openFailed: 'Could not open the preview.',
    agentMissing: 'This agent is no longer on the desktop.',
    previewMissing: 'This preview is no longer available. Refresh the list.',
    browserFailed: 'Could not open the browser.',
  },
};

export const previewsCopy = () => copy[language];
