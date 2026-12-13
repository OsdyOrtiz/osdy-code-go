import { language } from '../../strings';

const copy = {
  es: {
    loading: 'Cargando archivo…',
    readOnly: 'Vista de solo lectura',
    close: 'Cerrar archivo',
    truncated: 'Vista previa recortada. Solo se muestra el comienzo del archivo.',
    binary: 'Este archivo es binario y no se puede mostrar como texto.',
    missing: 'Este archivo ya no está disponible.',
    outdated: 'Actualiza Osdy Code Desktop para leer archivos.',
    failed: 'No se pudo leer el archivo.',
    bytes: (size: number) => `${size} ${size === 1 ? 'byte' : 'bytes'}`,
  },
  en: {
    loading: 'Loading file…',
    readOnly: 'Read-only preview',
    close: 'Close file',
    truncated: 'Preview truncated. Only the start of the file is shown.',
    binary: 'This file is binary and can’t be shown as text.',
    missing: 'This file is no longer available.',
    outdated: 'Update Osdy Code Desktop to read files.',
    failed: 'Could not read the file.',
    bytes: (size: number) => `${size} ${size === 1 ? 'byte' : 'bytes'}`,
  },
};

export const filesCopy = () => copy[language];
