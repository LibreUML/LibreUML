/**
 * The rules of state machines, written once and applied to whichever model owns
 * them: the project's or a standalone file's (ADR-0001, ADR-0028).
 *
 * These functions mutate the model they are given; callers wrap them in one
 * undo step.
 */
import type {
  IRStateMachine,
  IRStateVertex,
  SemanticModel,
  StateVertexKind,
} from '../core/domain/vfs/vfs.types';

type NewMachine = Omit<IRStateMachine, 'id' | 'kind'>;
type NewVertex = Omit<IRStateVertex, 'id' | 'kind'>;

export function applyCreateStateMachine(model: SemanticModel, id: string, data: NewMachine): void {
  model.stateMachines ??= {};
  model.stateMachines[id] = { ...data, id, kind: 'STATE_MACHINE' };
  model.updatedAt = Date.now();
}

/** The machine a diagram already draws, or a new one for its first vertex. */
export function getOrCreateStateMachineId(
  model: SemanticModel,
  diagramViewNodes: readonly { elementId: string }[],
  machineName: string,
): string {
  for (const vn of diagramViewNodes) {
    const machineId = model.stateVertices?.[vn.elementId]?.stateMachineId;
    if (machineId) return machineId;
  }
  const id = crypto.randomUUID();
  applyCreateStateMachine(model, id, { name: machineName });
  return id;
}

export function applyUpdateStateMachine(model: SemanticModel, id: string, patch: Partial<IRStateMachine>): void {
  if (!model.stateMachines?.[id]) return;
  model.stateMachines[id] = { ...model.stateMachines[id], ...patch, id, kind: 'STATE_MACHINE' };
  model.updatedAt = Date.now();
}

export function applyDeleteStateMachine(model: SemanticModel, id: string): void {
  if (!model.stateMachines?.[id]) return;
  delete model.stateMachines[id];
  const vertices = Object.values(model.stateVertices ?? {}).filter((v) => v.stateMachineId === id);
  for (const vertex of vertices) applyDeleteStateVertex(model, vertex.id);
  model.updatedAt = Date.now();
}

export function applyCreateStateVertex(model: SemanticModel, id: string, data: NewVertex): void {
  model.stateVertices ??= {};
  model.stateVertices[id] = { ...data, id, kind: 'STATE_VERTEX' };
  model.updatedAt = Date.now();
}

export function applyUpdateStateVertex(model: SemanticModel, id: string, patch: Partial<IRStateVertex>): void {
  const current = model.stateVertices?.[id];
  if (!current) return;
  const next: IRStateVertex = { ...current, ...patch, id, kind: 'STATE_VERTEX' };
  // An emptied behaviour is one the state does not have.
  for (const key of ['entry', 'doActivity', 'exit'] as const) {
    if (!next[key]?.trim()) delete next[key];
  }
  model.stateVertices![id] = next;
  model.updatedAt = Date.now();
}

/** A copy of a vertex beside the original: same behaviours, no transitions. */
export function applyDuplicateStateVertex(model: SemanticModel, id: string, newId: string): void {
  const vertex = model.stateVertices?.[id];
  if (!vertex) return;
  let name = vertex.name;
  if (name) {
    const taken = new Set(Object.values(model.stateVertices!).map((v) => v.name));
    let n = 2;
    while (taken.has(`${name} ${n}`)) n += 1;
    name = `${name} ${n}`;
  }
  applyCreateStateVertex(model, newId, { ...vertex, name });
}

/** A vertex and every vertex nested inside it, however deep. */
export function stateVertexSubtree(model: SemanticModel, id: string): Set<string> {
  const found = new Set([id]);
  const all = Object.values(model.stateVertices ?? {});
  for (let added = true; added; ) {
    added = false;
    for (const v of all) {
      if (v.parentStateId && found.has(v.parentStateId) && !found.has(v.id)) {
        found.add(v.id);
        added = true;
      }
    }
  }
  return found;
}

/** Deleting a composite state takes what is inside, and every transition touching any of it. */
export function applyDeleteStateVertex(model: SemanticModel, id: string): void {
  if (!model.stateVertices?.[id]) return;
  const gone = stateVertexSubtree(model, id);
  for (const vertexId of gone) delete model.stateVertices[vertexId];
  for (const [relationId, relation] of Object.entries(model.relations ?? {})) {
    if (gone.has(relation.sourceId) || gone.has(relation.targetId)) delete model.relations[relationId];
  }
  model.updatedAt = Date.now();
}

/**
 * Nests a vertex in a composite state, or takes it out. Refused when the new
 * parent is not a state of the same machine or is inside the vertex itself.
 */
export function applySetStateParent(model: SemanticModel, id: string, parentStateId: string | undefined): void {
  const vertex = model.stateVertices?.[id];
  if (!vertex) return;
  if (parentStateId) {
    const parent = model.stateVertices![parentStateId];
    if (!parent || parent.vertexType !== 'STATE' || parent.stateMachineId !== vertex.stateMachineId) return;
    if (stateVertexSubtree(model, id).has(parentStateId)) return;
    vertex.parentStateId = parentStateId;
  } else {
    delete vertex.parentStateId;
  }
  model.updatedAt = Date.now();
}

/** A vertex just created on a state: it joins that state's machine, inside it. */
export function applyStateBornInside(model: SemanticModel, id: string, parentStateId: string): void {
  const vertex = model.stateVertices?.[id];
  const parent = model.stateVertices?.[parentStateId];
  if (!vertex || !parent) return;
  vertex.stateMachineId = parent.stateMachineId;
  applySetStateParent(model, id, parentStateId);
}

/** The life cycle of a deleted classifier stays; it just no longer names it. */
export function clearStateMachineContextRefs(model: SemanticModel, deletedClassifierId: string): void {
  for (const machine of Object.values(model.stateMachines ?? {})) {
    if (machine.contextClassifierId === deletedClassifierId) delete machine.contextClassifierId;
  }
}

/** Pseudostates a transition may never leave, or never reach. */
const NO_OUTGOING: ReadonlySet<StateVertexKind> = new Set(['FINAL', 'TERMINATE']);
const NO_INCOMING: ReadonlySet<StateVertexKind> = new Set(['INITIAL']);

/** Whether a transition from one vertex kind to another means anything (UML 2.5 §14.5). */
export function canTransition(source: StateVertexKind, target: StateVertexKind): boolean {
  return !NO_OUTGOING.has(source) && !NO_INCOMING.has(target);
}

/** Why a transition between two elements means nothing, as a key of the rule; null when it does. */
export function transitionRefusal(
  model: SemanticModel,
  sourceId: string,
  targetId: string,
): 'entersStart' | 'leavesEnd' | 'notATransition' | null {
  const source = model.stateVertices?.[sourceId];
  const target = model.stateVertices?.[targetId];
  if (!source || !target) return 'notATransition';
  if (canTransition(source.vertexType, target.vertexType)) return null;
  return target.vertexType === 'INITIAL' ? 'entersStart' : 'leavesEnd';
}
