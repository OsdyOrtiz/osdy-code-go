import { language } from '../../strings';

const copy = {
  es: {
    title: 'Tareas',
    simulated: 'Simulado',
    count: (done: number, total: number) => `Tareas ${done} de ${total}`,
    status: {
      done: 'Completada', in_progress: 'En curso', blocked: 'Bloqueada',
      dropped: 'Descartada', pending: 'Pendiente',
    },
  },
  en: {
    title: 'Tasks',
    simulated: 'Simulated',
    count: (done: number, total: number) => `Tasks ${done} of ${total}`,
    status: {
      done: 'Done', in_progress: 'In progress', blocked: 'Blocked',
      dropped: 'Dropped', pending: 'Pending',
    },
  },
};

export function todoCopy() {
  return copy[language];
}
