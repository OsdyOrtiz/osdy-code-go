import { language } from '../../strings';
import type { SectionKind } from './model';

// The desktop Memory screen's words (crates/core/src/i18n/es/shell_tools.rs) where it has them.
const copy = {
  es: {
    title: 'Memoria',
    project: (project: string | null | undefined, all: boolean) =>
      all ? 'Engram · todos los proyectos' : project ? `Engram · ${project}` : 'Engram',
    scopes: { project: 'Este proyecto', all: 'Todos los proyectos' },
    scope: 'Alcance',
    search: 'Buscar en la memoria',
    reload: 'Recargar',
    sync: 'Sincronizar', syncing: 'Sincronizando…',
    dismiss: 'Cerrar aviso',
    unignore: 'Dejar de ignorar', unignoring: 'Dejando de ignorar…',
    loading: 'Cargando memorias…',
    outdated: 'Actualiza Osdy Code Desktop para ver las memorias de Engram.',
    loadFailed: 'No se pudieron leer las memorias.',
    syncFailed: 'No se pudo ejecutar engram sync.',
    unignoreFailed: 'No se pudo dejar de ignorar .engram/.',
    retry: 'Reintentar',
    empty: 'Aún no hay recuerdos de este proyecto. el Gentleman guarda aquí decisiones, errores y hallazgos mientras trabajas.',
    noMatches: 'No hay recuerdos que coincidan.',
    more: 'Cargar recuerdos anteriores',
    open: (title: string) => `Abrir recuerdo: ${title}`,
    back: 'Volver a los recuerdos',
    revisions: (count: number) => `${count} ${count === 1 ? 'revisión' : 'revisiones'}`,
    sections: { what: 'Qué', why: 'Por qué', where: 'Dónde', learned: 'Aprendizajes' } satisfies Record<SectionKind, string>,
    detailLoading: 'Cargando el recuerdo…',
    detailFailed: 'No se pudo leer el recuerdo.',
    cut: 'Contenido recortado por el escritorio.',
  },
  en: {
    title: 'Memory',
    project: (project: string | null | undefined, all: boolean) =>
      all ? 'Engram · all projects' : project ? `Engram · ${project}` : 'Engram',
    scopes: { project: 'This project', all: 'All projects' },
    scope: 'Scope',
    search: 'Search memory',
    reload: 'Reload',
    sync: 'Sync', syncing: 'Syncing…',
    dismiss: 'Dismiss',
    unignore: 'Stop ignoring', unignoring: 'Stopping…',
    loading: 'Loading memories…',
    outdated: 'Update Osdy Code Desktop to see Engram memories.',
    loadFailed: 'Could not read the memories.',
    syncFailed: 'Could not run engram sync.',
    unignoreFailed: 'Could not stop ignoring .engram/.',
    retry: 'Retry',
    empty: 'Nothing remembered for this project yet. el Gentleman saves decisions, bugs and discoveries here as you work.',
    noMatches: 'No memories match.',
    more: 'Load older memories',
    open: (title: string) => `Open memory: ${title}`,
    back: 'Back to the memories',
    revisions: (count: number) => `${count} ${count === 1 ? 'revision' : 'revisions'}`,
    sections: { what: 'What', why: 'Why', where: 'Where', learned: 'Learned' } satisfies Record<SectionKind, string>,
    detailLoading: 'Loading the memory…',
    detailFailed: 'Could not read the memory.',
    cut: 'Content cut by the desktop.',
  },
};

export const engramCopy = () => copy[language];
