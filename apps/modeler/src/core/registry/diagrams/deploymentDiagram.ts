/** What the deployment diagram offers: its tools, its factories and its validator. */
import type { DiagramTypeRegistry } from '../diagram-registry.types';
import type { SemanticModel, ResolvedElement } from '../../domain/vfs/vfs.types';
import type { DomainNode } from '../../domain/models/nodes';
import type { DomainEdge } from '../../domain/models/edges';
import type { NoteNode } from '../../domain/models/nodes/class-diagram.types';
import { deploymentDiagramValidator } from '../../validation/deployment-diagram.validator';

const EDGE_TYPES = ['ASSOCIATION', 'DEPLOYMENT', 'MANIFESTATION', 'DEPENDENCY'];

const DEFAULT_NAMES: Record<string, string> = { DEPLOYMENT_NODE: 'Node', ARTIFACT: 'Artifact', COMPONENT: 'Component' };

function createDeploymentNode(type: string, partial?: Partial<DomainNode>): DomainNode {
  const now = Date.now();
  const base = { id: crypto.randomUUID(), createdAt: now, updatedAt: now, ...partial };
  if (type === 'NOTE') {
    return {
      ...base,
      type: 'NOTE',
      content: (partial && 'content' in partial ? partial.content : undefined) || 'New note',
    } as NoteNode;
  }
  if (!(type in DEFAULT_NAMES)) throw new Error(`Unknown Deployment Diagram node type: ${type}`);
  const given = partial && 'name' in partial ? (partial as { name?: string }).name : undefined;
  return { ...base, type, name: given || DEFAULT_NAMES[type] } as DomainNode;
}

function createDeploymentEdge(
  type: string,
  sourceId: string,
  targetId: string,
  partial?: Partial<DomainEdge>,
): DomainEdge {
  if (!EDGE_TYPES.includes(type)) throw new Error(`Unknown Deployment Diagram edge type: ${type}`);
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

export const deploymentDiagramRegistry: DiagramTypeRegistry = {
  type: 'DEPLOYMENT_DIAGRAM',
  displayName: 'Deployment',
  icon: 'server',

  supportedNodeTypes: ['DEPLOYMENT_NODE', 'ARTIFACT', 'COMPONENT', 'NOTE'],
  supportedEdgeTypes: EDGE_TYPES,

  defaultNodeType: 'DEPLOYMENT_NODE',
  defaultEdgeType: 'ASSOCIATION',

  hideForeignTools: true,

  tools: {
    nodes: [
      { id: 'dp_node', type: 'NODE', category: 'common', label: 'Node', icon: 'Box', color: '#38BDF8', translationKey: 'sidebar.nodes.dpNode' },
      { id: 'dp_device', type: 'NODE', category: 'common', label: 'Device', icon: 'Server', color: '#38BDF8', translationKey: 'sidebar.nodes.dpDevice' },
      { id: 'dp_environment', type: 'NODE', category: 'common', label: 'Execution Environment', icon: 'Cpu', color: '#38BDF8', translationKey: 'sidebar.nodes.dpEnvironment' },
      { id: 'dp_artifact', type: 'NODE', category: 'common', label: 'Artifact', icon: 'FileCode2', color: '#A5B4FC', translationKey: 'sidebar.nodes.dpArtifact' },
      { id: 'dp_component', type: 'NODE', category: 'common', label: 'Component', icon: 'Component', color: '#C4B5FD', translationKey: 'sidebar.nodes.dpComponent' },
      { id: 'note', type: 'NODE', category: 'common', label: 'Note', icon: 'StickyNote', color: 'var(--color-uml-note-border)', translationKey: 'sidebar.nodes.note' },
    ],
    edges: [
      { id: 'association', type: 'EDGE', category: 'common', label: 'Communication Path', icon: 'Minus', translationKey: 'sidebar.connections.communicationPath' },
      { id: 'deployment', type: 'EDGE', category: 'common', label: '«deploy»', icon: 'ArrowRight', translationKey: 'sidebar.connections.deploy' },
      { id: 'manifestation', type: 'EDGE', category: 'common', label: '«manifest»', icon: 'ArrowRight', translationKey: 'sidebar.connections.manifest' },
      { id: 'dependency', type: 'EDGE', category: 'common', label: 'Dependency', icon: 'MoveRight', translationKey: 'sidebar.connections.dependency' },
    ],
  },

  codeGenerationActions: [],

  exportActions: [
    { id: 'export-image', label: 'Export Image', translationKey: 'menubar.export.image', icon: 'ImageIcon', enabled: true },
  ],

  nodeComponents: {},
  edgeComponents: {},

  validator: deploymentDiagramValidator,

  factories: {
    createNode: createDeploymentNode,
    createEdge: createDeploymentEdge,
  },

  semanticLookup: (model: SemanticModel, id: string): ResolvedElement | null => {
    const node = model.nodes?.[id];
    if (node) return { element: node, kind: 'NODE' };
    const artifact = model.artifacts?.[id];
    if (artifact) return { element: artifact, kind: 'ARTIFACT' };
    const component = model.components?.[id];
    return component ? { element: component, kind: 'COMPONENT' } : null;
  },
};
