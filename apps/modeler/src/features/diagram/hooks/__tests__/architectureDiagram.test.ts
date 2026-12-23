import { describe, expect, it } from 'vitest';
import {
  archEdgeLabel,
  archLevelsOpenedBy,
  archParentFor,
  archToolIdsFor,
  buildArchitectureDiagramNodes,
  projectArchitectureView,
  reconcileArchitectureView,
  separateOpposingLabels,
} from '../controllers/architectureDiagram';
import { archTag } from '../../../../canvas/shapes/ArchElementShape';
import { expensesModel } from '../../../../core/architecture/__tests__/fixtures';
import type { DiagramView, SemanticModel } from '../../../../core/domain/vfs/vfs.types';
import type { ArchElementViewModel } from '../../../../adapters/view-models/node.view-model';

function semantic(): SemanticModel {
  const a = expensesModel();
  return { archElements: a.elements, archRelations: a.relations } as unknown as SemanticModel;
}
const emptyView = (): DiagramView => ({
  diagramId: 'd', nodes: [], edges: [], archViewpoint: 'C4', archLevel: 'CONTEXT',
});
let n = 0;
const ids = () => `id-${++n}`;

describe('architecture diagram adapter', () => {
  it('projects the context level: the system and its surroundings, not its insides', () => {
    const p = projectArchitectureView(emptyView(), semantic())!;
    expect([...p.members, ...p.neighbours].map((e) => e.id).sort()).toEqual(['backup', 'expenses', 'notif', 'user']);
  });

  it('draws everything the repository implies on an empty diagram, then settles', () => {
    const model = semantic();
    const first = reconcileArchitectureView(emptyView(), model, ids)!;
    expect(first.nodes.map((v) => v.elementId).sort()).toEqual(['backup', 'expenses', 'notif', 'user']);
    // The user's relation to the app is lifted to the system; so are the app's to the externals.
    expect(first.edges.map((e) => e.relationId).sort()).toEqual(
      ['agg:expenses>backup', 'agg:expenses>notif', 'agg:user>expenses'].sort(),
    );
    expect(reconcileArchitectureView(first, model, ids)).toBeNull();
  });

  it('keeps what the user arranged when something else changes', () => {
    const model = semantic();
    const view = reconcileArchitectureView(emptyView(), model, ids)!;
    const moved = { ...view, nodes: view.nodes.map((v) => (v.elementId === 'expenses' ? { ...v, x: 999, y: 888 } : v)) };
    delete (model.archElements as Record<string, unknown>).backup;
    delete (model.archRelations as Record<string, unknown>).r4;
    const next = reconcileArchitectureView(moved, model, ids)!;
    expect(next.nodes.find((v) => v.elementId === 'expenses')).toMatchObject({ x: 999, y: 888 });
    expect(next.nodes.some((v) => v.elementId === 'backup')).toBe(false);
    expect(next.edges.some((e) => e.relationId === 'agg:expenses>backup')).toBe(false);
  });

  it('treats a diagram saved without viewpoint or level as C4 context', () => {
    const bare: DiagramView = { diagramId: 'd', nodes: [], edges: [] };
    const p = projectArchitectureView(bare, semantic())!;
    expect([...p.members, ...p.neighbours].map((e) => e.id).sort()).toEqual(['backup', 'expenses', 'notif', 'user']);
  });

  it('draws nothing for a viewpoint it does not know, instead of failing', () => {
    const view = { ...emptyView(), archViewpoint: 'NOPE' };
    expect(projectArchitectureView(view, semantic())).toBeNull();
    expect(reconcileArchitectureView(view, semantic(), ids)).toBeNull();
  });

  it('builds one canvas node per placed element, and skips ones the repository no longer has', () => {
    const model = semantic();
    const view = reconcileArchitectureView(emptyView(), model, ids)!;
    const ghost = { ...view, nodes: [...view.nodes, { id: 'g', elementId: 'ghost', x: 0, y: 0 }] };
    const nodes = buildArchitectureDiagramNodes({
      diagramView: ghost, model, isStandalone: false, activeTabId: 'f', handleNoteUpdate: () => {},
    });
    expect(nodes).toHaveLength(4);
    const expenses = nodes.find((x) => x.domainId === 'expenses')!.data as ArchElementViewModel;
    expect(expenses).toMatchObject({ __brand: 'archElement', elementType: 'SYSTEM', name: 'Gastos', external: false });
    const notif = nodes.find((x) => x.domainId === 'notif')!.data as ArchElementViewModel;
    expect(notif.external).toBe(true);
  });

  it('labels a line with its verbs, and the technology when it is one relation', () => {
    const model = semantic();
    expect(archEdgeLabel(model, ['Guarda'], ['r6'])).toBe('Guarda');
    (model.archRelations as Record<string, { technology?: string }>).r6.technology = 'SQL';
    expect(archEdgeLabel(model, ['Guarda'], ['r6'])).toBe('Guarda\n[SQL]');
    expect(archEdgeLabel(model, ['A', 'B'], ['r1', 'r2'])).toBe('A · B');
    expect(archEdgeLabel(model, [], [])).toBeUndefined();
  });
});

describe('levels in the editor', () => {
  it('offers only the tools a level can create', () => {
    expect([...archToolIdsFor({ archLevel: 'CONTEXT' })].sort()).toEqual(['arch_external_system', 'arch_person', 'arch_system']);
    expect([...archToolIdsFor({ archLevel: 'CONTAINER' })].sort()).toEqual(
      ['arch_container', 'arch_external_system', 'arch_person', 'arch_system'],
    );
    // A diagram saved before levels existed is a context diagram.
    expect(archToolIdsFor({}).has('arch_container')).toBe(false);
  });

  it('puts a container under the system being opened and a person at the top', () => {
    const view = { archViewpoint: 'C4', archLevel: 'CONTAINER', archScopeId: 'expenses' };
    expect(archParentFor(view, 'arch_container')).toBe('expenses');
    expect(archParentFor(view, 'arch_person')).toBeNull();
    expect(archParentFor({ archLevel: 'CONTEXT' }, 'arch_container')).toBeUndefined();
  });

  it('knows a system opens containers and a container opens components', () => {
    expect(archLevelsOpenedBy({ type: 'SYSTEM' })).toEqual(['SYSTEM_CONTEXT', 'CONTAINER']);
    expect(archLevelsOpenedBy({ type: 'CONTAINER' })).toEqual(['COMPONENT']);
    expect(archLevelsOpenedBy({ type: 'COMPONENT' })).toEqual([]);
  });

  it('keeps a person the user placed beside the containers before it is connected', () => {
    const model = semantic();
    (model.archElements as Record<string, unknown>).zed = { id: 'zed', viewpoint: 'C4', type: 'PERSON', name: 'Zed' };
    const view: DiagramView = {
      diagramId: 'd', nodes: [{ id: 'n', elementId: 'zed', x: 0, y: 0 }], edges: [],
      archViewpoint: 'C4', archLevel: 'CONTAINER', archScopeId: 'expenses',
    };
    const p = projectArchitectureView(view, model)!;
    expect(p.neighbours.map((e) => e.id)).toContain('zed');
    expect(reconcileArchitectureView(view, model, ids)!.nodes.some((v) => v.elementId === 'zed')).toBe(true);
  });
});

describe('lifecycle on the drawing', () => {
  it('is said only when the element is not in use yet, or no longer', () => {
    expect(archTag({ elementType: 'SYSTEM', external: false, lifecycle: 'PROPOSED' })).toBe('[Software System] (proposed)');
    expect(archTag({ elementType: 'SYSTEM', external: true, lifecycle: 'RETIRED' })).toBe('[Software System] (external) (retired)');
    expect(archTag({ elementType: 'SYSTEM', external: false, lifecycle: 'ACTIVE' })).toBe('[Software System]');
    expect(archTag({ elementType: 'SYSTEM', external: false })).toBe('[Software System]');
  });

  it('reaches the canvas from the repository', () => {
    const model = semantic();
    model.archElements!.expenses = { ...model.archElements!.expenses, lifecycle: 'PROPOSED' };
    const view = reconcileArchitectureView(emptyView(), model, ids)!;
    const nodes = buildArchitectureDiagramNodes({
      diagramView: view, model, isStandalone: false, activeTabId: 'f', handleNoteUpdate: () => {},
    });
    expect(nodes.find((x) => x.domainId === 'expenses')!.data).toMatchObject({ lifecycle: 'PROPOSED' });
  });
});

describe('separateOpposingLabels', () => {
  const edge = (source: string, target: string) => ({ source, target, data: { labelShift: undefined as number | undefined } });

  it('moves the two labels of an opposite pair to different sides', () => {
    const [ab, ba, ac] = separateOpposingLabels([edge('a', 'b'), edge('b', 'a'), edge('a', 'c')]);
    expect(ab.data.labelShift).toBe(-18);
    expect(ba.data.labelShift).toBe(18);
    expect(ac.data.labelShift).toBeUndefined();
  });
});
