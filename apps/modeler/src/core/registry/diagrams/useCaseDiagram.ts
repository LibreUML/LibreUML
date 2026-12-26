/** What the use case diagram offers: its tools, its factories and its validator. */
import type { DiagramTypeRegistry } from '../diagram-registry.types';
import type { SemanticModel, ResolvedElement } from '../../domain/vfs/vfs.types';
import type { DomainNode } from '../../domain/models/nodes';
import type { DomainEdge } from '../../domain/models/edges';
import type { ActorNode, UseCaseNode, SystemBoundaryNode, UCModuleNode } from '../../domain/models/nodes/use-case.types';
import type { UseCaseAssociationEdge, IncludeEdge, ExtendEdge, GeneralizationEdge } from '../../domain/models/edges/use-case.types';
import { useCaseDiagramValidator } from '../../validation/use-case.validator';

/**
 * Factory function for creating Use Case Diagram nodes.
 */
function createUseCaseDiagramNode(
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
    case 'ACTOR':
      return {
        ...baseNode,
        type: 'ACTOR',
        name: (partial && 'name' in partial ? partial.name : undefined) || 'NewActor',
      } as ActorNode;

    case 'USE_CASE':
      return {
        ...baseNode,
        type: 'USE_CASE',
        name: (partial && 'name' in partial ? partial.name : undefined) || 'NewUseCase',
      } as UseCaseNode;

    case 'SYSTEM_BOUNDARY':
      return {
        ...baseNode,
        type: 'SYSTEM_BOUNDARY',
        name: (partial && 'name' in partial ? partial.name : undefined) || 'System',
        containedUseCaseIds: [],
      } as SystemBoundaryNode;

    case 'UC_MODULE':
      return {
        ...baseNode,
        type: 'UC_MODULE',
        name: (partial && 'name' in partial ? partial.name : undefined) || 'Module',
      } as UCModuleNode;

    default:
      throw new Error(`Unknown Use Case Diagram node type: ${type}`);
  }
}

/**
 * Factory function for creating Use Case Diagram edges.
 */
function createUseCaseDiagramEdge(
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
      } as UseCaseAssociationEdge;

    case 'INCLUDE':
      return {
        ...baseEdge,
        type: 'INCLUDE',
      } as IncludeEdge;

    case 'EXTEND':
      return {
        ...baseEdge,
        type: 'EXTEND',
      } as ExtendEdge;

    case 'GENERALIZATION':
      return {
        ...baseEdge,
        type: 'GENERALIZATION',
      } as GeneralizationEdge;

    default:
      throw new Error(`Unknown Use Case Diagram edge type: ${type}`);
  }
}

/**
 * Use Case Diagram Registry Entry
 */
export const useCaseDiagramRegistry: DiagramTypeRegistry = {
  type: 'USE_CASE_DIAGRAM',
  displayName: 'Use Case Diagram',
  icon: 'users',

  supportedNodeTypes: ['ACTOR', 'USE_CASE', 'SYSTEM_BOUNDARY', 'UC_MODULE'],
  supportedEdgeTypes: ['ASSOCIATION', 'INCLUDE', 'EXTEND', 'GENERALIZATION'],

  defaultNodeType: 'USE_CASE',
  defaultEdgeType: 'ASSOCIATION',

  tools: {
    nodes: [
      {
        id: 'actor',
        type: 'NODE',
        label: 'Actor',
        icon: 'User',
        color: '#10B981',
        translationKey: 'sidebar.nodes.actor',
      },
      {
        id: 'use_case',
        type: 'NODE',
        label: 'Use Case',
        icon: 'Circle',
        color: '#3B82F6',
        translationKey: 'sidebar.nodes.useCase',
      },
      {
        id: 'system_boundary',
        type: 'NODE',
        label: 'System Boundary',
        icon: 'Square',
        color: '#8B5CF6',
        translationKey: 'sidebar.nodes.systemBoundary',
      },
      {
        id: 'uc_module',
        type: 'NODE',
        label: 'Module',
        icon: 'Package',
        color: '#0d9488',
        translationKey: 'sidebar.nodes.ucModule',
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
        id: 'include',
        type: 'EDGE',
        label: 'Include',
        icon: 'ArrowRight',
        translationKey: 'sidebar.connections.include',
      },
      {
        id: 'extend',
        type: 'EDGE',
        label: 'Extend',
        icon: 'ArrowUpRight',
        translationKey: 'sidebar.connections.extend',
      },
      {
        id: 'generalization',
        type: 'EDGE',
        label: 'Generalization',
        icon: 'ArrowUp',
        translationKey: 'sidebar.connections.generalization',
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

  validator: useCaseDiagramValidator,

  factories: {
    createNode: createUseCaseDiagramNode,
    createEdge: createUseCaseDiagramEdge,
  },

  semanticLookup: (model: SemanticModel, id: string): ResolvedElement | null => {
    const actor = model.actors?.[id];
    if (actor) return { element: actor, kind: 'ACTOR' };
    const uc = model.useCases?.[id];
    if (uc) return { element: uc, kind: 'USECASE' };
    const sb = model.systemBoundaries?.[id];
    if (sb) return { element: sb, kind: 'SYSTEM_BOUNDARY' };
    const ucm = model.ucModules?.[id];
    if (ucm) return { element: ucm, kind: 'UC_MODULE' };
    return null;
  },
};
