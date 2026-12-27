import type { AnyNodeViewModel } from '../../../adapters/view-models/node.view-model';
import type { NodeKind } from '../../../adapters/view-models/node-kind';

const common = { id: 'vm', domainId: 'd' };
const row = { id: 'r', label: 'name', isKey: false, isPartialKey: false, isMultivalued: false, isDerived: false, depth: 0 };

/**
 * One view model for every node kind. `Record<NodeKind, …>` makes the compiler
 * demand a fixture for each kind that ever joins the union, so an export
 * coverage test cannot silently skip a new shape.
 */
export const NODE_KIND_FIXTURES: Record<NodeKind, AnyNodeViewModel> = {
  class: {
    ...common, label: 'Account',
    sections: [
      { id: 's1', items: [{ id: 'a1', text: '+ balance: number' }] },
      { id: 's2', items: [{ id: 'm1', text: '+ deposit(): void' }] },
    ],
    style: { containerClass: 'class', headerClass: '', badgeColor: '', labelFormat: 'normal', showStereotype: false },
  },
  note: { ...common, title: 'Nota', content: 'Texto de la nota' },
  package: { __brand: 'package', id: 'vm', name: 'core', collapsed: false, childCount: 2, depth: 0 },
  actor: { __brand: 'actor', ...common, name: 'Cliente', isAbstract: false },
  useCase: { __brand: 'useCase', ...common, name: 'Pagar', extensionPoints: [], hasSpec: false },
  systemBoundary: { __brand: 'systemBoundary', ...common, name: 'Tienda', width: 300, height: 200 },
  ucModule: { __brand: 'ucModule', ...common, name: 'Módulo', width: 300, height: 200 },
  domainEntity: { __brand: 'domainEntity', ...common, name: 'Pedido', attributes: [{ id: 'a', name: 'total' }] },
  lifeline: {
    __brand: 'lifeline', ...common, name: 'cliente', participantKind: 'CLASS',
    timelineLength: 300, headWidth: 120, headHeight: 40,
  },
  message: {
    __brand: 'message', ...common, name: 'pagar', messageKind: 'SYNC',
    sequenceNumber: 1, displayNumber: '1', length: 200, isSelfMessage: false,
  },
  activation: { __brand: 'activation', ...common, width: 12, height: 80, isOpen: false, nestingDepth: 0 },
  fragment: {
    __brand: 'fragment', ...common, fragmentKind: 'ALT', width: 300, height: 160,
    operands: [{ id: 'o1', guard: 'ok', yOffset: 0 }], nestingDepth: 0,
  },
  stateInvariant: {
    __brand: 'stateInvariant', ...common, constraint: 'activo', width: 100, height: 30,
    afterSequenceNumber: 1, totalMessages: 2,
  },
  interactionUse: {
    __brand: 'interactionUse', ...common, label: 'Login', width: 160, height: 60,
    afterSequenceNumber: 1, totalMessages: 2,
  },
  gate: { __brand: 'gate', ...common, name: 'g1', side: 'LEFT', size: 12, afterSequenceNumber: 1, totalMessages: 2 },
  generalOrdering: { __brand: 'generalOrdering', ...common, from: { x: 0, y: 0 }, to: { x: 60, y: 60 }, width: 60, height: 60 },
  timeConstraint: {
    __brand: 'timeConstraint', ...common, constraintKind: 'DURATION', expression: '{0..5s}',
    from: { x: 0, y: 0 }, to: { x: 0, y: 60 }, width: 80, height: 60,
  },
  coregion: { __brand: 'coregion', ...common, width: 24, height: 80 },
  continuation: {
    __brand: 'continuation', ...common, label: 'ok', width: 100, height: 30,
    afterSequenceNumber: 1, totalMessages: 2,
  },
  activityAction: { __brand: 'activityAction', ...common, label: 'Validar pedido' },
  activityControlNode: { __brand: 'activityControlNode', ...common, controlKind: 'INITIAL' },
  activityDecision: { __brand: 'activityDecision', ...common, decisionKind: 'DECISION' },
  activityForkJoin: { __brand: 'activityForkJoin', ...common, forkJoinKind: 'FORK', barOrientation: 'HORIZONTAL' },
  activityPartition: {
    __brand: 'activityPartition', ...common, name: 'Ventas', index: 0, width: 240,
    canMoveLeft: false, canMoveRight: true,
  },
  activityObjectNode: { __brand: 'activityObjectNode', ...common, label: 'Pedido' },
  activityPin: { __brand: 'activityPin', ...common, pinKind: 'INPUT_PIN', label: 'p' },
  activityStructured: {
    __brand: 'activityStructured', ...common, structuredKind: 'LOOP_NODE', name: 'Repetir', width: 260, height: 160,
  },
  erEntity: {
    __brand: 'erEntity', ...common, name: 'Student', notation: 'CROWS_FOOT', isWeak: false,
    rows: [{ ...row, isKey: true, label: 'id' }],
  },
  erRelationship: {
    __brand: 'erRelationship', ...common, name: 'enrolls', notation: 'CHEN', isIdentifying: false,
    rows: [], participantCount: 2,
  },
  erAttribute: { __brand: 'erAttribute', ...common, name: 'id', isKey: true, isPartialKey: false, isMultivalued: false, isDerived: false },
  erSpecialization: { __brand: 'erSpecialization', ...common, isDisjoint: true, isTotal: false },
  archElement: {
    __brand: 'archElement', ...common, elementType: 'SYSTEM', name: 'Gastos', external: false,
    description: 'Controla ingresos, gastos, metas y deudas', technology: 'Android',
  },
  state: {
    __brand: 'state', ...common, label: 'Pending', behaviours: ['entry / lockOrder()', 'exit / release()'],
    onRename: () => {}, onOpenProps: () => {},
  },
  pseudostate: { __brand: 'pseudostate', ...common, vertexType: 'DEEP_HISTORY' },
  deploymentNode: {
    __brand: 'deploymentNode', ...common, label: 'App server', nodeType: 'EXECUTION_ENVIRONMENT',
    onRename: () => {}, onOpenProps: () => {},
  },
  artifact: { __brand: 'artifact', ...common, label: 'shop', fileName: 'shop.war', onRename: () => {}, onOpenProps: () => {} },
  component: { __brand: 'component', ...common, label: 'Orders', onRename: () => {}, onOpenProps: () => {} },
  objectInstance: { __brand: 'objectInstance', ...common, label: 'ana', classifierName: 'Customer', slots: [{ name: 'email', value: 'ana@shop.co' }], onRename: () => {}, onOpenProps: () => {} },
  interfaceBall: { __brand: 'interfaceBall', ...common, label: 'Payments', onRename: () => {} },
};
