import { language, strings } from '../../strings';

const copy = {
  es: {
    activity: 'Actividad',
    simulated: 'Simulado',
    close: 'Cerrar',
    emptySubagents: 'No hay subagentes.',
    emptyJobs: 'No hay tareas.',
    jobCount: (n: number) => `${n} ${n === 1 ? 'tarea' : 'tareas'}`,
    role: 'Rol',
    model: 'Modelo',
    lastStep: 'Último paso',
    cwd: 'Directorio de trabajo',
    exitCode: 'Código de salida',
    exited: 'Finalizó',
    subagents: (n: number) => `${n} ${n === 1 ? 'subagente' : 'subagentes'}`,
  },
  en: {
    activity: 'Activity',
    simulated: 'Simulated',
    close: 'Close',
    emptySubagents: 'No subagents.',
    emptyJobs: 'No jobs.',
    jobCount: (n: number) => `${n} ${n === 1 ? 'job' : 'jobs'}`,
    role: 'Role',
    model: 'Model',
    lastStep: 'Last step',
    cwd: 'Working directory',
    exitCode: 'Exit code',
    exited: 'Exited',
    subagents: (n: number) => `${n} ${n === 1 ? 'subagent' : 'subagents'}`,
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
