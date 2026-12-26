/** What the architecture diagram offers: its tools, its factories and its validator. */
import type { DiagramTypeRegistry } from '../diagram-registry.types';
import type { SemanticModel, ResolvedElement } from '../../domain/vfs/vfs.types';
import type { DomainNode } from '../../domain/models/nodes';
import type { DomainEdge } from '../../domain/models/edges';
import { architectureDiagramValidator } from '../../validation/architecture-diagram.validator';

/**
 * Architecture diagram: a view of the architecture repository (core/architecture).
 * Elements are not nodes of their own; the viewpoint, level and scope live on the
 * DiagramView and decide what appears.
 */
function createArchitectureDiagramNode(type: string, partial?: Partial<DomainNode>): DomainNode {
  const now = Date.now();
  if (type !== 'ARCH_ELEMENT') throw new Error(`Unknown Architecture Diagram node type: ${type}`);
  return { id: crypto.randomUUID(), createdAt: now, updatedAt: now, ...partial, type: 'ARCH_ELEMENT' } as unknown as DomainNode;
}

function createArchitectureDiagramEdge(
  type: string,
  sourceId: string,
  targetId: string,
  partial?: Partial<DomainEdge>,
): DomainEdge {
  const now = Date.now();
  if (type !== 'ARCH_RELATION') throw new Error(`Unknown Architecture Diagram edge type: ${type}`);
  return {
    id: crypto.randomUUID(), sourceNodeId: sourceId, targetNodeId: targetId, createdAt: now, updatedAt: now,
    ...partial, type: 'ARCH_RELATION',
  } as unknown as DomainEdge;
}

export const architectureDiagramRegistry: DiagramTypeRegistry = {
  type: 'ARCHITECTURE_DIAGRAM',
  displayName: 'Architecture',
  icon: 'layers',

  supportedNodeTypes: ['ARCH_ELEMENT', 'NOTE'],
  supportedEdgeTypes: ['ARCH_RELATION'],

  defaultNodeType: 'ARCH_ELEMENT',
  defaultEdgeType: 'ARCH_RELATION',

  hideForeignTools: true,

  tools: {
    nodes: [
      { id: 'arch_person', type: 'NODE', category: 'common', label: 'Person', icon: 'User', color: '#08427B', translationKey: 'sidebar.nodes.archPerson' },
      { id: 'arch_system', type: 'NODE', category: 'common', label: 'Software System', icon: 'Square', color: '#1168BD', translationKey: 'sidebar.nodes.archSystem' },
      { id: 'arch_external_system', type: 'NODE', category: 'common', label: 'External System', icon: 'SquareDashed', color: '#999999', translationKey: 'sidebar.nodes.archExternalSystem' },
      { id: 'arch_container', type: 'NODE', category: 'common', label: 'Container', icon: 'Box', color: '#438DD5', translationKey: 'sidebar.nodes.archContainer' },
      { id: 'arch_component', type: 'NODE', category: 'common', label: 'Component', icon: 'Puzzle', color: '#85BBF0', translationKey: 'sidebar.nodes.archComponent' },
      { id: 'arch_deployment_node', type: 'NODE', category: 'common', label: 'Deployment Node', icon: 'Server', color: '#8a93a6', translationKey: 'sidebar.nodes.archDeploymentNode' },
      { id: 'arch_infra_node', type: 'NODE', category: 'common', label: 'Infrastructure Node', icon: 'Network', color: '#4A5568', translationKey: 'sidebar.nodes.archInfraNode' },
    ],
    edges: [
      { id: 'arch_relate', type: 'EDGE', category: 'common', label: 'Relationship', icon: 'ArrowRight', translationKey: 'sidebar.connections.archRelate' },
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

  validator: architectureDiagramValidator,

  factories: {
    createNode: createArchitectureDiagramNode,
    createEdge: createArchitectureDiagramEdge,
  },

  semanticLookup: (model: SemanticModel, id: string): ResolvedElement | null => {
    const element = model.archElements?.[id];
    return element ? { element, kind: 'ARCH_ELEMENT' } : null;
  },
};
