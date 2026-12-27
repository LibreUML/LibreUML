/** The activities of a file: actions and their pins, structured nodes, lanes and flows. */
import type { ActivityExpansionMode, ActivityNodeKind, IRActivityNode, IROperation } from '../../../core/domain/vfs/vfs.types';
import { PIN_RETURN_VALUE } from '../../../store/activityModelOps';
import { named, relate, type Reading } from './reading';

const KINDS: Record<string, ActivityNodeKind> = {
  InitialNode: 'INITIAL', ActivityFinalNode: 'ACTIVITY_FINAL', FlowFinalNode: 'FLOW_FINAL', DecisionNode: 'DECISION',
  MergeNode: 'MERGE', ForkNode: 'FORK', JoinNode: 'JOIN', CentralBufferNode: 'OBJECT_NODE', DataStoreNode: 'OBJECT_NODE',
  ObjectNode: 'OBJECT_NODE', LoopNode: 'LOOP_NODE', ConditionalNode: 'CONDITIONAL_NODE', SequenceNode: 'SEQUENCE_NODE',
  StructuredActivityNode: 'SEQUENCE_NODE', ExpansionRegion: 'EXPANSION_REGION', InterruptibleActivityRegion: 'INTERRUPTIBLE_REGION',
  ActivityParameterNode: 'ACTIVITY_PARAMETER_NODE', ExpansionNode: 'INPUT_EXPANSION_NODE',
  InputPin: 'INPUT_PIN', ValuePin: 'INPUT_PIN', ActionInputPin: 'INPUT_PIN', OutputPin: 'OUTPUT_PIN',
};
const PINS = new Set<ActivityNodeKind>(['INPUT_PIN', 'OUTPUT_PIN']);
const HOLDERS = new Set<ActivityNodeKind>(['LOOP_NODE', 'CONDITIONAL_NODE', 'SEQUENCE_NODE', 'EXPANSION_REGION']);
const isImplied = (id: string) => id.endsWith('_implied');

/** The parameter a pin stands for: they come in the order the operation declares them. */
function parameterOf(operation: IROperation | undefined, tag: string, at: number): string | undefined {
  if (!operation || at < 0) return undefined;
  const names = (directions: string[]) => operation.parameters.filter((p) => directions.includes(p.direction ?? 'in')).map((p) => p.name);
  if (tag === 'argument') return names(['in', 'inout'])[at];
  if (tag !== 'result') return undefined;
  return [...names(['out', 'inout']), ...(operation.returnType && operation.returnType !== 'void' ? [PIN_RETURN_VALUE] : [])][at];
}

function readActivity(reading: Reading, activity: Element): void {
  const { file, model } = reading;
  const base = named(reading, activity);
  const nodes: Record<string, IRActivityNode> = {};
  const everything = file.within(activity);
  const classifier = (el: Element) => {
    const id = file.ref(el, 'type');
    return id && [model.classes, model.interfaces, model.enums, model.dataTypes].some((all) => all[id]) ? { classifierId: id } : {};
  };

  // The action that yields a condition is how UML asks it: here it is the text of the node.
  const tests = new Set(everything.flatMap((el) => file.refs(el, 'test')));
  const conditionOf = (el: Element) => [el, ...file.children(el, 'clause')].flatMap((e) => file.refs(e, 'test'))
    .flatMap((id) => file.get(id) ?? []).map((test) => {
      [test, ...file.within(test)].forEach((part) => file.take(part));
      return file.text(file.children(test, 'value')[0]);
    }).find(Boolean);

  const visit = (el: Element, holder: { structured?: string; action?: Element }): void => {
    const type = file.typeOf(el);
    const id = file.idOf(el);
    if (isImplied(id) || tests.has(id) || el.localName === 'ownedParameter' || el.localName === 'handler') return;
    const activityType = KINDS[type] ?? (type.endsWith('Action') ? (type === 'CallOperationAction' ? 'CALL_OPERATION' : 'ACTION') : undefined);
    if (!activityType) {
      if (el.localName !== 'edge') file.children(el).forEach((child) => visit(child, holder));
      return;
    }
    // A pin says nothing without its action.
    if (PINS.has(activityType) && !holder.action) return;
    const node: IRActivityNode = { ...named(reading, el), kind: 'ACTIVITY_NODE', activityType, activityId: base.id, ...classifier(el) };
    nodes[node.id] = node;
    if (PINS.has(activityType)) {
      const action = holder.action!;
      node.ownerActionId = file.idOf(action);
      const operation = model.operations[file.ref(action, 'operation') ?? ''];
      const parameterName = parameterOf(operation, el.localName, file.children(action, el.localName).indexOf(el));
      if (parameterName) node.parameterName = parameterName;
      return;
    }
    if (type === 'ExpansionNode') {
      const region = file.get(holder.structured);
      if (region && file.refs(region, 'outputElement').includes(id)) node.activityType = 'OUTPUT_EXPANSION_NODE';
      if (holder.structured) node.ownerRegionId = holder.structured;
    } else if (holder.structured) node.containerId = holder.structured;
    if (activityType === 'ACTIVITY_PARAMETER_NODE') {
      const parameter = file.take(file.get(file.ref(el, 'parameter')));
      const direction = parameter?.getAttribute('direction');
      node.parameterDirection = direction === 'inout' ? 'INOUT' : direction === 'out' || direction === 'return' ? 'OUT' : 'IN';
      if (!node.classifierId && parameter) Object.assign(node, classifier(parameter));
    }
    if (activityType === 'CALL_OPERATION') {
      const operation = file.ref(el, 'operation');
      if (operation && model.operations[operation]) node.callsOperationId = operation;
    }
    if (activityType === 'EXPANSION_REGION') node.mode = (el.getAttribute('mode') ?? 'iterative').toUpperCase() as ActivityExpansionMode;
    if (HOLDERS.has(activityType)) {
      const testExpression = conditionOf(el);
      if (testExpression) node.testExpression = testExpression;
      file.children(el).forEach((child) => visit(child, { structured: node.id }));
    } else file.children(el).forEach((child) => visit(child, { ...holder, action: el }));
  };
  file.children(activity).forEach((el) => visit(el, {}));

  // ── Lanes, and what the regions that can be interrupted cover ──────────────
  const lanes = everything.filter((el) => file.typeOf(el) === 'ActivityPartition');
  if (Object.keys(nodes).length + lanes.length === 0) return;
  lanes.forEach((el, index) => {
    const lane = named(reading, el);
    const represents = file.ref(el, 'represents');
    const known = represents && (model.classes[represents] || model.interfaces[represents] || model.actors[represents]);
    (model.activityPartitions ??= {})[lane.id] = {
      ...lane, kind: 'ACTIVITY_PARTITION', activityId: base.id, index, ...(known ? { representsId: represents } : {}),
    };
    for (const id of file.refs(el, 'node')) if (nodes[id]) nodes[id].partitionId = lane.id;
  });
  for (const el of everything) {
    const lane = file.ref(el, 'inPartition');
    const node = nodes[file.idOf(el)];
    if (node && lane && model.activityPartitions?.[lane]) node.partitionId = lane;
  }
  for (const region of Object.values(nodes).filter((n) => n.activityType === 'INTERRUPTIBLE_REGION')) {
    const members = file.refs(file.get(region.id)!, 'node').flatMap((id) => nodes[id] ?? []);
    const around = new Set(members.map((n) => n.containerId));
    if (members.length > 0 && around.size === 1 && members[0].containerId) region.containerId = members[0].containerId;
    for (const member of members) if (member.activityType !== 'INPUT_EXPANSION_NODE' && member.activityType !== 'OUTPUT_EXPANSION_NODE') member.containerId = region.id;
  }

  (model.activities ??= {})[base.id] = { ...base, kind: 'ACTIVITY' };
  Object.assign(model.activityNodes, nodes);

  // ── Flows and handlers ─────────────────────────────────────────────────────
  const interrupting = new Set(everything.flatMap((el) => file.refs(el, 'interruptingEdge')));
  for (const el of everything) {
    const type = file.typeOf(el);
    if (type === 'ControlFlow' || type === 'ObjectFlow') {
      const [guard, weight] = ['guard', 'weight'].map((tag) => file.children(el, tag)[0]).map((e) => file.text(e));
      const said = (text: string, usual: string) => (text === usual && !file.ownVersion ? undefined : text);
      relate(reading, el, type === 'ControlFlow' ? 'CONTROL_FLOW' : 'OBJECT_FLOW', file.ref(el, 'source'), file.ref(el, 'target'), {
        guard: said(guard, 'true'), weight: said(weight, '1'),
        isInterrupting: interrupting.has(file.idOf(el)) || file.refs(el, 'interrupts').length > 0 || undefined,
      });
    }
    if (type === 'ExceptionHandler') {
      relate(reading, el, 'EXCEPTION_HANDLER', file.ref(el, 'protectedNode') ?? file.idOf(el.parentElement!), file.ref(el, 'handlerBody'));
    }
  }
}

export function readActivities(reading: Reading): void {
  const { file, model } = reading;
  const everything = file.roots.flatMap((root) => file.within(root));
  everything.filter((el) => file.typeOf(el) === 'Activity').forEach((el) => readActivity(reading, el));
  for (const el of everything.filter((e) => file.typeOf(e) === 'Realization')) {
    const activity = model.activities?.[file.ref(el, 'client') ?? ''];
    const useCase = file.ref(el, 'supplier');
    if (!activity || !useCase || !model.useCases[useCase]) continue;
    activity.realizesUseCaseId = useCase;
    file.take(el);
  }
}
