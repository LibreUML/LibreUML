/**
 * What dropping each palette tool creates: how the new element is named, how it
 * is written into the model, and the size it starts with.
 */
import { commitArchPatch, planAddArchElement } from '../../store/architectureModelOps';
import { ARCH_TOOLS, DEFAULT_ARCH_VIEWPOINT, archDefaultName, archParentFor } from '../../features/diagram/hooks/controllers/architectureDiagram';
import { applyCreateErSpecialization, applyCreateErEntity, applyCreateErRelationship } from '../../store/erModelOps';
import { getOrCreateActivityId, applyCreateActivityNode, applyCreateActivityPartition } from '../../store/activityModelOps';
import { getOrCreateStateMachineId, applyCreateStateVertex } from '../../store/stateMachineModelOps';
import { applyCreateObject } from '../../store/objectModelOps';
import { applyCreateArtifact, applyCreateComponent, applyCreateDeploymentNode } from '../../store/deploymentModelOps';
import type { DeploymentNodeKind } from '../../core/domain/vfs/vfs.types';
import { DEFAULT_PARTITION_WIDTH } from '../engine/partitionLayout';
import { SN_DEFAULT_W, SN_DEFAULT_H } from '../shapes/StructuredNodeShape';
import type { DiagramView, SemanticModel, ActivityNodeKind, StateVertexKind } from '../../core/domain/vfs/vfs.types';
import type { stereotype } from '../../features/diagram/types/diagram.types';
import { SB_DEFAULT_W, SB_DEFAULT_H } from '../shapes/SystemBoundaryShape';
import { UCM_DEFAULT_W, UCM_DEFAULT_H } from '../shapes/UCModuleShape';

export function getNextVFSName(existingNames: string[], prefix: string): string {
  const pattern = new RegExp(`^${prefix}\\s+(\\d+)$`);
  let max = 0;
  for (const name of existingNames) {
    const match = name.match(pattern);
    if (match) {
      const n = parseInt(match[1], 10);
      if (n > max) max = n;
    }
  }
  return `${prefix} ${max + 1}`;
}

/**
 * A control-node drop config for the activity kinds that carry no name — a
 * filled circle, a rhombus or a bar has nothing to label (A1/A2 precedent:
 * these kinds render with `editor: 'none'`).
 */
function controlNodeDropConfig(activityType: ActivityNodeKind): DropConfig {
  return {
    getNextName: () => '',
    applyToModelDraft: (m, id, _name, _isExternal, existingViewNodes = []) => {
      const activityId = getOrCreateActivityId(m, existingViewNodes, 'Activity');
      applyCreateActivityNode(m, id, { activityType, activityId, name: '' });
    },
    applyToLocalModelDraft: (lm, id, _name, existingViewNodes = []) => {
      const activityId = getOrCreateActivityId(lm, existingViewNodes, 'Activity');
      applyCreateActivityNode(lm, id, { activityType, activityId, name: '' });
    },
  };
}

/** A state gets the next free name; pseudostates have none, their glyph says what they are. */
function stateVertexDropConfig(vertexType: StateVertexKind): DropConfig {
  const apply = (m: SemanticModel, id: string, name: string, existingViewNodes: readonly { elementId: string }[] = []) => {
    const stateMachineId = getOrCreateStateMachineId(m, existingViewNodes, 'State Machine');
    applyCreateStateVertex(m, id, { vertexType, stateMachineId, name });
  };
  return {
    getNextName: (model) =>
      vertexType === 'STATE'
        ? getNextVFSName(Object.values(model.stateVertices ?? {}).map((v) => v.name), 'State')
        : '',
    applyToModelDraft: (m, id, name, _isExternal, existingViewNodes) => apply(m, id, name, existingViewNodes),
    applyToLocalModelDraft: (lm, id, name, existingViewNodes) => apply(lm, id, name, existingViewNodes),
  };
}

function deploymentNodeDropConfig(nodeType: DeploymentNodeKind, baseName: string): DropConfig {
  return {
    getNextName: (model) => getNextVFSName(Object.values(model.nodes ?? {}).map((n) => n.name), baseName),
    applyToModelDraft: (m, id, name) => applyCreateDeploymentNode(m, id, { name, nodeType }),
    applyToLocalModelDraft: (lm, id, name) => applyCreateDeploymentNode(lm, id, { name, nodeType }),
  };
}

/**
 * A palette tool that drops one architecture element. The repository decides
 * whether it may exist (a person or system is a root, so at the context level it
 * always may); if it refuses, nothing is written and the orphan view node the
 * drop also adds is swept away by the diagram's own reconcile.
 */
function archDropConfig(toolId: string): DropConfig {
  const tool = ARCH_TOOLS[toolId];
  const apply = (m: SemanticModel, id: string, name: string, view?: DiagramView) => {
    // The level decides where it goes; a type the level cannot create is refused here.
    const parentId = archParentFor(view, toolId);
    if (parentId === undefined) return;
    const planned = planAddArchElement(m, id, {
      viewpoint: view?.archViewpoint ?? DEFAULT_ARCH_VIEWPOINT,
      type: tool.type,
      name,
      ...(tool.external ? { external: true } : {}),
      ...(parentId ? { parentId } : {}),
    });
    if (planned.ok) commitArchPatch(m, planned.patch);
  };
  return {
    getNextName: (model) => getNextVFSName(Object.values(model.archElements ?? {}).map((e) => e.name), archDefaultName(toolId, model)),
    applyToModelDraft: (m, id, name, _ext, _nodes, view) => apply(m, id, name, view),
    applyToLocalModelDraft: (lm, id, name, _nodes, view) => apply(lm, id, name, view),
  };
}

export interface DropConfig {
  /** Never born inside a box it is dropped on. */
  standsAlone?: boolean;
  getNextName: (model: SemanticModel) => string;
  /**
   * `existingViewNodes` is the dropped-on diagram's current nodes — only
   * Activity needs it, to find the Activity that already owns this diagram
   * instead of guessing (§ getOrCreateActivityId in activityModelOps.ts).
   */
  applyToModelDraft: (
    modelDraft: SemanticModel, id: string, name: string, isExternal?: boolean,
    existingViewNodes?: readonly { elementId: string }[],
    /** The diagram being dropped on — architecture diagrams need its level and scope. */
    view?: DiagramView,
  ) => void;
  applyToLocalModelDraft: (
    lm: SemanticModel, id: string, name: string,
    existingViewNodes?: readonly { elementId: string }[],
    view?: DiagramView,
  ) => void;
  isVisualOnly?: boolean;
  /** Initial ViewNode dimensions — used for resizable containers like SystemBoundary. */
  initialDimensions?: { width: number; height: number };
  /** Override the drop position (x, y) — used by lifelines that must snap to y=0. */
  overridePosition?: (pos: { x: number; y: number }) => { x: number; y: number };
}

/**
 * Per-stereotype recipe for creating a node: how to name it and how to write the
 * semantic element into the shared or local model. Shared with the Quick Linker,
 * which creates a node + relation in one transaction reusing these builders.
 */
export const VFS_DROP_CONFIG: Partial<Record<stereotype, DropConfig>> = {
  class: {
    getNextName: (model) =>
      getNextVFSName(Object.values(model.classes).filter((c) => !c.isAbstract).map((c) => c.name), 'Class'),
    applyToModelDraft: (m, id, name, isExternal) => {
      m.classes[id] = { id, name, kind: 'CLASS', attributeIds: [], operationIds: [], ...(isExternal ? { isExternal: true } : {}) };
      m.updatedAt = Date.now();
    },
    applyToLocalModelDraft: (lm, id, name) => {
      lm.classes[id] = { id, name, kind: 'CLASS', attributeIds: [], operationIds: [] };
      lm.updatedAt = Date.now();
    },
  },
  interface: {
    getNextName: (model) => getNextVFSName(Object.values(model.interfaces).map((i) => i.name), 'Interface'),
    applyToModelDraft: (m, id, name, isExternal) => {
      m.interfaces[id] = { id, name, kind: 'INTERFACE', operationIds: [], ...(isExternal ? { isExternal: true } : {}) };
      m.updatedAt = Date.now();
    },
    applyToLocalModelDraft: (lm, id, name) => {
      lm.interfaces[id] = { id, name, kind: 'INTERFACE', operationIds: [] };
      lm.updatedAt = Date.now();
    },
  },
  abstract: {
    getNextName: (model) =>
      getNextVFSName(Object.values(model.classes).filter((c) => !!c.isAbstract).map((c) => c.name), 'Abstract'),
    applyToModelDraft: (m, id, name, isExternal) => {
      m.classes[id] = { id, name, kind: 'CLASS', isAbstract: true, attributeIds: [], operationIds: [], ...(isExternal ? { isExternal: true } : {}) };
      m.updatedAt = Date.now();
    },
    applyToLocalModelDraft: (lm, id, name) => {
      lm.classes[id] = { id, name, kind: 'CLASS', isAbstract: true, attributeIds: [], operationIds: [] };
      lm.updatedAt = Date.now();
    },
  },
  enum: {
    getNextName: (model) => getNextVFSName(Object.values(model.enums).map((e) => e.name), 'Enum'),
    applyToModelDraft: (m, id, name, isExternal) => {
      m.enums[id] = { id, name, kind: 'ENUM', literals: [], ...(isExternal ? { isExternal: true } : {}) };
      m.updatedAt = Date.now();
    },
    applyToLocalModelDraft: (lm, id, name) => {
      lm.enums[id] = { id, name, kind: 'ENUM', literals: [] };
      lm.updatedAt = Date.now();
    },
  },
  note: {
    getNextName: () => 'Note',
    applyToModelDraft: () => {},
    applyToLocalModelDraft: () => {},
    isVisualOnly: true,
  },
  actor: {
    getNextName: (model) =>
      getNextVFSName(Object.values(model.actors ?? {}).map((a) => a.name), 'Actor'),
    applyToModelDraft: (m, id, name) => {
      m.actors[id] = { id, name, kind: 'ACTOR' };
      m.updatedAt = Date.now();
    },
    applyToLocalModelDraft: (lm, id, name) => {
      lm.actors = lm.actors ?? {};
      lm.actors[id] = { id, name, kind: 'ACTOR' };
      lm.updatedAt = Date.now();
    },
  },
  use_case: {
    getNextName: (model) =>
      getNextVFSName(Object.values(model.useCases ?? {}).map((uc) => uc.name), 'UseCase'),
    applyToModelDraft: (m, id, name) => {
      m.useCases[id] = { id, name, kind: 'USECASE', extensionPoints: [] };
      m.updatedAt = Date.now();
    },
    applyToLocalModelDraft: (lm, id, name) => {
      lm.useCases = lm.useCases ?? {};
      lm.useCases[id] = { id, name, kind: 'USECASE', extensionPoints: [] };
      lm.updatedAt = Date.now();
    },
  },
  system_boundary: {
    getNextName: (model) =>
      getNextVFSName(Object.values(model.systemBoundaries ?? {}).map((sb) => sb.name), 'System'),
    applyToModelDraft: (m, id, name) => {
      m.systemBoundaries = m.systemBoundaries ?? {};
      m.systemBoundaries[id] = { id, name, kind: 'SYSTEM_BOUNDARY' };
      m.updatedAt = Date.now();
    },
    applyToLocalModelDraft: (lm, id, name) => {
      lm.systemBoundaries = lm.systemBoundaries ?? {};
      lm.systemBoundaries[id] = { id, name, kind: 'SYSTEM_BOUNDARY' };
      lm.updatedAt = Date.now();
    },
    initialDimensions: { width: SB_DEFAULT_W, height: SB_DEFAULT_H },
  },
  uc_module: {
    getNextName: (model) =>
      getNextVFSName(Object.values(model.ucModules ?? {}).map((m) => m.name), 'Module'),
    applyToModelDraft: (m, id, name) => {
      m.ucModules = m.ucModules ?? {};
      m.ucModules[id] = { id, name, kind: 'UC_MODULE' };
      m.updatedAt = Date.now();
    },
    applyToLocalModelDraft: (lm, id, name) => {
      lm.ucModules = lm.ucModules ?? {};
      lm.ucModules[id] = { id, name, kind: 'UC_MODULE' };
      lm.updatedAt = Date.now();
    },
    initialDimensions: { width: UCM_DEFAULT_W, height: UCM_DEFAULT_H },
  },
  domain_entity: {
    getNextName: (model) =>
      getNextVFSName(Object.values(model.domainEntities ?? {}).map((e) => e.name), 'Entity'),
    applyToModelDraft: (m, id, name) => {
      m.domainEntities = m.domainEntities ?? {};
      m.domainAttributes = m.domainAttributes ?? {};
      m.domainEntities[id] = { id, name, kind: 'DOMAIN_ENTITY', attributeIds: [] };
      m.updatedAt = Date.now();
    },
    applyToLocalModelDraft: (lm, id, name) => {
      lm.domainEntities = lm.domainEntities ?? {};
      lm.domainAttributes = lm.domainAttributes ?? {};
      lm.domainEntities[id] = { id, name, kind: 'DOMAIN_ENTITY', attributeIds: [] };
      lm.updatedAt = Date.now();
    },
  },
  // ── ER diagrams (Chen / crow's foot) ────────────────────────────────────
  er_entity: {
    getNextName: (model) =>
      getNextVFSName(Object.values(model.erEntities ?? {}).map((e) => e.name), 'Entity'),
    applyToModelDraft: (m, id, name, isExternal) => {
      applyCreateErEntity(m, id, { name, ...(isExternal ? { isExternal: true } : {}) });
    },
    applyToLocalModelDraft: (lm, id, name) => {
      applyCreateErEntity(lm, id, { name });
    },
  },
  er_relationship: {
    getNextName: (model) =>
      getNextVFSName(Object.values(model.erRelationships ?? {}).map((r) => r.name), 'Relationship'),
    applyToModelDraft: (m, id, name, isExternal) => {
      applyCreateErRelationship(m, id, { name, ...(isExternal ? { isExternal: true } : {}) });
    },
    applyToLocalModelDraft: (lm, id, name) => {
      applyCreateErRelationship(lm, id, { name });
    },
  },
  er_specialization: {
    getNextName: () => 'ISA',
    applyToModelDraft: (m, id, name, isExternal) => {
      applyCreateErSpecialization(m, id, { name, ...(isExternal ? { isExternal: true } : {}) });
    },
    applyToLocalModelDraft: (lm, id, name) => {
      applyCreateErSpecialization(lm, id, { name });
    },
  },
  // ── Architecture diagrams (C4 viewpoint) ────────────────────────────────
  arch_person: archDropConfig('arch_person'),
  arch_system: archDropConfig('arch_system'),
  arch_external_system: archDropConfig('arch_external_system'),
  arch_container: archDropConfig('arch_container'),
  arch_component: archDropConfig('arch_component'),
  arch_deployment_node: archDropConfig('arch_deployment_node'),
  arch_infra_node: archDropConfig('arch_infra_node'),
  lifeline: {
    getNextName: (model) =>
      getNextVFSName(Object.values(model.lifelines ?? {}).map((l) => l.alias ?? l.name), 'Lifeline'),
    applyToModelDraft: (m, id, name) => {
      m.lifelines = m.lifelines ?? {};
      m.lifelines[id] = { id, name, kind: 'LIFELINE', participantKind: 'ANONYMOUS', alias: name };
      m.updatedAt = Date.now();
    },
    applyToLocalModelDraft: (lm, id, name) => {
      lm.lifelines = lm.lifelines ?? {};
      lm.lifelines[id] = { id, name, kind: 'LIFELINE', participantKind: 'ANONYMOUS', alias: name };
      lm.updatedAt = Date.now();
    },
    // Sequence diagram constraint: lifelines always sit at y=0 (head at the top).
    overridePosition: (pos) => ({ x: pos.x, y: 0 }),
  },
  actor_lifeline: {
    getNextName: (model) =>
      getNextVFSName(Object.values(model.lifelines ?? {}).map((l) => l.alias ?? l.name), 'Actor'),
    applyToModelDraft: (m, id, name) => {
      m.lifelines = m.lifelines ?? {};
      m.lifelines[id] = { id, name, kind: 'LIFELINE', participantKind: 'ACTOR', alias: name };
      m.updatedAt = Date.now();
    },
    applyToLocalModelDraft: (lm, id, name) => {
      lm.lifelines = lm.lifelines ?? {};
      lm.lifelines[id] = { id, name, kind: 'LIFELINE', participantKind: 'ACTOR', alias: name };
      lm.updatedAt = Date.now();
    },
    overridePosition: (pos) => ({ x: pos.x, y: 0 }),
  },
  package: {
    getNextName: (model) => getNextVFSName(Object.values(model.packages).map((p) => p.name), 'Package'),
    applyToModelDraft: (m, id, name, isExternal) => {
      m.packages[id] = {
        id,
        name,
        kind: 'PACKAGE',
        packageIds: [],
        classIds: [],
        interfaceIds: [],
        enumIds: [],
        dataTypeIds: [],
        ...(isExternal ? { isExternal: true } : {}),
      };
      m.updatedAt = Date.now();
    },
    applyToLocalModelDraft: (lm, id, name) => {
      lm.packages[id] = {
        id,
        name,
        kind: 'PACKAGE',
        packageIds: [],
        classIds: [],
        interfaceIds: [],
        enumIds: [],
        dataTypeIds: [],
      };
      lm.updatedAt = Date.now();
    },
  },
  // ── Activity Diagram (A2.5) ─────────────────────────────────────────────
  // Registered in activityDiagramRegistry.tools.nodes since A1, but never
  // wired into VFS_DROP_CONFIG — dropping any of these tools silently did
  // nothing (`console.warn('has no VFS semantic mapping')`) until now.
  action: {
    getNextName: (model) =>
      getNextVFSName(
        Object.values(model.activityNodes ?? {})
          .filter((n) => n.activityType === 'ACTION')
          .map((n) => n.name),
        'Action',
      ),
    applyToModelDraft: (m, id, name, _isExternal, existingViewNodes = []) => {
      const activityId = getOrCreateActivityId(m, existingViewNodes, 'Activity');
      applyCreateActivityNode(m, id, { activityType: 'ACTION', activityId, name });
    },
    applyToLocalModelDraft: (lm, id, name, existingViewNodes = []) => {
      const activityId = getOrCreateActivityId(lm, existingViewNodes, 'Activity');
      applyCreateActivityNode(lm, id, { activityType: 'ACTION', activityId, name });
    },
  },
  call_operation: {
    getNextName: (model) =>
      getNextVFSName(
        Object.values(model.activityNodes ?? {})
          .filter((n) => n.activityType === 'CALL_OPERATION')
          .map((n) => n.name),
        'Call Operation',
      ),
    applyToModelDraft: (m, id, name, _isExternal, existingViewNodes = []) => {
      const activityId = getOrCreateActivityId(m, existingViewNodes, 'Activity');
      applyCreateActivityNode(m, id, { activityType: 'CALL_OPERATION', activityId, name });
    },
    applyToLocalModelDraft: (lm, id, name, existingViewNodes = []) => {
      const activityId = getOrCreateActivityId(lm, existingViewNodes, 'Activity');
      applyCreateActivityNode(lm, id, { activityType: 'CALL_OPERATION', activityId, name });
    },
  },
  dp_node: deploymentNodeDropConfig('NODE', 'Node'),
  dp_device: deploymentNodeDropConfig('DEVICE', 'Device'),
  dp_environment: deploymentNodeDropConfig('EXECUTION_ENVIRONMENT', 'Environment'),
  dp_component: {
    standsAlone: true,
    getNextName: (model) => getNextVFSName(Object.values(model.components ?? {}).map((c) => c.name), 'Component'),
    applyToModelDraft: (m, id, name) => applyCreateComponent(m, id, { name }),
    applyToLocalModelDraft: (lm, id, name) => applyCreateComponent(lm, id, { name }),
  },
  cm_component: {
    standsAlone: true,
    getNextName: (model) => getNextVFSName(Object.values(model.components ?? {}).map((c) => c.name), 'Component'),
    applyToModelDraft: (m, id, name) => applyCreateComponent(m, id, { name }),
    applyToLocalModelDraft: (lm, id, name) => applyCreateComponent(lm, id, { name }),
  },
  ob_object: {
    standsAlone: true,
    getNextName: (model) => getNextVFSName(Object.values(model.objectInstances ?? {}).map((o) => o.name), 'Object'),
    applyToModelDraft: (m, id, name) => applyCreateObject(m, id, { name }),
    applyToLocalModelDraft: (lm, id, name) => applyCreateObject(lm, id, { name }),
  },
  cm_interface: {
    standsAlone: true,
    getNextName: (model) => getNextVFSName(Object.values(model.interfaces).map((i) => i.name), 'Interface'),
    applyToModelDraft: (m, id, name, isExternal) => {
      m.interfaces[id] = { id, name, kind: 'INTERFACE', operationIds: [], ...(isExternal ? { isExternal: true } : {}) };
      m.updatedAt = Date.now();
    },
    applyToLocalModelDraft: (lm, id, name) => {
      lm.interfaces[id] = { id, name, kind: 'INTERFACE', operationIds: [] };
      lm.updatedAt = Date.now();
    },
  },
  dp_artifact: {
    getNextName: (model) => getNextVFSName(Object.values(model.artifacts ?? {}).map((a) => a.name), 'Artifact'),
    applyToModelDraft: (m, id, name) => applyCreateArtifact(m, id, { name }),
    applyToLocalModelDraft: (lm, id, name) => applyCreateArtifact(lm, id, { name }),
  },
  sm_state: stateVertexDropConfig('STATE'),
  sm_initial: stateVertexDropConfig('INITIAL'),
  sm_final: stateVertexDropConfig('FINAL'),
  sm_choice: stateVertexDropConfig('CHOICE'),
  sm_junction: stateVertexDropConfig('JUNCTION'),
  sm_fork: stateVertexDropConfig('FORK'),
  sm_join: stateVertexDropConfig('JOIN'),
  sm_shallow_history: stateVertexDropConfig('SHALLOW_HISTORY'),
  sm_deep_history: stateVertexDropConfig('DEEP_HISTORY'),
  sm_terminate: stateVertexDropConfig('TERMINATE'),
  initial_node: controlNodeDropConfig('INITIAL'),
  activity_final: controlNodeDropConfig('ACTIVITY_FINAL'),
  flow_final: controlNodeDropConfig('FLOW_FINAL'),
  decision: controlNodeDropConfig('DECISION'),
  merge: controlNodeDropConfig('MERGE'),
  fork: controlNodeDropConfig('FORK'),
  join: controlNodeDropConfig('JOIN'),
  // ── Activity Diagram (A6/v1.1) ───────────────────────────────────────────
  object_node: {
    getNextName: (model) =>
      getNextVFSName(
        Object.values(model.activityNodes ?? {})
          .filter((n) => n.activityType === 'OBJECT_NODE')
          .map((n) => n.name),
        'Object',
      ),
    applyToModelDraft: (m, id, name, _isExternal, existingViewNodes = []) => {
      const activityId = getOrCreateActivityId(m, existingViewNodes, 'Activity');
      applyCreateActivityNode(m, id, { activityType: 'OBJECT_NODE', activityId, name });
    },
    applyToLocalModelDraft: (lm, id, name, existingViewNodes = []) => {
      const activityId = getOrCreateActivityId(lm, existingViewNodes, 'Activity');
      applyCreateActivityNode(lm, id, { activityType: 'OBJECT_NODE', activityId, name });
    },
  },
  // Activity parameter node (v1.1): an object node on the activity's boundary,
  // created facing IN — direction is edited afterwards in its properties modal.
  activity_parameter_node: {
    getNextName: (model) =>
      getNextVFSName(
        Object.values(model.activityNodes ?? {})
          .filter((n) => n.activityType === 'ACTIVITY_PARAMETER_NODE')
          .map((n) => n.name),
        'Parameter',
      ),
    applyToModelDraft: (m, id, name, _isExternal, existingViewNodes = []) => {
      const activityId = getOrCreateActivityId(m, existingViewNodes, 'Activity');
      applyCreateActivityNode(m, id, {
        activityType: 'ACTIVITY_PARAMETER_NODE', activityId, name, parameterDirection: 'IN',
      });
    },
    applyToLocalModelDraft: (lm, id, name, existingViewNodes = []) => {
      const activityId = getOrCreateActivityId(lm, existingViewNodes, 'Activity');
      applyCreateActivityNode(lm, id, {
        activityType: 'ACTIVITY_PARAMETER_NODE', activityId, name, parameterDirection: 'IN',
      });
    },
  },
  // ── Activity Diagram (A3) ────────────────────────────────────────────────
  activity_partition: {
    getNextName: (model: SemanticModel) =>
      getNextVFSName(
        Object.values(model.activityPartitions ?? {}).map((p) => p.name),
        'Lane',
      ),
    applyToModelDraft: (m: SemanticModel, id, name, _isExternal, existingViewNodes = []) => {
      const activityId = getOrCreateActivityId(m, existingViewNodes, 'Activity');
      const index = Object.values(m.activityPartitions ?? {}).filter(
        (p) => p.activityId === activityId,
      ).length;
      applyCreateActivityPartition(m, id, { activityId, name, index });
    },
    applyToLocalModelDraft: (lm: SemanticModel, id, name, existingViewNodes = []) => {
      const activityId = getOrCreateActivityId(lm, existingViewNodes, 'Activity');
      const index = Object.values(lm.activityPartitions ?? {}).filter(
        (p) => p.activityId === activityId,
      ).length;
      applyCreateActivityPartition(lm, id, { activityId, name, index });
    },
    // Height is never read for a lane (shared/derived, see partitionLayout.ts)
    // — only `width` matters here, but the shape requires both.
    initialDimensions: { width: DEFAULT_PARTITION_WIDTH, height: 200 },
  },
  // ── Activity Diagram (structured nodes, v1.1) ────────────────────────────
  // Unlike pins/object nodes, these DO get a palette tool: an empty
  // loop/conditional/sequence box is meaningful on its own — drop it, then
  // drop other tools inside it.
  loop_node: {
    getNextName: (model) =>
      getNextVFSName(
        Object.values(model.activityNodes ?? {})
          .filter((n) => n.activityType === 'LOOP_NODE')
          .map((n) => n.name),
        'Loop',
      ),
    applyToModelDraft: (m, id, name, _isExternal, existingViewNodes = []) => {
      const activityId = getOrCreateActivityId(m, existingViewNodes, 'Activity');
      applyCreateActivityNode(m, id, { activityType: 'LOOP_NODE', activityId, name });
    },
    applyToLocalModelDraft: (lm, id, name, existingViewNodes = []) => {
      const activityId = getOrCreateActivityId(lm, existingViewNodes, 'Activity');
      applyCreateActivityNode(lm, id, { activityType: 'LOOP_NODE', activityId, name });
    },
    initialDimensions: { width: SN_DEFAULT_W, height: SN_DEFAULT_H },
  },
  conditional_node: {
    getNextName: (model) =>
      getNextVFSName(
        Object.values(model.activityNodes ?? {})
          .filter((n) => n.activityType === 'CONDITIONAL_NODE')
          .map((n) => n.name),
        'Conditional',
      ),
    applyToModelDraft: (m, id, name, _isExternal, existingViewNodes = []) => {
      const activityId = getOrCreateActivityId(m, existingViewNodes, 'Activity');
      applyCreateActivityNode(m, id, { activityType: 'CONDITIONAL_NODE', activityId, name });
    },
    applyToLocalModelDraft: (lm, id, name, existingViewNodes = []) => {
      const activityId = getOrCreateActivityId(lm, existingViewNodes, 'Activity');
      applyCreateActivityNode(lm, id, { activityType: 'CONDITIONAL_NODE', activityId, name });
    },
    initialDimensions: { width: SN_DEFAULT_W, height: SN_DEFAULT_H },
  },
  sequence_node: {
    getNextName: (model) =>
      getNextVFSName(
        Object.values(model.activityNodes ?? {})
          .filter((n) => n.activityType === 'SEQUENCE_NODE')
          .map((n) => n.name),
        'Sequence',
      ),
    applyToModelDraft: (m, id, name, _isExternal, existingViewNodes = []) => {
      const activityId = getOrCreateActivityId(m, existingViewNodes, 'Activity');
      applyCreateActivityNode(m, id, { activityType: 'SEQUENCE_NODE', activityId, name });
    },
    applyToLocalModelDraft: (lm, id, name, existingViewNodes = []) => {
      const activityId = getOrCreateActivityId(lm, existingViewNodes, 'Activity');
      applyCreateActivityNode(lm, id, { activityType: 'SEQUENCE_NODE', activityId, name });
    },
    initialDimensions: { width: SN_DEFAULT_W, height: SN_DEFAULT_H },
  },
  interruptible_region: {
    getNextName: (model) =>
      getNextVFSName(
        Object.values(model.activityNodes ?? {})
          .filter((n) => n.activityType === 'INTERRUPTIBLE_REGION')
          .map((n) => n.name),
        'Interruptible Region',
      ),
    applyToModelDraft: (m, id, name, _isExternal, existingViewNodes = []) => {
      const activityId = getOrCreateActivityId(m, existingViewNodes, 'Activity');
      applyCreateActivityNode(m, id, { activityType: 'INTERRUPTIBLE_REGION', activityId, name });
    },
    applyToLocalModelDraft: (lm, id, name, existingViewNodes = []) => {
      const activityId = getOrCreateActivityId(lm, existingViewNodes, 'Activity');
      applyCreateActivityNode(lm, id, { activityType: 'INTERRUPTIBLE_REGION', activityId, name });
    },
    initialDimensions: { width: SN_DEFAULT_W, height: SN_DEFAULT_H },
  },
  expansion_region: {
    getNextName: (model) =>
      getNextVFSName(
        Object.values(model.activityNodes ?? {})
          .filter((n) => n.activityType === 'EXPANSION_REGION')
          .map((n) => n.name),
        'Expansion Region',
      ),
    applyToModelDraft: (m, id, name, _isExternal, existingViewNodes = []) => {
      const activityId = getOrCreateActivityId(m, existingViewNodes, 'Activity');
      applyCreateActivityNode(m, id, { activityType: 'EXPANSION_REGION', activityId, name, mode: 'PARALLEL' });
    },
    applyToLocalModelDraft: (lm, id, name, existingViewNodes = []) => {
      const activityId = getOrCreateActivityId(lm, existingViewNodes, 'Activity');
      applyCreateActivityNode(lm, id, { activityType: 'EXPANSION_REGION', activityId, name, mode: 'PARALLEL' });
    },
    initialDimensions: { width: SN_DEFAULT_W, height: SN_DEFAULT_H },
  },
};
