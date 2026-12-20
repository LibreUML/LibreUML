/**
 * F9 — ER commands through the real stores, on both surfaces (project-backed
 * and standalone). Every command must be ONE undo step and must never touch a
 * non-ER file.
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { useVFSStore } from '../../../../../store/project-vfs.store';
import { useModelStore } from '../../../../../store/model.store';
import { getLocalModel } from '../../../../../store/standaloneModelOps';
import { undoManager } from '../../../../../core/undo/instance';
import type { DiagramView, LibreUMLProject, SemanticModel, ViewNode } from '../../../../../core/domain/vfs/vfs.types';
import {
  addErAttribute,
  addErSpecialization,
  createErIsaLink,
  centerErRelationship,
  createBinaryErRelationship,
  saveErElementProps,
  setErChenStyle,
  setErNotation,
  syncErAttributeNodes,
  uniqueErName,
} from '../erCommands';
import { getErRelationshipShapeSize } from '../../../../../canvas/shapes/ErRelationshipShape';

vi.mock('../../../../../canvas/shapes/measureText', () => ({ measureTextWidth: (t: string) => t.length * 7 }));

const FILE = 'file-1';
const CLASS_FILE = 'file-uml';

function baseModel(): SemanticModel {
  const now = Date.now();
  return {
    id: 'dm-1', name: 'M', version: '1.0.0', packages: {},
    classes: { C: { id: 'C', kind: 'CLASS', name: 'Foo', attributeIds: [], operationIds: [] } },
    interfaces: {}, enums: {}, dataTypes: {}, attributes: {}, operations: {},
    actors: {}, useCases: {}, activityNodes: {}, activityPartitions: {},
    objectInstances: {}, components: {}, nodes: {}, artifacts: {}, lifelines: {}, messages: {},
    activations: {}, interactionFragments: {}, stateInvariants: {}, interactionUses: {}, gates: {},
    erEntities: {
      A: { id: 'A', kind: 'ER_ENTITY', name: 'Student', attributeIds: ['k', 'n'] },
      B: { id: 'B', kind: 'ER_ENTITY', name: 'Course', attributeIds: [] },
    },
    erAttributes: {
      k: { id: 'k', kind: 'ER_ATTRIBUTE', name: 'id', isKey: true },
      n: { id: 'n', kind: 'ER_ATTRIBUTE', name: 'name' },
    },
    erRelationships: { R: { id: 'R', kind: 'ER_RELATIONSHIP', name: 'Relationship', attributeIds: [] } },
    erSpecializations: {},
    relations: {},
    packageNames: [], createdAt: now, updatedAt: now,
  } as unknown as SemanticModel;
}

function baseProject(standalone: boolean, erNotation?: 'CHEN' | 'CROWS_FOOT'): LibreUMLProject {
  const now = Date.now();
  return {
    id: 'p', projectName: 'T', version: '1.0.0', domainModelId: 'dm-1',
    nodes: {
      [FILE]: {
        id: FILE, name: 'ER.luml', type: 'FILE', parentId: null,
        diagramType: 'ER_DIAGRAM', extension: '.luml', isExternal: false, standalone,
        content: {
          diagramId: FILE,
          nodes: [
            { id: 'vA', elementId: 'A', x: 0, y: 0 },
            { id: 'vB', elementId: 'B', x: 600, y: 0 },
            // Only `k` has its oval; `n` is missing.
            { id: 'vk', elementId: 'k', x: 14, y: -80, parentPackageId: 'vA' },
          ],
          edges: [],
          ...(erNotation ? { erNotation } : {}),
        },
        ...(standalone ? { localModel: baseModel() } : {}),
        createdAt: now, updatedAt: now,
      } as any,
      [CLASS_FILE]: {
        id: CLASS_FILE, name: 'C.luml', type: 'FILE', parentId: null,
        diagramType: 'CLASS_DIAGRAM', extension: '.luml', isExternal: false, standalone,
        content: { diagramId: CLASS_FILE, nodes: [{ id: 'vC', elementId: 'C', x: 0, y: 0 }], edges: [] },
        ...(standalone ? { localModel: baseModel() } : {}),
        createdAt: now, updatedAt: now,
      } as any,
    },
    createdAt: now, updatedAt: now,
  } as any;
}

describe('uniqueErName', () => {
  it('uses the base name, then numbered copies', () => {
    expect(uniqueErName('Attribute', [])).toBe('Attribute');
    expect(uniqueErName('Attribute', ['Attribute'])).toBe('Attribute 2');
    expect(uniqueErName('Attribute', ['Attribute', 'Attribute 2', 'Attribute 4'])).toBe('Attribute 3');
  });
});

describe.each([
  ['project-backed', false],
  ['standalone', true],
] as const)('ER commands (%s)', (_label, standalone) => {
  const load = (erNotation?: 'CHEN' | 'CROWS_FOOT') => {
    undoManager.clear();
    useVFSStore.getState().loadProject(baseProject(standalone, erNotation));
    if (!standalone) useModelStore.getState().loadModel(baseModel());
  };
  beforeEach(() => load());

  const model = (): SemanticModel => (standalone ? getLocalModel(FILE)! : useModelStore.getState().model!);
  const viewOf = (id: string) => (useVFSStore.getState().project!.nodes[id] as any).content as DiagramView;
  const view = () => viewOf(FILE);
  const undo = () => undoManager.undo(FILE);
  const redo = () => undoManager.redo(FILE);
  const snapshot = () => JSON.stringify({ m: model(), v: view() });
  const ovalsOf = (attrId: string) => view().nodes.filter((n) => n.elementId === attrId);

  // ── Inheritance (ISA) ───────────────────────────────────────────────────
  describe('inheritance', () => {
    const links = (kind: string) => Object.values(model().relations).filter((r) => r.kind === kind);
    const specVn = () => view().nodes.find((n) => model().erSpecializations?.[n.elementId])!;

    it('adds a circle under the supertype in one undo step, then accepts one subtype', () => {
      const specId = addErSpecialization(FILE, 'vA')!;
      expect(model().erSpecializations![specId]).toMatchObject({ isDisjoint: true, isTotal: false });
      expect(links('ER_ISA_SUPER')).toEqual([expect.objectContaining({ sourceId: specId, targetId: 'A' })]);
      expect(specVn().y).toBeGreaterThan(0);

      // Drawn from the entity to the circle: still specialization → entity.
      expect(createErIsaLink(FILE, 'vB', specVn().id)).toBeNull();
      expect(links('ER_ISA_SUB')).toEqual([expect.objectContaining({ sourceId: specId, targetId: 'B' })]);
      expect(view().edges).toHaveLength(2);

      undoManager.undo(standalone ? FILE : 'global');
      expect(links('ER_ISA_SUB')).toHaveLength(0);
      undoManager.undo(standalone ? FILE : 'global');
      expect(model().erSpecializations).toEqual({});
      expect(view().edges).toHaveLength(0);
    });

    it('rejects duplicates and inheritance cycles without recording anything', () => {
      addErSpecialization(FILE, 'vA');
      const first = specVn().id;
      createErIsaLink(FILE, first, 'vB'); // B is a subtype of A
      expect(createErIsaLink(FILE, first, 'vB')).toBe('DUPLICATE');
      addErSpecialization(FILE, 'vB'); // B is the supertype of a second circle
      const second = view().nodes.filter((n) => model().erSpecializations?.[n.elementId])[1].id;
      const before = snapshot();
      expect(createErIsaLink(FILE, second, 'vA')).toBe('CYCLE'); // A under B
      expect(snapshot()).toBe(before);
    });
  });

  // ── centerErRelationship ────────────────────────────────────────────────
  describe('centerErRelationship', () => {
    it('moves the relationship between its two entities, in one undo step', () => {
      createBinaryErRelationship(FILE, 'vA', 'vB');
      const rel = () => view().nodes.find((n) => model().erRelationships?.[n.elementId] && model().erRelationships![n.elementId].name !== 'x')!;
      const relVnId = rel().id;
      useVFSStore.setState((s: any) => {
        const project = JSON.parse(JSON.stringify(s.project));
        const vn = project.nodes[FILE].content.nodes.find((n: ViewNode) => n.id === relVnId);
        vn.x = -999; vn.y = 999;
        return { project };
      });
      expect(centerErRelationship(FILE, relVnId)).toBe(true);
      const moved = view().nodes.find((n) => n.id === relVnId)!;
      expect(moved.x).toBeGreaterThan(0);
      expect(moved.x).toBeLessThan(600);
      undoManager.undo(FILE);
      expect(view().nodes.find((n) => n.id === relVnId)!.x).toBe(-999);
    });

    it('does nothing for a node that is not a relationship', () => {
      expect(centerErRelationship(FILE, 'vA')).toBe(false);
    });
  });

  // ── saveErElementProps ──────────────────────────────────────────────────
  describe('saveErElementProps', () => {
    it('also updates other ER diagrams of the project, all in one undo step', () => {
      const OTHER = 'file-er-2';
      useVFSStore.setState((s: any) => {
        const project = JSON.parse(JSON.stringify(s.project));
        project.nodes[OTHER] = {
          ...JSON.parse(JSON.stringify(project.nodes[FILE])), id: OTHER, name: 'ER2.luml',
          content: { diagramId: OTHER, nodes: [{ id: 'v2A', elementId: 'A', x: 0, y: 0 }], edges: [] },
        };
        return { project };
      });
      const names = (id: string) => viewOf(id).nodes.map((n) => n.elementId);

      saveErElementProps(FILE, 'Edit Entity', (m) => { m.erEntities!.A.name = 'Pupil'; });
      // A standalone file owns its model, so its sibling is never touched.
      if (standalone) expect(names(OTHER)).toEqual(['A']);
      else expect(names(OTHER)).toEqual(expect.arrayContaining(['A', 'k', 'n']));

      undoManager.undo(standalone ? FILE : 'global');
      expect(names(OTHER)).toEqual(['A']);
      expect(model().erEntities!.A.name).toBe('Student');
    });

    it('removes the orphaned oval of an attribute deleted while its owner was off the diagram', () => {
      useVFSStore.setState((s: any) => {
        const project = JSON.parse(JSON.stringify(s.project));
        const v = project.nodes[FILE].content;
        v.nodes = v.nodes.filter((n: ViewNode) => n.id !== 'vA').map((n: ViewNode) =>
          n.id === 'vk' ? { ...n, parentPackageId: null } : n);
        return { project };
      });
      saveErElementProps(FILE, 'Delete key', (m) => {
        m.erEntities!.A.attributeIds = ['n'];
        delete m.erAttributes!.k;
      });
      expect(view().nodes.map((n) => n.id)).toEqual(['vB']);
    });
  });

  // ── syncErAttributeNodes ────────────────────────────────────────────────
  describe('syncErAttributeNodes', () => {
    it('adds the missing oval, keeps the existing one where it is, in one undo step', () => {
      const before = snapshot();
      const vk = view().nodes.find((n) => n.id === 'vk');
      syncErAttributeNodes(FILE);
      expect(ovalsOf('n')).toHaveLength(1);
      expect(ovalsOf('n')[0].parentPackageId).toBe('vA');
      expect(view().nodes.find((n) => n.id === 'vk')).toEqual(vk);
      undo();
      expect(snapshot()).toBe(before);
    });

    it('is idempotent and records nothing when nothing is missing', () => {
      syncErAttributeNodes(FILE);
      const after = snapshot();
      const depth = undoManager.getUndoStack(FILE).length;
      syncErAttributeNodes(FILE);
      expect(snapshot()).toBe(after);
      expect(undoManager.getUndoStack(FILE)).toHaveLength(depth);
    });

    it('does nothing in CROWS_FOOT', () => {
      load('CROWS_FOOT');
      const before = snapshot();
      syncErAttributeNodes(FILE);
      expect(snapshot()).toBe(before);
      expect(undoManager.getUndoStack(FILE)).toHaveLength(0);
    });

    it('never touches a UML diagram or an unknown tab', () => {
      const before = JSON.stringify(viewOf(CLASS_FILE));
      syncErAttributeNodes(CLASS_FILE);
      syncErAttributeNodes('nope');
      expect(JSON.stringify(viewOf(CLASS_FILE))).toBe(before);
      expect(undoManager.getUndoStack(CLASS_FILE)).toHaveLength(0);
    });

    it('picks up attributes added to the model after the fact (modal save)', () => {
      syncErAttributeNodes(FILE);
      const m = model();
      // Simulate the modal: a new attribute appears in the model only.
      if (standalone) {
        // The VFS store runs on Immer: mutate the draft.
        useVFSStore.setState((s: any) => {
          const lm = s.project.nodes[FILE].localModel;
          lm.erAttributes.z = { id: 'z', kind: 'ER_ATTRIBUTE', name: 'zip' };
          lm.erEntities.B.attributeIds = ['z'];
        });
      } else {
        const next = structuredClone(m);
        next.erAttributes!.z = { id: 'z', kind: 'ER_ATTRIBUTE', name: 'zip' };
        next.erEntities!.B.attributeIds = ['z'];
        useModelStore.setState({ model: next });
      }
      syncErAttributeNodes(FILE);
      expect(ovalsOf('z')).toHaveLength(1);
      expect(ovalsOf('z')[0].parentPackageId).toBe('vB');
    });
  });

  // ── addErAttribute ──────────────────────────────────────────────────────
  describe('addErAttribute', () => {
    it('creates the attribute and its oval in ONE undo step', () => {
      const before = snapshot();
      const id = addErAttribute(FILE, 'vB')!;
      expect(id).toBeTruthy();
      expect(model().erAttributes![id]).toMatchObject({ name: 'Attribute', kind: 'ER_ATTRIBUTE' });
      expect(model().erEntities!.B.attributeIds).toEqual([id]);
      const [oval] = ovalsOf(id);
      expect(oval).toMatchObject({ parentPackageId: 'vB' });
      // First attribute of B: straight above it.
      expect(oval.y + 40).toBeLessThan(0);
      undo();
      expect(snapshot()).toBe(before);
      redo();
      expect(model().erAttributes![id]).toBeDefined();
      expect(ovalsOf(id)).toHaveLength(1);
    });

    it('names them Attribute, Attribute 2, … per owner, and honours an explicit name', () => {
      const a = addErAttribute(FILE, 'vB')!;
      const b = addErAttribute(FILE, 'vB')!;
      const c = addErAttribute(FILE, 'vB', '  email ')!;
      expect([a, b, c].map((id) => model().erAttributes![id].name)).toEqual(['Attribute', 'Attribute 2', 'email']);
      // Each oval at its own place.
      const pos = [a, b, c].map((id) => `${ovalsOf(id)[0].x},${ovalsOf(id)[0].y}`);
      expect(new Set(pos).size).toBe(3);
    });

    it('adds a sub-attribute under a composite attribute oval', () => {
      const id = addErAttribute(FILE, 'vk', 'part')!;
      expect(model().erAttributes!.k.attributeIds).toEqual([id]);
      expect(ovalsOf(id)[0].parentPackageId).toBe('vk');
    });

    it('in CROWS_FOOT creates only the attribute (no oval), still one step', () => {
      load('CROWS_FOOT');
      const before = snapshot();
      const id = addErAttribute(FILE, 'vA')!;
      expect(model().erAttributes![id]).toBeDefined();
      expect(ovalsOf(id)).toHaveLength(0);
      undo();
      expect(snapshot()).toBe(before);
    });

    it('returns null for unknown owners and non-ER tabs', () => {
      expect(addErAttribute(FILE, 'nope')).toBeNull();
      expect(addErAttribute(CLASS_FILE, 'vC')).toBeNull();
      expect(undoManager.getUndoStack(FILE)).toHaveLength(0);
    });
  });

  // ── createBinaryErRelationship ──────────────────────────────────────────
  describe('createBinaryErRelationship', () => {
    const participations = () => Object.values(model().relations).filter((r) => r.kind === 'ER_PARTICIPATION');

    it('creates relationship, midpoint node, (0,N)/(1,1) participations and 2 straight edges in ONE step', () => {
      const before = snapshot();
      const relId = createBinaryErRelationship(FILE, 'vA', 'vB')!;
      expect(model().erRelationships![relId]).toMatchObject({ kind: 'ER_RELATIONSHIP', name: 'Relationship 2' });
      const ps = participations();
      expect(ps.map((p) => [p.sourceId, p.targetId, p.erParticipation])).toEqual([
        [relId, 'A', { min: 0, max: null }],
        [relId, 'B', { min: 1, max: 1 }],
      ]);
      const relVn = view().nodes.find((n) => n.elementId === relId)!;
      // Midpoint of the two entity centers (both 140x56 at y=0, x=0 and x=600).
      const size = getErRelationshipShapeSize({
        __brand: 'erRelationship', id: 'x', domainId: relId, name: 'Relationship 2', notation: 'CHEN',
        isIdentifying: false, rows: [], participantCount: 0,
      });
      expect(Math.abs(relVn.x + size.width / 2 - 370)).toBeLessThanOrEqual(1);
      expect(Math.abs(relVn.y + size.height / 2 - 28)).toBeLessThanOrEqual(1);
      expect(relVn.parentPackageId).toBeUndefined();
      expect(view().edges).toHaveLength(2);
      expect(view().edges.map((e) => e.relationId)).toEqual(ps.map((p) => p.id));
      expect(view().edges.every((e) => e.routingMode === 'straight' && !e.sourceAnchor && !e.targetAnchor)).toBe(true);

      undo();
      expect(snapshot()).toBe(before);
    });

    it('recursive: offsets the node off the entity and separates the anchors', () => {
      const relId = createBinaryErRelationship(FILE, 'vB', 'vB')!;
      const relVn = view().nodes.find((n) => n.elementId === relId)!;
      // B is 140x56 at (600,0): the diamond (72 high) sits fully above or below it.
      expect(relVn.y + 72 <= 0 || relVn.y >= 56).toBe(true);
      const [e1, e2] = view().edges;
      expect(e1.sourceAnchor).toBeDefined();
      expect(e1.targetAnchor).toBeDefined();
      expect(e1.sourceAnchor).not.toEqual(e2.sourceAnchor);
      expect(e1.targetAnchor).not.toEqual(e2.targetAnchor);
      const ps = participations();
      expect(ps.every((p) => p.targetId === 'B' && !p.erParticipation?.role)).toBe(true);
      expect(ps).toHaveLength(2);
    });

    it('recursive on an entity with an oval above it goes below instead', () => {
      // A has the key oval right above it.
      const relId = createBinaryErRelationship(FILE, 'vA', 'vA')!;
      const relVn = view().nodes.find((n) => n.elementId === relId)!;
      expect(relVn.y).toBeGreaterThanOrEqual(56);
      expect(view().edges.every((e) => e.targetAnchor?.ny === 1)).toBe(true);
    });

    it('rejects non-entities and non-ER tabs without recording anything', () => {
      expect(createBinaryErRelationship(FILE, 'vA', 'vk')).toBeNull();
      expect(createBinaryErRelationship(FILE, 'vA', 'missing')).toBeNull();
      expect(createBinaryErRelationship(CLASS_FILE, 'vC', 'vC')).toBeNull();
      expect(participations()).toHaveLength(0);
      expect(undoManager.getUndoStack(FILE)).toHaveLength(0);
    });
  });

  // ── setErNotation ───────────────────────────────────────────────────────
  describe('setErNotation', () => {
    it('switching to CROWS_FOOT only sets the field (one step, no ovals)', () => {
      const before = snapshot();
      const n = view().nodes.length;
      setErNotation(FILE, 'CROWS_FOOT');
      expect(view().erNotation).toBe('CROWS_FOOT');
      expect(view().nodes).toHaveLength(n);
      undo();
      expect(snapshot()).toBe(before);
    });

    it('switching to CHEN adds the missing ovals in the SAME undo step', () => {
      load('CROWS_FOOT');
      const before = snapshot();
      setErNotation(FILE, 'CHEN');
      expect(view().erNotation).toBe('CHEN');
      expect(ovalsOf('n')).toHaveLength(1);
      expect(undoManager.getUndoStack(FILE)).toHaveLength(1);
      undo();
      expect(snapshot()).toBe(before);
    });

    it('round trip keeps positions and the model', () => {
      setErNotation(FILE, 'CHEN'); // fills `n`
      const chen = view().nodes;
      const m = JSON.stringify(model());
      setErNotation(FILE, 'CROWS_FOOT');
      setErNotation(FILE, 'CHEN');
      expect(view().nodes).toEqual(chen);
      expect(JSON.stringify(model())).toBe(m);
    });

    it('re-applying the current notation records nothing', () => {
      setErNotation(FILE, 'CHEN');
      const depth = undoManager.getUndoStack(FILE).length;
      setErNotation(FILE, 'CHEN');
      expect(undoManager.getUndoStack(FILE)).toHaveLength(depth);
    });

    it('ignores non-ER tabs', () => {
      setErNotation(CLASS_FILE, 'CROWS_FOOT');
      expect((viewOf(CLASS_FILE) as DiagramView).erNotation).toBeUndefined();
    });
  });

  // ── setErChenStyle ──────────────────────────────────────────────────────
  describe('setErChenStyle', () => {
    it('is a view-only change and one undo step', () => {
      const before = snapshot();
      const m = JSON.stringify(model());
      setErChenStyle(FILE, 'RATIO');
      expect(view().erChenCardinalityStyle).toBe('RATIO');
      expect(JSON.stringify(model())).toBe(m);
      expect(undoManager.getUndoStack(FILE)).toHaveLength(1);
      undo();
      expect(snapshot()).toBe(before);
    });

    it('records nothing when the style is already the one in use, and rejects unknown ones', () => {
      setErChenStyle(FILE, 'MINMAX'); // the default
      setErChenStyle(FILE, 'BOGUS' as never);
      expect(undoManager.getUndoStack(FILE)).toHaveLength(0);
      expect(view().erChenCardinalityStyle).toBeUndefined();
    });

    it('ignores non-ER tabs', () => {
      setErChenStyle(CLASS_FILE, 'RATIO');
      expect((viewOf(CLASS_FILE) as DiagramView).erChenCardinalityStyle).toBeUndefined();
    });
  });
});

// Guard against a type drift in the fixture (ViewNode shape used above).
const _typecheck: ViewNode = { id: 'x', elementId: 'y', x: 0, y: 0 };
void _typecheck;
