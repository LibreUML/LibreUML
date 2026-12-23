/**
 * Model validation. Everything here is a *report*: nothing refuses anything, so
 * an unfinished model can always be drawn and saved. Integrity violations that
 * the repository operations already refuse are reported too, because a model
 * can arrive damaged (an import, an older file, a hand edit).
 */

import { ancestorsOf, descendantsOf, isInSameLineage, canRelate } from './queries';
import { getViewpoint } from './viewpoints';
import { scenarioProblems } from './scenarios';
import type { ViewpointLookup } from './repository';
import type { ArchElement, ArchProblem, ArchRelation, ArchitectureModel } from './types';

export function validateModel(
  model: ArchitectureModel,
  lookup: ViewpointLookup = getViewpoint,
): ArchProblem[] {
  const problems: ArchProblem[] = [];
  const add = (p: ArchProblem) => problems.push(p);

  /** Which environment holds each copy, and of what. */
  const running = new Map<string, Set<string>>();
  const environmentOf = (e: ArchElement) => ancestorsOf(model, e.id).at(-1)?.id ?? '';
  for (const e of Object.values(model.elements)) {
    if (e.instanceOf === undefined) continue;
    const at = environmentOf(e);
    running.set(at, (running.get(at) ?? new Set()).add(e.instanceOf));
  }

  const childCount = new Map<string, number>();
  for (const e of Object.values(model.elements)) {
    if (e.parentId) childCount.set(e.parentId, (childCount.get(e.parentId) ?? 0) + 1);
  }

  for (const e of Object.values(model.elements)) {
    const viewpoint = lookup(e.viewpoint);
    if (!viewpoint) {
      add({ code: 'UNKNOWN_VIEWPOINT', severity: 'error', subjectId: e.id, params: { name: e.name, viewpoint: e.viewpoint }, message: `"${e.name}" uses an unknown viewpoint (${e.viewpoint}).` });
      continue;
    }
    const def = viewpoint.elementTypes[e.type];
    if (!def) {
      add({ code: 'UNKNOWN_ELEMENT_TYPE', severity: 'error', subjectId: e.id, params: { name: e.name, type: e.type }, message: `"${e.name}" has an unknown type (${e.type}).` });
      continue;
    }

    if (e.parentId !== undefined) {
      const parent = model.elements[e.parentId];
      if (!parent) {
        add({ code: 'PARENT_MISSING', severity: 'error', subjectId: e.id, params: { name: e.name }, message: `"${e.name}" lives in an element that no longer exists.` });
      } else if (!def.parents.includes(parent.type)) {
        add({ code: 'PARENT_TYPE_NOT_ALLOWED', severity: 'error', subjectId: e.id, params: { name: e.name, type: e.type, parentType: parent.type }, message: `A ${e.type} cannot live inside a ${parent.type} ("${e.name}").` });
      }
    } else if (!def.parents.includes(null)) {
      add({ code: 'PARENT_TYPE_NOT_ALLOWED', severity: 'error', subjectId: e.id, params: { name: e.name, type: e.type, context: 'root' }, message: `"${e.name}" is a ${e.type} and must live inside another element.` });
    }

    if (e.parentId !== undefined && isCyclic(model, e.id)) {
      add({ code: 'PARENT_CYCLE', severity: 'error', subjectId: e.id, params: { name: e.name }, message: `"${e.name}" is part of a loop of parents.` });
    }

    if (e.external && !def.canBeExternal) {
      add({ code: 'EXTERNAL_NOT_ALLOWED', severity: 'error', subjectId: e.id, params: { name: e.name, type: e.type }, message: `A ${e.type} cannot be external ("${e.name}").` });
    }
    if (e.external && viewpoint.rules.externalIsAtomic && (childCount.get(e.id) ?? 0) > 0) {
      add({ code: 'EXTERNAL_HAS_CHILDREN', severity: 'warning', subjectId: e.id, params: { name: e.name }, message: `"${e.name}" is external but has parts inside it.` });
    }

    if (def.instanceOf) {
      const original = e.instanceOf === undefined ? undefined : model.elements[e.instanceOf];
      if (!original || !def.instanceOf.includes(original.type)) {
        add({ code: 'INSTANCE_TARGET_MISSING', severity: 'error', subjectId: e.id, params: { name: e.name }, message: `"${e.name}" is a copy of nothing that exists.` });
      } else {
        const together = running.get(environmentOf(e));
        const whole = ancestorsOf(model, original.id).find((a) => together?.has(a.id));
        if (whole) {
          add({ code: 'INSTANCE_LINEAGE', severity: 'warning', subjectId: e.id, params: { name: e.name, whole: whole.name }, message: `"${whole.name}" and its part "${e.name}" both run in the same environment.` });
        }
      }
    }
    if (def.expectsContent && !childCount.get(e.id)) {
      add({ code: 'NODE_EMPTY', severity: 'warning', subjectId: e.id, params: { name: e.name }, message: `"${e.name}" has nothing inside.` });
    }
    if (e.replicas !== undefined && (!def.canReplicate || !Number.isInteger(e.replicas) || e.replicas < 1)) {
      add({ code: 'REPLICAS_INVALID', severity: 'error', subjectId: e.id, params: { name: e.name }, message: `"${e.name}" has a replica count that makes no sense.` });
    }
  }

  const seen = new Map<string, string>();
  for (const r of Object.values(model.relations)) {
    const viewpoint = lookup(r.viewpoint);
    if (!viewpoint) {
      add({ code: 'UNKNOWN_VIEWPOINT', severity: 'error', subjectId: r.id, params: { viewpoint: r.viewpoint, context: 'relation' }, message: `A relation uses an unknown viewpoint (${r.viewpoint}).` });
      continue;
    }
    if (!viewpoint.relationTypes[r.type]) {
      add({ code: 'UNKNOWN_RELATION_TYPE', severity: 'error', subjectId: r.id, params: { type: r.type }, message: `A relation has an unknown type (${r.type}).` });
    }
    const source = model.elements[r.sourceId];
    const target = model.elements[r.targetId];
    if (!source || !target) {
      add({ code: 'RELATION_ENDPOINT_MISSING', severity: 'error', subjectId: r.id, params: { label: r.label || r.id }, message: `"${r.label || r.id}" points at an element that no longer exists.` });
      continue;
    }
    if (source.id === target.id) {
      add({ code: 'RELATION_SELF', severity: 'error', subjectId: r.id, params: { name: source.name }, message: `"${source.name}" is related to itself.` });
      continue;
    }
    if (viewpoint.relationTypes[r.type] && !canRelate(viewpoint, r.type, source, target)) {
      add({ code: 'RELATION_PAIR_NOT_ALLOWED', severity: 'warning', subjectId: r.id, params: { sourceType: source.type, targetType: target.type, viewpoint: viewpoint.id }, message: `${r.type} between a ${source.type} and a ${target.type} is not used in ${viewpoint.id}.` });
    }
    if (viewpoint.rules.forbidHierarchicalRelations && isInSameLineage(model, source.id, target.id)) {
      add({ code: 'RELATION_HIERARCHICAL', severity: 'warning', subjectId: r.id, params: { from: source.name, to: target.name }, message: `"${source.name}" and "${target.name}" are one inside the other; show it by nesting, not with an arrow.` });
    }
    if (viewpoint.rules.labelRequired && r.label.trim() === '') {
      add({ code: 'RELATION_LABEL_MISSING', severity: 'warning', subjectId: r.id, params: { from: source.name, to: target.name }, message: `The relation from "${source.name}" to "${target.name}" has no verb.` });
    }

    const key = `${r.sourceId}>${r.targetId}>${r.label.trim().toLowerCase()}`;
    const first = seen.get(key);
    if (first && r.label.trim() !== '') {
      add({ code: 'RELATION_DUPLICATE', severity: 'warning', subjectId: r.id, params: { from: source.name, to: target.name, label: r.label }, message: `"${r.label}" from "${source.name}" to "${target.name}" is already drawn.` });
    } else {
      seen.set(key, r.id);
    }
  }

  for (const { relation, inside } of unrefinedRelations(model, lookup)) {
    const from = model.elements[relation.sourceId].name;
    const to = model.elements[relation.targetId].name;
    add({ code: 'RELATION_NOT_REFINED', severity: 'warning', subjectId: relation.id, params: { from, to, inside: inside.name }, message: `"${from}" → "${to}" does not show inside "${inside.name}": say which of its parts is involved.` });
  }

  problems.push(...scenarioProblems(model));

  return problems.sort((a, b) => severityRank(a) - severityRank(b) || a.subjectId.localeCompare(b.subjectId) || a.code.localeCompare(b.code));
}

/**
 * Coherence between levels. A relation drawn to an element that has since been
 * opened into parts is not visible inside it, so the inner diagram silently
 * loses it. It is covered once some relation between the same two ends goes
 * further in.
 */
function unrefinedRelations(model: ArchitectureModel, lookup: ViewpointLookup): { relation: ArchRelation; inside: ArchElement }[] {
  const relations = Object.values(model.relations);
  const subtrees = new Map<string, Set<string>>();
  const subtree = (id: string): Set<string> => {
    let found = subtrees.get(id);
    if (!found) {
      found = new Set([id, ...descendantsOf(model, id).map((e) => e.id)]);
      subtrees.set(id, found);
    }
    return found;
  };

  const out: { relation: ArchRelation; inside: ArchElement }[] = [];
  for (const relation of relations) {
    const source = model.elements[relation.sourceId];
    const target = model.elements[relation.targetId];
    // Damaged and one-inside-the-other relations are reported on their own.
    if (!source || !target || isInSameLineage(model, source.id, target.id)) continue;
    // Infrastructure is wired to what it reaches, not refined level by level.
    if ([source, target].some((e) => lookup(e.viewpoint)?.elementTypes[e.type]?.plane)) continue;
    const inside = [source, target].find((e) => subtree(e.id).size > 1);
    if (!inside) continue;
    const refined = relations.some(
      (finer) =>
        (finer.sourceId !== source.id || finer.targetId !== target.id) &&
        subtree(source.id).has(finer.sourceId) &&
        subtree(target.id).has(finer.targetId),
    );
    if (!refined) out.push({ relation, inside });
  }
  return out;
}

function severityRank(p: ArchProblem): number {
  return p.severity === 'error' ? 0 : 1;
}

function isCyclic(model: ArchitectureModel, id: string): boolean {
  const seen = new Set<string>([id]);
  let current = model.elements[id]?.parentId;
  while (current) {
    if (seen.has(current)) return true;
    seen.add(current);
    current = model.elements[current]?.parentId;
  }
  return false;
}

/**
 * The problems a given diagram should show: those about an element it draws, and
 * those about a relation touching an element it draws or anything inside one
 * (the relation may be drawn there as a lifted line). Several diagrams of the
 * same repository therefore each report what concerns them, not the whole model.
 */
export function problemsInScope(
  model: ArchitectureModel,
  problems: readonly ArchProblem[],
  shownElementIds: ReadonlySet<string>,
  /** The scenario the diagram tells, if it tells one. */
  scenarioId?: string,
): ArchProblem[] {
  const touches = (elementId: string): boolean =>
    shownElementIds.has(elementId) || ancestorsOf(model, elementId).some((a) => shownElementIds.has(a.id));
  return problems.filter((p) => {
    if (model.scenarios?.[p.subjectId]) return p.subjectId === scenarioId;
    if (model.elements[p.subjectId]) return shownElementIds.has(p.subjectId);
    const relation = model.relations[p.subjectId];
    return !!relation && (touches(relation.sourceId) || touches(relation.targetId));
  });
}
