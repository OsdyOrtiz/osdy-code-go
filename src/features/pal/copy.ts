import { language } from '../../strings';

const copy = {
  es: {
    label: (name: string) => `Pal del escritorio: ${name}`,
    title: 'Osdy Pal',
    subtitle: 'Cambia el Pal elegido en tu escritorio.',
    loading: 'Cargando Pals…',
    selecting: 'Cambiando el Pal…',
    selected: 'Seleccionado',
    more: 'Cargar más Pals',
    empty: 'No hay Pals en el escritorio.',
    truncated: 'Algunos Pals o nombres llegaron recortados.',
    offline: 'Conéctate al escritorio para elegir un Pal.',
    outdated: 'Actualiza Osdy Code Desktop para elegir un Pal.',
    listFailed: 'No se pudieron cargar los Pals.',
    selectFailed: 'No se pudo elegir el Pal.',
    missing: 'Ese Pal ya no está disponible.',
  },
  en: {
    label: (name: string) => `Desktop Pal: ${name}`,
    title: 'Osdy Pal',
    subtitle: 'Change the selected Pal on your desktop.',
    loading: 'Loading Pals…',
    selecting: 'Switching Pal…',
    selected: 'Selected',
    more: 'Load more Pals',
    empty: 'There are no Pals on the desktop.',
    truncated: 'Some Pals or names were truncated.',
    offline: 'Connect to the desktop to choose a Pal.',
    outdated: 'Update Osdy Code Desktop to choose a Pal.',
    listFailed: 'Could not load Pals.',
    selectFailed: 'Could not choose the Pal.',
    missing: 'That Pal is no longer available.',
  },
};

export const palCopy = () => copy[language];
