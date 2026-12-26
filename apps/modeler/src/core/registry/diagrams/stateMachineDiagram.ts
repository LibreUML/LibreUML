/** What the state machine diagram offers: its tools, its factories and its validator. */
import type { DiagramTypeRegistry } from '../diagram-registry.types';
import type { SemanticModel, ResolvedElement, StateVertexKind } from '../../domain/vfs/vfs.types';
import type { DomainNode } from '../../domain/models/nodes';
import type { DomainEdge } from '../../domain/models/edges';
import type { NoteNode } from '../../domain/models/nodes/class-diagram.types';
import { stateMachineDiagramValidator } from '../../validation/state-machine-diagram.validator';

/** Every vertex kind, states first, in the order the palette lists them. */
export const STATE_VERTEX_KINDS: readonly StateVertexKind[] = [
  'STATE', 'INITIAL', 'FINAL', 'CHOICE', 'FORK', 'JOIN', 'JUNCTION',
  'SHALLOW_HISTORY', 'DEEP_HISTORY', 'TERMINATE',
];

function createStateMachineNode(type: string, partial?: Partial<DomainNode>): DomainNode {
  const now = Date.now();
  const base = { id: crypto.randomUUID(), createdAt: now, updatedAt: now, ...partial };
  if (type === 'NOTE') {
    return {
      ...base,
      type: 'NOTE',
      content: (partial && 'content' in partial ? partial.content : undefined) || 'New note',
    } as NoteNode;
  }
  const kind = STATE_VERTEX_KINDS.find((k) => `SM_${k}` === type);
  if (!kind) throw new Error(`Unknown State Machine Diagram node type: ${type}`);
  const given = partial && 'name' in partial ? (partial as { name?: string }).name : undefined;
  // Pseudostates carry no name: the glyph says what they are.
  return { ...base, type, name: given || (kind === 'STATE' ? 'State' : '') } as DomainNode;
}

function createStateMachineEdge(
  type: string,
  sourceId: string,
  targetId: string,
  partial?: Partial<DomainEdge>,
): DomainEdge {
  if (type !== 'TRANSITION') throw new Error(`Unknown State Machine Diagram edge type: ${type}`);
  const now = Date.now();
  return {
    id: crypto.randomUUID(),
    sourceNodeId: sourceId,
    targetNodeId: targetId,
    createdAt: now,
    updatedAt: now,
    ...partial,
    type: 'TRANSITION',
  } as DomainEdge;
}

export const stateMachineDiagramRegistry: DiagramTypeRegistry = {
  type: 'STATE_MACHINE_DIAGRAM',
  displayName: 'State Machine',
  icon: 'git-branch',

  supportedNodeTypes: [...STATE_VERTEX_KINDS.map((k) => `SM_${k}`), 'NOTE'],
  supportedEdgeTypes: ['TRANSITION'],

  defaultNodeType: 'SM_STATE',
  defaultEdgeType: 'TRANSITION',

  hideForeignTools: true,

  tools: {
    nodes: [
      { id: 'sm_state', type: 'NODE', category: 'common', label: 'State', icon: 'Square', color: '#F59E0B', translationKey: 'sidebar.nodes.smState' },
      { id: 'sm_initial', type: 'NODE', category: 'common', label: 'Initial', icon: 'Circle', color: '#F59E0B', translationKey: 'sidebar.nodes.smInitial' },
      { id: 'sm_final', type: 'NODE', category: 'common', label: 'Final', icon: 'CircleDot', color: '#F59E0B', translationKey: 'sidebar.nodes.smFinal' },
      { id: 'sm_choice', type: 'NODE', category: 'common', label: 'Choice', icon: 'Diamond', color: '#F59E0B', translationKey: 'sidebar.nodes.smChoice' },
      { id: 'note', type: 'NODE', category: 'common', label: 'Note', icon: 'StickyNote', color: 'var(--color-uml-note-border)', translationKey: 'sidebar.nodes.note' },
      { id: 'sm_fork', type: 'NODE', category: 'advanced', label: 'Fork', icon: 'GitFork', color: '#FBBF24', translationKey: 'sidebar.nodes.smFork' },
      { id: 'sm_join', type: 'NODE', category: 'advanced', label: 'Join', icon: 'GitMerge', color: '#FBBF24', translationKey: 'sidebar.nodes.smJoin' },
      { id: 'sm_junction', type: 'NODE', category: 'advanced', label: 'Junction', icon: 'Dot', color: '#FBBF24', translationKey: 'sidebar.nodes.smJunction' },
      { id: 'sm_shallow_history', type: 'NODE', category: 'advanced', label: 'History', icon: 'History', color: '#FBBF24', translationKey: 'sidebar.nodes.smShallowHistory' },
      { id: 'sm_deep_history', type: 'NODE', category: 'advanced', label: 'Deep History', icon: 'History', color: '#FBBF24', translationKey: 'sidebar.nodes.smDeepHistory' },
      { id: 'sm_terminate', type: 'NODE', category: 'advanced', label: 'Terminate', icon: 'X', color: '#FBBF24', translationKey: 'sidebar.nodes.smTerminate' },
    ],
    edges: [
      { id: 'transition', type: 'EDGE', category: 'common', label: 'Transition', icon: 'ArrowRight', translationKey: 'sidebar.connections.transition' },
    ],
  },

  codeGenerationActions: [],

  exportActions: [
    { id: 'export-image', label: 'Export Image', translationKey: 'menubar.export.image', icon: 'ImageIcon', enabled: true },
    { id: 'export-xmi', label: 'Export XMI', translationKey: 'menubar.export.xmi', icon: 'FileCode2', enabled: true },
  ],

  nodeComponents: {},
  edgeComponents: {},

  validator: stateMachineDiagramValidator,

  factories: {
    createNode: createStateMachineNode,
    createEdge: createStateMachineEdge,
  },

  semanticLookup: (model: SemanticModel, id: string): ResolvedElement | null => {
    const vertex = model.stateVertices?.[id];
    return vertex ? { element: vertex, kind: 'STATE_VERTEX' } : null;
  },
};
