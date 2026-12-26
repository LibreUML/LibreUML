/**
 * State machine XMI 2.1 / UML 2.5.1 exporter (§14, ADR-0028).
 *
 *  - uml:StateMachine, owned by its context class (`ownedBehavior` and
 *    `classifierBehavior`) when it has one, packaged on its own otherwise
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
import { esc, xmiId, xmiHeader, xmiFooter, downloadXml } from './xmi/xmiHelpers';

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

function behaviour(tag: string, id: string, text: string, indent: string): string[] {
  return [
    `${indent}<${tag} xmi:type="uml:OpaqueBehavior" xmi:id="${id}" name="${esc(text)}">`,
    `${indent}  <body>${esc(text)}</body>`,
    `${indent}</${tag}>`,
  ];
}

const signalKey = (trigger: string) => trigger.trim();

function transitionXml(t: IRRelation, events: Map<string, string>, indent: string): string[] {
  const id = xmiId(t.id);
  const guard = t.guard?.trim();
  const effect = t.effect?.trim();
  const trigger = t.trigger?.trim();
  const attrs = `xmi:type="uml:Transition" xmi:id="${id}" source="${xmiId(t.sourceId)}" target="${xmiId(t.targetId)}"`
    + (guard ? ` guard="${id}_guard"` : '');
  if (!guard && !effect && !trigger) return [`${indent}<transition ${attrs}/>`];

  const lines = [`${indent}<transition ${attrs}>`];
  if (trigger) {
    lines.push(`${indent}  <trigger xmi:type="uml:Trigger" xmi:id="${id}_trigger" name="${esc(trigger)}" event="${events.get(signalKey(trigger))}"/>`);
  }
  if (guard) {
    lines.push(
      `${indent}  <ownedRule xmi:type="uml:Constraint" xmi:id="${id}_guard">`,
      `${indent}    <specification xmi:type="uml:OpaqueExpression" xmi:id="${id}_guard_spec">`,
      `${indent}      <body>${esc(guard)}</body>`,
      `${indent}    </specification>`,
      `${indent}  </ownedRule>`,
    );
  }
  if (effect) lines.push(...behaviour('effect', `${id}_effect`, effect, `${indent}  `));
  lines.push(`${indent}</transition>`);
  return lines;
}

/** The region holding the direct children of `parent` ('' is the machine itself). */
function regionXml(m: Machine, parent: string, events: Map<string, string>, indent: string): string[] {
  const inside = m.vertices.filter((v) => (v.parentStateId ?? '') === parent);
  const id = `${xmiId(parent || m.machine.id)}_region`;
  const lines = [`${indent}<region xmi:type="uml:Region" xmi:id="${id}">`];
  for (const v of inside) {
    const vid = xmiId(v.id);
    const name = v.name ? ` name="${esc(v.name)}"` : '';
    const kind = PSEUDOSTATE_KIND[v.vertexType];
    if (kind) {
      lines.push(`${indent}  <subvertex xmi:type="uml:Pseudostate" xmi:id="${vid}"${name} kind="${kind}"/>`);
      continue;
    }
    if (v.vertexType === 'FINAL') {
      lines.push(`${indent}  <subvertex xmi:type="uml:FinalState" xmi:id="${vid}"${name}/>`);
      continue;
    }
    const body: string[] = [];
    if (v.entry) body.push(...behaviour('entry', `${vid}_entry`, v.entry, `${indent}    `));
    if (v.doActivity) body.push(...behaviour('doActivity', `${vid}_do`, v.doActivity, `${indent}    `));
    if (v.exit) body.push(...behaviour('exit', `${vid}_exit`, v.exit, `${indent}    `));
    if (m.vertices.some((child) => child.parentStateId === v.id)) {
      body.push(...regionXml(m, v.id, events, `${indent}    `));
    }
    const head = `${indent}  <subvertex xmi:type="uml:State" xmi:id="${vid}"${name}`;
    if (body.length === 0) lines.push(`${head}/>`);
    else lines.push(`${head}>`, ...body, `${indent}  </subvertex>`);
  }
  for (const t of m.transitions.get(parent) ?? []) lines.push(...transitionXml(t, events, `${indent}  `));
  lines.push(`${indent}</region>`);
  return lines;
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
  const lines = xmiHeader(model.id, diagramName);

  const events = new Map<string, string>();
  for (const m of machines) {
    for (const t of [...m.transitions.values()].flat()) {
      const name = t.trigger?.trim();
      if (!name || events.has(signalKey(name))) continue;
      const n = events.size + 1;
      events.set(signalKey(name), `event_${n}`);
      lines.push(
        `  <packagedElement xmi:type="uml:Signal" xmi:id="signal_${n}" name="${esc(name)}"/>`,
        `  <packagedElement xmi:type="uml:SignalEvent" xmi:id="event_${n}" name="${esc(name)}" signal="signal_${n}"/>`,
      );
    }
  }

  // A class that is the context of several machines is written once.
  const byContext = new Map<string, Machine[]>();
  for (const m of machines) {
    const context = m.machine.contextClassifierId;
    const key = context && model.classes[context] ? context : '';
    byContext.set(key, [...(byContext.get(key) ?? []), m]);
  }

  const machineXml = (m: Machine, tag: string, indent: string) => [
    `${indent}<${tag} xmi:type="uml:StateMachine" xmi:id="${xmiId(m.machine.id)}" name="${esc(m.machine.name || diagramName)}">`,
    ...regionXml(m, '', events, `${indent}  `),
    `${indent}</${tag}>`,
  ];

  for (const [context, owned] of byContext) {
    if (!context) {
      for (const m of owned) lines.push(...machineXml(m, 'packagedElement', '  '));
      continue;
    }
    lines.push(
      `  <packagedElement xmi:type="uml:Class" xmi:id="${xmiId(context)}" name="${esc(model.classes[context].name)}" classifierBehavior="${xmiId(owned[0].machine.id)}">`,
      ...owned.flatMap((m) => machineXml(m, 'ownedBehavior', '    ')),
      `  </packagedElement>`,
    );
  }

  lines.push(...xmiFooter());
  return lines.join('\n');
}

export function downloadStateMachineXmi(
  model: SemanticModel,
  diagramView: DiagramView | null,
  diagramName: string,
): void {
  downloadXml(buildStateMachineXmi(model, diagramView, diagramName), diagramName);
}
