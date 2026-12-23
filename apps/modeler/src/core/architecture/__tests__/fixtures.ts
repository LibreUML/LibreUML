import { addElement, addRelation } from '../repository';
import { emptyArchitectureModel } from '../types';
import type { ArchitectureModel } from '../types';

/** Unwraps an operation that must succeed, so fixtures read as plain data. */
function must<T extends { ok: boolean }>(result: T): Extract<T, { ok: true }> {
  if (!result.ok) throw new Error(`fixture failed: ${JSON.stringify(result)}`);
  return result as Extract<T, { ok: true }>;
}

/**
 * A small expense tracker: a person, the system, two external systems, two
 * containers and two components, with the relations the lab talks about.
 */
export function expensesModel(): ArchitectureModel {
  let m = emptyArchitectureModel();
  const el = (id: string, type: string, name: string, extra: object = {}) => {
    m = must(addElement(m, { id, viewpoint: 'C4', type, name, ...extra })).model;
  };
  const rel = (id: string, sourceId: string, targetId: string, label: string) => {
    m = must(addRelation(m, { id, viewpoint: 'C4', type: 'USES', sourceId, targetId, label })).model;
  };

  el('user', 'PERSON', 'Usuario');
  el('expenses', 'SYSTEM', 'Gastos');
  el('notif', 'SYSTEM', 'Notificaciones del teléfono', { external: true });
  el('backup', 'SYSTEM', 'Copia de seguridad', { external: true });
  el('app', 'CONTAINER', 'App móvil', { parentId: 'expenses', technology: 'Kotlin' });
  el('db', 'CONTAINER', 'Base local', { parentId: 'expenses', technology: 'SQLite' });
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

/**
 * The expense tracker deployed: the phone of its user, holding the app and its database, and a
 * server room with a balancer and two nodes running the sync service.
 */
export function deployedModel(): ArchitectureModel {
  let m = expensesModel();
  const el = (id: string, type: string, name: string, extra: object = {}) => {
    m = must(addElement(m, { id, viewpoint: 'C4', type, name, ...extra })).model;
  };
  const rel = (id: string, sourceId: string, targetId: string, label: string) => {
    m = must(addRelation(m, { id, viewpoint: 'C4', type: 'USES', sourceId, targetId, label })).model;
  };

  el('sync', 'CONTAINER', 'Sincronizador', { parentId: 'expenses', technology: 'Java' });
  rel('r7', 'app', 'sync', 'Envía cambios');

  el('prod', 'ENVIRONMENT', 'Producción');
  el('phone', 'DEPLOYMENT_NODE', 'Teléfono', { parentId: 'prod', technology: 'Android' });
  el('cloud', 'DEPLOYMENT_NODE', 'Nube', { parentId: 'prod', technology: 'AWS' });
  el('server', 'DEPLOYMENT_NODE', 'Servidor', { parentId: 'cloud', technology: 'Linux', replicas: 2 });
  el('balancer', 'INFRA_NODE', 'Balanceador', { parentId: 'cloud', technology: 'nginx' });
  el('i-app', 'INSTANCE', '', { parentId: 'phone', instanceOf: 'app' });
  el('i-db', 'INSTANCE', '', { parentId: 'phone', instanceOf: 'db' });
  el('i-sync', 'INSTANCE', '', { parentId: 'server', instanceOf: 'sync' });
  rel('r8', 'balancer', 'i-sync', 'Reparte peticiones');
  return m;
}
