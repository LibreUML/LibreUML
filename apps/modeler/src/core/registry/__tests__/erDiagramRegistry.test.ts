import { describe, it, expect } from 'vitest';
import { getDiagramRegistry } from '../diagram-registry';
import { resolveSemanticElement } from '../../../features/diagram/hooks/controllers/sharedNodeBuilders';
import type { SemanticModel } from '../../domain/vfs/vfs.types';

const reg = () => getDiagramRegistry('ER_DIAGRAM');

describe('ER diagram registry entry', () => {
  it('declares its node and edge types and hides foreign tools', () => {
    expect(reg().supportedNodeTypes).toEqual(['ER_ENTITY', 'ER_ATTRIBUTE', 'ER_RELATIONSHIP', 'ER_SPECIALIZATION', 'NOTE']);
    expect(reg().supportedEdgeTypes).toEqual(['ER_PARTICIPATION', 'ER_ISA_SUPER', 'ER_ISA_SUB']);
    expect(reg().hideForeignTools).toBe(true);
    // Attributes are never palette tools: they are created from their owner.
    expect(reg().tools.nodes.map((n) => n.id)).toEqual(['er_entity', 'er_relationship', 'er_specialization', 'note']);
    expect(reg().tools.edges.map((e) => e.id)).toEqual(['er_relate', 'er_participation']);
    expect(reg().exportActions.map((a) => a.id)).toEqual(['export-image']);
  });

  it('creates every node type', () => {
    for (const t of reg().supportedNodeTypes) {
      const n = reg().factories.createNode(t);
      expect(n.type).toBe(t);
      expect(n.id).toBeTruthy();
    }
    expect(reg().factories.createNode('ER_ENTITY', { name: 'X' } as never)).toMatchObject({ name: 'X', attributeIds: [] });
    expect(() => reg().factories.createNode('CLASS')).toThrow();
  });

  it('creates participation edges with default (1,1) cardinality', () => {
    const e = reg().factories.createEdge('ER_PARTICIPATION', 'r', 'e');
    expect(e).toMatchObject({ type: 'ER_PARTICIPATION', sourceNodeId: 'r', targetNodeId: 'e', min: 1, max: 1 });
    expect(() => reg().factories.createEdge('ASSOCIATION', 'a', 'b')).toThrow();
  });

  it('resolves ER elements through semanticLookup and the shared resolver', () => {
    const model = {
      packages: {}, classes: {}, interfaces: {}, enums: {}, actors: {}, useCases: {}, systemBoundaries: {}, ucModules: {},
      domainEntities: {}, lifelines: {}, activityNodes: {}, activityPartitions: {},
      erEntities: { e: { id: 'e', kind: 'ER_ENTITY', name: 'E', attributeIds: [] } },
      erAttributes: { a: { id: 'a', kind: 'ER_ATTRIBUTE', name: 'a' } },
      erRelationships: { r: { id: 'r', kind: 'ER_RELATIONSHIP', name: 'r', attributeIds: [] } },
      erSpecializations: { s: { id: 's', kind: 'ER_SPECIALIZATION', name: 's', isDisjoint: true, isTotal: false } },
    } as unknown as SemanticModel;
    for (const [id, kind] of [['e', 'ER_ENTITY'], ['a', 'ER_ATTRIBUTE'], ['r', 'ER_RELATIONSHIP'], ['s', 'ER_SPECIALIZATION']] as const) {
      expect(reg().semanticLookup(model, id)?.kind).toBe(kind);
      expect(resolveSemanticElement(model, id).kind).toBe(kind);
    }
    expect(reg().semanticLookup(model, 'ghost')).toBeNull();
  });
});

describe('ER tools never leak into the aggregated palette of other diagrams', () => {
  it('getAllTools() has no er_* tool', async () => {
    const { getAllTools } = await import('../diagram-registry');
    const { nodes, edges } = getAllTools();
    expect([...nodes, ...edges].filter((t) => t.id.startsWith('er_'))).toEqual([]);
  });
});
