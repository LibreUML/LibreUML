import type { DomainNode } from '../domain/models/nodes';
import type { DomainEdge } from '../domain/models/edges';
import type { BaseValidator } from './base-validator.types';
import type { ValidationResult } from '../registry/diagram-registry.types';

const ok: ValidationResult = { isValid: true };

/**
 * Architecture diagrams are checked against the repository, not edge by edge:
 * `validateModel` in core/architecture reports everything that is wrong or
 * unfinished, and the Problems panel shows it. These local hooks therefore only
 * refuse what is not an architecture relation at all, so an unfinished diagram
 * can always be drawn (the ease half of "EA's rigour, StarUML's ease").
 */
export class ArchitectureDiagramValidator implements BaseValidator {
  validateConnection(_source: DomainNode, _target: DomainNode, edgeType: string): ValidationResult {
    if (edgeType !== 'ARCH_RELATION') {
      return { isValid: false, errors: [`Unsupported architecture connection: ${edgeType}`] };
    }
    return ok;
  }

  validateNode(): ValidationResult {
    return ok;
  }

  validateEdge(_edge: DomainEdge): ValidationResult {
    return ok;
  }
}

export const architectureDiagramValidator = new ArchitectureDiagramValidator();
