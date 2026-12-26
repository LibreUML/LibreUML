/**
 * Deployment rules (UML 2.5 §19). A line that cannot mean anything is an error;
 * a model that is only incomplete is a warning.
 */
import i18n from 'i18next';
import type { DomainNode } from '../domain/models/nodes';
import type { DomainEdge } from '../domain/models/edges';
import type { BaseValidator } from './base-validator.types';
import type { ValidationResult } from '../registry/diagram-registry.types';
import type { RelationKind, SemanticModel } from '../domain/vfs/vfs.types';
import { deploymentRelationKind } from '../../store/deploymentModelOps';

const ok: ValidationResult = { isValid: true };

const text = (key: string, values?: Record<string, unknown>) =>
  i18n.t(`deployment.validation.${key}`, values) as string;

const SORT: Partial<Record<string, 'node' | 'artifact' | 'component'>> = {
  DEPLOYMENT_NODE: 'node', ARTIFACT: 'artifact', COMPONENT: 'component',
};
const isElement = (node: DomainNode) => !!SORT[node.type];

export class DeploymentDiagramValidator implements BaseValidator {
  validateConnection(sourceNode: DomainNode, targetNode: DomainNode, edgeType: string): ValidationResult {
    if (!isElement(sourceNode) || !isElement(targetNode)) return { isValid: false, errors: [text('notDeployment')] };
    // The canvas rule, asked about these two: it needs to know what sort each is.
    const model = {
      nodes: {}, artifacts: {}, components: {},
    } as unknown as SemanticModel;
    for (const node of [sourceNode, targetNode]) {
      (model[`${SORT[node.type]!}s`] as Record<string, unknown>)[node.id] = node;
    }
    const reading = deploymentRelationKind(model, sourceNode.id, targetNode.id, edgeType as RelationKind);
    if ('refusal' in reading) return { isValid: false, errors: [text(reading.refusal)] };
    // A path drawn between things that cannot have one.
    if (edgeType !== reading.kind) return { isValid: false, errors: [text('pathNeedsNodes')] };
    return ok;
  }

  validateNode(node: DomainNode): ValidationResult {
    if (!isElement(node)) return ok;
    return (node as { name?: string }).name?.trim() ? ok : { isValid: true, warnings: [text('unnamed')] };
  }

  validateEdge(edge: DomainEdge, sourceNode: DomainNode, targetNode: DomainNode): ValidationResult {
    return this.validateConnection(sourceNode, targetNode, edge.type);
  }

  /** Components that no artifact manifests, so nothing says where they run. */
  validateManifestation(componentIds: readonly string[], model: SemanticModel): ValidationResult {
    const manifested = new Set(
      Object.values(model.relations ?? {}).filter((r) => r.kind === 'MANIFESTATION').map((r) => r.targetId),
    );
    const warnings = componentIds
      .map((id) => model.components?.[id])
      .filter((c) => !!c && !manifested.has(c.id))
      .map((c) => text('unmanifested', { name: c!.name }));
    return { isValid: true, errors: [], warnings };
  }

  /** Artifacts that nothing says where they run. */
  validateDeployment(artifactIds: readonly string[], model: SemanticModel): ValidationResult {
    const deployed = new Set(
      Object.values(model.relations ?? {}).filter((r) => r.kind === 'DEPLOYMENT').map((r) => r.sourceId),
    );
    const warnings = artifactIds
      .map((id) => model.artifacts?.[id])
      .filter((a) => !!a && !a.parentNodeId && !deployed.has(a.id))
      .map((a) => text('undeployed', { name: a!.name }));
    return { isValid: true, errors: [], warnings };
  }
}

export const deploymentDiagramValidator = new DeploymentDiagramValidator();
