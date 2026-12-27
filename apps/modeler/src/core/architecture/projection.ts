/**
 * What a diagram of a given level and scope shows.
 *
 * A diagram is a view of the repository, so its content is *computed*: the
 * members of the level, the neighbours that talk to the scope, and the
 * relations between them. A relation between two things deeper in the model is
 * **lifted** to the nearest elements the level does show, so the context
 * diagram of a system always agrees with its container diagram — the
 * consistency between levels is a property of the projection, not something
 * the user has to keep by hand.
 */

import { ancestorsOf, childIndex, descendantsOf } from './queries';
import { getViewpoint } from './viewpoints';
import { participantsOf } from './scenarios';
import type { ViewpointLookup } from './repository';
import type { ArchElement, ArchRelation, ArchitectureModel, LevelDef, Viewpoint } from './types';

export interface ProjectedRelation {
  /**
   * `rel:<id>` for a single direct relation; `agg:<source>><target>` for one
   * that summarises; `step:<source>><target>` for the steps of a scenario.
   */
  key: string;
  sourceId: string;
  targetId: string;
  /** Labels of the relations behind it, without repeats. */
  labels: string[];
  /** The repository relations this edge stands for. */
  relationIds: string[];
  /** True when it stands for several relations, or for ones between deeper elements. */
  aggregated: boolean;
}

export interface Projection {
  viewpoint: string;
  level: string;
  scopeId: string | null;
  /** The element the level opens, when it has a scope. */
  scope: ArchElement | null;
  /** The scope is one of the members drawn (see `LevelDef.focus`), not a boundary. */
  focus: boolean;
  /** Members are drawn inside one another (see `LevelDef.nested`); holders come first. */
  nested?: boolean;
  /** What the level draws as its own content. */
  members: ArchElement[];
  /** Elements outside the scope that talk to it. */
  neighbours: ArchElement[];
  relations: ProjectedRelation[];
}

export type ProjectionResult =
  | { ok: true; projection: Projection }
  | { ok: false; reason: 'UNKNOWN_VIEWPOINT' | 'UNKNOWN_LEVEL' | 'SCOPE_REQUIRED' | 'SCOPE_NOT_FOUND' | 'SCOPE_TYPE_MISMATCH' | 'SCENARIO_NOT_FOUND' };

export interface ProjectOptions {
  /**
   * Elements the user has placed on the diagram on purpose. A pinned element of
   * a neighbour type stays on the level even when nothing relates it to the scope
   * yet, so a person dropped next to a container does not vanish before it is
   * connected. Anything else about it (type, being outside the scope) still applies.
   */
  pinned?: readonly string[];
  /**
   * Elements the user has taken off this diagram. They stay in the model and are
   * simply not drawn here, along with their lines: a line is never moved to a
   * parent just because its end was hidden.
   */
  hidden?: readonly string[];
  /**
   * What a partial view is for. It shows these, and whoever outside the scope
   * talks to them; anything else of the level is left out, now and later.
   */
  only?: readonly string[];
  /** The story told, on a level that tells one. */
  scenarioId?: string | null;
}

export function project(
  model: ArchitectureModel,
  viewpointId: string,
  levelId: string,
  scopeId: string | null,
  lookup: ViewpointLookup = getViewpoint,
  options: ProjectOptions = {},
): ProjectionResult {
  const viewpoint = lookup(viewpointId);
  if (!viewpoint) return { ok: false, reason: 'UNKNOWN_VIEWPOINT' };
  const level = viewpoint.levels[levelId];
  if (!level) return { ok: false, reason: 'UNKNOWN_LEVEL' };

  let scope: ArchElement | null = null;
  if (level.scopeType !== null) {
    if (scopeId === null) return { ok: false, reason: 'SCOPE_REQUIRED' };
    scope = model.elements[scopeId] ?? null;
    if (!scope) return { ok: false, reason: 'SCOPE_NOT_FOUND' };
    if (scope.viewpoint !== viewpoint.id || scope.type !== level.scopeType) {
      return { ok: false, reason: 'SCOPE_TYPE_MISMATCH' };
    }
  }

  if (level.scenario) return projectScenario(model, viewpoint, levelId, level, options);
  if (level.nested && scope) return projectNested(model, viewpoint, levelId, level, scope, options);

  const focus = !!level.focus && scope !== null;
  const members = focus ? [scope!] : membersOf(model, viewpoint, level, scope);
  const neighbours = scope ? neighboursOf(model, level, scope, options.pinned ?? []) : [];
  // Lines are worked out with everything present and then filtered.
  const lines = liftRelations(model, [...members, ...neighbours], focus ? null : scope);
  const hidden = new Set(options.hidden ?? []);
  if (options.only) {
    const chosen = new Set(options.only);
    const kept = new Set(members.filter((e) => chosen.has(e.id)).map((e) => e.id));
    // Around the one subject of a diagram everything talks to it: only the chosen stay.
    const talks = new Set(focus ? [] : lines.flatMap((r) => [
      ...(kept.has(r.sourceId) ? [r.targetId] : []), ...(kept.has(r.targetId) ? [r.sourceId] : []),
    ]));
    for (const e of members) if (!kept.has(e.id)) hidden.add(e.id);
    for (const e of neighbours) if (!chosen.has(e.id) && !talks.has(e.id)) hidden.add(e.id);
  }
  // The subject of a diagram cannot be taken off it.
  if (focus) hidden.delete(scope!.id);
  const visible = (e: ArchElement) => !hidden.has(e.id);
  const relations = lines.filter((r) => !hidden.has(r.sourceId) && !hidden.has(r.targetId));

  return {
    ok: true,
    projection: {
      viewpoint: viewpoint.id,
      level: levelId,
      scopeId: scope?.id ?? null,
      scope,
      focus,
      members: members.filter(visible),
      neighbours: neighbours.filter(visible),
      relations,
    },
  };
}

/**
 * A scenario draws who takes part (and whoever was placed by hand, so there is
 * someone to draw the first step from) and one line each way between two of
 * them, saying its numbered steps in order.
 */
function projectScenario(
  model: ArchitectureModel,
  viewpoint: Viewpoint,
  levelId: string,
  level: LevelDef,
  options: ProjectOptions,
): ProjectionResult {
  const scenario = options.scenarioId ? model.scenarios?.[options.scenarioId] : undefined;
  if (!scenario || scenario.viewpoint !== viewpoint.id) return { ok: false, reason: 'SCENARIO_NOT_FOUND' };

  const types = new Set(level.memberTypes);
  const taking = new Set([...participantsOf(model, scenario), ...(options.pinned ?? [])]);
  const hidden = new Set(options.hidden ?? []);
  const members = [...taking]
    .map((id) => model.elements[id])
    .filter((e): e is ArchElement => !!e && e.viewpoint === viewpoint.id && types.has(e.type) && !hidden.has(e.id));
  const shown = new Set(members.map((e) => e.id));

  const lines = new Map<string, ProjectedRelation>();
  scenario.steps.forEach((step, index) => {
    if (!shown.has(step.sourceId) || !shown.has(step.targetId) || step.sourceId === step.targetId) return;
    const key = `step:${step.sourceId}>${step.targetId}`;
    const line = lines.get(key) ?? { key, sourceId: step.sourceId, targetId: step.targetId, labels: [], relationIds: [], aggregated: false };
    line.labels.push(step.label ? `${index + 1}. ${step.label}` : `${index + 1}.`);
    line.relationIds.push(step.id);
    lines.set(key, line);
  });

  return {
    ok: true,
    projection: {
      viewpoint: viewpoint.id,
      level: levelId,
      scopeId: null,
      scope: null,
      focus: false,
      members,
      neighbours: [],
      relations: [...lines.values()],
    },
  };
}

/**
 * Everything inside the scope, holders before what they hold. Taking a holder
 * off the diagram takes its contents with it. Lines drawn by hand are kept, and
 * copies are joined the way their originals are.
 */
function projectNested(
  model: ArchitectureModel,
  viewpoint: Viewpoint,
  levelId: string,
  level: LevelDef,
  scope: ArchElement,
  options: ProjectOptions,
): ProjectionResult {
  const types = new Set(level.memberTypes);
  const hidden = new Set(options.hidden ?? []);
  // A chosen box comes with what holds it and with what it holds.
  const chosen = options.only && new Set(options.only);
  const holding = new Set([...(chosen ?? [])].flatMap((id) => ancestorsOf(model, id).map((a) => a.id)));
  const children = childIndex(model);
  const members: ArchElement[] = [];
  const seen = new Set([scope.id]);
  const walk = (holder: string, whole: boolean) => {
    for (const e of children.get(holder) ?? []) {
      if (seen.has(e.id) || hidden.has(e.id) || !types.has(e.type)) continue;
      const all = whole || !!chosen?.has(e.id);
      if (!all && !holding.has(e.id)) continue;
      seen.add(e.id);
      members.push(e);
      walk(e.id, all);
    }
  };
  walk(scope.id, !chosen);

  return {
    ok: true,
    projection: {
      viewpoint: viewpoint.id,
      level: levelId,
      scopeId: scope.id,
      scope,
      focus: false,
      nested: true,
      members,
      neighbours: [],
      relations: deploymentLines(model, viewpoint, members),
    },
  };
}

function deploymentLines(model: ArchitectureModel, viewpoint: Viewpoint, shown: ArchElement[]): ProjectedRelation[] {
  const shownIds = new Set(shown.map((e) => e.id));
  const copiesOf = new Map<string, ArchElement[]>();
  for (const e of shown) {
    if (e.instanceOf === undefined) continue;
    copiesOf.set(e.instanceOf, [...(copiesOf.get(e.instanceOf) ?? []), e]);
  }

  /** The copies standing for an element here: its own, else those of the nearest thing holding it. */
  const lineages = new Map<string, string[]>();
  const lineageOf = (id: string): string[] => {
    let found = lineages.get(id);
    if (!found) {
      found = [id, ...ancestorsOf(model, id).map((a) => a.id)];
      lineages.set(id, found);
    }
    return found;
  };
  const standingFor = (id: string) => lineageOf(id).find((x) => copiesOf.has(x));
  const logical = (id: string) => {
    const e = model.elements[id];
    return !!e && viewpoint.elementTypes[e.type]?.plane === undefined;
  };

  const lines = new Map<string, { source: string; target: string; rels: ArchRelation[]; derived: boolean }>();
  const add = (source: string, target: string, rel: ArchRelation, derived: boolean) => {
    const key = `${source}>${target}`;
    const line = lines.get(key) ?? { source, target, rels: [], derived: false };
    line.rels.push(rel);
    line.derived = line.derived || derived;
    lines.set(key, line);
  };

  for (const r of Object.values(model.relations)) {
    if (shownIds.has(r.sourceId) && shownIds.has(r.targetId)) {
      if (r.sourceId !== r.targetId) add(r.sourceId, r.targetId, r, false);
      continue;
    }
    if (!logical(r.sourceId) || !logical(r.targetId)) continue;
    const from = standingFor(r.sourceId);
    const to = standingFor(r.targetId);
    // Within one running thing, or between a whole and its own part, nothing is said here.
    if (!from || !to || lineageOf(from).includes(to) || lineageOf(to).includes(from)) continue;
    for (const source of copiesOf.get(from)!) {
      for (const target of copiesOf.get(to)!) add(source.id, target.id, r, true);
    }
  }

  return [...lines.values()]
    .map((g): ProjectedRelation => {
      const direct = !g.derived && g.rels.length === 1;
      return {
        key: direct ? `rel:${g.rels[0].id}` : `agg:${g.source}>${g.target}`,
        sourceId: g.source,
        targetId: g.target,
        labels: [...new Set(g.rels.map((r) => r.label).filter((l) => l !== ''))].sort(),
        relationIds: g.rels.map((r) => r.id).sort(),
        aggregated: !direct,
      };
    })
    .sort((a, b) => a.key.localeCompare(b.key));
}

function membersOf(
  model: ArchitectureModel,
  viewpoint: Viewpoint,
  level: LevelDef,
  scope: ArchElement | null,
): ArchElement[] {
  const types = new Set(level.memberTypes);
  const pool = scope
    ? Object.values(model.elements).filter((e) => e.parentId === scope.id)
    : Object.values(model.elements).filter((e) => e.viewpoint === viewpoint.id && e.parentId === undefined);
  return pool.filter((e) => types.has(e.type)).sort(byName);
}

/** Elements of the neighbour types, outside the scope, related to the scope or anything inside it. */
function neighboursOf(
  model: ArchitectureModel,
  level: LevelDef,
  scope: ArchElement,
  pinned: readonly string[],
): ArchElement[] {
  const inside = new Set([scope.id, ...descendantsOf(model, scope.id).map((d) => d.id)]);
  const types = new Set(level.neighbourTypes);
  const found = new Map<string, ArchElement>();

  for (const r of Object.values(model.relations)) {
    const sourceIn = inside.has(r.sourceId);
    const targetIn = inside.has(r.targetId);
    if (sourceIn === targetIn) continue;
    const outsideId = sourceIn ? r.targetId : r.sourceId;
    const representative = nearestOfTypes(model, outsideId, types);
    if (representative && !inside.has(representative.id)) found.set(representative.id, representative);
  }
  for (const id of pinned) {
    const e = model.elements[id];
    if (e && e.viewpoint === scope.viewpoint && types.has(e.type) && !inside.has(e.id)) found.set(e.id, e);
  }
  return [...found.values()].sort(byName);
}

/** The element itself or its nearest ancestor whose type is in `types`. */
function nearestOfTypes(model: ArchitectureModel, id: string, types: Set<string>): ArchElement | null {
  const self = model.elements[id];
  if (!self) return null;
  if (types.has(self.type)) return self;
  return ancestorsOf(model, id).find((a) => types.has(a.type)) ?? null;
}

function liftRelations(
  model: ArchitectureModel,
  shown: ArchElement[],
  /** The element drawn as a boundary, which therefore has no lines of its own. */
  boundary: ArchElement | null,
): ProjectedRelation[] {
  const shownIds = new Set(shown.map((e) => e.id));
  const representativeOf = (id: string): string | null => {
    if (shownIds.has(id)) return id;
    return ancestorsOf(model, id).find((a) => shownIds.has(a.id))?.id ?? null;
  };

  const grouped = new Map<string, { source: string; target: string; rels: ArchRelation[]; lifted: boolean }>();
  for (const r of Object.values(model.relations)) {
    const source = representativeOf(r.sourceId);
    const target = representativeOf(r.targetId);
    if (!source || !target || source === target) continue;
    // A relation with the scope itself has no one to draw it on: the scope is a boundary here.
    if (boundary && (source === boundary.id || target === boundary.id)) continue;

    const lifted = source !== r.sourceId || target !== r.targetId;
    const key = `${source}>${target}`;
    const entry = grouped.get(key) ?? { source, target, rels: [], lifted: false };
    entry.rels.push(r);
    entry.lifted = entry.lifted || lifted;
    grouped.set(key, entry);
  }

  return [...grouped.values()]
    .map((g): ProjectedRelation => {
      const direct = !g.lifted && g.rels.length === 1;
      return {
        key: direct ? `rel:${g.rels[0].id}` : `agg:${g.source}>${g.target}`,
        sourceId: g.source,
        targetId: g.target,
        labels: [...new Set(g.rels.map((r) => r.label).filter((l) => l !== ''))].sort(),
        relationIds: g.rels.map((r) => r.id).sort(),
        aggregated: !direct,
      };
    })
    .sort((a, b) => a.key.localeCompare(b.key));
}

function byName(a: ArchElement, b: ArchElement): number {
  return a.name.localeCompare(b.name) || a.id.localeCompare(b.id);
}
