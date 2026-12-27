/** What the component diagram offers: its tools, its factories and its validator. */
import type { DiagramTypeRegistry } from '../diagram-registry.types';
import type { SemanticModel, ResolvedElement } from '../../domain/vfs/vfs.types';
import type { DomainNode } from '../../domain/models/nodes';
import type { DomainEdge } from '../../domain/models/edges';
import type { NoteNode } from '../../domain/models/nodes/class-diagram.types';
import { componentDiagramValidator } from '../../validation/component-diagram.validator';

const EDGE_TYPES = ['REALIZATION', 'USAGE', 'DEPENDENCY'];

const DEFAULT_NAMES: Record<string, string> = { COMPONENT: 'Component', INTERFACE: 'Interface' };

function createComponentNode(type: string, partial?: Partial<DomainNode>): DomainNode {
  const now = Date.now();
  const base = { id: crypto.randomUUID(), createdAt: now, updatedAt: now, ...partial };
  if (type === 'NOTE') {
    return {
      ...base,
      type: 'NOTE',
      content: (partial && 'content' in partial ? partial.content : undefined) || 'New note',
    } as NoteNode;
  }
  if (!(type in DEFAULT_NAMES)) throw new Error(`Unknown Component Diagram node type: ${type}`);
  const given = partial && 'name' in partial ? (partial as { name?: string }).name : undefined;
  return { ...base, type, name: given || DEFAULT_NAMES[type] } as DomainNode;
}

function createComponentEdge(
  type: string,
  sourceId: string,
  targetId: string,
  partial?: Partial<DomainEdge>,
): DomainEdge {
  if (!EDGE_TYPES.includes(type)) throw new Error(`Unknown Component Diagram edge type: ${type}`);
  const now = Date.now();
  return {
    id: crypto.randomUUID(),
    sourceNodeId: sourceId,
    targetNodeId: targetId,
    createdAt: now,
    updatedAt: now,
    ...partial,
    type,
  } as DomainEdge;
}

export const componentDiagramRegistry: DiagramTypeRegistry = {
  type: 'COMPONENT_DIAGRAM',
  displayName: 'Component',
  icon: 'component',

  supportedNodeTypes: ['COMPONENT', 'INTERFACE', 'NOTE'],
  supportedEdgeTypes: EDGE_TYPES,

  defaultNodeType: 'COMPONENT',
  defaultEdgeType: 'REALIZATION',

  hideForeignTools: true,

  tools: {
    nodes: [
      { id: 'cm_component', type: 'NODE', category: 'common', label: 'Component', icon: 'Component', color: '#C4B5FD', translationKey: 'sidebar.nodes.dpComponent' },
      { id: 'cm_interface', type: 'NODE', category: 'common', label: 'Interface', icon: 'Circle', color: '#C4B5FD', translationKey: 'sidebar.nodes.cmInterface' },
      { id: 'note', type: 'NODE', category: 'common', label: 'Note', icon: 'StickyNote', color: 'var(--color-uml-note-border)', translationKey: 'sidebar.nodes.note' },
    ],
    edges: [
      { id: 'implementation', type: 'EDGE', category: 'common', label: 'Provides', icon: 'Minus', translationKey: 'sidebar.connections.provides' },
      { id: 'usage', type: 'EDGE', category: 'common', label: 'Requires', icon: 'MoveRight', translationKey: 'sidebar.connections.requires' },
      { id: 'dependency', type: 'EDGE', category: 'common', label: 'Dependency', icon: 'MoveRight', translationKey: 'sidebar.connections.dependency' },
    ],
  },

  codeGenerationActions: [],

  exportActions: [
    { id: 'export-image', label: 'Export Image', translationKey: 'menubar.export.image', icon: 'ImageIcon', enabled: true },
  ],

  validator: componentDiagramValidator,

  factories: {
    createNode: createComponentNode,
    createEdge: createComponentEdge,
  },

  semanticLookup: (model: SemanticModel, id: string): ResolvedElement | null => {
    const component = model.components?.[id];
    if (component) return { element: component, kind: 'COMPONENT' };
    const contract = model.interfaces?.[id];
    return contract ? { element: contract, kind: 'INTERFACE' } : null;
  },
};
