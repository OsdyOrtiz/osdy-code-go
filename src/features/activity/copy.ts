import { language, strings } from '../../strings';

const copy = {
  es: {
    simulated: 'Simulado',
    unavailable: 'Actividad no disponible en este escritorio.',
    activityLoading: 'Esperando actividad del escritorio…',
    emptySubagents: 'No hay subagentes.',
    emptyJobs: 'No hay tareas.',
    subagentsRunning: (count: number) => `${count} ${count === 1 ? 'subagente' : 'subagentes'} en curso`,
    simulatedStatus: 'Cambios en Git y RDD simulados.',
    model: 'Modelo',
    lastStep: 'Último paso',
    started: 'Inicio',
    ended: 'Fin',
    exitCode: 'Código de salida',
    noExitCode: 'Sin código',
    exited: 'Finalizó',
    loading: 'Cargando salida…',
    outputMissing: 'Esta tarea ya no está disponible.',
    outputFailed: 'No se pudo cargar la salida de la tarea.',
    outputEmpty: 'Sin salida.',
  },
  en: {
    simulated: 'Simulated',
    unavailable: 'Activity is not available on this desktop.',
    activityLoading: 'Waiting for desktop activity…',
    emptySubagents: 'No subagents.',
    emptyJobs: 'No jobs.',
    subagentsRunning: (count: number) => `${count} ${count === 1 ? 'subagent' : 'subagents'} running`,
    simulatedStatus: 'Git changes and RDD are simulated.',
    model: 'Model',
    lastStep: 'Last step',
    started: 'Started',
    ended: 'Ended',
    exitCode: 'Exit code',
    noExitCode: 'No code',
    exited: 'Exited',
    loading: 'Loading output…',
    outputMissing: 'This job is no longer available.',
    outputFailed: 'Could not load the job output.',
    outputEmpty: 'No output.',
  },
};

export function activityCopy() {
  return {
    ...copy[language],
    groups: { subagents: strings.light.subagents, jobs: strings.light.jobs },
    status: strings.itemStatus,
    back: strings.back,
    output: strings.output,
  };
}
