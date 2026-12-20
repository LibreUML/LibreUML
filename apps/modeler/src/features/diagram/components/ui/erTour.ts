import type { DiagramView, SemanticModel } from '../../../../core/domain/vfs/vfs.types';

/** Steps of the ER onboarding guide, in teaching order. */
export const ER_TOUR_STEPS = ['entities', 'key', 'relate', 'cardinality', 'notation', 'export'] as const;
export type ErTourStep = (typeof ER_TOUR_STEPS)[number];

const STORAGE_KEY = 'libreuml-er-tour';

export interface ErTourProgress {
  done: ErTourStep[];
  dismissed: boolean;
}

export function readErTour(): ErTourProgress {
  try {
    const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}') as Partial<ErTourProgress>;
    return {
      done: Array.isArray(raw.done) ? ER_TOUR_STEPS.filter((s) => raw.done!.includes(s)) : [],
      dismissed: raw.dismissed === true,
    };
  } catch {
    return { done: [], dismissed: false };
  }
}

export function saveErTour(patch: Partial<ErTourProgress>): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...readErTour(), ...patch }));
  } catch {
    // Private mode or full storage: the guide still works for this session.
  }
}

/** What the current diagram (and open dialog) shows the user has already tried. */
export function detectErTourSteps(
  model: SemanticModel | null | undefined,
  view: DiagramView | null | undefined,
  activeModal: string | null,
): ErTourStep[] {
  if (!model || !view) return [];
  const onDiagram = new Set(view.nodes.map((n) => n.elementId));
  const entities = Object.values(model.erEntities ?? {}).filter((e) => onDiagram.has(e.id));
  const participations = Object.values(model.relations ?? {}).filter(
    (r) => r.kind === 'ER_PARTICIPATION' && onDiagram.has(r.sourceId),
  );

  const checks: Record<ErTourStep, boolean> = {
    entities: entities.length >= 2,
    key: entities.some((e) => e.attributeIds.some((id) => model.erAttributes?.[id]?.isKey)),
    relate: participations.some((p) => participations.some((q) => q.id !== p.id && q.sourceId === p.sourceId)),
    cardinality: activeModal === 'er-participation-props' || activeModal === 'er-relationship-props',
    notation: view.erNotation === 'CROWS_FOOT',
    export: activeModal === 'export-modal',
  };
  return ER_TOUR_STEPS.filter((s) => checks[s]);
}
