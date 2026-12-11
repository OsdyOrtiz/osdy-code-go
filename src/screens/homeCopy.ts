import { language } from '../strings';

const copy = {
  es: {
    openSessions: 'Sesiones abiertas',
    noOpenSessions: 'No hay sesiones abiertas.',
    recentSessions: 'Sesiones recientes',
    recentLoading: 'Cargando sesiones recientes…',
    recentEmpty: 'No hay sesiones guardadas.',
    recentFailed: 'No se pudieron cargar las sesiones recientes.',
    ago: (minutes: number) => minutes < 1 ? 'ahora' : minutes < 60 ? `hace ${minutes} min` :
      minutes < 1440 ? `hace ${Math.floor(minutes / 60)} h` : `hace ${Math.floor(minutes / 1440)} d`,
  },
  en: {
    openSessions: 'Open sessions',
    noOpenSessions: 'No open sessions.',
    recentSessions: 'Recent sessions',
    recentLoading: 'Loading recent sessions…',
    recentEmpty: 'No saved sessions.',
    recentFailed: 'Could not load recent sessions.',
    ago: (minutes: number) => minutes < 1 ? 'now' : minutes < 60 ? `${minutes} min ago` :
      minutes < 1440 ? `${Math.floor(minutes / 60)} h ago` : `${Math.floor(minutes / 1440)} d ago`,
  },
};

export const homeCopy = () => copy[language];
