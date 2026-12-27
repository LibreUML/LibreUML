/**
 * Object diagram rules (UML 2.5 §9.8). A line that cannot mean anything is an
 * error; a link no association allows is a warning, as the classes may not be
 * finished yet.
 */
import i18n from 'i18next';
import type { DomainNode } from '../domain/models/nodes';
import type { DomainEdge } from '../domain/models/edges';
import type { BaseValidator } from './base-validator.types';
import type { ValidationResult } from '../registry/diagram-registry.types';
import type { SemanticModel } from '../domain/vfs/vfs.types';
import { linkIsBacked } from '../../store/objectModelOps';

const ok: ValidationResult = { isValid: true };

const text = (key: string, values?: Record<string, unknown>) =>
  i18n.t(`object.validation.${key}`, values) as string;

export class ObjectDiagramValidator implements BaseValidator {
  validateConnection(sourceNode: DomainNode, targetNode: DomainNode, edgeType: string): ValidationResult {
    const both = [sourceNode, targetNode].every((n) => (n.type as string) === 'OBJECT_INSTANCE');
    return both && edgeType === 'ASSOCIATION' ? ok : { isValid: false, errors: [text('linksObjects')] };
  }

  validateNode(node: DomainNode): ValidationResult {
    if ((node.type as string) === 'NOTE') return ok;
    const object = node as { name?: string; classifierId?: string };
    return object.name?.trim() || object.classifierId ? ok : { isValid: true, warnings: [text('unnamed')] };
  }

  validateEdge(edge: DomainEdge, sourceNode: DomainNode, targetNode: DomainNode): ValidationResult {
    return this.validateConnection(sourceNode, targetNode, edge.type);
  }

  /** Links between these objects that no association of their classes allows. */
  validateLinks(objectIds: readonly string[], model: SemanticModel): ValidationResult {
    const shown = new Set(objectIds);
    const nameOf = (id: string) => {
      const object = model.objectInstances![id];
      return object.name || model.classes[object.classifierId ?? '']?.name || '';
    };
    const warnings = Object.values(model.relations ?? {})
      .filter((r) => r.kind === 'ASSOCIATION' && shown.has(r.sourceId) && shown.has(r.targetId))
      .filter((r) => !linkIsBacked(model, r.sourceId, r.targetId))
      .map((r) => text('unbackedLink', { from: nameOf(r.sourceId), to: nameOf(r.targetId) }));
    return { isValid: true, errors: [], warnings };
  }
}

export const objectDiagramValidator = new ObjectDiagramValidator();
