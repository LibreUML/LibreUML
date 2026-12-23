/**
 * How a diagram says things, and what C4 asks it to say: the language of the
 * notation, and the suggestions about descriptions, technologies and verbs.
 * Suggestions only — kept apart from `validate`, which reports a damaged or
 * incoherent model.
 */
import { ancestorsOf } from './queries';
import { getViewpoint } from './viewpoints';
import type { ViewpointLookup } from './repository';
import type { ArchElement, ArchLanguage, ArchProblem, ArchitectureModel } from './types';

/** The notation language closest to an interface language such as `es-CO`. */
export function toArchLanguage(uiLanguage: string | undefined): ArchLanguage {
  return uiLanguage?.toLowerCase().startsWith('es') ? 'es' : 'en';
}

/**
 * The language a repository's diagrams are written in. A repository drawn
 * before there was a choice is in English, as it was drawn; an empty one will
 * take the language of whoever starts it.
 */
export function notationLanguageOf(
  repository: { archLanguage?: ArchLanguage; archElements?: Record<string, unknown> } | null | undefined,
  uiLanguage: string | undefined,
): ArchLanguage {
  if (repository?.archLanguage) return repository.archLanguage;
  if (Object.keys(repository?.archElements ?? {}).length > 0) return 'en';
  return toArchLanguage(uiLanguage);
}

const normalise = (label: string) => label.trim().replace(/\s+/g, ' ').toLowerCase();

export function notationProblems(model: ArchitectureModel, lookup: ViewpointLookup = getViewpoint): ArchProblem[] {
  const problems: ArchProblem[] = [];
  const typeOf = (e: ArchElement) => lookup(e.viewpoint)?.elementTypes[e.type];

  for (const e of Object.values(model.elements)) {
    const def = typeOf(e);
    if (!def) continue;
    const params = { name: e.name };
    // Infrastructure speaks through its name and technology; a copy, through its original.
    if (!def.plane && lookup(e.viewpoint)?.rules.descriptionExpected && !e.description?.trim()) {
      problems.push({ code: 'ELEMENT_DESCRIPTION_MISSING', severity: 'warning', subjectId: e.id, params, message: `"${e.name}" has no description.` });
    }
    if (def.technologyExpected && !e.technology?.trim()) {
      problems.push({ code: 'ELEMENT_TECHNOLOGY_MISSING', severity: 'warning', subjectId: e.id, params, message: `"${e.name}" does not say its technology.` });
    }
  }

  /** What runs on its own and holds an element, itself included. */
  const processOf = (e: ArchElement) => [e, ...ancestorsOf(model, e.id)].find((x) => typeOf(x)?.runsOnItsOwn)?.id;

  for (const r of Object.values(model.relations)) {
    const source = model.elements[r.sourceId];
    const target = model.elements[r.targetId];
    if (!source || !target) continue;
    const params = { from: source.name, to: target.name, label: r.label };
    const from = processOf(source);
    const to = processOf(target);
    if (from && to && from !== to && !r.technology?.trim()) {
      problems.push({ code: 'RELATION_TECHNOLOGY_MISSING', severity: 'warning', subjectId: r.id, params, message: `"${source.name}" → "${target.name}" does not say how they communicate.` });
    }
    if (lookup(r.viewpoint)?.rules.vagueLabels?.includes(normalise(r.label))) {
      problems.push({ code: 'RELATION_LABEL_VAGUE', severity: 'warning', subjectId: r.id, params, message: `"${r.label}" does not say what "${source.name}" does with "${target.name}".` });
    }
  }
  return problems;
}
