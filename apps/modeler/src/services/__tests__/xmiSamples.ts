/**
 * One full diagram of each kind that exports XMI, all of one shop, using every
 * element and option the exporter knows. `xmiSamples.test.ts` checks them, and
 * writes them out for Eclipse UML2 to read (scripts/xmi-check).
 */
import type { DiagramView, SemanticModel } from '../../core/domain/vfs/vfs.types';
import { buildActivityDiagramXmi } from '../activityDiagramXmiExporter';
import { buildComponentDiagramXmi } from '../componentDiagramXmiExporter';
import { buildDeploymentXmi } from '../deploymentXmiExporter';
import { buildDomainModelXmi } from '../domainModelXmiExporter';
import { buildObjectDiagramXmi } from '../objectDiagramXmiExporter';
import { buildSequenceDiagramXmi } from '../sequenceDiagramXmiExporter';
import { buildStateMachineXmi } from '../stateMachineXmiExporter';
import { buildUseCaseDiagramXmi } from '../useCaseXmiExporter';
import { buildClassDiagramXmi } from '../classDiagramXmiExporter';

type Fields = Record<string, unknown>;
/** Elements of one kind, by id: `of('CLASS', { order: { name: 'Order' } })`. */
const of = (kind: string, entries: Record<string, Fields>, common: Fields = {}) =>
  Object.fromEntries(Object.entries(entries).map(([id, fields]) => [id, { id, kind, name: id, ...common, ...fields }]));
const line = (kind: string, sourceId: string, targetId: string, fields: Fields = {}) => ({ kind, sourceId, targetId, ...fields });
const lines = (entries: Record<string, Fields>) =>
  Object.fromEntries(Object.entries(entries).map(([id, fields]) => [id, { id, ...fields }]));

const shop = {
  id: 'shop', name: 'Shop', version: '1', createdAt: 0, updatedAt: 0,
  packages: of('PACKAGE', {
    sales: {}, billing: {}, 'sales.tax': {},
    'sales.core': {},
  }),
  classes: of('CLASS', {
    order: { name: 'Order', attributeIds: ['order.total', 'order.lines', 'order.state', 'order.note'], operationIds: ['order.pay', 'order.find'], packageName: 'sales.core' },
    line: { name: 'OrderLine', attributeIds: [], operationIds: [] },
    customer: { name: 'Customer', attributeIds: ['customer.email'], operationIds: [], generics: '<T>' },
    person: { name: 'Person', attributeIds: [], operationIds: ['person.greet'], isAbstract: true },
  }),
  interfaces: of('INTERFACE', { payable: { name: 'Payable', operationIds: ['payable.pay'] } }),
  enums: of('ENUM', { status: { name: 'Status', literals: [{ name: 'OPEN' }, { name: 'PAID', value: '2' }] } }),
  dataTypes: {},
  attributes: of('ATTRIBUTE', {
    'order.total': { name: 'total', type: 'double', visibility: 'private', defaultValue: '0' },
    'order.lines': { name: 'lines', type: 'OrderLine', multiplicity: '1..*', visibility: 'private' },
    'order.state': { name: 'state', type: 'Status', visibility: 'protected' },
    'order.note': { name: 'note', type: 'Text & <more>', visibility: 'package' },
    'customer.email': { name: 'email', type: 'String', visibility: 'public', isStatic: true },
  }),
  operations: of('OPERATION', {
    'order.pay': { name: 'pay', parameters: [{ name: 'amount', type: 'double' }], returnType: 'boolean', visibility: 'public' },
    'order.find': { name: 'find', parameters: [], returnType: 'Order', visibility: 'public', isStatic: true },
    'person.greet': { name: 'greet', parameters: [], visibility: 'public', isAbstract: true },
    'payable.pay': { name: 'pay', parameters: [{ name: 'amount', type: 'double' }], returnType: 'boolean', visibility: 'public' },
  }),
  actors: of('ACTOR', { buyer: { name: 'Customer', classId: 'customer' }, clerk: { name: 'Clerk' }, staff: { name: 'Staff', isAbstract: true } }),
  useCases: of('USECASE', {
    buy: { name: 'Buy', extensionPoints: ['at payment'] }, signIn: { name: 'Sign in' },
    coupon: { name: 'Use a coupon' }, buyFast: { name: 'Buy with one click' },
  }),
  systemBoundaries: of('SYSTEM_BOUNDARY', { system: { name: 'Shop' } }),
  domainEntities: of('DOMAIN_ENTITY', {
    dOrder: { name: 'Order', attributeIds: ['dOrder.date', 'dOrder.lines', 'dOrder.total'], classId: 'order' }, dLine: { name: 'Line', attributeIds: [] },
  }),
  domainAttributes: of('DOMAIN_ATTRIBUTE', {
    'dOrder.date': { name: 'date' }, 'dOrder.lines': { name: 'lines', type: 'Line[]', typeRefs: { Line: 'dLine' } }, 'dOrder.total': { name: 'total', type: 'Money' },
  }),
  objectInstances: of('OBJECT_INSTANCE', {
    ana: { classifierId: 'customer', slots: { 'customer.email': 'ana@shop "x"' } },
    first: { classifierId: 'order', slots: { 'order.total': '10' } },
    loose: { slots: {} },
  }),
  components: of('COMPONENT', {
    web: { name: 'Web', providedInterfaces: [], requiredInterfaces: [] },
    cart: { name: 'Cart', parentComponentId: 'web', providedInterfaces: [], requiredInterfaces: [] },
    billing: { name: 'Billing', providedInterfaces: [], requiredInterfaces: [] },
  }),
  nodes: of('NODE', {
    server: { name: 'Server', nodeType: 'DEVICE' }, jvm: { name: 'JVM', nodeType: 'EXECUTION_ENVIRONMENT', parentNodeId: 'server' },
    db: { name: 'Database' },
  }, { deployedComponents: [] }),
  artifacts: of('ARTIFACT', { war: { name: 'shop', fileName: 'shop.war', parentNodeId: 'jvm' }, sql: { name: 'schema' } }),
  lifelines: of('LIFELINE', {
    lBuyer: { name: 'Customer', participantKind: 'ACTOR', represents: 'buyer' },
    lOrder: { name: 'Order', alias: 'order', participantKind: 'CLASS', represents: 'order', decomposedAs: 'another-diagram', decomposedName: 'Inside order' },
    lFirst: { name: 'first', participantKind: 'OBJECT', represents: 'first' },
    lLog: { name: 'log', participantKind: 'ANONYMOUS' },
  }),
  activations: of('ACTIVATION', {
    barOrder: { lifelineId: 'lOrder', startMessageId: 'm1', endMessageId: 'm3' }, barLog: { lifelineId: 'lLog', startMessageId: 'm2' },
  }),
  messages: of('MESSAGE', {
    m1: { name: 'pay', messageKind: 'SYNC', sourceLifelineId: 'lBuyer', targetLifelineId: 'lOrder', operationId: 'order.pay', arguments: '10', sequenceNumber: 1 },
    m2: { name: 'write', messageKind: 'ASYNC', sourceLifelineId: 'lOrder', targetLifelineId: 'lLog', guard: 'verbose', sequenceNumber: 2 },
    m3: { name: 'true', messageKind: 'REPLY', sourceLifelineId: 'lOrder', targetLifelineId: 'lBuyer', inReplyTo: 'm1', sequenceNumber: 3 },
    m4: { name: 'refused', messageKind: 'REPLY', sourceLifelineId: 'lOrder', targetLifelineId: 'lBuyer', inReplyTo: 'm1', sequenceNumber: 4 },
    m5: { name: 'create', messageKind: 'CREATE', sourceLifelineId: 'lOrder', targetLifelineId: 'lFirst', sequenceNumber: 5 },
    m6: { name: 'end', messageKind: 'DESTROY', sourceLifelineId: 'lOrder', targetLifelineId: 'lFirst', sequenceNumber: 6 },
    m7: { name: 'ping', messageKind: 'ASYNC', sourceLifelineId: '', targetLifelineId: 'lOrder', isFound: true, sequenceNumber: 7 },
    m8: { name: 'gone', messageKind: 'ASYNC', sourceLifelineId: 'lOrder', targetLifelineId: '', isLost: true, sequenceNumber: 8 },
    m9: { name: 'enter', messageKind: 'ASYNC', sourceLifelineId: '', sourceGateId: 'gate', targetLifelineId: 'lOrder', sequenceNumber: 9 },
  }),
  interactionFragments: of('FRAGMENT', {
    fAlt: {
      fragmentKind: 'ALT', coveredLifelineIds: ['lBuyer', 'lOrder'],
      operands: [
        { id: 'fAlt.yes', guard: 'total > 0', messageIds: ['m3'], fragmentIds: ['fLoop'] },
        { id: 'fAlt.no', messageIds: ['m4'], fragmentIds: [] },
      ],
    },
    fLoop: { fragmentKind: 'LOOP', coveredLifelineIds: ['lOrder', 'lLog'], parentFragmentId: 'fAlt', operands: [{ id: 'fLoop.op', guard: '1, 3', messageIds: ['m2'], fragmentIds: [] }] },
    fIgnore: { fragmentKind: 'IGNORE', coveredLifelineIds: ['lOrder'], messageSet: ['ping', 'other'], operands: [{ id: 'fIgnore.op', messageIds: ['m7', 'm9'], fragmentIds: [] }] },
  }),
  gates: of('GATE', { gate: { name: 'in', ownerFragmentId: 'fIgnore', side: 'LEFT', afterSequenceNumber: 8 } }),
  stateInvariants: of('STATE_INVARIANT', { inv: { lifelineId: 'lOrder', constraint: 'total > 0', afterSequenceNumber: 1 } }),
  interactionUses: of('INTERACTION_USE', { use: { coveredLifelineIds: ['lBuyer', 'lOrder'], referencedDiagramId: 'sign-in-diagram', referencedName: 'Sign in', afterSequenceNumber: 6 } }),
  continuations: of('CONTINUATION', { cont: { name: 'paid', coveredLifelineIds: ['lOrder'], afterSequenceNumber: 6 } }),
  coregions: of('COREGION', { co: { lifelineId: 'lOrder', fromSequence: 7, toSequence: 8 } }),
  generalOrderings: of('GENERAL_ORDERING', { go: { beforeMessageId: 'm1', beforeEnd: 'RECEIVE', afterMessageId: 'm5', afterEnd: 'SEND' } }),
  timeConstraints: of('TIME_CONSTRAINT', {
    tDur: { constraintKind: 'DURATION', fromMessageId: 'm1', fromEnd: 'SEND', toMessageId: 'm3', toEnd: 'RECEIVE', expression: '0..5s' },
    tAt: { constraintKind: 'TIME', fromMessageId: 'm1', fromEnd: 'SEND', expression: 't < 10s' },
  }),
  activities: of('ACTIVITY', { act: { name: 'Checkout', realizesUseCaseId: 'buy' } }),
  activityPartitions: of('ACTIVITY_PARTITION', { lane: { name: 'Customer', index: 0, representsId: 'buyer' }, lane2: { name: 'System', index: 1 } }, { activityId: 'act' }),
  activityNodes: of('ACTIVITY_NODE', {
    aStart: { activityType: 'INITIAL', name: '', partitionId: 'lane' },
    aFill: { activityType: 'ACTION', name: 'Fill the cart', partitionId: 'lane' },
    aOut: { activityType: 'OUTPUT_PIN', name: 'cart', ownerActionId: 'aFill', classifierId: 'order' },
    aPay: { activityType: 'CALL_OPERATION', name: 'Pay', callsOperationId: 'order.pay', partitionId: 'lane2' },
    aIn: { activityType: 'INPUT_PIN', name: 'cart', ownerActionId: 'aPay', classifierId: 'order' },
    aIf: { activityType: 'DECISION', name: '' }, aMerge: { activityType: 'MERGE', name: '' },
    aFork: { activityType: 'FORK', name: '' }, aJoin: { activityType: 'JOIN', name: '' },
    aObj: { activityType: 'OBJECT_NODE', name: 'receipt', classifierId: 'order' },
    aRegion: { activityType: 'INTERRUPTIBLE_REGION', name: 'Can be cancelled' },
    aInside: { activityType: 'ACTION', name: 'Wait for the bank', containerId: 'aRegion' },
    aLoop: { activityType: 'LOOP_NODE', name: 'Retry', testExpression: 'tries < 3' },
    aLoopBody: { activityType: 'ACTION', name: 'Call again', containerId: 'aLoop' },
    aCond: { activityType: 'CONDITIONAL_NODE', name: 'By country', testExpression: 'country' },
    aSeq: { activityType: 'SEQUENCE_NODE', name: 'In order' },
    aExp: { activityType: 'EXPANSION_REGION', name: 'Each line', mode: 'ITERATIVE' },
    aExpIn: { activityType: 'INPUT_EXPANSION_NODE', name: 'lines', ownerRegionId: 'aExp', classifierId: 'line' },
    aExpOut: { activityType: 'OUTPUT_EXPANSION_NODE', name: 'packed', ownerRegionId: 'aExp', classifierId: 'line' },
    aPack: { activityType: 'ACTION', name: 'Pack', containerId: 'aExp' },
    aParam: { activityType: 'ACTIVITY_PARAMETER_NODE', name: 'customer', parameterDirection: 'IN', classifierId: 'customer' },
    aHandler: { activityType: 'ACTION', name: 'Say sorry' },
    aStop: { activityType: 'FLOW_FINAL', name: '' }, aEnd: { activityType: 'ACTIVITY_FINAL', name: '' },
  }, { activityId: 'act' }),
  stateMachines: of('STATE_MACHINE', { life: { name: 'Life of an order', contextClassifierId: 'order' } }),
  stateVertices: of('STATE_VERTEX', {
    s0: { vertexType: 'INITIAL', name: '' }, open: { vertexType: 'STATE', name: 'Open', entry: 'lock()', doActivity: 'poll()', exit: 'free()' },
    o0: { vertexType: 'INITIAL', name: '', parentStateId: 'open' }, empty: { vertexType: 'STATE', name: 'Empty', parentStateId: 'open' },
    full: { vertexType: 'STATE', name: 'Full', parentStateId: 'open' }, back: { vertexType: 'SHALLOW_HISTORY', name: '', parentStateId: 'open' },
    pick: { vertexType: 'CHOICE', name: '' }, meet: { vertexType: 'JUNCTION', name: '' }, kill: { vertexType: 'TERMINATE', name: '' },
    paid: { vertexType: 'STATE', name: 'Paid' }, sEnd: { vertexType: 'FINAL', name: '' },
  }, { stateMachineId: 'life' }),
  relations: lines({
    rIs: line('GENERALIZATION', 'customer', 'person'), rDoes: line('REALIZATION', 'order', 'payable'),
    // The whole is the target.
    rHas: line('COMPOSITION', 'line', 'order', { sourceEnd: { elementId: 'line', multiplicity: '1..*', isNavigable: true }, targetEnd: { elementId: 'order', multiplicity: '1' } }),
    rPlaces: line('ASSOCIATION', 'customer', 'order', { name: 'places', sourceEnd: { elementId: 'customer', multiplicity: '1', role: 'buyer' }, targetEnd: { elementId: 'order', multiplicity: '*' } }),
    rUses: line('DEPENDENCY', 'order', 'status'), rNeeds: line('USAGE', 'customer', 'payable'),
    uBuys: line('ASSOCIATION', 'buyer', 'buy'), uStaff: line('GENERALIZATION', 'clerk', 'staff'), uFast: line('GENERALIZATION', 'buyFast', 'buy'),
    uIn: line('INCLUDE', 'buy', 'signIn'), uCoupon: line('EXTEND', 'coupon', 'buy', { condition: 'has a coupon', extensionPoint: 'at payment' }),
    uBare: line('EXTEND', 'buyFast', 'signIn'),
    dHas: line('ASSOCIATION', 'dOrder', 'dLine', { name: 'has', sourceEnd: { elementId: 'dOrder', multiplicity: '1' }, targetEnd: { elementId: 'dLine', multiplicity: '1..*' } }),
    pDep: line('DEPENDENCY', 'billing', 'sales.core', { name: 'charges' }), pImp: line('PACKAGE_IMPORT', 'sales.tax', 'sales.core'),
    pAcc: line('PACKAGE_ACCESS', 'billing', 'sales.tax'), pMerge: line('PACKAGE_MERGE', 'sales', 'billing'),
    oLink: line('ASSOCIATION', 'ana', 'first'),
    cGives: line('REALIZATION', 'billing', 'payable'), cAsks: line('USAGE', 'cart', 'payable'), cDep: line('DEPENDENCY', 'web', 'billing', { name: 'bills with' }),
    nPath: line('ASSOCIATION', 'server', 'db', { name: 'JDBC' }), nPut: line('DEPLOYMENT', 'sql', 'db'), nMan: line('MANIFESTATION', 'war', 'web'), nDep: line('DEPENDENCY', 'war', 'sql'),
    fa1: line('CONTROL_FLOW', 'aStart', 'aFill'), fa2: line('OBJECT_FLOW', 'aOut', 'aIn'), fa3: line('CONTROL_FLOW', 'aPay', 'aIf'),
    fa4: line('CONTROL_FLOW', 'aIf', 'aMerge', { guard: 'paid && ok' }), fa5: line('CONTROL_FLOW', 'aIf', 'aStop', { guard: 'else' }),
    fa6: line('CONTROL_FLOW', 'aMerge', 'aFork'), fa7: line('CONTROL_FLOW', 'aFork', 'aInside'), fa8: line('CONTROL_FLOW', 'aFork', 'aLoop'),
    fa9: line('CONTROL_FLOW', 'aInside', 'aJoin', { isInterrupting: true }), fa10: line('CONTROL_FLOW', 'aLoop', 'aJoin'), fa11: line('CONTROL_FLOW', 'aJoin', 'aEnd'),
    fa12: line('OBJECT_FLOW', 'aObj', 'aExpIn', { weight: '2' }), fa13: line('OBJECT_FLOW', 'aParam', 'aObj'),
    fx: line('EXCEPTION_HANDLER', 'aPay', 'aHandler'),
    t1: line('TRANSITION', 's0', 'open'), t2: line('TRANSITION', 'o0', 'empty'), t3: line('TRANSITION', 'empty', 'full', { trigger: 'add', guard: 'n > 0', effect: 'count()' }),
    t4: line('TRANSITION', 'full', 'pick', { trigger: 'pay' }), t5: line('TRANSITION', 'pick', 'paid', { guard: 'ok' }), t6: line('TRANSITION', 'pick', 'back', { guard: 'else' }),
    t7: line('TRANSITION', 'paid', 'meet'), t8: line('TRANSITION', 'meet', 'sEnd'), t9: line('TRANSITION', 'open', 'kill', { trigger: 'crash' }),
  }),
} as unknown as SemanticModel;

const drawn = (...groups: (Record<string, unknown> | string[])[]): DiagramView => ({
  diagramId: 'd',
  nodes: groups.flatMap((g) => (Array.isArray(g) ? g : Object.keys(g)))
    .map((elementId) => ({ id: `vn-${elementId}`, elementId, x: 0, y: 0 })),
  edges: Object.keys(shop.relations).map((relationId) => ({ id: `ve-${relationId}`, relationId, sourceNodeId: '', targetNodeId: '' })),
} as unknown as DiagramView);

const classes = drawn(shop.classes, shop.interfaces, shop.enums);
classes.nodes.push({ id: 'note', elementId: '', x: 0, y: 0, content: 'Prices include <tax>' } as never);

const cases = drawn(shop.actors, shop.useCases, shop.systemBoundaries!);
for (const node of cases.nodes) if (shop.useCases[node.elementId]) node.parentPackageId = 'vn-system';

export const XMI_SAMPLES: Record<string, () => string> = {
  class: () => buildClassDiagramXmi(shop, classes, 'Shop classes'),
  useCase: () => buildUseCaseDiagramXmi(shop, cases, 'Shop cases'),
  domain: () => buildDomainModelXmi(shop, drawn(shop.domainEntities!), 'Shop concepts'),
  package: () => buildClassDiagramXmi(shop, drawn(shop.packages), 'Layers'),
  object: () => buildObjectDiagramXmi(shop, drawn(shop.objectInstances), 'Monday'),
  component: () => buildComponentDiagramXmi(shop, drawn(shop.components, shop.interfaces), 'Modules'),
  deployment: () => buildDeploymentXmi(shop, drawn(shop.nodes, shop.artifacts, shop.components), 'Machines'),
  sequence: () => buildSequenceDiagramXmi(shop, drawn(shop.lifelines!), 'Paying'),
  activity: () => buildActivityDiagramXmi(shop, drawn(shop.activityNodes, shop.activityPartitions!), 'Checkout'),
  stateMachine: () => buildStateMachineXmi(shop, drawn(shop.stateVertices!), 'Order life'),
};
