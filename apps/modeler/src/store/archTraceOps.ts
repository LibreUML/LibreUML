/**
 * Traces from the architecture to the rest of the model: which use cases an
 * element serves and which classes or interfaces make it up. By id, never by
 * name, and cleared when the target is deleted (ADR-0010).
 */
import type { SemanticModel } from '../core/domain/vfs/vfs.types';

const TRACEABLE = ['useCases', 'classes', 'interfaces'] as const;

export interface TraceTarget {
  id: string;
  name: string;
  kind: (typeof TRACEABLE)[number];
}

export function traceTargets(model: SemanticModel | null | undefined): TraceTarget[] {
  return TRACEABLE.flatMap((kind) =>
    Object.values(model?.[kind] ?? {})
      .filter((e) => e.name?.trim())
      .map((e) => ({ id: e.id, name: e.name, kind }))
      .sort((a, b) => a.name.localeCompare(b.name)),
  );
}

/** What in the architecture can point at the rest of the model. */
function traced(model: SemanticModel): { id: string; name: string; traces?: string[] }[] {
  return [...Object.values(model.archElements ?? {}), ...Object.values(model.archScenarios ?? {})];
}

/** Drops every trace to a deleted element. Call inside the deletion's own undo step. */
export function clearArchTraces(model: SemanticModel, deletedId: string): void {
  for (const element of traced(model)) {
    if (!element.traces?.includes(deletedId)) continue;
    const left = element.traces.filter((id) => id !== deletedId);
    if (left.length > 0) element.traces = left;
    else delete element.traces;
  }
}

/** Elements whose traces point at nothing: a safety net for any deletion that skipped the cascade. */
export function danglingTraces(model: SemanticModel): { elementId: string; name: string; count: number }[] {
  const exists = (id: string) => TRACEABLE.some((kind) => !!model[kind]?.[id]);
  return traced(model).flatMap((e) => {
    const count = (e.traces ?? []).filter((id) => !exists(id)).length;
    return count > 0 ? [{ elementId: e.id, name: e.name, count }] : [];
  });
}
