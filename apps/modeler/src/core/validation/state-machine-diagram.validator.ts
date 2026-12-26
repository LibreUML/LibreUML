/**
 * State machine rules (UML 2.5 §14.5). What would make the machine meaningless
 * is an error; what is merely incomplete or odd is a warning.
 */
import i18n from 'i18next';
import type { DomainNode } from '../domain/models/nodes';
import type { StateVertexNode } from '../domain/models/nodes/state-machine.types';
import type { DomainEdge } from '../domain/models/edges';
import type { BaseValidator } from './base-validator.types';
import type { ValidationResult } from '../registry/diagram-registry.types';
import type { IRRelation, IRStateVertex, SemanticModel, StateVertexKind } from '../domain/vfs/vfs.types';
import { canTransition } from '../../store/stateMachineModelOps';

const ok: ValidationResult = { isValid: true };

const text = (key: string, values?: Record<string, unknown>) =>
  i18n.t(`stateMachine.validation.${key}`, values) as string;

const vertexKindOf = (node: DomainNode): StateVertexKind | null =>
  node.type.startsWith('SM_') ? (node.type.slice(3) as StateVertexKind) : null;

const PSEUDO_HISTORY: ReadonlySet<StateVertexKind> = new Set(['SHALLOW_HISTORY', 'DEEP_HISTORY']);

export class StateMachineDiagramValidator implements BaseValidator {
  validateConnection(sourceNode: DomainNode, targetNode: DomainNode, edgeType: string): ValidationResult {
    const source = vertexKindOf(sourceNode);
    const target = vertexKindOf(targetNode);
    if (edgeType !== 'TRANSITION' || !source || !target) {
      return { isValid: false, errors: [text('notATransition')] };
    }
    if (!canTransition(source, target)) {
      return { isValid: false, errors: [text(source === 'FINAL' || source === 'TERMINATE' ? 'leavesEnd' : 'entersStart')] };
    }
    return ok;
  }

  validateNode(node: DomainNode): ValidationResult {
    if (vertexKindOf(node) !== 'STATE') return ok;
    return (node as StateVertexNode).name?.trim() ? ok : { isValid: true, warnings: [text('unnamedState')] };
  }

  validateEdge(edge: DomainEdge, sourceNode: DomainNode, targetNode: DomainNode): ValidationResult {
    return this.validateConnection(sourceNode, targetNode, edge.type);
  }

  /** The rules that need the whole machine: what starts it, what branches and what can be reached. */
  validateMachine(machineId: string, model: SemanticModel): ValidationResult {
    const errors: string[] = [];
    const warnings: string[] = [];
    const vertices = Object.values(model.stateVertices ?? {}).filter((v) => v.stateMachineId === machineId);
    const ids = new Set(vertices.map((v) => v.id));
    const transitions = Object.values(model.relations ?? {}).filter(
      (r) => r.kind === 'TRANSITION' && ids.has(r.sourceId) && ids.has(r.targetId),
    );
    const outgoing = (id: string) => transitions.filter((t) => t.sourceId === id);
    const incoming = (id: string) => transitions.filter((t) => t.targetId === id);
    const nameOf = (v: IRStateVertex) => v.name?.trim() || text(`kind.${v.vertexType}`);

    const initials = vertices.filter((v) => v.vertexType === 'INITIAL');
    if (vertices.some((v) => v.vertexType === 'STATE') && !initials.some((v) => !v.parentStateId)) {
      warnings.push(text('noInitial'));
    }
    const perRegion = new Map<string, number>();
    for (const v of initials) perRegion.set(v.parentStateId ?? '', (perRegion.get(v.parentStateId ?? '') ?? 0) + 1);
    if ([...perRegion.values()].some((count) => count > 1)) errors.push(text('severalInitials'));

    for (const v of vertices) {
      const name = nameOf(v);
      const out = outgoing(v.id);
      const inn = incoming(v.id);
      switch (v.vertexType) {
        case 'INITIAL':
          if (out.length === 0) warnings.push(text('initialUnconnected'));
          if (out.length > 1) errors.push(text('initialBranches'));
          if (out.some((t) => t.trigger?.trim() || t.guard?.trim())) warnings.push(text('initialConditioned'));
          break;
        case 'CHOICE':
        case 'JUNCTION':
          if (out.length < 2) warnings.push(text('oneWayBranch', { name }));
          break;
        case 'FORK':
          if (inn.length !== 1 || out.length < 2) warnings.push(text('forkShape'));
          break;
        case 'JOIN':
          if (inn.length < 2 || out.length !== 1) warnings.push(text('joinShape'));
          break;
        case 'STATE':
          if (nondeterministic(out)) warnings.push(text('ambiguousTrigger', { name }));
          break;
        default:
          if (PSEUDO_HISTORY.has(v.vertexType) && !v.parentStateId) warnings.push(text('historyOutside'));
      }
    }

    if (initials.length > 0) {
      for (const v of unreachable(vertices, transitions)) {
        if (v.vertexType === 'STATE') warnings.push(text('unreachable', { name: nameOf(v) }));
      }
    }

    return { isValid: errors.length === 0, errors, warnings };
  }
}

/** Two unguarded ways out on the same event: which one is taken is undefined. */
function nondeterministic(out: IRRelation[]): boolean {
  const seen = new Set<string>();
  for (const t of out) {
    const trigger = t.trigger?.trim();
    if (!trigger || t.guard?.trim()) continue;
    if (seen.has(trigger)) return true;
    seen.add(trigger);
  }
  return false;
}

/**
 * Vertices no path leads to from any initial pseudostate. Entering a vertex
 * also enters the composite states around it, and a transition leaving a
 * composite state can be taken from anywhere inside it.
 */
function unreachable(vertices: IRStateVertex[], transitions: IRRelation[]): IRStateVertex[] {
  const byId = new Map(vertices.map((v) => [v.id, v]));
  const reached = new Set<string>();
  const queue = vertices.filter((v) => v.vertexType === 'INITIAL' && !v.parentStateId).map((v) => v.id);
  while (queue.length > 0) {
    const id = queue.pop()!;
    if (reached.has(id)) continue;
    reached.add(id);
    const vertex = byId.get(id);
    if (vertex?.parentStateId) queue.push(vertex.parentStateId);
    for (const t of transitions) if (t.sourceId === id) queue.push(t.targetId);
    // Entering a composite state starts at its own initial pseudostate.
    for (const v of vertices) if (v.parentStateId === id && v.vertexType === 'INITIAL') queue.push(v.id);
  }
  return vertices.filter((v) => !reached.has(v.id));
}

export const stateMachineDiagramValidator = new StateMachineDiagramValidator();
