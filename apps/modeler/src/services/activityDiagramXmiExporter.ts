/**
 * Activity diagram to XMI 2.1 / UML 2.5 (§15, §16): one activity.
 *
 *  - Pins are inside their action, and what a loop, a conditional, a sequence
 *    or an expansion region holds is inside it, flows included.
 *  - Lanes and interruptible regions own nothing: they are groups that list
 *    their nodes, which can be in several at once.
 *  - What catches an exception is a handler of the action it protects.
 *  - A call has a pin for its target and one for each parameter. UML demands
 *    some of these even when the drawing leaves them out; those are written
 *    without a name, and with an id that says so, so a reader can skip them.
 *
 * A trace to an element that is no longer in the model is left out.
 */
import type {
  ActivityNodeKind, DiagramView, IRActivityNode, IRActivityPartition, IRRelation, SemanticModel,
} from '../core/domain/vfs/vfs.types';
import { PIN_RETURN_VALUE } from '../store/activityModelOps';
import { ownerOfOperation, referencedElements } from './xmi/referencedElements';
import { attributeOf, notesXmi, opaque, packaged, uml, xmiDocument, xmiId, type XmiElement } from './xmi/tree';

const SIMPLE: Partial<Record<ActivityNodeKind, string>> = {
  INITIAL: 'InitialNode',
  ACTIVITY_FINAL: 'ActivityFinalNode',
  FLOW_FINAL: 'FlowFinalNode',
  DECISION: 'DecisionNode',
  MERGE: 'MergeNode',
  FORK: 'ForkNode',
  JOIN: 'JoinNode',
  // An object node with no other role is, in UML, a buffer: ObjectNode is abstract.
  OBJECT_NODE: 'CentralBufferNode',
  INPUT_EXPANSION_NODE: 'ExpansionNode',
  OUTPUT_EXPANSION_NODE: 'ExpansionNode',
};
const STRUCTURED = new Set<ActivityNodeKind>(['LOOP_NODE', 'CONDITIONAL_NODE', 'SEQUENCE_NODE', 'EXPANSION_REGION']);
const ACTIONS = new Set<ActivityNodeKind>(['ACTION', 'CALL_OPERATION']);
const PINS = new Set<ActivityNodeKind>(['INPUT_PIN', 'OUTPUT_PIN']);
const isExecutable = (n: IRActivityNode) => ACTIONS.has(n.activityType) || STRUCTURED.has(n.activityType);

/** The id of something UML demands and the drawing does not have. */
export const impliedId = (id: string, role: string) => `${id}_${role}_implied`;

/** The type of each parameter of an operation, as the file declares it. */
function parameterTypes(classifiers: XmiElement[], operationId: string): Map<string, string> {
  const operation = classifiers.flatMap((c) => c.children).find((c) => attributeOf(c, 'xmi:id') === xmiId(operationId));
  return new Map((operation?.children ?? []).filter((c) => c.tag === 'ownedParameter')
    .map((c) => [attributeOf(c, 'xmi:id')!, attributeOf(c, 'type') ?? '']));
}

export function buildActivityDiagramXmi(model: SemanticModel, diagramView: DiagramView | null, diagramName: string): string {
  const drawn = diagramView ? new Set(diagramView.nodes.map((vn) => vn.elementId)) : null;
  const shown = <T extends { id: string }>(all: Record<string, T> | undefined) =>
    Object.values(all ?? {}).filter((element) => !drawn || drawn.has(element.id));
  const partitions: IRActivityPartition[] = shown(model.activityPartitions).sort((a, b) => a.index - b.index);
  const candidates = shown(model.activityNodes);
  const nodeById = new Map(candidates.map((n) => [n.id, n]));
  // A pin is nothing without its action.
  const nodes = candidates.filter((n) => !PINS.has(n.activityType) || nodeById.has(n.ownerActionId ?? ''));
  const activity = model.activities?.[[...nodes, ...partitions][0]?.activityId ?? ''];
  const activityId = activity?.id ?? `activity_${model.id}`;

  /** The structured node that owns this one ('' is the activity); an interruptible region owns nothing. */
  const ownerOf = (node: IRActivityNode): string => {
    if (node.activityType === 'ACTIVITY_PARAMETER_NODE') return '';
    const pinned = PINS.has(node.activityType) ? nodeById.get(node.ownerActionId!) : undefined;
    if (pinned) return ownerOf(pinned);
    const seen = new Set<string>();
    let at = nodeById.get(node.ownerRegionId ?? node.containerId ?? '');
    while (at && !STRUCTURED.has(at.activityType) && !seen.has(at.id)) { seen.add(at.id); at = nodeById.get(at.containerId ?? ''); }
    return at && STRUCTURED.has(at.activityType) && at.id !== node.id ? at.id : '';
  };
  const inside = (owner: string) => nodes.filter((n) => ownerOf(n) === owner && !PINS.has(n.activityType));

  const relations = Object.values(model.relations);
  const isGroup = (id: string) => nodeById.get(id)?.activityType === 'INTERRUPTIBLE_REGION';
  const written = new Set(nodes.map((n) => n.id));
  const joins = (r: IRRelation) => written.has(r.sourceId) && written.has(r.targetId) && !isGroup(r.sourceId) && !isGroup(r.targetId);
  const flows = relations.filter((r) => (r.kind === 'CONTROL_FLOW' || r.kind === 'OBJECT_FLOW') && joins(r));
  const handlers = relations.filter((r) => r.kind === 'EXCEPTION_HANDLER' && joins(r));

  // ── Flows, each inside the innermost node that holds both of its ends ──────
  const ownersOf = (id: string): string[] => {
    const chain: string[] = [];
    // An expansion node is on the border of its region: flows reach it from both sides.
    for (let at = ownerOf(nodeById.get(id)!); at && !chain.includes(at); at = ownerOf(nodeById.get(at)!)) chain.push(at);
    return [...chain, ''];
  };
  const ownerOfFlow = new Map(flows.map((r) => {
    const target = ownersOf(r.targetId);
    return [r.id, ownersOf(r.sourceId).find((owner) => target.includes(owner)) ?? ''];
  }));
  const interrupted = (r: IRRelation) => {
    const region = nodeById.get(nodeById.get(r.sourceId)?.containerId ?? '')?.id;
    return r.isInterrupting && region && isGroup(region) ? region : undefined;
  };
  const flowXmi = (r: IRRelation): XmiElement => {
    const weight = r.weight?.trim();
    const guard = r.guard?.trim();
    return uml('edge', r.kind === 'OBJECT_FLOW' ? 'ObjectFlow' : 'ControlFlow', r.id, {
      name: r.name, source: [r.sourceId], target: [r.targetId], interrupts: [interrupted(r)],
    }, [
      !!guard && opaque('guard', `${r.id}_guard`, guard),
      !!weight && (/^(\d+|\*)$/.test(weight)
        ? uml('weight', 'LiteralUnlimitedNatural', `${r.id}_weight`, { value: weight })
        : opaque('weight', `${r.id}_weight`, weight)),
    ]);
  };
  const flowsIn = (owner: string) => flows.filter((r) => ownerOfFlow.get(r.id) === owner).map(flowXmi);

  // ── What the traces point at goes in the file with them ────────────────────
  const callOf = (n: IRActivityNode) => {
    const operation = n.activityType === 'CALL_OPERATION' ? model.operations?.[n.callsOperationId ?? ''] : undefined;
    const owner = operation && ownerOfOperation(model, operation.id);
    return operation && owner ? { operation, owner } : undefined;
  };
  const referenced = referencedElements(model, [
    ...nodes.flatMap((n) => [n.classifierId, callOf(n)?.owner]),
    ...partitions.map((p) => p.representsId),
    activity?.realizesUseCaseId,
  ]);
  const travels = new Set(referenced.elements.map((e) => attributeOf(e, 'xmi:id')));
  const trace = (id: string | undefined) => [id && travels.has(xmiId(id)) ? id : undefined];

  // ── Actions and their pins ─────────────────────────────────────────────────
  const pinXmi = (tag: string, pin: IRActivityNode, type?: string[]) =>
    uml(tag, pin.activityType === 'INPUT_PIN' ? 'InputPin' : 'OutputPin', pin.id, { name: pin.name, type: type ?? trace(pin.classifierId) });
  const impliedPin = (tag: string, id: string, type: string | undefined) =>
    uml(tag, tag === 'result' ? 'OutputPin' : 'InputPin', id, { type: [type] });

  const handlersOf = (n: IRActivityNode) => handlers.filter((r) => r.sourceId === n.id).map((r) => uml('handler', 'ExceptionHandler', r.id, {
    exceptionType: ['PT_Exception'], handlerBody: [r.targetId], exceptionInput: [impliedId(r.targetId, 'exception')],
  }));
  /** The one pin through which an action receives the exception it handles. */
  const caught = (n: IRActivityNode, tag: string) => handlers.some((r) => r.targetId === n.id)
    && uml(tag, 'InputPin', impliedId(n.id, 'exception'), { type: ['PT_Exception'] });

  const actionXmi = (tag: string, n: IRActivityNode): XmiElement => {
    const pins = nodes.filter((p) => PINS.has(p.activityType) && p.ownerActionId === n.id);
    const inputs = pins.filter((p) => p.activityType === 'INPUT_PIN');
    const outputs = pins.filter((p) => p.activityType === 'OUTPUT_PIN');
    const call = callOf(n);
    if (!call) {
      return uml(tag, 'OpaqueAction', n.id, { name: n.name }, [
        ...handlersOf(n), ...inputs.map((p) => pinXmi('inputValue', p)), caught(n, 'inputValue'), ...outputs.map((p) => pinXmi('outputValue', p)),
      ]);
    }
    const { operation, owner } = call;
    const typeIn = parameterTypes(referenced.elements, operation.id);
    /** The pin that says it is this parameter, or the first one left that says nothing. */
    const take = (left: IRActivityNode[], names: string[]) => {
      const at = left.findIndex((p) => names.includes(p.parameterName || p.name));
      const free = at >= 0 ? at : left.findIndex((p) => !p.parameterName);
      return free >= 0 ? left.splice(free, 1)[0] : undefined;
    };
    const parameters = operation.parameters.filter((p) => p.direction !== 'return');
    const target = inputs.findIndex((p) => !p.parameterName && p.classifierId === owner);
    const targetPin = target >= 0 ? inputs.splice(target, 1)[0] : undefined;
    const pinFor = (pinTag: string, left: IRActivityNode[], names: string[], parameterId: string) => {
      const pin = take(left, names);
      const type = typeIn.get(xmiId(parameterId));
      return pin ? pinXmi(pinTag, pin, type ? [type] : undefined) : impliedPin(pinTag, impliedId(n.id, parameterId), type);
    };
    const each = (pinTag: string, left: IRActivityNode[], directions: string[]) => parameters.flatMap((p, i) =>
      (directions.includes(p.direction ?? 'in') ? [pinFor(pinTag, left, [p.name], `${operation.id}_in${i}`)] : []));
    const returned = `${operation.id}_return`;
    return uml(tag, 'CallOperationAction', n.id, { name: n.name, operation: [operation.id] }, [
      ...handlersOf(n),
      ...each('argument', inputs, ['in', 'inout']), ...inputs.map((p) => pinXmi('argument', p)), caught(n, 'argument'),
      ...each('result', outputs, ['out', 'inout']),
      typeIn.has(xmiId(returned)) && pinFor('result', outputs, [PIN_RETURN_VALUE], returned),
      ...outputs.map((p) => pinXmi('result', p)),
      targetPin ? pinXmi('target', targetPin) : impliedPin('target', impliedId(n.id, 'target'), owner),
    ]);
  };

  // ── Nodes, and the ones that hold others ───────────────────────────────────
  const nodeXmi = (n: IRActivityNode, tag = 'node'): XmiElement | undefined => {
    if (n.activityType === 'INTERRUPTIBLE_REGION') return undefined;
    if (ACTIONS.has(n.activityType)) return actionXmi(tag, n);
    if (STRUCTURED.has(n.activityType)) return structuredXmi(tag === 'node' && ownerOf(n) === '' ? 'structuredNode' : tag, n);
    if (n.activityType === 'ACTIVITY_PARAMETER_NODE') {
      return uml('node', 'ActivityParameterNode', n.id, { name: n.name, type: trace(n.classifierId), parameter: [`${n.id}_param`] });
    }
    return uml('node', SIMPLE[n.activityType]!, n.id, { name: n.name, type: trace(n.classifierId) });
  };
  const structuredXmi = (tag: string, n: IRActivityNode): XmiElement => {
    const content = inside(n.id);
    const run = content.filter(isExecutable).map((c) => c.id);
    const body = (as = 'node') => [...content.map((c) => nodeXmi(c, isExecutable(c) ? as : 'node')), ...flowsIn(n.id)];
    if (n.activityType === 'SEQUENCE_NODE') return uml(tag, 'SequenceNode', n.id, { name: n.name }, [...handlersOf(n), ...body('executableNode')]);
    if (n.activityType === 'EXPANSION_REGION') {
      const border = (kind: ActivityNodeKind) => content.filter((c) => c.activityType === kind).map((c) => c.id);
      const inputs = border('INPUT_EXPANSION_NODE');
      const input = impliedId(n.id, 'input');
      return uml(tag, 'ExpansionRegion', n.id, {
        name: n.name, mode: (n.mode ?? 'PARALLEL').toLowerCase(),
        inputElement: inputs.length ? inputs : [input], outputElement: border('OUTPUT_EXPANSION_NODE'),
      }, [...handlersOf(n), ...body(), inputs.length === 0 && uml('node', 'ExpansionNode', input)]);
    }
    // The condition is an action that yields it, which is how a loop or a clause asks.
    const test = `${n.id}_test`;
    const asks = uml('node', 'ValueSpecificationAction', test, {}, [
      opaque('value', `${test}_value`, n.testExpression?.trim() ?? ''),
      uml('result', 'OutputPin', `${test}_result`, { type: ['PT_Boolean'] }),
    ]);
    const asked = { test: [test], decider: [`${test}_result`] };
    return n.activityType === 'LOOP_NODE'
      ? uml(tag, 'LoopNode', n.id, { name: n.name, isTestedFirst: true, ...asked, bodyPart: run }, [...handlersOf(n), asks, ...body()])
      : uml(tag, 'ConditionalNode', n.id, { name: n.name },
        [...handlersOf(n), asks, ...body(), uml('clause', 'Clause', `${n.id}_clause`, { ...asked, body: run })]);
  };

  const regions = nodes.filter((n) => n.activityType === 'INTERRUPTIBLE_REGION');
  const atTop = inside('').filter((n) => !isGroup(n.id));
  const members = (belongs: (n: IRActivityNode) => boolean) =>
    nodes.filter((n) => belongs(n) && !PINS.has(n.activityType) && !isGroup(n.id)).map((n) => n.id);
  const useCase = activity?.realizesUseCaseId && travels.has(xmiId(activity.realizesUseCaseId)) ? activity.realizesUseCaseId : undefined;
  const declared = new Set(referenced.types.map((t) => attributeOf(t, 'xmi:id')));
  const needs = (id: string, name: string, when: boolean) => when && !declared.has(id) && packaged('PrimitiveType', id, { name });

  return xmiDocument('ACTIVITY_DIAGRAM', model.id, diagramName, [
    ...referenced.types, ...referenced.elements,
    needs('PT_Boolean', 'Boolean', nodes.some((n) => n.activityType === 'LOOP_NODE' || n.activityType === 'CONDITIONAL_NODE')),
    needs('PT_Exception', 'Exception', handlers.length > 0),
    packaged('Activity', activityId, {
      name: activity?.name || diagramName, partition: partitions.map((p) => p.id),
      // Eclipse UML2 wants what the activity owns listed on it too; a structured node counts as both.
      node: atTop.map((n) => n.id),
      group: [...partitions, ...regions, ...atTop.filter((n) => STRUCTURED.has(n.activityType))].map((g) => g.id),
    }, [
      ...nodes.filter((n) => n.activityType === 'ACTIVITY_PARAMETER_NODE').map((n) => uml('ownedParameter', 'Parameter', `${n.id}_param`, {
        name: n.name, direction: (n.parameterDirection ?? 'IN').toLowerCase(), type: trace(n.classifierId),
      })),
      ...atTop.map((n) => nodeXmi(n)),
      ...flowsIn(''),
      ...partitions.map((p) => uml('group', 'ActivityPartition', p.id, {
        name: p.name, represents: trace(p.representsId), node: members((n) => n.partitionId === p.id),
      })),
      ...regions.map((g) => uml('group', 'InterruptibleActivityRegion', g.id, {
        name: g.name, node: members((n) => n.containerId === g.id),
        interruptingEdge: flows.filter((r) => interrupted(r) === g.id).map((r) => r.id),
      })),
    ]),
    !!useCase && packaged('Realization', `realization_${activityId}`, { client: [activityId], supplier: [useCase] }),
    ...notesXmi(diagramView),
  ]);
}
