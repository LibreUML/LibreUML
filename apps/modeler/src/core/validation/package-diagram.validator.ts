/**
 * Package rules (UML 2.5 §12.2). A line that cannot mean anything is an error;
 * packages that need each other in a circle are a warning, as they can only be
 * built, tested and changed all together.
 */
import i18n from 'i18next';
import type { DomainNode } from '../domain/models/nodes';
import type { DomainEdge } from '../domain/models/edges';
import type { BaseValidator } from './base-validator.types';
import type { ValidationResult } from '../registry/diagram-registry.types';
import type { RelationKind, SemanticModel } from '../domain/vfs/vfs.types';
import { isWithin } from '../domain/vfs/packages';

const ok: ValidationResult = { isValid: true };

export const PACKAGE_LINES: readonly RelationKind[] = ['DEPENDENCY', 'PACKAGE_IMPORT', 'PACKAGE_ACCESS', 'PACKAGE_MERGE'];

const text = (key: string, values?: Record<string, unknown>) =>
  i18n.t(`package.validation.${key}`, values) as string;

/** Why this line cannot go from one package to the other, if it cannot. */
export function packageLineRefusal(
  model: SemanticModel, sourceId: string, targetId: string, kind: RelationKind,
): 'self' | 'mergeInside' | undefined {
  if (sourceId === targetId) return 'self';
  const [from, to] = [model.packages[sourceId]?.name, model.packages[targetId]?.name];
  if (kind === 'PACKAGE_MERGE' && from && to && (isWithin(from, to) || isWithin(to, from))) return 'mergeInside';
  return undefined;
}

/**
 * The circles among these lines, each once: groups of packages from any of
 * which every other one can be reached, as a path that comes back to its start.
 */
export function packageCircles(lines: readonly { sourceId: string; targetId: string }[]): string[][] {
  const next = new Map<string, string[]>();
  for (const { sourceId, targetId } of lines) {
    if (sourceId !== targetId) next.set(sourceId, [...(next.get(sourceId) ?? []), targetId]);
  }
  /** The shortest way from a package back to itself. */
  const wayBack = (start: string): string[] | null => {
    const cameFrom = new Map<string, string>();
    const queue = [start];
    for (const at of queue) {
      for (const to of next.get(at) ?? []) {
        if (to === start) {
          const path = [at];
          while (path[0] !== start) path.unshift(cameFrom.get(path[0])!);
          return [...path, start];
        }
        if (!cameFrom.has(to)) {
          cameFrom.set(to, at);
          queue.push(to);
        }
      }
    }
    return null;
  };
  const told = new Set<string>();
  const circles: string[][] = [];
  for (const start of next.keys()) {
    if (told.has(start)) continue;
    const circle = wayBack(start);
    if (!circle) continue;
    circle.forEach((id) => told.add(id));
    circles.push(circle);
  }
  return circles;
}

export class PackageDiagramValidator implements BaseValidator {
  validateConnection(sourceNode: DomainNode, targetNode: DomainNode, edgeType: string): ValidationResult {
    if (sourceNode.id === targetNode.id) return { isValid: false, errors: [text('self')] };
    return PACKAGE_LINES.includes(edgeType as RelationKind) ? ok : { isValid: false, errors: [text('linesOfPackages')] };
  }

  validateNode(): ValidationResult {
    return ok;
  }

  validateEdge(edge: DomainEdge, sourceNode: DomainNode, targetNode: DomainNode): ValidationResult {
    return this.validateConnection(sourceNode, targetNode, edge.type);
  }

  /** What is wrong with the lines between the packages a diagram shows. */
  validatePackages(packageIds: readonly string[], model: SemanticModel): ValidationResult {
    const shown = new Set(packageIds);
    const nameOf = (id: string) => model.packages[id].name;
    const lines = Object.values(model.relations ?? {}).filter((r) => PACKAGE_LINES.includes(r.kind)
      && [r.sourceId, r.targetId].every((id) => shown.has(id) && !!model.packages[id]));
    const merges = lines.filter((r) => r.kind === 'PACKAGE_MERGE');
    const path = (circle: string[]) => circle.map(nameOf).join(' → ');

    const errors = lines.flatMap((r) => {
      const refusal = packageLineRefusal(model, r.sourceId, r.targetId, r.kind);
      return refusal ? [text(`${refusal}Between`, { from: nameOf(r.sourceId), to: nameOf(r.targetId) })] : [];
    });
    const mergeCircles = packageCircles(merges).map(path);
    const circles = packageCircles(lines).map(path).filter((circle) => !mergeCircles.includes(circle));
    errors.push(...mergeCircles.map((circle) => text('mergeCircle', { path: circle })));
    return { isValid: errors.length === 0, errors, warnings: circles.map((circle) => text('circle', { path: circle })) };
  }
}

export const packageDiagramValidator = new PackageDiagramValidator();
