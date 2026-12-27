/** What the object diagram offers: its tools, its factories and its validator. */
import type { DiagramTypeRegistry } from '../diagram-registry.types';
import type { SemanticModel, ResolvedElement } from '../../domain/vfs/vfs.types';
import type { DomainNode } from '../../domain/models/nodes';
import type { DomainEdge } from '../../domain/models/edges';
import type { NoteNode } from '../../domain/models/nodes/class-diagram.types';
import { objectDiagramValidator } from '../../validation/object-diagram.validator';

function createObjectNode(type: string, partial?: Partial<DomainNode>): DomainNode {
  const now = Date.now();
  const base = { id: crypto.randomUUID(), createdAt: now, updatedAt: now, ...partial };
  if (type === 'NOTE') {
    return {
      ...base,
      type: 'NOTE',
      content: (partial && 'content' in partial ? partial.content : undefined) || 'New note',
    } as NoteNode;
  }
  if (type !== 'OBJECT_INSTANCE') throw new Error(`Unknown Object Diagram node type: ${type}`);
  const given = partial && 'name' in partial ? (partial as { name?: string }).name : undefined;
  return { ...base, type, name: given ?? 'object' } as unknown as DomainNode;
}

function createObjectEdge(
  type: string,
  sourceId: string,
  targetId: string,
  partial?: Partial<DomainEdge>,
): DomainEdge {
  if (type !== 'ASSOCIATION') throw new Error(`Unknown Object Diagram edge type: ${type}`);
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

export const objectDiagramRegistry: DiagramTypeRegistry = {
  type: 'OBJECT_DIAGRAM',
  displayName: 'Object',
  icon: 'database',

  supportedNodeTypes: ['OBJECT_INSTANCE', 'NOTE'],
  supportedEdgeTypes: ['ASSOCIATION'],

  defaultNodeType: 'OBJECT_INSTANCE',
  defaultEdgeType: 'ASSOCIATION',

  hideForeignTools: true,

  tools: {
    nodes: [
      { id: 'ob_object', type: 'NODE', category: 'common', label: 'Object', icon: 'Box', color: '#FBBF24', translationKey: 'sidebar.nodes.obObject' },
      { id: 'note', type: 'NODE', category: 'common', label: 'Note', icon: 'StickyNote', color: 'var(--color-uml-note-border)', translationKey: 'sidebar.nodes.note' },
    ],
    edges: [
      { id: 'association', type: 'EDGE', category: 'common', label: 'Link', icon: 'Minus', translationKey: 'sidebar.connections.link' },
    ],
  },

  codeGenerationActions: [],

  exportActions: [
    { id: 'export-image', label: 'Export Image', translationKey: 'menubar.export.image', icon: 'ImageIcon', enabled: true },
  ],

  validator: objectDiagramValidator,

  factories: {
    createNode: createObjectNode,
    createEdge: createObjectEdge,
  },

  semanticLookup: (model: SemanticModel, id: string): ResolvedElement | null => {
    const object = model.objectInstances?.[id];
    return object ? { element: object, kind: 'OBJECT_INSTANCE' } : null;
  },
};
