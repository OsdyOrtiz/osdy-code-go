import { language, strings } from '../../strings';

const copy = {
  es: {
    activity: 'Actividad',
    simulated: 'Simulado',
    close: 'Cerrar',
    emptySubagents: 'No hay subagentes.',
    emptyJobs: 'No hay tareas.',
    role: 'Rol',
    model: 'Modelo',
    lastStep: 'Último paso',
    cwd: 'Directorio de trabajo',
    exitCode: 'Código de salida',
    exited: 'Finalizó',
  },
  en: {
    activity: 'Activity',
    simulated: 'Simulated',
    close: 'Close',
    emptySubagents: 'No subagents.',
    emptyJobs: 'No jobs.',
    role: 'Role',
    model: 'Model',
    lastStep: 'Last step',
    cwd: 'Working directory',
    exitCode: 'Exit code',
    exited: 'Exited',
  },
};

export function activityCopy() {
  return {
    ...copy[language],
    groups: { subagents: strings.light.subagents, jobs: strings.light.jobs },
    status: strings.itemStatus,
    back: strings.back,
    command: strings.command,
    output: strings.output,
  };
}
