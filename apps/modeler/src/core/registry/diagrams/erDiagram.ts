/** What the entity-relationship diagram offers: its tools, its factories and its validator. */
import type { DiagramTypeRegistry } from '../diagram-registry.types';
import type { SemanticModel, ResolvedElement } from '../../domain/vfs/vfs.types';
import type { DomainNode } from '../../domain/models/nodes';
import type { DomainEdge } from '../../domain/models/edges';
import type { NoteNode } from '../../domain/models/nodes/class-diagram.types';
import { erDiagramValidator } from '../../validation/er-diagram.validator';

/**
 * Factory function for creating ER Diagram nodes.
 */
function createErDiagramNode(type: string, partial?: Partial<DomainNode>): DomainNode {
  const now = Date.now();
  const baseNode = { id: crypto.randomUUID(), createdAt: now, updatedAt: now, ...partial };
  const named = (fallback: string) =>
    (partial && 'name' in partial && (partial as { name?: string }).name) || fallback;

  switch (type) {
    case 'ER_ENTITY':
      return { ...baseNode, type: 'ER_ENTITY', name: named('Entity'), attributeIds: [] } as DomainNode;
    case 'ER_ATTRIBUTE':
      return { ...baseNode, type: 'ER_ATTRIBUTE', name: named('attribute') } as DomainNode;
    case 'ER_RELATIONSHIP':
      return { ...baseNode, type: 'ER_RELATIONSHIP', name: named('relates'), attributeIds: [] } as DomainNode;
    case 'ER_SPECIALIZATION':
      return { ...baseNode, type: 'ER_SPECIALIZATION', isDisjoint: true, isTotal: false } as DomainNode;
    case 'NOTE':
      return {
        ...baseNode,
        type: 'NOTE',
        content: (partial && 'content' in partial ? partial.content : undefined) || 'New note',
      } as NoteNode;
    default:
      throw new Error(`Unknown ER Diagram node type: ${type}`);
  }
}

function createErDiagramEdge(
  type: string,
  sourceId: string,
  targetId: string,
  partial?: Partial<DomainEdge>,
): DomainEdge {
  const now = Date.now();
  const baseEdge = {
    id: crypto.randomUUID(),
    sourceNodeId: sourceId,
    targetNodeId: targetId,
    createdAt: now,
    updatedAt: now,
    ...partial,
  };

  switch (type) {
    case 'ER_PARTICIPATION':
      return { min: 1, max: 1, ...baseEdge, type: 'ER_PARTICIPATION' } as DomainEdge;
    case 'ER_ISA_SUPER':
      return { ...baseEdge, type: 'ER_ISA_SUPER' } as DomainEdge;
    case 'ER_ISA_SUB':
      return { ...baseEdge, type: 'ER_ISA_SUB' } as DomainEdge;
    default:
      throw new Error(`Unknown ER Diagram edge type: ${type}`);
  }
}

/**
 * ER Diagram Registry Entry (Chen and crow's foot share one type; the notation
 * is a per-diagram view setting). Tools arrive with the creation phase.
 */
export const erDiagramRegistry: DiagramTypeRegistry = {
  type: 'ER_DIAGRAM',
  displayName: 'Entity-Relationship',
  icon: 'database',

  supportedNodeTypes: ['ER_ENTITY', 'ER_ATTRIBUTE', 'ER_RELATIONSHIP', 'ER_SPECIALIZATION', 'NOTE'],
  supportedEdgeTypes: ['ER_PARTICIPATION', 'ER_ISA_SUPER', 'ER_ISA_SUB'],

  defaultNodeType: 'ER_ENTITY',
  defaultEdgeType: 'ER_PARTICIPATION',

  hideForeignTools: true,

  tools: {
    nodes: [
      { id: 'er_entity', type: 'NODE', category: 'common', label: 'Entity', icon: 'Square', color: '#0D9488', translationKey: 'sidebar.nodes.erEntity' },
      { id: 'er_relationship', type: 'NODE', category: 'common', label: 'Relationship', icon: 'Diamond', color: '#7C3AED', translationKey: 'sidebar.nodes.erRelationship' },
      { id: 'er_specialization', type: 'NODE', category: 'common', label: 'Inheritance', icon: 'Circle', color: '#0D9488', translationKey: 'sidebar.nodes.erSpecialization' },
      { id: 'note', type: 'NODE', category: 'common', label: 'Note', icon: 'StickyNote', color: 'var(--color-uml-note-border)', translationKey: 'sidebar.nodes.note' },
    ],
    edges: [
      { id: 'er_relate', type: 'EDGE', category: 'common', label: 'Relate', icon: 'ArrowRight', translationKey: 'sidebar.connections.erRelate' },
      { id: 'er_participation', type: 'EDGE', category: 'common', label: 'Participation', icon: 'MoveRight', translationKey: 'sidebar.connections.erParticipation' },
    ],
  },

  codeGenerationActions: [],

  exportActions: [
    {
      id: 'export-image',
      label: 'Export Image',
      translationKey: 'menubar.export.image',
      icon: 'ImageIcon',
      enabled: true,
    },
  ],

  nodeComponents: {},
  edgeComponents: {},

  validator: erDiagramValidator,

  factories: {
    createNode: createErDiagramNode,
    createEdge: createErDiagramEdge,
  },

  semanticLookup: (model: SemanticModel, id: string): ResolvedElement | null => {
    const entity = model.erEntities?.[id];
    if (entity) return { element: entity, kind: 'ER_ENTITY' };
    const rel = model.erRelationships?.[id];
    if (rel) return { element: rel, kind: 'ER_RELATIONSHIP' };
    const attr = model.erAttributes?.[id];
    if (attr) return { element: attr, kind: 'ER_ATTRIBUTE' };
    const spec = model.erSpecializations?.[id];
    if (spec) return { element: spec, kind: 'ER_SPECIALIZATION' };
    return null;
  },
};
