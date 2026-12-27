/**
 * IR → DomainNode/DomainEdge adapter (A5, §16).
 *
 * `getDiagramRegistry(type).validator` (BaseValidator) speaks `DomainNode` /
 * `DomainEdge` — a vestigial SSOT layer from before the VFS SemanticModel
 * (ADR-0001). Its `validateNode`/`validateEdge` were never wired to anything
 * a user looks at (§16.1): only `useConnectionDraw`'s *different*,
 * stereotype-string `validateConnection` runs live, at connection-drop time.
 *
 * This module is the missing bridge, built once, generic across diagram
 * types: `resolvedElementToDomainNode` turns whatever `resolveSemanticElement`
 * hands back into the DomainNode variant its own validator expects, and
 * `relationToDomainEdge` does the same for `IRRelation` → `DomainEdge`,
 * per diagram type (the two disagree on strings for the same UML concept —
 * see `EDGE_KIND_BY_DIAGRAM` below).
 *
 * `createdAt`/`updatedAt` on `BaseDomainNode`/`BaseDomainEdge` have no IR
 * equivalent (the IR never tracked them) — `0` is a harmless placeholder;
 * nothing here is persisted, only handed to a validator and discarded.
 */
import type {
  SemanticModel,
  ResolvedElement,
  IRRelation,
  IRClass,
  IRInterface,
  IREnum,
  IRActor,
  IRUseCase,
  IRUCModule,
  IRDomainEntity,
  IRLifeline,
  IRActivityNode,
  IRActivityPartition,
  IRErEntity,
  IRStateVertex,
  IRNode,
  IRArtifact,
  IRObjectInstance,
  IRComponent,
  IRErAttribute,
  IRErRelationship,
  IRErSpecialization,
  IRAttribute,
  IROperation,
  DiagramType,
} from '../../../core/domain/vfs/vfs.types';
import type { DomainNode } from '../../../core/domain/models/nodes';
import type { DomainEdge } from '../../../core/domain/models/edges';
import { IR_TO_ACTIVITY_NODE_TYPE } from '../../../core/domain/models/nodes/activity-diagram.types';
import { buildErAttributeOwnerIndex } from '../../../store/erModelOps';
import type { ClassAttribute, ClassMethod, MethodParameter } from '../../../core/domain/models/nodes/class-diagram.types';

const NOW = 0;

type VisibilitySymbol = '+' | '-' | '#' | '~';

function visibilityToSymbol(v?: string): VisibilitySymbol {
  switch (v) {
    case 'private':   return '-';
    case 'protected': return '#';
    case 'package':   return '~';
    default:          return '+';
  }
}

function irAttributeToClassAttribute(attr: IRAttribute): ClassAttribute {
  const multiplicity = attr.multiplicity ?? '';
  const isArray = multiplicity.includes('*') || multiplicity.includes('..');
  return {
    id: attr.id,
    name: attr.name,
    type: attr.type || 'String',
    visibility: visibilityToSymbol(attr.visibility),
    isArray,
    isStatic: attr.isStatic,
    defaultValue: attr.defaultValue,
    ...(attr.typeRefs ? { typeRefs: attr.typeRefs } : {}),
  };
}

function irOperationToClassMethod(op: IROperation): ClassMethod {
  const params: MethodParameter[] = op.parameters
    .filter((p) => p.direction !== 'return')
    .map((p) => ({
      name: p.name,
      type: p.type || 'void',
      isArray: false,
    }));

  return {
    id: op.id,
    name: op.name,
    returnType: op.returnType || 'void',
    isReturnArray: false,
    visibility: visibilityToSymbol(op.visibility),
    isStatic: op.isStatic,
    isAbstract: op.isAbstract,
    parameters: params,
    ...(op.typeRefs ? { typeRefs: op.typeRefs } : {}),
  };
}

/**
 * Resolves an id to its DomainNode across every diagram type — the reverse
 * side of `resolveSemanticElement`. Returns `null` for PACKAGE/NOTE/UNKNOWN,
 * which no validator's `validateNode` treats as a real element to check.
 */
export function resolvedElementToDomainNode(
  resolved: ResolvedElement,
  model: SemanticModel,
): DomainNode | null {
  const { element, kind } = resolved;
  if (!element) return null;

  switch (kind) {
    case 'CLASS':
    case 'ABSTRACT_CLASS': {
      const cls = element as IRClass;
      return {
        id: cls.id,
        type: kind,
        name: cls.name,
        attributes: cls.attributeIds.map((id) => model.attributes[id]).filter(Boolean).map(irAttributeToClassAttribute),
        methods: cls.operationIds.map((id) => model.operations[id]).filter(Boolean).map(irOperationToClassMethod),
        generics: cls.generics,
        package: cls.packageName,
        documentation: cls.documentation,
        createdAt: NOW,
        updatedAt: NOW,
      } as DomainNode;
    }
    case 'INTERFACE': {
      const iface = element as IRInterface;
      return {
        id: iface.id,
        type: 'INTERFACE',
        name: iface.name,
        methods: iface.operationIds.map((id) => model.operations[id]).filter(Boolean).map(irOperationToClassMethod),
        generics: iface.generics,
        package: iface.packageName,
        documentation: iface.documentation,
        createdAt: NOW,
        updatedAt: NOW,
      } as DomainNode;
    }
    case 'ENUM': {
      const enm = element as IREnum;
      return {
        id: enm.id,
        type: 'ENUM',
        name: enm.name,
        literals: enm.literals.map((lit, i) => ({ id: `${enm.id}_lit_${i}`, name: lit.name, value: lit.value })),
        package: enm.packageName,
        documentation: enm.documentation,
        createdAt: NOW,
        updatedAt: NOW,
      } as DomainNode;
    }
    case 'ACTOR': {
      const actor = element as IRActor;
      return {
        id: actor.id,
        type: 'ACTOR',
        name: actor.name,
        documentation: actor.documentation ?? actor.briefDescription,
        createdAt: NOW,
        updatedAt: NOW,
      } as DomainNode;
    }
    case 'USECASE': {
      const uc = element as IRUseCase;
      return {
        id: uc.id,
        type: 'USE_CASE',
        name: uc.name,
        description: uc.briefDescription,
        extensionPoints: uc.extensionPoints,
        documentation: uc.documentation,
        createdAt: NOW,
        updatedAt: NOW,
      } as DomainNode;
    }
    // SYSTEM_BOUNDARY: skipped deliberately. `containedUseCaseIds` (what its
    // validator checks) is a ViewNode-level containment (parentPackageId),
    // never persisted on `IRSystemBoundary` — this function only sees the IR,
    // so it has no honest value to report here (not "always empty", which
    // would just mean spurious warnings on every boundary). Revisit if this
    // adapter ever gains ViewNode context.
    case 'UC_MODULE': {
      const m = element as IRUCModule;
      return { id: m.id, type: 'UC_MODULE', name: m.name, createdAt: NOW, updatedAt: NOW } as DomainNode;
    }
    case 'DOMAIN_ENTITY': {
      const de = element as IRDomainEntity;
      return {
        id: de.id,
        type: 'DOMAIN_ENTITY',
        name: de.name,
        attributes: de.attributeIds
          .map((id) => model.domainAttributes?.[id])
          .filter((a): a is NonNullable<typeof a> => !!a)
          .map((a) => ({ id: a.id, name: a.name })),
        documentation: de.documentation,
        createdAt: NOW,
        updatedAt: NOW,
      } as DomainNode;
    }
    case 'LIFELINE': {
      const ll = element as IRLifeline;
      return {
        id: ll.id,
        type: 'LIFELINE',
        name: ll.name,
        participantKind: ll.participantKind,
        represents: ll.represents,
        alias: ll.alias,
        documentation: ll.documentation,
        createdAt: NOW,
        updatedAt: NOW,
      } as DomainNode;
    }
    case 'ACTIVITY_NODE': {
      const n = element as IRActivityNode;
      return {
        id: n.id,
        type: IR_TO_ACTIVITY_NODE_TYPE[n.activityType],
        name: n.name,
        activityId: n.activityId,
        partitionId: n.partitionId,
        callsOperationId: n.callsOperationId,
        classifierId: n.classifierId,
        barOrientation: n.barOrientation,
        ownerActionId: n.ownerActionId,
        ownerRegionId: n.ownerRegionId,
        containerId: n.containerId,
        testExpression: n.testExpression,
        mode: n.mode,
        parameterDirection: n.parameterDirection,
        documentation: n.documentation,
        createdAt: NOW,
        updatedAt: NOW,
      } as DomainNode;
    }
    case 'ACTIVITY_PARTITION': {
      const p = element as IRActivityPartition;
      return {
        id: p.id,
        type: 'ACTIVITY_PARTITION',
        name: p.name,
        activityId: p.activityId,
        index: p.index,
        representsId: p.representsId,
        documentation: p.documentation,
        createdAt: NOW,
        updatedAt: NOW,
      } as DomainNode;
    }
    case 'STATE_VERTEX': {
      const v = element as IRStateVertex;
      return {
        id: v.id,
        type: `SM_${v.vertexType}`,
        name: v.name,
        stateMachineId: v.stateMachineId,
        parentStateId: v.parentStateId,
        entry: v.entry,
        doActivity: v.doActivity,
        exit: v.exit,
        documentation: v.documentation,
        createdAt: NOW,
        updatedAt: NOW,
      } as DomainNode;
    }
    case 'ER_ENTITY': {
      const e = element as IRErEntity;
      return {
        id: e.id, type: 'ER_ENTITY', name: e.name, isWeak: e.isWeak,
        attributeIds: e.attributeIds, documentation: e.documentation,
        createdAt: NOW, updatedAt: NOW,
      } as DomainNode;
    }
    case 'ER_ATTRIBUTE': {
      const a = element as IRErAttribute;
      return {
        id: a.id, type: 'ER_ATTRIBUTE', name: a.name,
        ownerId: buildErAttributeOwnerIndex(model).get(a.id),
        isKey: a.isKey, isPartialKey: a.isPartialKey, isMultivalued: a.isMultivalued,
        isDerived: a.isDerived, dataType: a.dataType, attributeIds: a.attributeIds,
        documentation: a.documentation, createdAt: NOW, updatedAt: NOW,
      } as DomainNode;
    }
    case 'ER_RELATIONSHIP': {
      const r = element as IRErRelationship;
      return {
        id: r.id, type: 'ER_RELATIONSHIP', name: r.name, isIdentifying: r.isIdentifying,
        attributeIds: r.attributeIds, documentation: r.documentation,
        createdAt: NOW, updatedAt: NOW,
      } as DomainNode;
    }
    case 'ER_SPECIALIZATION': {
      const s = element as IRErSpecialization;
      return {
        id: s.id, type: 'ER_SPECIALIZATION', isDisjoint: s.isDisjoint, isTotal: s.isTotal,
        documentation: s.documentation, createdAt: NOW, updatedAt: NOW,
      } as DomainNode;
    }
    case 'NODE': {
      const n = element as IRNode;
      return {
        id: n.id, type: 'DEPLOYMENT_NODE', name: n.name, nodeType: n.nodeType, parentNodeId: n.parentNodeId,
        documentation: n.documentation, createdAt: NOW, updatedAt: NOW,
      } as DomainNode;
    }
    case 'OBJECT_INSTANCE': {
      const o = element as IRObjectInstance;
      return {
        id: o.id, type: 'OBJECT_INSTANCE', name: o.name, classifierId: o.classifierId,
        createdAt: NOW, updatedAt: NOW,
      } as unknown as DomainNode;
    }
    case 'ARTIFACT': {
      const a = element as IRArtifact;
      return {
        id: a.id, type: 'ARTIFACT', name: a.name, fileName: a.fileName, parentNodeId: a.parentNodeId,
        documentation: a.documentation, createdAt: NOW, updatedAt: NOW,
      } as DomainNode;
    }
    case 'COMPONENT': {
      const c = element as IRComponent;
      return {
        id: c.id, type: 'COMPONENT', name: c.name, documentation: c.documentation, createdAt: NOW, updatedAt: NOW,
      } as DomainNode;
    }
    // PACKAGE / NOTE / UNKNOWN: no validator treats these as a checkable node.
    default:
      return null;
  }
}

/**
 * `IRRelation.kind` → the edge-type string the given diagram's validator
 * expects. Class Diagram alone renames GENERALIZATION/REALIZATION to
 * INHERITANCE/IMPLEMENTATION; every other diagram type uses the RelationKind spelling as-is.
 */
const CLASS_EDGE_KIND: Partial<Record<IRRelation['kind'], string>> = {
  GENERALIZATION: 'INHERITANCE',
  REALIZATION: 'IMPLEMENTATION',
  ASSOCIATION: 'ASSOCIATION',
  AGGREGATION: 'AGGREGATION',
  COMPOSITION: 'COMPOSITION',
  DEPENDENCY: 'DEPENDENCY',
};

const PASSTHROUGH_EDGE_KINDS: Partial<Record<DiagramType, Set<string>>> = {
  USE_CASE_DIAGRAM: new Set(['ASSOCIATION', 'INCLUDE', 'EXTEND', 'GENERALIZATION']),
  DOMAIN_MODEL_DIAGRAM: new Set(['ASSOCIATION', 'GENERALIZATION', 'AGGREGATION', 'COMPOSITION']),
  ACTIVITY_DIAGRAM: new Set(['CONTROL_FLOW', 'OBJECT_FLOW', 'EXCEPTION_HANDLER']),
  ER_DIAGRAM: new Set(['ER_PARTICIPATION', 'ER_ISA_SUPER', 'ER_ISA_SUB']),
  STATE_MACHINE_DIAGRAM: new Set(['TRANSITION']),
  DEPLOYMENT_DIAGRAM: new Set(['ASSOCIATION', 'DEPLOYMENT', 'MANIFESTATION', 'DEPENDENCY']),
  COMPONENT_DIAGRAM: new Set(['REALIZATION', 'USAGE', 'DEPENDENCY']),
  OBJECT_DIAGRAM: new Set(['ASSOCIATION']),
  PACKAGE_DIAGRAM: new Set(['DEPENDENCY', 'PACKAGE_IMPORT', 'PACKAGE_ACCESS', 'PACKAGE_MERGE']),
};

/**
 * Converts an `IRRelation` into the `DomainEdge` its owning diagram type's
 * validator expects, or `null` when that diagram type has no opinion on this
 * relation kind (e.g. a sequence message, which isn't an `IRRelation` at all
 * and never reaches this function — see `useProjectProblems`'s scope note).
 */
export function relationToDomainEdge(rel: IRRelation, diagramType: DiagramType): DomainEdge | null {
  let type: string | undefined;
  if (diagramType === 'CLASS_DIAGRAM') {
    type = CLASS_EDGE_KIND[rel.kind];
  } else {
    const allowed = PASSTHROUGH_EDGE_KINDS[diagramType];
    type = allowed?.has(rel.kind) ? rel.kind : undefined;
  }
  if (!type) return null;

  return {
    id: rel.id,
    type,
    sourceNodeId: rel.sourceId,
    targetNodeId: rel.targetId,
    sourceMultiplicity: rel.sourceEnd?.multiplicity,
    targetMultiplicity: rel.targetEnd?.multiplicity,
    label: rel.name,
    condition: rel.condition,
    extensionPoint: rel.extensionPoint,
    guard: rel.guard,
    trigger: rel.trigger,
    effect: rel.effect,
    weight: rel.weight,
    isInterrupting: rel.isInterrupting,
    ...(rel.kind === 'ER_PARTICIPATION' && rel.erParticipation
      ? { min: rel.erParticipation.min, max: rel.erParticipation.max, role: rel.erParticipation.role }
      : {}),
    createdAt: NOW,
    updatedAt: NOW,
  } as DomainEdge;
}
