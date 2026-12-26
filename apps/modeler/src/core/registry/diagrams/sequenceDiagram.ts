/** What the sequence diagram offers: its tools, its factories and its validator. */
import type { DiagramTypeRegistry } from '../diagram-registry.types';
import type { SemanticModel, ResolvedElement } from '../../domain/vfs/vfs.types';
import type { DomainNode } from '../../domain/models/nodes';
import type { DomainEdge } from '../../domain/models/edges';
import type { NoteNode } from '../../domain/models/nodes/class-diagram.types';
import type { LifelineNode } from '../../domain/models/nodes/sequence-diagram.types';
import type { SyncMessageEdge, AsyncMessageEdge, ReplyMessageEdge, CreateMessageEdge, DestroyMessageEdge } from '../../domain/models/edges/sequence-diagram.types';
import { sequenceDiagramValidator } from '../../validation/sequence-diagram.validator';

/**
 * Factory function for creating Sequence Diagram nodes.
 */
function createSequenceDiagramNode(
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
    case 'LIFELINE':
      return {
        ...baseNode,
        type: 'LIFELINE',
        name: (partial && 'name' in partial ? partial.name : undefined) || 'Lifeline',
        participantKind:
          (partial && 'participantKind' in partial
            ? (partial as Partial<LifelineNode>).participantKind
            : undefined) || 'ANONYMOUS',
      } as LifelineNode;

    case 'NOTE':
      return {
        ...baseNode,
        type: 'NOTE',
        content: (partial && 'content' in partial ? partial.content : undefined) || 'New note',
      } as NoteNode;

    default:
      throw new Error(`Unknown Sequence Diagram node type: ${type}`);
  }
}

function createSequenceDiagramEdge(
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
    case 'MESSAGE_SYNC':
      return { ...baseEdge, type: 'MESSAGE_SYNC' } as SyncMessageEdge;
    case 'MESSAGE_ASYNC':
      return { ...baseEdge, type: 'MESSAGE_ASYNC' } as AsyncMessageEdge;
    case 'MESSAGE_REPLY':
      return { ...baseEdge, type: 'MESSAGE_REPLY' } as ReplyMessageEdge;
    case 'MESSAGE_CREATE':
      return { ...baseEdge, type: 'MESSAGE_CREATE' } as CreateMessageEdge;
    case 'MESSAGE_DESTROY':
      return { ...baseEdge, type: 'MESSAGE_DESTROY' } as DestroyMessageEdge;
    default:
      throw new Error(`Unknown Sequence Diagram edge type: ${type}`);
  }
}

/**
 * Sequence Diagram Registry Entry
 */
export const sequenceDiagramRegistry: DiagramTypeRegistry = {
  type: 'SEQUENCE_DIAGRAM',
  displayName: 'Sequence Diagram',
  icon: 'arrow-right-left',

  supportedNodeTypes: ['LIFELINE', 'NOTE'],
  supportedEdgeTypes: [
    'MESSAGE_SYNC',
    'MESSAGE_ASYNC',
    'MESSAGE_REPLY',
    'MESSAGE_CREATE',
    'MESSAGE_DESTROY',
  ],

  defaultNodeType: 'LIFELINE',
  defaultEdgeType: 'MESSAGE_SYNC',

  // Class/use-case/domain tools are never meaningful inside an interaction.
  hideForeignTools: true,

  tools: {
    nodes: [
      {
        id: 'lifeline',
        type: 'NODE',
        label: 'Lifeline',
        icon: 'User',
        color: '#6366F1',
        translationKey: 'sidebar.nodes.lifeline',
      },
      {
        id: 'actor_lifeline',
        type: 'NODE',
        label: 'Actor',
        icon: 'PersonStanding',
        color: '#6366F1',
        translationKey: 'sidebar.nodes.actorLifeline',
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
        id: 'message_sync',
        type: 'EDGE',
        label: 'Sync Message',
        icon: 'ArrowRight',
        translationKey: 'sidebar.connections.messageSync',
      },
      {
        id: 'message_async',
        type: 'EDGE',
        label: 'Async Message',
        icon: 'MoveRight',
        translationKey: 'sidebar.connections.messageAsync',
      },
      {
        id: 'message_reply',
        type: 'EDGE',
        label: 'Reply',
        icon: 'CornerDownLeft',
        translationKey: 'sidebar.connections.messageReply',
      },
      {
        id: 'message_create',
        type: 'EDGE',
        label: 'Create Message',
        icon: 'PlusCircle',
        translationKey: 'sidebar.connections.messageCreate',
      },
      {
        id: 'message_destroy',
        type: 'EDGE',
        label: 'Destroy Message',
        icon: 'XCircle',
        translationKey: 'sidebar.connections.messageDestroy',
      },
    ],
    // Combined-fragment operators (UML 2.5 §17.6). Click-to-insert; the common
    // three lead, the remaining nine sit under the "advanced" disclosure. The
    // label is the canonical operator keyword (language-neutral, as in EA/StarUML).
    fragments: [
      { id: 'frag-alt',      type: 'FRAGMENT', fragmentKind: 'ALT',      category: 'common',   label: 'alt',      icon: 'GitBranch',           color: '#6366F1' },
      { id: 'frag-opt',      type: 'FRAGMENT', fragmentKind: 'OPT',      category: 'common',   label: 'opt',      icon: 'CircleHelp',          color: '#6366F1' },
      { id: 'frag-loop',     type: 'FRAGMENT', fragmentKind: 'LOOP',     category: 'common',   label: 'loop',     icon: 'Repeat',              color: '#6366F1' },
      { id: 'frag-par',      type: 'FRAGMENT', fragmentKind: 'PAR',      category: 'advanced', label: 'par',      icon: 'Columns2',            color: '#818CF8' },
      { id: 'frag-seq',      type: 'FRAGMENT', fragmentKind: 'SEQ',      category: 'advanced', label: 'seq',      icon: 'ListOrdered',         color: '#818CF8' },
      { id: 'frag-strict',   type: 'FRAGMENT', fragmentKind: 'STRICT',   category: 'advanced', label: 'strict',   icon: 'ArrowDownNarrowWide', color: '#818CF8' },
      { id: 'frag-break',    type: 'FRAGMENT', fragmentKind: 'BREAK',    category: 'advanced', label: 'break',    icon: 'Scissors',            color: '#818CF8' },
      { id: 'frag-critical', type: 'FRAGMENT', fragmentKind: 'CRITICAL', category: 'advanced', label: 'critical', icon: 'ShieldAlert',         color: '#818CF8' },
      { id: 'frag-neg',      type: 'FRAGMENT', fragmentKind: 'NEG',      category: 'advanced', label: 'neg',      icon: 'Ban',                 color: '#818CF8' },
      { id: 'frag-assert',   type: 'FRAGMENT', fragmentKind: 'ASSERT',   category: 'advanced', label: 'assert',   icon: 'BadgeCheck',          color: '#818CF8' },
      { id: 'frag-ignore',   type: 'FRAGMENT', fragmentKind: 'IGNORE',   category: 'advanced', label: 'ignore',   icon: 'EyeOff',              color: '#818CF8' },
      { id: 'frag-consider', type: 'FRAGMENT', fragmentKind: 'CONSIDER', category: 'advanced', label: 'consider', icon: 'Eye',                 color: '#818CF8' },
    ],
    // Click-to-insert structural extras. `ref` reuses another interaction;
    // found/lost are endpoint messages (open outside the interaction) and sit
    // under "advanced" since they default to the first lifeline.
    structure: [
      { id: 'ref',         type: 'STRUCTURE', category: 'common',   label: 'ref',   icon: 'Frame',       color: '#6366F1' },
      { id: 'msg-found',   type: 'STRUCTURE', category: 'advanced', label: 'found', icon: 'LogIn',       color: '#818CF8' },
      { id: 'msg-lost',    type: 'STRUCTURE', category: 'advanced', label: 'lost',  icon: 'LogOut',      color: '#818CF8' },
      { id: 'gen-ordering', type: 'STRUCTURE', category: 'advanced', label: 'order',    icon: 'ArrowDownUp', color: '#818CF8' },
      { id: 'duration',     type: 'STRUCTURE', category: 'advanced', label: 'duration', icon: 'Timer',       color: '#818CF8' },
      { id: 'time',         type: 'STRUCTURE', category: 'advanced', label: 'time',     icon: 'Clock',       color: '#818CF8' },
      { id: 'coregion',     type: 'STRUCTURE', category: 'advanced', label: 'coregion', icon: 'Brackets',    color: '#818CF8' },
      { id: 'continuation', type: 'STRUCTURE', category: 'advanced', label: 'continuation', icon: 'Flag',    color: '#818CF8' },
    ],
  },

  codeGenerationActions: [
    {
      id: 'generate-stubs',
      label: 'Generate Operation Stubs',
      translationKey: 'menubar.code.generateStubs',
      icon: 'FileCode',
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

  nodeComponents: {},
  edgeComponents: {},

  validator: sequenceDiagramValidator,

  factories: {
    createNode: createSequenceDiagramNode,
    createEdge: createSequenceDiagramEdge,
  },

  semanticLookup: (model: SemanticModel, id: string): ResolvedElement | null => {
    const ll = model.lifelines?.[id];
    if (ll) return { element: ll, kind: 'LIFELINE' };
    return null;
  },
};
