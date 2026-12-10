// Replace this simulated source with protocol data when the desktop exposes it.
export type TodoStatus = 'done' | 'in_progress' | 'blocked' | 'dropped' | 'pending';
export type TodoTask = { id: string; title: string; status: TodoStatus; note?: string };
export type TodoSource = {
  getSnapshot: () => readonly TodoTask[];
  subscribe: (listener: () => void) => () => void;
};

const tasks: readonly TodoTask[] = [
  { id: 'protocol', title: 'Revisar el esquema del protocolo', status: 'done' },
  { id: 'interface', title: 'Actualizar la vista de conversación', status: 'in_progress' },
  { id: 'tests', title: 'Validar el flujo en pantallas estrechas', status: 'pending' },
  { id: 'sync', title: 'Probar la sincronización de tareas', status: 'blocked', note: 'El protocolo aún no envía la lista.' },
];

export const simulatedTodoSource: TodoSource = {
  getSnapshot: () => tasks,
  // The simulated list is static, so it has no updates to publish.
  subscribe: () => () => {},
};
