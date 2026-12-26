/**
 * E2EHarness — deterministic, auth-free entry point for Playwright drag tests.
 *
 * Konva renders the whole diagram into a single <canvas>, so individual nodes
 * are NOT DOM elements — Playwright cannot select or drag them via the DOM.
 * This harness solves that by:
 *   1. Seeding a known diagram straight into the stores (no UI clicks, no auth).
 *   2. Exposing `window.__libreumlE2E` so a test can read the live DiagramView
 *      back and translate a node id into on-screen pixel coordinates (via the
 *      Konva stage), which it then drags with page.mouse.
 *
 * Only mounted on the `/__e2e` route, which is registered exclusively when the
 * `VITE_E2E` build flag is set — it never ships in a normal build.
 */
import { useEffect } from 'react';
import Konva from 'konva';
import { setErChenStyle } from '../features/diagram/hooks/controllers/erCommands';
import DiagramEditor from '../features/diagram/components/layout/DiagramEditor';
import { useVFSStore } from '../store/project-vfs.store';
import { useModelStore } from '../store/model.store';
import { useWorkspaceStore } from '../store/workspace.store';
import { useAuthStore } from '../features/auth/store/auth.store';
import { useSettingsStore } from '../store/settingsStore';
import { layoutPartitions } from '../canvas/engine/partitionLayout';
import { stageToSvg, measureStageContent } from '../canvas/export/stageToSvg';
import type {
  LibreUMLProject,
  SemanticModel,
  DiagramView,
  ViewNode,
} from '../core/domain/vfs/vfs.types';
import type { StateVertexKind } from '../core/domain/vfs/vfs.types';
import type { DeploymentNodeKind } from '../core/domain/vfs/vfs.types';

const FILE_ID = 'e2e-file';

export interface E2ENodeSpec {
  id: string;
  elementId: string;
  name: string;
  x: number;
  y: number;
}

export interface E2EEdgeSpec {
  id: string;
  relationId: string;
  /** Element ids (not view-node ids) of the endpoints. */
  source: string;
  target: string;
  kind?: string;
  routingMode?: 'straight' | 'orthogonal' | 'curved';
}

/** Minimal sequence-diagram seed (verification harness). Lifelines become
 *  ViewNodes; messages/activations/fragments are derived (no ViewNode). */
export interface E2ESequenceSpec {
  /** Project-backed instead of standalone (default: standalone). */
  standalone?: boolean;
  diagramType: 'SEQUENCE_DIAGRAM';
  lifelines: { id: string; vnId: string; name: string; x: number; y: number }[];
  messages?: {
    id: string; name?: string; messageKind: string;
    sourceLifelineId: string; targetLifelineId: string; sequenceNumber: number;
  }[];
  activations?: { id: string; lifelineId: string; startMessageId: string; endMessageId?: string }[];
  fragments?: {
    id: string; fragmentKind: string; coveredLifelineIds: string[];
    messageIds?: string[]; messageSet?: string[];
  }[];
}


/** Minimal ER seed: entities, relationships, attributes and participations. */
export interface E2EErSpec {
  /** Project-backed instead of standalone (default: standalone). */
  standalone?: boolean;
  notation?: 'CHEN' | 'CROWS_FOOT';
  entities: { id: string; vnId: string; name: string; x: number; y: number; isWeak?: boolean; attributeIds?: string[] }[];
  relationships?: { id: string; vnId: string; name: string; x: number; y: number; isIdentifying?: boolean; attributeIds?: string[] }[];
  /** `ownerVnId` is the ViewNode of the owner; the oval hangs off it in Chen. */
  attributes?: {
    id: string; vnId?: string; name: string; ownerVnId?: string; x?: number; y?: number;
    isKey?: boolean; isPartialKey?: boolean; isMultivalued?: boolean; isDerived?: boolean; dataType?: string;
  }[];
  participations?: { id: string; relationshipId: string; entityId: string; min: number; max: number | null; role?: string }[];
  /** Inheritance circles, initially unlinked. */
  specializations?: { id: string; vnId: string; x: number; y: number }[];
}

/** Minimal activity-diagram seed (A1, partitions added in A3). */
export interface E2EActivitySpec {
  /**
   * Project-backed instead of standalone (default: standalone). Every other
   * seed spec is standalone-only — added here because some behavior is
   * gated on it directly (e.g. "Delete from Model" only appears in the
   * context menu `if (!isStandalone)`), so a project-backed-only bug can
   * live for phases without any e2e ever exercising that path. When false,
   * the model loads into `useModelStore` (the shared global model) instead
   * of the file's own `localModel`, same as a real multi-file project.
   */
  standalone?: boolean;
  activityName?: string;
  /** Traceability (A4/ADR-0010): the use case this activity realizes. */
  realizesUseCaseId?: string;
  /** Traceability (A4): classes/actors/use-cases an action or lane can trace to. */
  classes?: { id: string; name: string; operationIds?: string[] }[];
  operations?: {
    id: string; name: string;
    /** Pin→parameter trace (A6.2/v1.1). */
    parameters?: { name: string; type: string; direction?: 'in' | 'out' | 'inout' }[];
    returnType?: string;
  }[];
  actors?: { id: string; name: string }[];
  useCases?: { id: string; name: string }[];
  nodes: {
    id: string; vnId: string; x: number; y: number;
    activityType: string; name?: string;
    /** Which lane (by its IR partition id, from `partitions` below) it starts in. */
    partitionId?: string;
    /** Traceability (A4): the operation a CALL_OPERATION action invokes. */
    callsOperationId?: string;
    /** Structured nodes (v1.1): which sibling node (by its `id` above) contains this one. */
    containerId?: string;
    /** Structured nodes (v1.1): LOOP_NODE/CONDITIONAL_NODE test condition. */
    testExpression?: string;
    /** EXPANSION_REGION only (v1.1). Defaults to PARALLEL when unset. */
    mode?: 'PARALLEL' | 'ITERATIVE' | 'STREAM';
    /** Expansion nodes (v1.1): which sibling EXPANSION_REGION (by its `id` above) owns this one. */
    ownerRegionId?: string;
    /** OBJECT_NODE, or an expansion node (v1.1): classifier trace (ADR-0010). */
    classifierId?: string;
    /** ACTIVITY_PARAMETER_NODE only (v1.1). Defaults to IN when unset. */
    parameterDirection?: 'IN' | 'OUT' | 'INOUT';
    /** Structured nodes (v1.1): container geometry, defaults to SN_DEFAULT_W/H. */
    width?: number;
    height?: number;
  }[];
  /** Swimlanes (A3) — `x` is derived from `index`/`width`, like the real app. */
  partitions?: {
    id: string; vnId: string; name: string; index: number; width?: number;
    /** Traceability (A4): the class/actor responsible for the lane. */
    representsId?: string;
  }[];
  flows?: {
    id: string; source: string; target: string; guard?: string; weight?: string;
    /** Defaults to CONTROL_FLOW. v1.1: EXCEPTION_HANDLER for protectedNode→handler. */
    kind?: 'CONTROL_FLOW' | 'OBJECT_FLOW' | 'EXCEPTION_HANDLER';
    /** v1.1: marks this flow as an INTERRUPTIBLE_REGION's interrupting edge. */
    isInterrupting?: boolean;
  }[];
}

export interface E2EDiagramSpec {
  /** Project-backed instead of standalone (default: standalone). */
  standalone?: boolean;
  nodes: E2ENodeSpec[];
  edges?: E2EEdgeSpec[];
}

const DEFAULT_SPEC: E2EDiagramSpec = {
  nodes: [
    { id: 'vn-a', elementId: 'cls-a', name: 'Alpha', x: 120, y: 120 },
    { id: 'vn-b', elementId: 'cls-b', name: 'Beta', x: 480, y: 360 },
  ],
};

function emptyModel(): SemanticModel {
  const now = Date.now();
  return {
    id: 'e2e-model', name: 'E2E', version: '1.0.0',
    packages: {}, classes: {}, interfaces: {}, enums: {}, dataTypes: {},
    attributes: {}, operations: {}, actors: {}, useCases: {}, activityNodes: {},
    objectInstances: {}, components: {}, nodes: {}, artifacts: {}, relations: {},
    createdAt: now, updatedAt: now,
  } as SemanticModel;
}

function buildProject(spec: E2EDiagramSpec): { project: LibreUMLProject; model: SemanticModel } {
  const now = Date.now();
  const model = emptyModel();
  for (const n of spec.nodes) {
    (model.classes as Record<string, unknown>)[n.elementId] = {
      id: n.elementId, name: n.name, kind: 'CLASS',
      isAbstract: false, attributeIds: [], operationIds: [],
    };
  }
  for (const e of spec.edges ?? []) {
    (model.relations as Record<string, unknown>)[e.relationId] = {
      id: e.relationId, kind: e.kind ?? 'ASSOCIATION', sourceId: e.source, targetId: e.target,
    };
  }
  const viewNodes: ViewNode[] = spec.nodes.map((n) => ({ id: n.id, elementId: n.elementId, x: n.x, y: n.y }));
  const viewEdges = (spec.edges ?? []).map((e) => ({
    id: e.id, relationId: e.relationId, waypoints: [], routingMode: e.routingMode,
  }));
  const content: DiagramView = { diagramId: FILE_ID, nodes: viewNodes, edges: viewEdges as DiagramView['edges'] };

  const project = {
    id: 'e2e-project', projectName: 'E2E', version: '1.0.0', domainModelId: 'e2e-dm',
    nodes: {
      [FILE_ID]: {
        id: FILE_ID, name: 'E2E.luml', type: 'FILE', parentId: null,
        diagramType: 'CLASS_DIAGRAM', extension: '.luml', isExternal: false,
        standalone: spec.standalone !== false, content, ...(spec.standalone !== false ? { localModel: model } : {}),
        createdAt: now, updatedAt: now,
      },
    },
    createdAt: now, updatedAt: now,
  } as unknown as LibreUMLProject;
  return { project, model: model as unknown as SemanticModel };
}

/** Builds a SEQUENCE_DIAGRAM project from a sequence seed spec. */
function buildSequenceProject(spec: E2ESequenceSpec): { project: LibreUMLProject; model: SemanticModel } {
  const now = Date.now();
  const model = emptyModel() as unknown as Record<string, unknown>;
  model.lifelines = {};
  model.messages = {};
  model.activations = {};
  model.interactionFragments = {};
  for (const ll of spec.lifelines) {
    (model.lifelines as Record<string, unknown>)[ll.id] = {
      id: ll.id, kind: 'LIFELINE', name: ll.name, participantKind: 'ANONYMOUS', alias: ll.name,
    };
  }
  for (const m of spec.messages ?? []) {
    (model.messages as Record<string, unknown>)[m.id] = {
      id: m.id, kind: 'MESSAGE', name: m.name ?? '', messageKind: m.messageKind,
      sourceLifelineId: m.sourceLifelineId, targetLifelineId: m.targetLifelineId,
      sequenceNumber: m.sequenceNumber,
    };
  }
  for (const a of spec.activations ?? []) {
    (model.activations as Record<string, unknown>)[a.id] = {
      id: a.id, kind: 'ACTIVATION', name: '', lifelineId: a.lifelineId,
      startMessageId: a.startMessageId, endMessageId: a.endMessageId,
    };
  }
  for (const f of spec.fragments ?? []) {
    (model.interactionFragments as Record<string, unknown>)[f.id] = {
      id: f.id, kind: 'FRAGMENT', name: f.id, fragmentKind: f.fragmentKind,
      coveredLifelineIds: f.coveredLifelineIds,
      operands: [{ id: `${f.id}-op1`, messageIds: f.messageIds ?? [], fragmentIds: [] }],
      messageSet: f.messageSet,
    };
  }
  const viewNodes: ViewNode[] = spec.lifelines.map((ll) => ({ id: ll.vnId, elementId: ll.id, x: ll.x, y: ll.y }));
  const content: DiagramView = { diagramId: FILE_ID, nodes: viewNodes, edges: [] };

  const project = {
    id: 'e2e-project', projectName: 'E2E', version: '1.0.0', domainModelId: 'e2e-dm',
    nodes: {
      [FILE_ID]: {
        id: FILE_ID, name: 'E2E.luml', type: 'FILE', parentId: null,
        diagramType: 'SEQUENCE_DIAGRAM', extension: '.luml', isExternal: false,
        standalone: spec.standalone !== false, content, ...(spec.standalone !== false ? { localModel: model } : {}),
        createdAt: now, updatedAt: now,
      },
    },
    createdAt: now, updatedAt: now,
  } as unknown as LibreUMLProject;
  return { project, model: model as unknown as SemanticModel };
}

/** Builds an ACTIVITY_DIAGRAM project from an activity seed spec. */
function buildActivityProject(spec: E2EActivitySpec): { project: LibreUMLProject; model: SemanticModel } {
  const now = Date.now();
  const model = emptyModel() as unknown as Record<string, unknown>;
  const ACTIVITY_ID = 'e2e-activity';
  model.activities = {
    [ACTIVITY_ID]: {
      id: ACTIVITY_ID, kind: 'ACTIVITY', name: spec.activityName ?? 'Flow',
      ...(spec.realizesUseCaseId ? { realizesUseCaseId: spec.realizesUseCaseId } : {}),
    },
  };
  model.activityNodes = {};
  model.activityPartitions = {};
  for (const c of spec.classes ?? []) {
    (model.classes as Record<string, unknown>)[c.id] = {
      id: c.id, kind: 'CLASS', name: c.name, attributeIds: [], operationIds: c.operationIds ?? [],
    };
  }
  for (const o of spec.operations ?? []) {
    // `parameters` is required on IROperation — the signature formatter (RightSidebar's
    // member list, always mounted) crashes with "Cannot read properties of undefined
    // (reading 'map')" without it.
    (model.operations as Record<string, unknown>)[o.id] = {
      id: o.id, kind: 'OPERATION', name: o.name,
      parameters: o.parameters ?? [],
      ...(o.returnType ? { returnType: o.returnType } : {}),
    };
  }
  for (const a of spec.actors ?? []) {
    (model.actors as Record<string, unknown>)[a.id] = { id: a.id, kind: 'ACTOR', name: a.name };
  }
  for (const uc of spec.useCases ?? []) {
    (model.useCases as Record<string, unknown>)[uc.id] = { id: uc.id, kind: 'USECASE', name: uc.name };
  }
  for (const p of spec.partitions ?? []) {
    (model.activityPartitions as Record<string, unknown>)[p.id] = {
      id: p.id, kind: 'ACTIVITY_PARTITION', activityId: ACTIVITY_ID, name: p.name, index: p.index,
      ...(p.representsId ? { representsId: p.representsId } : {}),
    };
  }
  for (const n of spec.nodes) {
    (model.activityNodes as Record<string, unknown>)[n.id] = {
      id: n.id, kind: 'ACTIVITY_NODE', name: n.name ?? '',
      activityType: n.activityType, activityId: ACTIVITY_ID,
      ...(n.partitionId ? { partitionId: n.partitionId } : {}),
      ...(n.callsOperationId ? { callsOperationId: n.callsOperationId } : {}),
      ...(n.containerId ? { containerId: n.containerId } : {}),
      ...(n.testExpression ? { testExpression: n.testExpression } : {}),
      ...(n.mode ? { mode: n.mode } : {}),
      ...(n.ownerRegionId ? { ownerRegionId: n.ownerRegionId } : {}),
      ...(n.classifierId ? { classifierId: n.classifierId } : {}),
      ...(n.parameterDirection ? { parameterDirection: n.parameterDirection } : {}),
    };
  }
  for (const f of spec.flows ?? []) {
    (model.relations as Record<string, unknown>)[f.id] = {
      id: f.id, kind: f.kind ?? 'CONTROL_FLOW', sourceId: f.source, targetId: f.target,
      ...(f.guard ? { guard: f.guard } : {}),
      ...(f.weight ? { weight: f.weight } : {}),
      ...(f.isInterrupting ? { isInterrupting: true } : {}),
    };
  }

  // Lane x is derived from index/width, same source of truth the real app
  // uses (`layoutPartitions`) — seeding a stale x here would just paint over
  // the bug on the next render.
  const laneXById = layoutPartitions(
    (spec.partitions ?? []).map((p) => ({ id: p.vnId, index: p.index, width: p.width })),
  );
  const partitionViewNodes: ViewNode[] = (spec.partitions ?? []).map((p) => ({
    id: p.vnId, elementId: p.id, x: laneXById.get(p.vnId) ?? 0, y: 0, width: p.width,
  }));
  const nodeViewNodes: ViewNode[] = spec.nodes.map((n) => {
    const lane = n.partitionId ? spec.partitions?.find((p) => p.id === n.partitionId) : undefined;
    // A structured-node container takes priority as the immediate visual
    // parent over a lane (v1.1) — the lane assignment still lives on the
    // model via `partitionId` regardless of which one wins here.
    const container = n.containerId ? spec.nodes.find((sib) => sib.id === n.containerId) : undefined;
    const parentVnId = container?.vnId ?? lane?.vnId;
    return {
      id: n.vnId, elementId: n.id, x: n.x, y: n.y,
      ...(parentVnId ? { parentPackageId: parentVnId } : {}),
      ...(n.width !== undefined ? { width: n.width } : {}),
      ...(n.height !== undefined ? { height: n.height } : {}),
    };
  });
  const viewNodes: ViewNode[] = [...partitionViewNodes, ...nodeViewNodes];
  const viewEdges = (spec.flows ?? []).map((f) => ({ id: `ve-${f.id}`, relationId: f.id, waypoints: [] }));
  const content: DiagramView = {
    diagramId: FILE_ID, nodes: viewNodes, edges: viewEdges as DiagramView['edges'],
  };

  const isStandalone = spec.standalone !== false;

  const project = {
    id: 'e2e-project', projectName: 'E2E', version: '1.0.0', domainModelId: 'e2e-dm',
    nodes: {
      [FILE_ID]: {
        id: FILE_ID, name: 'E2E.luml', type: 'FILE', parentId: null,
        diagramType: 'ACTIVITY_DIAGRAM', extension: '.luml', isExternal: false,
        standalone: isStandalone, content,
        // A project-backed file carries no localModel of its own — the
        // canvas reads `useModelStore`'s global model instead, same as a
        // real multi-file project (ADR-0001).
        ...(isStandalone ? { localModel: model } : {}),
        createdAt: now, updatedAt: now,
      },
    },
    createdAt: now, updatedAt: now,
  } as unknown as LibreUMLProject;

  return { project, model: model as unknown as SemanticModel };
}

/** `CONTEXT` is the landscape; `ORPHAN` a container diagram whose system is gone. */
type ArchSeed = 'CONTEXT' | 'SYSTEM_CONTEXT' | 'CONTAINER' | 'DYNAMIC' | 'ORPHAN' | 'DEPLOYMENT' | 'CODE';

function buildArchitectureProject(
  level: ArchSeed,
  standalone = false,
): { project: LibreUMLProject; model: SemanticModel } {
  const opened = level === 'CONTAINER';
  const about = level === 'SYSTEM_CONTEXT';
  // A scenario with no steps yet, between elements one of which nothing relates.
  const told = level === 'DYNAMIC';
  // A container diagram whose system is no longer in the model.
  const orphan = level === 'ORPHAN';
  // Production: three nodes deep, a copy of the web app at the bottom and one of its database on a phone.
  const deployed = level === 'DEPLOYMENT';
  // The components of the web app, one of them made of two classes that are related.
  const coded = level === 'CODE';
  const now = Date.now();
  const model = {
    ...emptyModel(),
    archElements: {
      user: { id: 'user', viewpoint: 'C4', type: 'PERSON', name: 'Customer' },
      shop: { id: 'shop', viewpoint: 'C4', type: 'SYSTEM', name: 'Shop' },
      // Inside the shop: not drawn at the context level, but deleting the shop takes it.
      web: { id: 'web', viewpoint: 'C4', type: 'CONTAINER', name: 'Web app', parentId: 'shop' },
    },
    archRelations: {
      uses: { id: 'uses', viewpoint: 'C4', type: 'USES', sourceId: 'user', targetId: 'shop', label: 'Buys from' },
    },
    ...(told ? { archScenarios: { buy: { id: 'buy', viewpoint: 'C4', name: 'Buy a book', steps: [] } } } : {}),
  } as unknown as SemanticModel;
  if (told) model.archElements!.bank = { id: 'bank', viewpoint: 'C4', type: 'SYSTEM', name: 'Bank', external: true };
  if (deployed) {
    const el = (id: string, type: string, name: string, extra: object = {}) => {
      model.archElements![id] = { id, viewpoint: 'C4', type, name, ...extra };
    };
    el('db', 'CONTAINER', 'Database', { parentId: 'shop' });
    el('prod', 'ENVIRONMENT', 'Production');
    el('cloud', 'DEPLOYMENT_NODE', 'Cloud', { parentId: 'prod', technology: 'AWS' });
    el('server', 'DEPLOYMENT_NODE', 'Server', { parentId: 'cloud', technology: 'Linux', replicas: 2 });
    el('runtime', 'DEPLOYMENT_NODE', 'Runtime', { parentId: 'server', technology: 'JVM' });
    el('phone', 'DEPLOYMENT_NODE', 'Phone', { parentId: 'prod', technology: 'Android' });
    el('i-web', 'INSTANCE', 'Web app', { parentId: 'runtime', instanceOf: 'web' });
    el('i-db', 'INSTANCE', 'Database', { parentId: 'phone', instanceOf: 'db' });
    model.archRelations!.reads = { id: 'reads', viewpoint: 'C4', type: 'USES', sourceId: 'web', targetId: 'db', label: 'Reads from' };
  }
  if (coded) {
    model.archElements!.orders = { id: 'orders', viewpoint: 'C4', type: 'COMPONENT', name: 'Orders', parentId: 'web', traces: ['c-order', 'c-cart'] };
    for (const [id, name] of [['c-order', 'Order'], ['c-cart', 'Cart']]) {
      model.classes[id] = { id, kind: 'CLASS', name, attributeIds: [], operationIds: [] } as unknown as SemanticModel['classes'][string];
    }
    model.relations.has = { id: 'has', kind: 'ASSOCIATION', sourceId: 'c-cart', targetId: 'c-order' } as unknown as SemanticModel['relations'][string];
  }
  const components = {
    diagramId: FILE_ID, archViewpoint: 'C4', archLevel: 'COMPONENT', archScopeId: 'web', edges: [],
    nodes: [{ id: 'vn-orders', elementId: 'orders', x: 160, y: 160 }],
  } as unknown as DiagramView;
  const deployment = {
    diagramId: FILE_ID, archViewpoint: 'C4', archLevel: 'DEPLOYMENT', archScopeId: 'prod', edges: [],
    nodes: ['cloud', 'server', 'runtime', 'i-web'].map((id) => ({ id: `vn-${id}`, elementId: id, x: 160, y: 160 }))
      .concat(['phone', 'i-db'].map((id) => ({ id: `vn-${id}`, elementId: id, x: 700, y: 180 }))),
  };
  const content = coded ? components : deployed ? (deployment as unknown as DiagramView) : {
    diagramId: FILE_ID, archViewpoint: 'C4', archLevel: orphan ? 'CONTAINER' : level, edges: [],
    ...(opened || about ? { archScopeId: 'shop' } : {}), ...(orphan ? { archScopeId: 'deleted' } : {}),
    ...(told ? { archScenarioId: 'buy' } : {}),
    nodes: [
      { id: 'vn-user', elementId: 'user', x: 120, y: 40 },
      opened ? { id: 'vn-web', elementId: 'web', x: 120, y: 260 } : { id: 'vn-shop', elementId: 'shop', x: 120, y: 260 },
      ...(told ? [{ id: 'vn-bank', elementId: 'bank', x: 460, y: 260 }] : []),
    ],
  } as unknown as DiagramView;
  const project = {
    id: 'e2e-project', projectName: 'E2E', version: '1.0.0', domainModelId: 'e2e-dm',
    nodes: {
      [FILE_ID]: {
        id: FILE_ID, name: 'E2E.luml', type: 'FILE', parentId: null,
        diagramType: 'ARCHITECTURE_DIAGRAM', extension: '.luml', isExternal: false,
        standalone, content, ...(standalone ? { localModel: model } : {}), createdAt: now, updatedAt: now,
      },
    },
    createdAt: now, updatedAt: now,
  } as unknown as LibreUMLProject;
  // A standalone file keeps its elements to itself: the project starts empty.
  return { project, model: standalone ? (emptyModel() as unknown as SemanticModel) : model };
}

/** Builds an ER_DIAGRAM project from an ER seed spec. */
function buildErProject(spec: E2EErSpec): { project: LibreUMLProject; model: SemanticModel } {
  const now = Date.now();
  const model = emptyModel() as unknown as Record<string, unknown>;
  model.erEntities = {};
  model.erAttributes = {};
  model.erRelationships = {};
  model.erSpecializations = {};
  for (const e of spec.entities) {
    (model.erEntities as Record<string, unknown>)[e.id] = {
      id: e.id, kind: 'ER_ENTITY', name: e.name, isWeak: !!e.isWeak, attributeIds: e.attributeIds ?? [],
    };
  }
  for (const r of spec.relationships ?? []) {
    (model.erRelationships as Record<string, unknown>)[r.id] = {
      id: r.id, kind: 'ER_RELATIONSHIP', name: r.name, isIdentifying: !!r.isIdentifying, attributeIds: r.attributeIds ?? [],
    };
  }
  for (const a of spec.attributes ?? []) {
    (model.erAttributes as Record<string, unknown>)[a.id] = {
      id: a.id, kind: 'ER_ATTRIBUTE', name: a.name,
      ...(a.isKey ? { isKey: true } : {}), ...(a.isPartialKey ? { isPartialKey: true } : {}),
      ...(a.isMultivalued ? { isMultivalued: true } : {}), ...(a.isDerived ? { isDerived: true } : {}),
      ...(a.dataType ? { dataType: a.dataType } : {}),
    };
  }
  for (const s of spec.specializations ?? []) {
    (model.erSpecializations as Record<string, unknown>)[s.id] = {
      id: s.id, kind: 'ER_SPECIALIZATION', name: 'ISA', isDisjoint: true, isTotal: false,
    };
  }
  for (const p of spec.participations ?? []) {
    (model.relations as Record<string, unknown>)[p.id] = {
      id: p.id, kind: 'ER_PARTICIPATION', sourceId: p.relationshipId, targetId: p.entityId,
      erParticipation: { min: p.min, max: p.max, ...(p.role ? { role: p.role } : {}) },
    };
  }
  const viewNodes: ViewNode[] = [
    ...spec.entities.map((e) => ({ id: e.vnId, elementId: e.id, x: e.x, y: e.y })),
    ...(spec.specializations ?? []).map((s) => ({ id: s.vnId, elementId: s.id, x: s.x, y: s.y })),
    ...(spec.relationships ?? []).map((r) => ({ id: r.vnId, elementId: r.id, x: r.x, y: r.y })),
    ...(spec.attributes ?? []).filter((a) => a.vnId).map((a) => ({
      id: a.vnId!, elementId: a.id, x: a.x ?? 0, y: a.y ?? -70,
      ...(a.ownerVnId ? { parentPackageId: a.ownerVnId } : {}),
    })),
  ];
  const viewEdges = (spec.participations ?? []).map((p) => ({ id: `ve-${p.id}`, relationId: p.id, waypoints: [] }));
  const content = {
    diagramId: FILE_ID, nodes: viewNodes, edges: viewEdges,
    ...(spec.notation ? { erNotation: spec.notation } : {}),
  } as unknown as DiagramView;
  const isStandalone = spec.standalone !== false;
  const project = {
    id: 'e2e-project', projectName: 'E2E', version: '1.0.0', domainModelId: 'e2e-dm',
    nodes: {
      [FILE_ID]: {
        id: FILE_ID, name: 'E2E.luml', type: 'FILE', parentId: null,
        diagramType: 'ER_DIAGRAM', extension: '.luml', isExternal: false,
        standalone: isStandalone, content,
        ...(isStandalone ? { localModel: model } : {}),
        createdAt: now, updatedAt: now,
      },
    },
    createdAt: now, updatedAt: now,
  } as unknown as LibreUMLProject;
  return { project, model: model as unknown as SemanticModel };
}

export interface E2EStateSpec {
  vertices: { id: string; vnId: string; type: StateVertexKind; name?: string; x: number; y: number; entry?: string; parentStateId?: string }[];
  transitions?: { id: string; source: string; target: string; trigger?: string; guard?: string; effect?: string }[];
  /** false keeps the machine in the project's shared model. */
  standalone?: boolean;
}

/** Builds a STATE_MACHINE_DIAGRAM project from a seed spec. */
function buildStateProject(spec: E2EStateSpec): { project: LibreUMLProject; model: SemanticModel } {
  const now = Date.now();
  const model = emptyModel();
  model.stateMachines = { sm: { id: 'sm', kind: 'STATE_MACHINE', name: 'Order' } };
  model.stateVertices = Object.fromEntries(spec.vertices.map((v) => [v.id, {
    id: v.id, kind: 'STATE_VERTEX' as const, vertexType: v.type, stateMachineId: 'sm', name: v.name ?? '',
    ...(v.entry ? { entry: v.entry } : {}), ...(v.parentStateId ? { parentStateId: v.parentStateId } : {}),
  }]));
  for (const t of spec.transitions ?? []) {
    model.relations[t.id] = {
      id: t.id, kind: 'TRANSITION', sourceId: t.source, targetId: t.target,
      trigger: t.trigger, guard: t.guard, effect: t.effect,
    };
  }
  const content = {
    diagramId: FILE_ID,
    // A nested vertex is placed relative to the state that holds it.
    nodes: spec.vertices.map((v) => ({
      id: v.vnId, elementId: v.id, x: v.x, y: v.y,
      ...(v.parentStateId ? { parentPackageId: spec.vertices.find((p) => p.id === v.parentStateId)?.vnId } : {}),
    })),
    edges: (spec.transitions ?? []).map((t) => ({ id: `ve-${t.id}`, relationId: t.id, waypoints: [] })),
  } as unknown as DiagramView;
  const isStandalone = spec.standalone !== false;
  const project = {
    id: 'e2e-project', projectName: 'E2E', version: '1.0.0', domainModelId: 'e2e-dm',
    nodes: {
      [FILE_ID]: {
        id: FILE_ID, name: 'E2E.luml', type: 'FILE', parentId: null,
        diagramType: 'STATE_MACHINE_DIAGRAM', extension: '.luml', isExternal: false,
        standalone: isStandalone, content, ...(isStandalone ? { localModel: model } : {}),
        createdAt: now, updatedAt: now,
      },
    },
    createdAt: now, updatedAt: now,
  } as unknown as LibreUMLProject;
  return { project, model };
}

export interface E2EDeploymentSpec {
  /** `kind` 'ARTIFACT' or 'COMPONENT', or what sort of node. A nested element is placed relative to its holder. */
  elements: {
    id: string; vnId: string; kind: 'ARTIFACT' | 'COMPONENT' | DeploymentNodeKind; name: string;
    x: number; y: number; parentNodeId?: string; fileName?: string;
  }[];
  lines?: { id: string; kind: 'ASSOCIATION' | 'DEPLOYMENT' | 'MANIFESTATION' | 'DEPENDENCY'; source: string; target: string; name?: string }[];
  /** false keeps the elements in the project's shared model. */
  standalone?: boolean;
}

/** Builds a DEPLOYMENT_DIAGRAM project from a seed spec. */
function buildDeploymentProject(spec: E2EDeploymentSpec): { project: LibreUMLProject; model: SemanticModel } {
  const now = Date.now();
  const model = emptyModel();
  model.nodes = {};
  model.artifacts = {};
  model.components = {};
  for (const e of spec.elements) {
    const nested = e.parentNodeId ? { parentNodeId: e.parentNodeId } : {};
    if (e.kind === 'COMPONENT') {
      model.components[e.id] = { id: e.id, kind: 'COMPONENT', name: e.name, providedInterfaces: [], requiredInterfaces: [] };
    } else if (e.kind === 'ARTIFACT') {
      model.artifacts[e.id] = { id: e.id, kind: 'ARTIFACT', name: e.name, ...(e.fileName ? { fileName: e.fileName } : {}), ...nested };
    } else {
      model.nodes[e.id] = { id: e.id, kind: 'NODE', name: e.name, nodeType: e.kind, deployedComponents: [], ...nested };
    }
  }
  for (const l of spec.lines ?? []) {
    model.relations[l.id] = { id: l.id, kind: l.kind, sourceId: l.source, targetId: l.target, ...(l.name ? { name: l.name } : {}) };
  }
  const content = {
    diagramId: FILE_ID,
    nodes: spec.elements.map((e) => ({
      id: e.vnId, elementId: e.id, x: e.x, y: e.y,
      ...(e.parentNodeId ? { parentPackageId: spec.elements.find((p) => p.id === e.parentNodeId)?.vnId } : {}),
    })),
    edges: (spec.lines ?? []).map((l) => ({ id: `ve-${l.id}`, relationId: l.id, waypoints: [] })),
  } as unknown as DiagramView;
  const isStandalone = spec.standalone !== false;
  const project = {
    id: 'e2e-project', projectName: 'E2E', version: '1.0.0', domainModelId: 'e2e-dm',
    nodes: {
      [FILE_ID]: {
        id: FILE_ID, name: 'E2E.luml', type: 'FILE', parentId: null,
        diagramType: 'DEPLOYMENT_DIAGRAM', extension: '.luml', isExternal: false,
        standalone: isStandalone, content, ...(isStandalone ? { localModel: model } : {}),
        createdAt: now, updatedAt: now,
      },
    },
    createdAt: now, updatedAt: now,
  } as unknown as LibreUMLProject;
  return { project, model };
}

export interface E2ENodeRect { x: number; y: number; width: number; height: number; }

export interface E2EApi {
  seed: (spec?: E2EDiagramSpec) => void;
  /** Seed a sequence diagram (verification harness). */
  seedSequence: (spec: E2ESequenceSpec) => void;
  /** Seed an activity diagram (A1). */
  seedActivity: (spec: E2EActivitySpec) => void;
  /** Pick the palette connection tool (the harness renders no palette). */
  setConnectionMode: (mode: string) => void;
  /** Seed a state machine diagram. */
  seedStates: (spec: E2EStateSpec) => void;
  /** Seed a deployment diagram. */
  seedDeployment: (spec: E2EDeploymentSpec) => void;
  /** Seed an ER diagram (Chen / crow's foot). */
  seedEr: (spec: E2EErSpec) => void;
  /**
   * Seed a C4 diagram, project-backed: at the context level a person (vn-user)
   * using a system (vn-shop); at the container level the person and the shop's web app (vn-web).
   */
  seedArchitecture: (level?: ArchSeed, standalone?: boolean) => void;
  loadArchitecture: (project: LibreUMLProject, model: SemanticModel, fileId: string) => void;
  /** Read a collection of the shared project model (decisions, archElements…). */
  projectDump: (collection: string) => Record<string, unknown> | null;
  /** Chen cardinality style, as the palette control does (the harness renders no palette). */
  setErChenStyle: (style: 'MINMAX' | 'MINMAX_ACROSS' | 'RATIO') => void;
  /** Read a collection of the active file's localModel back (lifelines/messages/…). */
  modelDump: (collection: string) => Record<string, unknown> | null;
  /** All Konva Text strings currently painted on the stage (render assertions). */
  stageTexts: () => string[];
  getView: () => DiagramView | null;
  /** Page-space bounding rect of a rendered shape (group id = view node id). */
  nodeRect: (id: string) => E2ENodeRect | null;
  /**
   * Whether a click on the node's middle would reach something drawn there.
   * The hit canvas is painted a few frames after the scene, so a node can be
   * measurable before it can be clicked.
   */
  isHittable: (id: string) => boolean;
  /** Page-space midpoint of a rendered edge line (id = view edge id). */
  edgeMidpoint: (edgeId: string) => { x: number; y: number } | null;
  /** Page-space coords of an edge line's source (first) or target (last) point. */
  edgeEndpoint: (edgeId: string, end: 'source' | 'target') => { x: number; y: number } | null;
  /**
   * Viewport culling on/off, plus silencing the warning modal that would
   * otherwise cover the canvas past 20 shapes. A0-bis (ADR-0014) measures the
   * canvas with culling both ways, so the budget can say what it buys.
   */
  setCulling: (on: boolean) => void;
  /** How many shape groups the stage is actually painting right now. */
  renderedShapeCount: () => number;
  /** The SVG export of the live stage, exactly as the Export dialog writes it. */
  exportSvg: (transparent?: boolean) => string;
  /** What the exports crop to: the painted area plus its margin. */
  exportBounds: () => { x: number; y: number; width: number; height: number } | null;
}

declare global {
  interface Window { __libreumlE2E?: E2EApi }
}

export default function E2EHarness() {
  useEffect(() => {
    /**
     * Konva's hit-graph can go stale when a diagram's nodes are replaced
     * wholesale on an *already-mounted* Stage (loadProject swaps
     * VFSStore's content in one shot, unlike incremental node-by-node
     * creation through the UI, which Konva keeps in sync on its own).
     * The visible canvas repaints correctly — only the separate hit canvas
     * lags — so `stage.getIntersection()` at a freshly-seeded node's exact
     * center resolves to the background rect instead of the shape, and
     * clicks/drags on it silently no-op. An explicit `batchDraw()` after
     * React commits the new shapes forces Konva to redraw both canvases.
     * Real-world impact is unconfirmed — flagged for IndigoDev, not fixed
     * in KonvaCanvas.tsx itself, since that's shared by every diagram type.
     */
    const forceHitRedraw = () => {
      requestAnimationFrame(() => {
        const stage = Konva.stages[Konva.stages.length - 1];
        stage?.batchDraw();
      });
    };

    const seed = (spec: E2EDiagramSpec = DEFAULT_SPEC) => {
      const { project, model } = buildProject(spec);
      useVFSStore.getState().loadProject(project);
      if (spec.standalone === false) useModelStore.getState().loadModel(model);
      useWorkspaceStore.getState().openTab(FILE_ID);
      forceHitRedraw();
    };

    const seedSequence = (spec: E2ESequenceSpec) => {
      const { project, model } = buildSequenceProject(spec);
      useVFSStore.getState().loadProject(project);
      if (spec.standalone === false) useModelStore.getState().loadModel(model);
      useWorkspaceStore.getState().openTab(FILE_ID);
      forceHitRedraw();
    };

    const seedActivity = (spec: E2EActivitySpec) => {
      const { project, model } = buildActivityProject(spec);
      useVFSStore.getState().loadProject(project);
      // Project-backed: the model lives in the shared store, not the file's
      // own localModel (see E2EActivitySpec.standalone).
      if (spec.standalone === false) useModelStore.getState().loadModel(model);
      useWorkspaceStore.getState().openTab(FILE_ID);
      forceHitRedraw();
    };

    const seedEr = (spec: E2EErSpec) => {
      const { project, model } = buildErProject(spec);
      useVFSStore.getState().loadProject(project);
      if (spec.standalone === false) useModelStore.getState().loadModel(model);
      useWorkspaceStore.getState().openTab(FILE_ID);
      forceHitRedraw();
    };

    const seedStates = (spec: E2EStateSpec) => {
      const { project, model } = buildStateProject(spec);
      useVFSStore.getState().loadProject(project);
      if (spec.standalone === false) useModelStore.getState().loadModel(model);
      useWorkspaceStore.getState().openTab(FILE_ID);
      forceHitRedraw();
    };

    const seedArchitecture = (level: ArchSeed = 'CONTEXT', standalone = false) => {
      const { project, model } = buildArchitectureProject(level, standalone);
      useVFSStore.getState().loadProject(project);
      useModelStore.getState().loadModel(model);
      useWorkspaceStore.getState().openTab(FILE_ID);
      forceHitRedraw();
    };

    /** A whole project with its model, showing one of its diagrams. */
    const loadArchitecture = (project: LibreUMLProject, model: SemanticModel, fileId: string) => {
      useVFSStore.getState().loadProject(project);
      useModelStore.getState().loadModel(model);
      useWorkspaceStore.getState().openTab(fileId);
      forceHitRedraw();
    };

    const api: E2EApi = {
      loadArchitecture,
      seedArchitecture,
      projectDump: (collection) =>
        ((useModelStore.getState().model as unknown as Record<string, unknown> | null)?.[collection] as Record<string, unknown>) ?? null,
      seed,
      seedSequence,
      seedActivity,
      seedEr,
      seedStates,
      seedDeployment: (spec) => {
        const { project, model } = buildDeploymentProject(spec);
        useVFSStore.getState().loadProject(project);
        if (spec.standalone === false) useModelStore.getState().loadModel(model);
        useWorkspaceStore.getState().openTab(FILE_ID);
        forceHitRedraw();
      },
      setErChenStyle: (style) => setErChenStyle(FILE_ID, style),
      setConnectionMode: (mode) => useWorkspaceStore.getState().setTabConnectionMode(FILE_ID, mode),
      modelDump: (collection) => {
        const node = useVFSStore.getState().project?.nodes[FILE_ID];
        if (!node || node.type !== 'FILE') return null;
        // Project-backed files read from the shared model store instead of
        // their own localModel (see E2EActivitySpec.standalone).
        const isStandaloneFile = (node as { standalone?: boolean }).standalone !== false;
        const lm = isStandaloneFile
          ? (node as { localModel?: Record<string, unknown> }).localModel
          : (useModelStore.getState().model as unknown as Record<string, unknown> | null);
        return (lm?.[collection] as Record<string, unknown>) ?? null;
      },
      stageTexts: () => {
        const stage = Konva.stages[Konva.stages.length - 1];
        if (!stage) return [];
        return stage.find('Text').map((t) => (t as unknown as { text: () => string }).text());
      },
      getView: () => {
        const node = useVFSStore.getState().project?.nodes[FILE_ID];
        return node && node.type === 'FILE' ? ((node as { content?: DiagramView }).content ?? null) : null;
      },
      nodeRect: (id) => {
        const stage = Konva.stages[Konva.stages.length - 1];
        const shape = stage?.findOne(`#${id}`);
        if (!stage || !shape) return null;
        const box = shape.getClientRect();
        const c = stage.container().getBoundingClientRect();
        return { x: c.left + box.x, y: c.top + box.y, width: box.width, height: box.height };
      },
      isHittable: (id) => {
        const stage = Konva.stages[Konva.stages.length - 1];
        const shape = stage?.findOne(`#${id}`);
        if (!stage || !shape) return false;
        const box = shape.getClientRect();
        const hit = stage.getIntersection({ x: box.x + box.width / 2, y: box.y + box.height / 2 });
        return !!hit && hit.name() !== 'bg-rect';
      },
      edgeMidpoint: (edgeId) => {
        const stage = Konva.stages[Konva.stages.length - 1];
        const line = stage?.findOne(`#edge-line-${edgeId}`);
        if (!stage || !line) return null;
        const pts = (line as unknown as { points: () => number[] }).points();
        if (!pts || pts.length < 4) return null;
        const mid = { x: (pts[0] + pts[pts.length - 2]) / 2, y: (pts[1] + pts[pts.length - 1]) / 2 };
        const screen = stage.getAbsoluteTransform().point(mid);
        const c = stage.container().getBoundingClientRect();
        return { x: c.left + screen.x, y: c.top + screen.y };
      },
      edgeEndpoint: (edgeId, end) => {
        const stage = Konva.stages[Konva.stages.length - 1];
        const line = stage?.findOne(`#edge-line-${edgeId}`);
        if (!stage || !line) return null;
        const pts = (line as unknown as { points: () => number[] }).points();
        if (!pts || pts.length < 4) return null;
        const pt = end === 'source'
          ? { x: pts[0], y: pts[1] }
          : { x: pts[pts.length - 2], y: pts[pts.length - 1] };
        const screen = stage.getAbsoluteTransform().point(pt);
        const c = stage.container().getBoundingClientRect();
        return { x: c.left + screen.x, y: c.top + screen.y };
      },
      setCulling: (on) => {
        useSettingsStore.setState({ viewportCulling: on, suppressCullingWarning: true });
      },
      renderedShapeCount: () => {
        const stage = Konva.stages[Konva.stages.length - 1];
        if (!stage) return 0;
        // Culling hides shapes rather than unmounting them, so count the ones
        // actually being painted.
        return stage.find('Group').filter((g) => g.isVisible()).length;
      },
      exportSvg: (transparent = false) => {
        const stage = Konva.stages[Konva.stages.length - 1];
        if (!stage) return '';
        return stageToSvg(stage, { backgroundColor: '#ffffff', transparent });
      },
      exportBounds: () => {
        const stage = Konva.stages[Konva.stages.length - 1];
        return stage ? measureStageContent(stage) : null;
      },
    };

    // Public route → no auth gate; local mode keeps any auth-aware chrome happy.
    useAuthStore.setState({ isLocalMode: true, isLoading: false });
    window.__libreumlE2E = api;
    seed();
    return () => { delete window.__libreumlE2E; };
  }, []);

  return (
    <div data-testid="e2e-harness" className="w-screen h-screen">
      <DiagramEditor />
    </div>
  );
}
