/**
 * Component rules (UML 2.5 §11.6). A line that cannot mean anything is an error;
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
  i18n.t(`component.validation.${key}`, values) as string;

export class ComponentDiagramValidator implements BaseValidator {
  validateConnection(sourceNode: DomainNode, targetNode: DomainNode, edgeType: string): ValidationResult {
    const from = sourceNode.type as string;
    const to = targetNode.type as string;
    if (from === 'COMPONENT' && to === 'COMPONENT') {
      return edgeType === 'DEPENDENCY' && sourceNode.id !== targetNode.id
        ? ok : { isValid: false, errors: [text('requiresInterface')] };
    }
    if (from === 'COMPONENT' && to === 'INTERFACE') return ok;
    if (from === 'INTERFACE' && to === 'COMPONENT') return { isValid: false, errors: [text('fromComponent')] };
    return { isValid: false, errors: [text('notComponent')] };
  }

  validateNode(node: DomainNode): ValidationResult {
    if ((node.type as string) === 'NOTE') return ok;
    return (node as { name?: string }).name?.trim() ? ok : { isValid: true, warnings: [text('unnamed')] };
  }

  validateEdge(edge: DomainEdge, sourceNode: DomainNode, targetNode: DomainNode): ValidationResult {
    return this.validateConnection(sourceNode, targetNode, edge.type);
  }

  /** Interfaces a component requires and no component provides. */
  validateAssembly(interfaceIds: readonly string[], model: SemanticModel): ValidationResult {
    const relations = Object.values(model.relations ?? {}).filter((r) => !!model.components?.[r.sourceId]);
    const provided = new Set(relations.filter((r) => r.kind === 'REALIZATION').map((r) => r.targetId));
    const required = new Set(relations.filter((r) => r.kind === 'USAGE').map((r) => r.targetId));
    const warnings = interfaceIds
      .filter((id) => required.has(id) && !provided.has(id) && !!model.interfaces?.[id])
      .map((id) => text('unprovided', { name: model.interfaces[id].name }));
    return { isValid: true, errors: [], warnings };
  }
}

export const componentDiagramValidator = new ComponentDiagramValidator();
