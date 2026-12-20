import type { DomainNode } from '../domain/models/nodes';
import type { DomainEdge } from '../domain/models/edges';
import type { BaseValidator } from './base-validator.types';
import type { ValidationResult } from '../registry/diagram-registry.types';
import type { ErNotation, SemanticModel } from '../domain/vfs/vfs.types';
import { isValidErCardinality } from '../domain/er/erCardinality';

const ok: ValidationResult = { isValid: true };

const NAMED_TYPES = new Set(['ER_ENTITY', 'ER_RELATIONSHIP', 'ER_ATTRIBUTE']);

type Loose = Record<string, unknown>;

/**
 * ER diagram rules.
 *
 * `validateConnection` / `validateNode` / `validateEdge` are local checks
 * (BaseValidator). Anything that needs the rest of the model — keys, how many
 * participants a relationship has, identifying relationships — lives in the
 * separate `validateErModel` entry point, like `validateActivityStructure`.
 *
 * Severity: errors only for data that is impossible or contradictory; merely
 * unusual or incomplete modelling is a warning.
 */
export class ErDiagramValidator implements BaseValidator {
  validateConnection(
    sourceNode: DomainNode,
    targetNode: DomainNode,
    edgeType: string,
  ): ValidationResult {
    if (edgeType === 'ER_PARTICIPATION') {
      const types = new Set([sourceNode.type, targetNode.type]);
      if (sourceNode.type === targetNode.type || !types.has('ER_RELATIONSHIP') || !types.has('ER_ENTITY')) {
        return { isValid: false, errors: ['A participation links a relationship to an entity'] };
      }
      return ok;
    }
    if (edgeType === 'ER_ISA_SUPER' || edgeType === 'ER_ISA_SUB') {
      const types = new Set([sourceNode.type, targetNode.type]);
      if (sourceNode.type === targetNode.type || !types.has('ER_SPECIALIZATION') || !types.has('ER_ENTITY')) {
        return { isValid: false, errors: ['A specialization link joins a specialization to an entity'] };
      }
      return ok;
    }
    return { isValid: false, errors: [`Unsupported ER connection: ${edgeType}`] };
  }

  validateNode(node: DomainNode): ValidationResult {
    const n = node as unknown as Loose;
    const errors: string[] = [];
    const warnings: string[] = [];

    if (NAMED_TYPES.has(node.type) && !String(n.name ?? '').trim()) {
      warnings.push(`${labelOf(node.type)} has no name`);
    }

    if (node.type === 'ER_ATTRIBUTE') {
      const label = `Attribute "${String(n.name ?? '')}"`;
      if (n.isKey && n.isDerived) errors.push(`${label} is derived and cannot be a key`);
      if (n.isKey && n.isMultivalued) warnings.push(`${label} is multivalued and part of a key`);
    }

    return result(errors, warnings);
  }

  validateEdge(edge: DomainEdge, sourceNode: DomainNode, targetNode: DomainNode): ValidationResult {
    const errors: string[] = [];
    const connection = this.validateConnection(sourceNode, targetNode, edge.type);
    errors.push(...(connection.errors ?? []));

    if (edge.type === 'ER_PARTICIPATION') {
      const e = edge as unknown as { min: number; max: number | null };
      if (!isValidErCardinality({ min: e.min, max: e.max })) {
        errors.push('Participation cardinality is invalid (min must be ≥ 0, max ≥ 1 and ≥ min)');
      }
    }
    return result(errors, []);
  }
}

export interface ErModelFindings {
  errors: string[];
  warnings: string[];
  infos: string[];
}

/**
 * Structural rules that need the whole model. `elementIds` limits the check to
 * the elements shown in one diagram (a shared model can hold several).
 */
export function validateErModel(
  model: SemanticModel,
  elementIds: ReadonlySet<string>,
  notation: ErNotation,
): ErModelFindings {
  const out: ErModelFindings = { errors: [], warnings: [], infos: [] };
  const attrs = model.erAttributes ?? {};
  const participations = Object.values(model.relations ?? {}).filter((r) => r.kind === 'ER_PARTICIPATION');

  for (const entity of Object.values(model.erEntities ?? {})) {
    if (!elementIds.has(entity.id)) continue;
    const own = entity.attributeIds.map((id) => attrs[id]).filter(Boolean);
    const label = `Entity "${entity.name}"`;

    // A subtype inherits the supertype's key, so it needs none of its own.
    const isSubtype = Object.values(model.relations ?? {}).some(
      (r) => r.kind === 'ER_ISA_SUB' && r.targetId === entity.id,
    );
    if (!entity.isWeak && !isSubtype && !own.some((a) => a.isKey)) {
      out.warnings.push(`${label} has no key attribute`);
    }
    if (!entity.isWeak && own.some((a) => a.isPartialKey)) {
      out.warnings.push(`${label} has a partial key but is not a weak entity`);
    }
    if (entity.isWeak) {
      const identified = participations.some((p) => {
        if (p.targetId !== entity.id || !p.erParticipation) return false;
        const rel = model.erRelationships?.[p.sourceId];
        return !!rel?.isIdentifying && p.erParticipation.min >= 1 && p.erParticipation.max === 1;
      });
      if (!identified) {
        out.warnings.push(`${label} is weak but has no identifying relationship (total participation, max 1)`);
      }
    }
  }

  for (const rel of Object.values(model.erRelationships ?? {})) {
    if (!elementIds.has(rel.id)) continue;
    const parts = participations.filter((p) => p.sourceId === rel.id);
    const label = `Relationship "${rel.name}"`;

    if (parts.length < 2) {
      out.warnings.push(`${label} links ${parts.length} entit${parts.length === 1 ? 'y' : 'ies'}; it needs at least 2`);
    }
    if (rel.isIdentifying && !parts.some((p) => model.erEntities?.[p.targetId]?.isWeak)) {
      out.warnings.push(`${label} is identifying but none of its entities is weak`);
    }
    if (notation === 'CROWS_FOOT' && parts.length > 2) {
      out.infos.push(`${label} has ${parts.length} participants; crow's foot shows (min,max) text instead of symbols`);
    }
  }

  for (const spec of Object.values(model.erSpecializations ?? {})) {
    if (!elementIds.has(spec.id)) continue;
    const links = Object.values(model.relations ?? {}).filter(
      (r) => (r.kind === 'ER_ISA_SUPER' || r.kind === 'ER_ISA_SUB') && r.sourceId === spec.id,
    );
    const supers = links.filter((l) => l.kind === 'ER_ISA_SUPER').length;
    if (supers !== 1) out.warnings.push(`A specialization needs exactly one supertype (it has ${supers})`);
    if (links.length - supers === 0) out.warnings.push('A specialization has no subtypes');
  }

  return out;
}

function labelOf(type: string): string {
  switch (type) {
    case 'ER_ENTITY': return 'Entity';
    case 'ER_RELATIONSHIP': return 'Relationship';
    default: return 'Attribute';
  }
}

function result(errors: string[], warnings: string[]): ValidationResult {
  if (errors.length === 0 && warnings.length === 0) return ok;
  return {
    isValid: errors.length === 0,
    ...(errors.length ? { errors } : {}),
    ...(warnings.length ? { warnings } : {}),
  };
}

export const erDiagramValidator = new ErDiagramValidator();
