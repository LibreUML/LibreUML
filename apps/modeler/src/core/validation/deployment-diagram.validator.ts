/**
 * Deployment rules (UML 2.5 §19). A line that cannot mean anything is an error;
 * a model that is only incomplete is a warning.
 */
import i18n from 'i18next';
import type { DomainNode } from '../domain/models/nodes';
import type { DomainEdge } from '../domain/models/edges';
import type { BaseValidator } from './base-validator.types';
import type { ValidationResult } from '../registry/diagram-registry.types';
import type { SemanticModel } from '../domain/vfs/vfs.types';

const ok: ValidationResult = { isValid: true };

const text = (key: string, values?: Record<string, unknown>) =>
  i18n.t(`deployment.validation.${key}`, values) as string;

const isElement = (node: DomainNode) => node.type === 'DEPLOYMENT_NODE' || node.type === 'ARTIFACT';

export class DeploymentDiagramValidator implements BaseValidator {
  validateConnection(sourceNode: DomainNode, targetNode: DomainNode, edgeType: string): ValidationResult {
    if (!isElement(sourceNode) || !isElement(targetNode)) return { isValid: false, errors: [text('notDeployment')] };
    if (sourceNode.id === targetNode.id) return { isValid: false, errors: [text('selfLine')] };
    if (edgeType === 'DEPLOYMENT' && !(sourceNode.type === 'ARTIFACT' && targetNode.type === 'DEPLOYMENT_NODE')) {
      return { isValid: false, errors: [text('deployDirection')] };
    }
    if (edgeType === 'ASSOCIATION' && !(sourceNode.type === 'DEPLOYMENT_NODE' && targetNode.type === 'DEPLOYMENT_NODE')) {
      return { isValid: false, errors: [text('pathNeedsNodes')] };
    }
    return ok;
  }

  validateNode(node: DomainNode): ValidationResult {
    if (!isElement(node)) return ok;
    return (node as { name?: string }).name?.trim() ? ok : { isValid: true, warnings: [text('unnamed')] };
  }

  validateEdge(edge: DomainEdge, sourceNode: DomainNode, targetNode: DomainNode): ValidationResult {
    return this.validateConnection(sourceNode, targetNode, edge.type);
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
