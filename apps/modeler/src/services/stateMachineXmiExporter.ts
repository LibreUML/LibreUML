/**
 * State machine XMI 2.1 / UML 2.5.1 exporter (§14, ADR-0028).
 *
 *  - uml:StateMachine, owned by its context class (`ownedBehavior`) when it has
 *    one, packaged on its own otherwise; it is the `classifierBehavior` only of
 *    an active class, which are the ones UML lets have it
 *  - uml:Region → uml:State, uml:FinalState, uml:Pseudostate; a composite state
 *    owns a region of its own
 *  - entry / do / exit and effects as uml:OpaqueBehavior
 *  - guards as uml:Constraint with a uml:OpaqueExpression
 *  - a trigger is a uml:SignalEvent of a uml:Signal named after it, shared by
 *    every transition waiting for the same name
 *
 * Archive output, like the other exporters: positions stay in `.luml`, and a
 * reference is only written when what it points at is in the document.
 */

import type {
  SemanticModel,
  DiagramView,
  IRStateMachine,
  IRStateVertex,
  IRRelation,
  StateVertexKind,
} from '../core/domain/vfs/vfs.types';
import { notesXmi, opaque, packaged, uml, xmiDocument, type XmiElement } from './xmi/tree';

/** PseudostateKind literals (UML 2.5.1 §14.5.8). */
const PSEUDOSTATE_KIND: Partial<Record<StateVertexKind, string>> = {
  INITIAL: 'initial',
  CHOICE: 'choice',
  JUNCTION: 'junction',
  FORK: 'fork',
  JOIN: 'join',
  SHALLOW_HISTORY: 'shallowHistory',
  DEEP_HISTORY: 'deepHistory',
  TERMINATE: 'terminate',
};

interface Machine {
  machine: IRStateMachine;
  vertices: IRStateVertex[];
  /** Transitions by the region that owns them: a state id, or '' for the top one. */
  transitions: Map<string, IRRelation[]>;
}

const behaviour = (tag: string, id: string, text: string | undefined) =>
  !!text && opaque(tag, id, text, 'OpaqueBehavior', text);

function transitionXmi(t: IRRelation, events: Map<string, string>): XmiElement {
  const guard = t.guard?.trim();
  const trigger = t.trigger?.trim();
  return uml('transition', 'Transition', t.id, {
    name: t.name, source: [t.sourceId], target: [t.targetId], guard: [guard && `${t.id}_guard`],
  }, [
    !!trigger && uml('trigger', 'Trigger', `${t.id}_trigger`, { name: trigger, event: [events.get(trigger)] }),
    !!guard && uml('ownedRule', 'Constraint', `${t.id}_guard`, {}, [opaque('specification', `${t.id}_guard_spec`, guard)]),
    behaviour('effect', `${t.id}_effect`, t.effect?.trim()),
  ]);
}

/** The region holding the direct children of `parent` ('' is the machine itself). */
function regionXmi(m: Machine, parent: string, events: Map<string, string>): XmiElement {
  const vertexXmi = (v: IRStateVertex): XmiElement => {
    const kind = PSEUDOSTATE_KIND[v.vertexType];
    if (kind) return uml('subvertex', 'Pseudostate', v.id, { name: v.name, kind });
    if (v.vertexType === 'FINAL') return uml('subvertex', 'FinalState', v.id, { name: v.name });
    return uml('subvertex', 'State', v.id, { name: v.name }, [
      behaviour('entry', `${v.id}_entry`, v.entry),
      behaviour('doActivity', `${v.id}_do`, v.doActivity),
      behaviour('exit', `${v.id}_exit`, v.exit),
      m.vertices.some((child) => child.parentStateId === v.id) && regionXmi(m, v.id, events),
    ]);
  };
  return uml('region', 'Region', `${parent || m.machine.id}_region`, {}, [
    ...m.vertices.filter((v) => (v.parentStateId ?? '') === parent).map(vertexXmi),
    ...(m.transitions.get(parent) ?? []).map((t) => transitionXmi(t, events)),
  ]);
}

/** The states a vertex is inside of, innermost first, ending with '' for the machine. */
function containers(vertex: IRStateVertex, byId: Map<string, IRStateVertex>): string[] {
  const chain: string[] = [];
  let at = vertex.parentStateId;
  while (at && byId.has(at) && !chain.includes(at)) {
    chain.push(at);
    at = byId.get(at)!.parentStateId;
  }
  return [...chain, ''];
}

/** The machines the diagram draws, with everything their drawn states hold. */
function machinesInScope(model: SemanticModel, view: DiagramView | null): Machine[] {
  const all = Object.values(model.stateVertices ?? {});
  const byId = new Map(all.map((v) => [v.id, v]));
  const drawn = view ? new Set(view.nodes.map((n) => n.elementId).filter(Boolean)) : null;
  const included = new Set<string>();
  for (const v of all) {
    const chain = [v.id, ...containers(v, byId)];
    // Drawn itself, or inside something drawn; what contains it comes along.
    if (!drawn || chain.some((id) => drawn.has(id))) chain.forEach((id) => id && included.add(id));
  }

  return Object.values(model.stateMachines ?? {}).flatMap((machine) => {
    const vertices = all.filter((v) => v.stateMachineId === machine.id && included.has(v.id));
    if (vertices.length === 0) return [];
    const own = new Map(vertices.map((v) => [v.id, v]));
    const transitions = new Map<string, IRRelation[]>();
    for (const r of Object.values(model.relations ?? {})) {
      const source = own.get(r.sourceId);
      const target = own.get(r.targetId);
      if (r.kind !== 'TRANSITION' || !source || !target) continue;
      // Owned by the innermost region holding both ends.
      const above = new Set(containers(target, own));
      const owner = containers(source, own).find((c) => above.has(c)) ?? '';
      transitions.set(owner, [...(transitions.get(owner) ?? []), r]);
    }
    return [{ machine, vertices, transitions }];
  });
}

export function buildStateMachineXmi(
  model: SemanticModel,
  diagramView: DiagramView | null,
  diagramName: string,
): string {
  const machines = machinesInScope(model, diagramView);
  const events = new Map<string, string>();
  const waitedFor = machines.flatMap((m) => [...m.transitions.values()].flat()).map((t) => t.trigger?.trim());
  // By name, so that the same machine always gives the same file.
  for (const name of [...new Set(waitedFor)].sort()) if (name) events.set(name, `event_${events.size + 1}`);

  // A class that is the context of several machines is written once.
  const byContext = new Map<string, Machine[]>();
  for (const m of machines) {
    const context = m.machine.contextClassifierId;
    const key = context && model.classes[context] ? context : '';
    byContext.set(key, [...(byContext.get(key) ?? []), m]);
  }
  const machineXmi = (m: Machine, tag = 'packagedElement') =>
    uml(tag, 'StateMachine', m.machine.id, { name: m.machine.name || diagramName }, [regionXmi(m, '', events)]);

  return xmiDocument('STATE_MACHINE_DIAGRAM', model.id, diagramName, [
    ...[...events].flatMap(([name, id]) => [
      packaged('Signal', `${id}_signal`, { name }),
      packaged('SignalEvent', id, { name, signal: [`${id}_signal`] }),
    ]),
    ...[...byContext].flatMap(([context, owned]) => {
      if (!context) return owned.map((m) => machineXmi(m));
      const { name, isActive } = model.classes[context];
      return [packaged('Class', context, { name, isActive, classifierBehavior: [isActive ? owned[0].machine.id : undefined] },
        owned.map((m) => machineXmi(m, 'ownedBehavior')))];
    }),
    ...notesXmi(diagramView),
  ]);
}
