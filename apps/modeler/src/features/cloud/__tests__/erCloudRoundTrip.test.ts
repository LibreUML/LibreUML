import { describe, it, expect, beforeEach } from 'vitest';
import { buildVfsSnapshot } from '../services/vfsSnapshot';
import { reconstructProject } from '../services/reconstructProject';
import { useModelStore } from '../../../store/model.store';
import type {
  SemanticModel,
  LibreUMLProject,
  VFSFile,
  DiagramView,
} from '../../../core/domain/vfs/vfs.types';
import type { ProjectFullResponse } from '../../../api/types';

// ── Builders ────────────────────────────────────────────────────────────────

function baseModel(): SemanticModel {
  return {
    id: 'm', name: 'M', version: '1',
    packages: {}, classes: {}, interfaces: {}, enums: {}, dataTypes: {},
    attributes: {}, operations: {}, actors: {}, useCases: {},
    activityNodes: {}, objectInstances: {}, components: {}, nodes: {}, artifacts: {},
    lifelines: {}, messages: {}, relations: {},
    createdAt: 1, updatedAt: 1,
  } as SemanticModel;
}

/** A model exercising every ER element and field. */
function erModel(): SemanticModel {
  const m = baseModel();
  m.erEntities = {
    E1: { id: 'E1', kind: 'ER_ENTITY', name: 'Student', isWeak: false, attributeIds: ['a1', 'a2'] },
    E2: { id: 'E2', kind: 'ER_ENTITY', name: 'Dependent', isWeak: true, attributeIds: ['a3'] },
  };
  m.erAttributes = {
    a1: { id: 'a1', kind: 'ER_ATTRIBUTE', name: 'id', isKey: true, dataType: 'INT' },
    a2: { id: 'a2', kind: 'ER_ATTRIBUTE', name: 'address', attributeIds: ['a4'] },
    a4: { id: 'a4', kind: 'ER_ATTRIBUTE', name: 'street', isMultivalued: true },
    a3: { id: 'a3', kind: 'ER_ATTRIBUTE', name: 'name', isPartialKey: true, isDerived: true },
  };
  m.erRelationships = {
    R1: { id: 'R1', kind: 'ER_RELATIONSHIP', name: 'has', isIdentifying: true, attributeIds: [] },
  };
  m.erSpecializations = {
    S1: { id: 'S1', kind: 'ER_SPECIALIZATION', name: 'ISA', isDisjoint: true, isTotal: false },
  };
  m.relations = {
    p1: { id: 'p1', kind: 'ER_PARTICIPATION', sourceId: 'R1', targetId: 'E1', erParticipation: { min: 0, max: null, role: 'owner' } },
    p2: { id: 'p2', kind: 'ER_PARTICIPATION', sourceId: 'R1', targetId: 'E2', erParticipation: { min: 1, max: 1 } },
  } as SemanticModel['relations'];
  return m;
}

function erView(diagramId: string): DiagramView {
  return {
    diagramId,
    erNotation: 'CROWS_FOOT',
    erChenCardinalityStyle: 'RATIO',
    nodes: [
      { id: 'vE1', elementId: 'E1', x: 0, y: 0 },
      { id: 'vR1', elementId: 'R1', x: 200, y: 0 },
      { id: 'vE2', elementId: 'E2', x: 400, y: 0 },
      { id: 'vA1', elementId: 'a1', x: 10, y: -60, parentPackageId: 'vE1' },
    ],
    edges: [
      { id: 've1', relationId: 'p1', waypoints: [] },
      { id: 've2', relationId: 'p2', waypoints: [] },
    ],
  } as DiagramView;
}

const jt = <T>(x: T): T => JSON.parse(JSON.stringify(x));

/**
 * Mirrors cloudSync.service serialization exactly, JSON round-tripping every
 * payload so it matches what an opaque backend stores and returns.
 */
function simulateCloudRoundTrip(project: LibreUMLProject, globalModel: SemanticModel): ProjectFullResponse {
  const vfsSnapshot = jt(buildVfsSnapshot(project));
  const modelData = jt(globalModel as unknown as Record<string, unknown>);

  const diagrams = Object.values(project.nodes)
    .filter((n): n is VFSFile => n.type === 'FILE')
    .map((file) => {
      const viewData = jt({
        ...(file.content ?? { nodes: [], edges: [] }),
        ...(file.standalone && file.localModel ? { _localModel: file.localModel } : {}),
      } as Record<string, unknown>);
      return {
        id: `cloud-${file.id}`, projectId: 'p1', name: file.name,
        diagramType: 'ER' as const, path: file.id, viewData,
        version: 1, createdAt: '2026-05-24T00:00:00Z', updatedAt: '2026-05-24T00:00:00Z',
      };
    });

  return {
    project: {
      id: 'p1', name: project.projectName, projectVersion: project.version,
      visibility: 'PRIVATE', version: 1, vfsSnapshot, diagrams: [],
      createdAt: '2026-05-24T00:00:00Z', updatedAt: '2026-05-24T00:00:00Z',
    },
    model: { id: 'mdl', projectId: 'p1', data: modelData, version: 1, updatedAt: '2026-05-24T00:00:00Z' },
    diagrams,
  } as unknown as ProjectFullResponse;
}

// ── Tests ─────────────────────────────────────────────────────────────────────

describe('ER diagram — persistence and cloud round-trip', () => {
  beforeEach(() => {
    useModelStore.getState().resetModel();
  });

  function makeProject(): LibreUMLProject {
    const now = 1;
    const globalFile: VFSFile = {
      id: 'fGlobal', name: 'Global.luml', type: 'FILE', parentId: null,
      diagramType: 'ER_DIAGRAM', extension: '.luml', isExternal: false,
      content: erView('fGlobal'), createdAt: now, updatedAt: now,
    };
    const standaloneFile: VFSFile = {
      id: 'fStand', name: 'Standalone.luml', type: 'FILE', parentId: null,
      diagramType: 'ER_DIAGRAM', extension: '.luml', isExternal: false,
      standalone: true, localModel: erModel(),
      content: erView('fStand'), createdAt: now, updatedAt: now,
    };
    return {
      id: 'p1', projectName: 'P', version: '1.0.0', domainModelId: 'dm',
      nodes: { fGlobal: globalFile, fStand: standaloneFile },
      createdAt: now, updatedAt: now,
    };
  }

  it('maps the diagram type to the cloud "ER" kind and back', () => {
    const rebuilt = reconstructProject(simulateCloudRoundTrip(makeProject(), erModel()));
    expect((rebuilt!.nodes['fGlobal'] as VFSFile).diagramType).toBe('ER_DIAGRAM');
    expect((rebuilt!.nodes['fStand'] as VFSFile).diagramType).toBe('ER_DIAGRAM');
  });

  it('keeps erNotation, the Chen label style and the parented attribute nodes in viewData', () => {
    const rebuilt = reconstructProject(simulateCloudRoundTrip(makeProject(), erModel()));
    const content = (rebuilt!.nodes['fGlobal'] as VFSFile).content as DiagramView;
    expect(content.erNotation).toBe('CROWS_FOOT');
    expect(content.erChenCardinalityStyle).toBe('RATIO');
    expect(content.nodes.find((n) => n.id === 'vA1')?.parentPackageId).toBe('vE1');
    expect(content.edges.map((e) => e.relationId)).toEqual(['p1', 'p2']);
  });

  it('preserves every ER collection of a standalone localModel', () => {
    const rebuilt = reconstructProject(simulateCloudRoundTrip(makeProject(), erModel()));
    const lm = (rebuilt!.nodes['fStand'] as VFSFile).localModel!;
    expect(Object.keys(lm.erEntities!)).toEqual(['E1', 'E2']);
    expect(lm.erEntities!.E2.isWeak).toBe(true);
    expect(lm.erAttributes!.a4.isMultivalued).toBe(true);
    expect(lm.erAttributes!.a2.attributeIds).toEqual(['a4']);
    expect(lm.erAttributes!.a3).toMatchObject({ isPartialKey: true, isDerived: true });
    expect(lm.erRelationships!.R1.isIdentifying).toBe(true);
    expect(lm.erSpecializations!.S1).toMatchObject({ isDisjoint: true, isTotal: false });
    expect(lm.relations.p1.erParticipation).toEqual({ min: 0, max: null, role: 'owner' });
  });

  it('keeps ER collections and participations in the global model through loadModel + normalize', () => {
    const full = simulateCloudRoundTrip(makeProject(), erModel());
    useModelStore.getState().loadModel(full.model.data as unknown as SemanticModel);
    const m = useModelStore.getState().model!;
    expect(Object.keys(m.erEntities!)).toEqual(['E1', 'E2']);
    expect(m.erAttributes!.a1).toMatchObject({ isKey: true, dataType: 'INT' });
    expect(m.relations.p2.erParticipation).toEqual({ min: 1, max: 1 });
    expect(m.relations.p2.kind).toBe('ER_PARTICIPATION');
  });

  it('survives the local persist round-trip (project JSON in localStorage)', () => {
    const project = makeProject();
    project.semanticModel = erModel();
    const rehydrated = JSON.parse(JSON.stringify({ project })).project as LibreUMLProject;

    expect(((rehydrated.nodes['fStand'] as VFSFile).content as DiagramView).erNotation).toBe('CROWS_FOOT');
    useModelStore.getState().loadModel(rehydrated.semanticModel!);
    const m = useModelStore.getState().model!;
    expect(m.erRelationships!.R1.name).toBe('has');
    expect(m.relations.p1.erParticipation!.role).toBe('owner');
  });

  it('a pre-ER model (no ER collections) loads unchanged and stays loadable', () => {
    const legacy = baseModel();
    useModelStore.getState().loadModel(legacy);
    const m = useModelStore.getState().model!;
    expect(Object.keys(m.erEntities ?? {})).toEqual([]);
    expect(Object.keys(m.relations)).toEqual([]);
  });

  it('a diagram without erNotation stays without it (the default is applied at read time, not persisted)', () => {
    const project = makeProject();
    const content = (project.nodes['fGlobal'] as VFSFile).content as DiagramView;
    delete content.erNotation;
    const rebuilt = reconstructProject(simulateCloudRoundTrip(project, erModel()));
    expect(((rebuilt!.nodes['fGlobal'] as VFSFile).content as DiagramView).erNotation).toBeUndefined();
  });
});
