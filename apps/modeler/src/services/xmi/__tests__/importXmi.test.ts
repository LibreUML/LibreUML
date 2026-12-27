/** Opening a UML file: what it does to the model, and the diagrams it makes. */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import { renderHook } from '@testing-library/react';
import type { DiagramView, SemanticModel, VFSFile, ViewNode } from '../../../core/domain/vfs/vfs.types';
import type { AnyNodeViewModel } from '../../../adapters/view-models/node.view-model';
import { undoManager } from '../../../core/undo/instance';
import { getShapeSize } from '../../../canvas/ShapeRouter';
import { computePackageSize } from '../../../canvas/engine/packageLayout';
import { routeNodes } from '../../../features/diagram/hooks/controllers/nodeBuilders';
import { useProjectProblems } from '../../../features/diagram/hooks/useProjectProblems';
import { useModelStore } from '../../../store/model.store';
import { useVFSStore } from '../../../store/project-vfs.store';
import { useToastStore } from '../../../store/toast.store';
import { useWorkspaceStore } from '../../../store/workspace.store';
import { XMI_SAMPLES } from '../../__tests__/xmiSamples';
import '../../../i18n/config';
import { buildXmi } from '../exportXmi';
import { decodeXml, importXmi, importXmiFile } from '../importXmi';

const model = () => useModelStore.getState().model!;
const files = () => Object.values(useVFSStore.getState().project!.nodes).filter((n): n is VFSFile => n.type === 'FILE' && n.extension === '.luml');
const view = (file: VFSFile) => file.content as DiagramView;
const fileOf = (type: string) => files().find((f) => f.diagramType === type)!;
const sample = (name: string) => readFileSync(join(__dirname, 'files', name), 'utf8');
const names = (all: Record<string, { name: string }> | undefined) => Object.values(all ?? {}).map((e) => e.name).sort();
const newClass = (name: string, id?: string) => {
  const made = useModelStore.getState().createClass({ name, attributeIds: [], operationIds: [], visibility: 'public', isAbstract: false });
  return id ?? made;
};

beforeEach(() => {
  undoManager.clear();
  useWorkspaceStore.getState().closeAllTabs();
  useToastStore.setState({ toasts: [] });
  const now = Date.now();
  useVFSStore.getState().loadProject({
    id: 'p', projectName: 'P', version: '1', domainModelId: 'm', createdAt: now, updatedAt: now,
    nodes: { d: { id: 'd', name: 'diagrams', type: 'FOLDER', parentId: null, createdAt: now, updatedAt: now } },
  });
  useModelStore.getState().initModel('m');
});

describe('into the project', () => {
  it('uses the elements the project has, and gives them what they lacked', async () => {
    const id = newClass('Order');
    const actor = useModelStore.getState().createActor({ name: 'Buyer' });
    await importXmi(sample('enterprise-architect.xmi'), 'shop', 'project');
    expect(names(model().classes)).toEqual(['Order', 'OrderLine']);
    expect(model().classes[id].attributeIds.map((a) => model().attributes[a].name)).toEqual(['total']);
    expect(Object.keys(model().actors)).toEqual([actor]);
    // The lines and the lifelines are of that same class.
    expect(Object.values(model().relations).find((r) => r.kind === 'COMPOSITION')!.targetId).toBe(id);
    expect(Object.values(model().lifelines!).map((l) => l.represents).sort()).toEqual([actor, id].sort());
  });

  it('says why it does not open XMI 1.x', async () => {
    const old = '<?xml version="1.0"?><XMI xmi.version = "1.1" timestamp="x"><XMI.content/></XMI>';
    await expect(importXmi(old, 'old', 'project')).rejects.toThrow('XMI 1.x');
  });

  it('a message calls the operation the class already had', async () => {
    const id = newClass('Order');
    useModelStore.getState().setElementMembers(id, [], [
      { id: 'mine', kind: 'OPERATION', name: 'pay', visibility: 'public', returnType: 'void', parameters: [{ name: 'amount', type: 'Money' }] },
    ]);
    await importXmi(sample('enterprise-architect.xmi'), 'shop', 'project');
    expect(model().classes[id].operationIds).toEqual(['mine']);
    expect(model().operations.mine.returnType).toBe('void');
    expect(Object.values(model().messages!).find((m) => m.name === 'pay')!.operationId).toBe('mine');
  });

  it('opening the file twice draws the elements twice, and does not make them twice', async () => {
    const count = () => ['classes', 'interfaces', 'enums', 'attributes', 'operations', 'packages', 'relations'].map((k) => Object.keys((model() as unknown as Record<string, object>)[k]).length);
    await importXmi(XMI_SAMPLES.class(), 'classes', 'project');
    const before = count();
    await importXmi(XMI_SAMPLES.class(), 'classes', 'project');
    expect(count()).toEqual(before);
    expect(files().map((f) => f.name)).toEqual(['classes', 'classes 2']);
    expect(view(files()[1]).nodes.map((n) => n.elementId).sort()).toEqual(view(files()[0]).nodes.map((n) => n.elementId).sort());
    expect(view(files()[1]).edges).toHaveLength(view(files()[0]).edges.length);
  });

  it('knows an element that left this project even with another name now', async () => {
    const id = newClass('Invoice');
    const drawn: DiagramView = { diagramId: 'x', edges: [], nodes: [{ id: 'v', elementId: id, x: 0, y: 0 }] };
    const xmi = buildXmi('CLASS_DIAGRAM', model(), drawn, 'x');
    useModelStore.getState().updateClass(id, { name: 'Bill' });
    await importXmi(xmi, 'x', 'project');
    expect(names(model().classes)).toEqual(['Bill']);
  });

  it('makes a diagram for each thing in the file, named, and opens the first', async () => {
    await importXmi(sample('enterprise-architect.xmi'), 'shop', 'project');
    expect(files().map((f) => [f.diagramType, f.parentId])).toEqual([['SEQUENCE_DIAGRAM', 'd'], ['USE_CASE_DIAGRAM', 'd'], ['CLASS_DIAGRAM', 'd']]);
    expect(files()[0].name).toBe('Pay an order');
    expect(new Set(files().map((f) => f.name)).size).toBe(3);
    expect(useWorkspaceStore.getState().activeTabId).toBe(files()[0].id);
  });

  it('goes away with one undo, and comes back with one redo', async () => {
    const id = newClass('Order');
    const before = structuredClone(model());
    await importXmi(sample('papyrus.uml'), 'shop', 'project');
    const after = structuredClone(model());
    undoManager.undo('global');
    expect({ ...model(), updatedAt: 0 }).toEqual({ ...before, updatedAt: 0 });
    expect(files().every((f) => view(f).nodes.length === 0)).toBe(true);
    undoManager.redo('global');
    expect({ ...model(), updatedAt: 0 }).toEqual({ ...after, updatedAt: 0 });
    expect(model().classes[id].attributeIds).toHaveLength(2);
  });

  it('says what it left out', async () => {
    await importXmi(sample('enterprise-architect.xmi'), 'shop', 'project');
    expect(useToastStore.getState().toasts.at(-1)!.message).toMatch(/InformationFlow/);
    await importXmi(sample('staruml.xmi'), 'zoo', 'project');
    expect(useToastStore.getState().toasts.at(-1)!.message).toBe('1 diagram imported: 3 new elements, 0 already there.');
  });

  it('refuses a file with nothing to draw, without making any diagram', async () => {
    await expect(importXmi('<uml:Model xmlns:uml="u" name="empty"/>', 'empty', 'project')).rejects.toThrow();
    await expect(importXmi('hello', 'text', 'project')).rejects.toThrow(/XMI/);
    expect(files()).toEqual([]);
  });
});

describe('references between diagrams', () => {
  const use = () => Object.values(model().interactionUses!)[0];

  it('points at a diagram of the project, or at none', async () => {
    await importXmi(XMI_SAMPLES.sequence(), 'paying', 'project');
    expect(use().referencedDiagramId).toBeUndefined();
    expect(use().referencedName).toBe('Sign in');
  });

  it('points at the one that comes in the same file', async () => {
    const interaction = (id: string, name: string, more: string) =>
      `<packagedElement xmi:type="uml:Interaction" xmi:id="${id}" name="${name}"><lifeline xmi:id="${id}_l" name="who"/>${more}</packagedElement>`;
    await importXmi(`<uml:Model xmlns:uml="u" xmlns:xmi="x" name="m">${interaction('a', 'Buy', '<fragment xmi:type="uml:InteractionUse" xmi:id="u" name="log in" covered="a_l" refersTo="b"/>')}${interaction('b', 'Log in', '')}</uml:Model>`, 'm', 'project');
    expect(use().referencedDiagramId).toBe(files().find((f) => f.name === 'Log in')!.id);
  });
});

describe('on its own', () => {
  it('each diagram keeps what is its own, and the project gets nothing', async () => {
    newClass('Order');
    const before = structuredClone(model());
    await importXmi(sample('enterprise-architect.xmi'), 'shop', 'standalone');
    expect(model()).toEqual(before);
    expect(files().every((f) => f.standalone && f.parentId === null)).toBe(true);
    const cases = fileOf('USE_CASE_DIAGRAM').localModel!;
    expect([names(cases.useCases), names(cases.classes)]).toEqual([['Buy', 'Log in'], []]);
    // The class behind a lifeline goes with it.
    expect(names(fileOf('SEQUENCE_DIAGRAM').localModel!.classes)).toContain('Order');
  });

  it('works with no project open', async () => {
    useVFSStore.setState({ project: null });
    await importXmi(XMI_SAMPLES.useCase(), 'cases', 'standalone');
    expect(files()).toHaveLength(1);
    expect(view(files()[0]).nodes.length).toBeGreaterThan(0);
  });
});

describe('the drawing', () => {
  const PINS = ['INPUT_PIN', 'OUTPUT_PIN', 'INPUT_EXPANSION_NODE', 'OUTPUT_EXPANSION_NODE'];
  interface Box { node: ViewNode; x: number; y: number; width: number; height: number }

  /** Where each node is and what it measures, as the canvas draws it. */
  function boxes(file: VFSFile, from: SemanticModel): Box[] {
    const drawn = view(file);
    const all = routeNodes(file.diagramType, { diagramView: drawn, model: from, isStandalone: false, activeTabId: null, handleNoteUpdate: () => {} })
      .flatMap((n) => {
        // A sequence also draws what is not placed by hand.
        const node = drawn.nodes.find((v) => v.id === n.id);
        if (!node) return [];
        const plain = from.packages[node.elementId] || from.activityPartitions?.[node.elementId];
        const size = plain ? { width: node.width ?? 0, height: 0 } : getShapeSize(n.data as AnyNodeViewModel);
        return [{ node, ...n.position, ...size }];
      });
    const sized = (box: Box): Box => {
      if (!from.packages[box.node.elementId]) return box;
      const inside = all.filter((b) => b.node.parentPackageId === box.node.id).map(sized);
      return { ...box, ...computePackageSize(box, inside, false) };
    };
    return all.map(sized);
  }
  const isAttached = (from: SemanticModel) => (b: Box) => PINS.includes(from.activityNodes[b.node.elementId]?.activityType);

  it.each([...Object.keys(XMI_SAMPLES).map((n) => [n, XMI_SAMPLES[n]] as const), ...['enterprise-architect.xmi', 'papyrus.uml', 'staruml.xmi'].map((n) => [n, () => sample(n)] as const)])(
    '%s: nothing covers anything, and what is inside something stays inside', async (_, text) => {
      await importXmi(text(), 'x', 'project');
      for (const file of files()) {
        const all = boxes(file, model());
        expect(all).toHaveLength(view(file).nodes.length);
        for (const a of all) {
          expect([a.x, a.y].every(Number.isFinite)).toBe(true);
          const holder = all.find((b) => b.node.id === a.node.parentPackageId);
          const lane = holder && model().activityPartitions?.[holder.node.elementId];
          if (holder && !isAttached(model())(a)) {
            expect(a.x, `${file.name} ${a.node.elementId}`).toBeGreaterThanOrEqual(holder.x);
            expect(a.y).toBeGreaterThan(holder.y);
            expect(a.x + a.width).toBeLessThanOrEqual(holder.x + holder.width);
            // The canvas makes every lane as tall as what they hold.
            if (!lane) expect(a.y + a.height).toBeLessThanOrEqual(holder.y + holder.height);
          }
          for (const b of all) {
            if (a === b || a.node.parentPackageId !== b.node.parentPackageId || file.diagramType === 'SEQUENCE_DIAGRAM') continue;
            const apart = a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y;
            const captions = isAttached(model())(a) && isAttached(model())(b);
            if (!captions) expect(apart, `${a.node.elementId} and ${b.node.elementId} in ${file.diagramType}`).toBe(true);
          }
        }
      }
    });

  it('puts each action in its lane, and its pins beside it', async () => {
    await importXmi(XMI_SAMPLES.activity(), 'x', 'project');
    const nodes = view(files()[0]).nodes;
    const at = (name: string) => nodes.find((n) => model().activityNodes[n.elementId]?.name === name || model().activityPartitions?.[n.elementId]?.name === name)!;
    const action = Object.values(model().activityNodes).find((n) => n.partitionId && n.activityType === 'ACTION')!;
    const lane = nodes.find((n) => n.elementId === action.partitionId)!;
    expect(at(action.name).parentPackageId).toBe(lane.id);
    const pin = Object.values(model().activityNodes).find((n) => n.activityType === 'OUTPUT_PIN')!;
    const [own, box] = [nodes.find((n) => n.elementId === pin.id)!, nodes.find((n) => n.elementId === pin.ownerActionId)!];
    expect([own.parentPackageId, own.y]).toEqual([box.parentPackageId, box.y]);
    expect(own.x).toBeGreaterThan(box.x);
  });

  it('takes a line around the box between its ends', async () => {
    await importXmi(XMI_SAMPLES.class(), 'x', 'project');
    const all = boxes(files()[0], model());
    const places = Object.values(model().relations).find((r) => r.kind === 'ASSOCIATION')!;
    const line = view(files()[0]).edges.find((e) => e.relationId === places.id)!;
    const payable = all.find((b) => model().interfaces[b.node.elementId])!;
    expect(line.waypoints.length).toBeGreaterThan(0);
    for (const p of line.waypoints) {
      expect(p.x > payable.x && p.x < payable.x + payable.width && p.y > payable.y && p.y < payable.y + payable.height).toBe(false);
    }
    // The rest need no help.
    expect(view(files()[0]).edges.filter((e) => e.waypoints.length > 0)).toEqual([line]);
  });

  it('keeps cases in their system', async () => {
    await importXmi(XMI_SAMPLES.useCase(), 'x', 'project');
    const nodes = view(files()[0]).nodes;
    const system = nodes.find((n) => model().systemBoundaries?.[n.elementId])!;
    expect(nodes.filter((n) => n.parentPackageId === system.id).length).toBeGreaterThan(0);
  });

  it('has no more problems than the model that came', async () => {
    await importXmi(sample('papyrus.uml'), 'x', 'project');
    const { result } = renderHook(() => useProjectProblems());
    // Picking cannot be reached and the decision has one way out: the file says so.
    expect(result.current.problems.map((p) => p.category)).toEqual(['validation', 'validation']);
  });
});

describe('the text of a file', () => {
  it('is read in the encoding the file says', async () => {
    const xml = '<?xml version="1.0" encoding="windows-1252"?><uml:Model xmlns:uml="u" xmlns:xmi="x"><packagedElement xmi:type="uml:Class" xmi:id="a" name="Envío"/></uml:Model>';
    const bytes = Uint8Array.from([...xml].map((c) => c.charCodeAt(0)));
    // The test browser has files without a way to read them.
    await importXmiFile({ name: 'envios.v2.xmi', arrayBuffer: async () => bytes.buffer } as unknown as File, 'project');
    expect(names(model().classes)).toEqual(['Envío']);
    expect(files()[0].name).toBe('envios.v2');
  });

  it('is UTF-8 when it does not say, or says something unknown', () => {
    const bytes = (text: string) => new TextEncoder().encode(text).buffer as ArrayBuffer;
    expect(decodeXml(bytes('<a n="ñ"/>'))).toBe('<a n="ñ"/>');
    expect(decodeXml(bytes('<?xml version="1.0" encoding="nope"?><a n="ñ"/>'))).toContain('ñ');
  });
});
