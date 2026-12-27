/** What the package diagram offers: its tools, its factories and its validator. */
import type { DiagramTypeRegistry } from '../diagram-registry.types';
import type { DomainNode } from '../../domain/models/nodes';
import type { DomainEdge } from '../../domain/models/edges';
import type { NoteNode } from '../../domain/models/nodes/class-diagram.types';
import { PACKAGE_LINES, packageDiagramValidator } from '../../validation/package-diagram.validator';
import { classDiagramRegistry } from './classDiagram';

const DEFAULT_NAMES: Record<string, string> = { PACKAGE: 'Package' };

function createPackageNode(type: string, partial?: Partial<DomainNode>): DomainNode {
  const now = Date.now();
  const base = { id: crypto.randomUUID(), createdAt: now, updatedAt: now, ...partial };
  if (type === 'NOTE') {
    return {
      ...base,
      type: 'NOTE',
      content: (partial && 'content' in partial ? partial.content : undefined) || 'New note',
    } as NoteNode;
  }
  if (!(type in DEFAULT_NAMES)) throw new Error(`Unknown Package Diagram node type: ${type}`);
  const given = partial && 'name' in partial ? (partial as { name?: string }).name : undefined;
  return { ...base, type, name: given || DEFAULT_NAMES[type] } as unknown as DomainNode;
}

function createPackageEdge(
  type: string,
  sourceId: string,
  targetId: string,
  partial?: Partial<DomainEdge>,
): DomainEdge {
  if (!(PACKAGE_LINES as readonly string[]).includes(type)) throw new Error(`Unknown Package Diagram edge type: ${type}`);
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

export const packageDiagramRegistry: DiagramTypeRegistry = {
  type: 'PACKAGE_DIAGRAM',
  displayName: 'Package',
  icon: 'package',

  // Classes, interfaces and enumerations come from the explorer, already made.
  supportedNodeTypes: ['PACKAGE', 'CLASS', 'ABSTRACT_CLASS', 'INTERFACE', 'ENUM', 'NOTE'],
  supportedEdgeTypes: [...PACKAGE_LINES],

  defaultNodeType: 'PACKAGE',
  defaultEdgeType: 'DEPENDENCY',

  hideForeignTools: true,

  tools: {
    nodes: [
      { id: 'package', type: 'NODE', category: 'common', label: 'Package', icon: 'Package', color: '#0d9488', translationKey: 'sidebar.nodes.package' },
      { id: 'note', type: 'NODE', category: 'common', label: 'Note', icon: 'StickyNote', color: 'var(--color-uml-note-border)', translationKey: 'sidebar.nodes.note' },
    ],
    edges: [
      { id: 'dependency', type: 'EDGE', category: 'common', label: 'Dependency', icon: 'MoveRight', translationKey: 'sidebar.connections.dependency' },
      { id: 'package_import', type: 'EDGE', category: 'common', label: 'Import', icon: 'ArrowRight', translationKey: 'sidebar.connections.packageImport' },
      { id: 'package_access', type: 'EDGE', category: 'common', label: 'Access', icon: 'ArrowRight', translationKey: 'sidebar.connections.packageAccess' },
      { id: 'package_merge', type: 'EDGE', category: 'common', label: 'Merge', icon: 'ArrowRight', translationKey: 'sidebar.connections.packageMerge' },
    ],
  },

  codeGenerationActions: [],

  exportActions: [
    { id: 'export-image', label: 'Export Image', translationKey: 'menubar.export.image', icon: 'ImageIcon', enabled: true },
  ],

  validator: packageDiagramValidator,

  factories: {
    createNode: createPackageNode,
    createEdge: createPackageEdge,
  },

  semanticLookup: classDiagramRegistry.semanticLookup,
};
