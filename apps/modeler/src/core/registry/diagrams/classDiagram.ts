/** What the class diagram offers: its tools, its factories and its validator. */
import type { DiagramTypeRegistry } from '../diagram-registry.types';
import type { SemanticModel, ResolvedElement } from '../../domain/vfs/vfs.types';
import type { DomainNode } from '../../domain/models/nodes';
import type { DomainEdge } from '../../domain/models/edges';
import type { ClassNode, InterfaceNode, AbstractClassNode, EnumNode, NoteNode } from '../../domain/models/nodes/class-diagram.types';
import type {
  AssociationEdge,
  InheritanceEdge,
  ImplementationEdge,
  DependencyEdge,
  AggregationEdge,
  CompositionEdge,
  NoteLinkEdge,
  PackageImportEdge,
  PackageAccessEdge,
  PackageMergeEdge,
} from '../../domain/models/edges/class-diagram.types';
import { classDiagramValidator } from '../../validation/class-diagram.validator';

/**
 * Factory function for creating Class Diagram nodes.
 */
function createClassDiagramNode(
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
    case 'CLASS':
      return {
        ...baseNode,
        type: 'CLASS',
        name: (partial && 'name' in partial ? partial.name : undefined) || 'NewClass',
        attributes: [],
        methods: [],
      } as ClassNode;

    case 'INTERFACE':
      return {
        ...baseNode,
        type: 'INTERFACE',
        name: (partial && 'name' in partial ? partial.name : undefined) || 'NewInterface',
        methods: [],
      } as InterfaceNode;

    case 'ABSTRACT_CLASS':
      return {
        ...baseNode,
        type: 'ABSTRACT_CLASS',
        name: (partial && 'name' in partial ? partial.name : undefined) || 'NewAbstractClass',
        attributes: [],
        methods: [],
      } as AbstractClassNode;

    case 'ENUM':
      return {
        ...baseNode,
        type: 'ENUM',
        name: (partial && 'name' in partial ? partial.name : undefined) || 'NewEnum',
        literals: [],
      } as EnumNode;

    case 'NOTE':
      return {
        ...baseNode,
        type: 'NOTE',
        content: (partial && 'content' in partial ? partial.content : undefined) || 'New note',
      } as NoteNode;

    default:
      throw new Error(`Unknown Class Diagram node type: ${type}`);
  }
}

/**
 * Factory function for creating Class Diagram edges.
 */
function createClassDiagramEdge(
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
      } as AssociationEdge;

    case 'INHERITANCE':
      return {
        ...baseEdge,
        type: 'INHERITANCE',
      } as InheritanceEdge;

    case 'IMPLEMENTATION':
      return {
        ...baseEdge,
        type: 'IMPLEMENTATION',
      } as ImplementationEdge;

    case 'DEPENDENCY':
      return {
        ...baseEdge,
        type: 'DEPENDENCY',
      } as DependencyEdge;

    case 'AGGREGATION':
      return {
        ...baseEdge,
        type: 'AGGREGATION',
      } as AggregationEdge;

    case 'COMPOSITION':
      return {
        ...baseEdge,
        type: 'COMPOSITION',
      } as CompositionEdge;

    case 'NOTE_LINK':
      return {
        ...baseEdge,
        type: 'NOTE_LINK',
      } as NoteLinkEdge;

    case 'PACKAGE_IMPORT':
      return {
        ...baseEdge,
        type: 'PACKAGE_IMPORT',
      } as PackageImportEdge;

    case 'PACKAGE_ACCESS':
      return {
        ...baseEdge,
        type: 'PACKAGE_ACCESS',
      } as PackageAccessEdge;

    case 'PACKAGE_MERGE':
      return {
        ...baseEdge,
        type: 'PACKAGE_MERGE',
      } as PackageMergeEdge;

    default:
      throw new Error(`Unknown Class Diagram edge type: ${type}`);
  }
}

/**
 * Class Diagram Registry Entry
 */
export const classDiagramRegistry: DiagramTypeRegistry = {
  type: 'CLASS_DIAGRAM',
  displayName: 'Class Diagram',
  icon: 'box',

  supportedNodeTypes: ['CLASS', 'INTERFACE', 'ABSTRACT_CLASS', 'ENUM', 'NOTE'],
  supportedEdgeTypes: [
    'ASSOCIATION',
    'INHERITANCE',
    'IMPLEMENTATION',
    'DEPENDENCY',
    'AGGREGATION',
    'COMPOSITION',
    'NOTE_LINK',
    'PACKAGE_IMPORT',
    'PACKAGE_ACCESS',
    'PACKAGE_MERGE',
  ],

  defaultNodeType: 'CLASS',
  defaultEdgeType: 'ASSOCIATION',

  tools: {
    nodes: [
      {
        id: 'class',
        type: 'NODE',
        label: 'Class',
        icon: 'Box',
        color: 'var(--color-uml-class-border)',
        translationKey: 'sidebar.nodes.class',
      },
      {
        id: 'interface',
        type: 'NODE',
        label: 'Interface',
        icon: 'CircleDot',
        color: 'var(--color-uml-interface-border)',
        translationKey: 'sidebar.nodes.interface',
      },
      {
        id: 'abstract',
        type: 'NODE',
        label: 'Abstract Class',
        icon: 'BoxSelect',
        color: 'var(--color-uml-abstract-border)',
        translationKey: 'sidebar.nodes.abstract',
      },
      {
        id: 'enum',
        type: 'NODE',
        label: 'Enum',
        icon: 'List',
        color: '#A855F7',
        translationKey: 'sidebar.nodes.enum',
      },
      {
        id: 'package',
        type: 'NODE',
        label: 'Package',
        icon: 'Package',
        color: '#0d9488',
        translationKey: 'sidebar.nodes.package',
      },
      {
        id: 'note',
        type: 'NODE',
        label: 'Note',
        icon: 'StickyNote',
        color: 'var(--color-uml-note-border)',
        translationKey: 'sidebar.nodes.note',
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
        id: 'inheritance',
        type: 'EDGE',
        label: 'Inheritance',
        icon: 'ArrowUp',
        translationKey: 'sidebar.connections.inheritance',
      },
      {
        id: 'implementation',
        type: 'EDGE',
        label: 'Implementation',
        icon: 'ArrowUpRight',
        translationKey: 'sidebar.connections.implementation',
      },
      {
        id: 'dependency',
        type: 'EDGE',
        label: 'Dependency',
        icon: 'GitCommitHorizontal',
        translationKey: 'sidebar.connections.dependency',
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

  codeGenerationActions: [
    {
      id: 'generate-class',
      label: 'Generate Java Class',
      translationKey: 'menubar.code.generateClass',
      icon: 'FileCode',
      enabled: true,
    },
    {
      id: 'generate-project',
      label: 'Generate Project',
      translationKey: 'menubar.code.generateProject',
      icon: 'Package',
      enabled: true,
    },
    {
      id: 'import-java',
      label: 'Import Java Code',
      translationKey: 'menubar.code.importJava',
      icon: 'Upload',
      enabled: true,
    },
  ],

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


  validator: classDiagramValidator,

  factories: {
    createNode: createClassDiagramNode,
    createEdge: createClassDiagramEdge,
  },

  semanticLookup: (model: SemanticModel, id: string): ResolvedElement | null => {
    const cls = model.classes[id];
    if (cls) return { element: cls, kind: cls.isAbstract ? 'ABSTRACT_CLASS' : 'CLASS' };
    const iface = model.interfaces[id];
    if (iface) return { element: iface, kind: 'INTERFACE' };
    const enm = model.enums[id];
    if (enm) return { element: enm, kind: 'ENUM' };
    const pkg = model.packages[id];
    if (pkg) return { element: pkg, kind: 'PACKAGE' };
    return null;
  },
};
