import { describe, it, expect } from 'vitest';
import { buildErDiagramNodes } from '../erDiagramNodes';
import type { DiagramView, SemanticModel } from '../../../../../core/domain/vfs/vfs.types';
import type { ErAttributeViewModel, ErEntityViewModel, ErRelationshipViewModel } from '../../../../../adapters/view-models/node.view-model';

function model(): SemanticModel {
  return {
    packages: {}, classes: {}, interfaces: {}, enums: {}, actors: {}, useCases: {},
    systemBoundaries: {}, ucModules: {}, domainEntities: {}, lifelines: {},
    activityNodes: {}, activityPartitions: {},
    erEntities: { e: { id: 'e', kind: 'ER_ENTITY', name: 'Student', isWeak: true, attributeIds: ['k', 'n'] } },
    erAttributes: {
      k: { id: 'k', kind: 'ER_ATTRIBUTE', name: 'id', isKey: true },
      n: { id: 'n', kind: 'ER_ATTRIBUTE', name: 'name' },
    },
    erRelationships: { r: { id: 'r', kind: 'ER_RELATIONSHIP', name: 'enrolls', attributeIds: ['n'] } },
    erSpecializations: {},
    relations: {
      p1: { id: 'p1', kind: 'ER_PARTICIPATION', sourceId: 'r', targetId: 'e', erParticipation: { min: 0, max: null } },
    },
  } as unknown as SemanticModel;
}

const nodes = [
  { id: 've', elementId: 'e', x: 100, y: 50 },
  { id: 'vr', elementId: 'r', x: 300, y: 50 },
  { id: 'vk', elementId: 'k', x: 20, y: -60, parentPackageId: 've' },
  { id: 'vorphan', elementId: 'n', x: 0, y: 0, parentPackageId: 'gone' },
  { id: 'vghost', elementId: 'ghost', x: 0, y: 0 },
];

function build(notation?: 'CHEN' | 'CROWS_FOOT') {
  const view = { diagramId: 'd', nodes, edges: [], ...(notation ? { erNotation: notation } : {}) } as unknown as DiagramView;
  return buildErDiagramNodes({
    diagramView: view, model: model(), isStandalone: false, activeTabId: null, handleNoteUpdate: () => {},
  });
}

describe('buildErDiagramNodes', () => {
  it('crow\'s foot: entity as table rows, relationship with its attribute rows, no attribute ovals', () => {
    const out = build('CROWS_FOOT');
    expect(out.map((n) => n.id)).toEqual(['ve', 'vr']);
    const ent = out[0].data as ErEntityViewModel;
    expect(ent).toMatchObject({ __brand: 'erEntity', notation: 'CROWS_FOOT', isWeak: true });
    expect(ent.rows.map((r) => r.label)).toEqual(['id', 'name']);
    const rel = out[1].data as ErRelationshipViewModel;
    expect(rel.rows.map((r) => r.label)).toEqual(['name']);
    expect(rel.participantCount).toBe(1);
  });

  it('Chen: emits attached ovals at absolute positions, hides orphans, relationship has no rows', () => {
    const out = build('CHEN');
    expect(out.map((n) => n.id)).toEqual(['ve', 'vr', 'vk']);
    const oval = out[2];
    expect(oval.position).toEqual({ x: 120, y: -10 }); // relative to its owner at (100,50)
    expect((oval.data as ErAttributeViewModel)).toMatchObject({ __brand: 'erAttribute', isKey: true });
    expect((out[1].data as ErRelationshipViewModel).rows).toEqual([]);
  });

  it('defaults to Chen and drops unknown elements', () => {
    const out = build();
    expect((out[0].data as ErEntityViewModel).notation).toBe('CHEN');
    expect(out.some((n) => n.id === 'vghost')).toBe(false);
  });
});

describe('buildErDiagramNodes — sub-attributes', () => {
  it('hides a sub-attribute oval once the owner of its composite is off the diagram', () => {
    const m = model();
    m.erAttributes!.n = { ...m.erAttributes!.n, attributeIds: ['s'] };
    m.erAttributes!.s = { id: 's', kind: 'ER_ATTRIBUTE', name: 'street' };
    const composite = { id: 'vn', elementId: 'n', x: 0, y: -60, parentPackageId: 've' };
    const sub = { id: 'vs', elementId: 's', x: 0, y: -40, parentPackageId: 'vn' };
    const run = (list: unknown[]) => buildErDiagramNodes({
      diagramView: { diagramId: 'd', nodes: list, edges: [] } as unknown as DiagramView,
      model: m, isStandalone: false, activeTabId: null, handleNoteUpdate: () => {},
    }).map((x) => x.id);

    expect(run([nodes[0], composite, sub])).toEqual(['ve', 'vn', 'vs']);
    expect(run([composite, sub])).toEqual([]);
  });
});
