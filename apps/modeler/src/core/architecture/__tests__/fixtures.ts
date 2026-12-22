import { addElement, addRelation } from '../repository';
import { emptyArchitectureModel } from '../types';
import type { ArchitectureModel } from '../types';

/** Unwraps an operation that must succeed, so fixtures read as plain data. */
function must<T extends { ok: boolean }>(result: T): Extract<T, { ok: true }> {
  if (!result.ok) throw new Error(`fixture failed: ${JSON.stringify(result)}`);
  return result as Extract<T, { ok: true }>;
}

/**
 * Tarro, the lab project: a person, the system, two external systems, two
 * containers and two components, with the relations the lab talks about.
 */
export function tarroModel(): ArchitectureModel {
  let m = emptyArchitectureModel();
  const el = (id: string, type: string, name: string, extra: object = {}) => {
    m = must(addElement(m, { id, viewpoint: 'C4', type, name, ...extra })).model;
  };
  const rel = (id: string, sourceId: string, targetId: string, label: string) => {
    m = must(addRelation(m, { id, viewpoint: 'C4', type: 'USES', sourceId, targetId, label })).model;
  };

  el('user', 'PERSON', 'Usuario');
  el('tarro', 'SYSTEM', 'Tarro');
  el('notif', 'SYSTEM', 'Notificaciones del teléfono', { external: true });
  el('backup', 'SYSTEM', 'Copia de seguridad', { external: true });
  el('app', 'CONTAINER', 'App móvil', { parentId: 'tarro', technology: 'Kotlin' });
  el('db', 'CONTAINER', 'Base local', { parentId: 'tarro', technology: 'SQLite' });
  el('ui', 'COMPONENT', 'Pantallas', { parentId: 'app' });
  el('ledger', 'COMPONENT', 'Libro de movimientos', { parentId: 'app' });

  rel('r1', 'user', 'app', 'Registra movimientos');
  rel('r2', 'app', 'db', 'Lee y escribe');
  rel('r3', 'app', 'notif', 'Programa recordatorios');
  rel('r4', 'app', 'backup', 'Copia los datos');
  rel('r5', 'ui', 'ledger', 'Pide el balance');
  rel('r6', 'ledger', 'db', 'Guarda');
  return m;
}

export { must };
