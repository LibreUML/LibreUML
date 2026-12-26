/** What the domain model diagram offers: its tools, its factories and its validator. */
import type { DiagramTypeRegistry } from '../diagram-registry.types';
import type { SemanticModel, ResolvedElement } from '../../domain/vfs/vfs.types';
import type { DomainNode } from '../../domain/models/nodes';
import type { DomainEdge } from '../../domain/models/edges';
import type { DomainEntityNode } from '../../domain/models/nodes/domain-model.types';
import type { DomainAssociationEdge } from '../../domain/models/edges/domain-model.types';
import { domainModelDiagramValidator } from '../../validation/domain-model.validator';

/**
 * Factory function for creating Domain Model Diagram nodes.
 */
function createDomainModelDiagramNode(
  type: string,
  partial?: Partial<DomainNode>
): DomainNode {
  const now = Date.now();
  const baseNode = {
    id: crypto.randomUUID(),
    createdAt: now,
    updatedAt: now,
    ...partial,
  };

  switch (type) {
    case 'DOMAIN_ENTITY':
      return {
        ...baseNode,
        type: 'DOMAIN_ENTITY',
        name: (partial && 'name' in partial ? partial.name : undefined) || 'Entity',
        attributes: [],
      } as DomainEntityNode;

    default:
      throw new Error(`Unknown Domain Model Diagram node type: ${type}`);
  }
}

/**
 * Factory function for creating Domain Model Diagram edges.
 */
function createDomainModelDiagramEdge(
  type: string,
  sourceId: string,
  targetId: string,
  partial?: Partial<DomainEdge>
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
    case 'ASSOCIATION':
      return {
        ...baseEdge,
        type: 'ASSOCIATION',
        label: (partial && 'label' in partial ? (partial as Partial<DomainAssociationEdge>).label : undefined) || '',
      } as DomainAssociationEdge;

    default:
      throw new Error(`Unknown Domain Model Diagram edge type: ${type}`);
  }
}

/**
 * Domain Model Diagram Registry Entry
 */
export const domainModelDiagramRegistry: DiagramTypeRegistry = {
  type: 'DOMAIN_MODEL_DIAGRAM',
  displayName: 'Domain Model',
  icon: 'network',

  supportedNodeTypes: ['DOMAIN_ENTITY'],
  supportedEdgeTypes: ['ASSOCIATION'],

  defaultNodeType: 'DOMAIN_ENTITY',
  defaultEdgeType: 'ASSOCIATION',

  tools: {
    nodes: [
      {
        id: 'domain_entity',
        type: 'NODE',
        label: 'Entity',
        icon: 'Box',
        color: '#F59E0B',
        translationKey: 'sidebar.nodes.domainEntity',
      },
    ],
    edges: [
      {
        id: 'association',
        type: 'EDGE',
        label: 'Association',
        icon: 'MoveRight',
        translationKey: 'sidebar.connections.association',
      },
      {
        id: 'generalization',
        type: 'EDGE',
        label: 'Generalization',
        icon: 'ArrowUp',
        translationKey: 'sidebar.connections.generalization',
      },
      {
        id: 'aggregation',
        type: 'EDGE',
        label: 'Aggregation',
        icon: 'Diamond',
        translationKey: 'sidebar.connections.aggregation',
      },
      {
        id: 'composition',
        type: 'EDGE',
        label: 'Composition',
        icon: 'Diamond',
        translationKey: 'sidebar.connections.composition',
      },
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
    {
      id: 'export-xmi',
      label: 'Export XMI',
      translationKey: 'menubar.export.xmi',
      icon: 'FileCode2',
      enabled: true,
    },
  ],

  nodeComponents: {},
  edgeComponents: {},

  validator: domainModelDiagramValidator,

  factories: {
    createNode: createDomainModelDiagramNode,
    createEdge: createDomainModelDiagramEdge,
  },

  semanticLookup: (model: SemanticModel, id: string): ResolvedElement | null => {
    const de = model.domainEntities?.[id];
    if (de) return { element: de, kind: 'DOMAIN_ENTITY' };
    return null;
  },
};
