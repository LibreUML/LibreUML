import { useState } from 'react';

/**
 * Refills local state when what it was copied from changes — when a dialog
 * opens, or moves to another element. It happens during render, so the previous
 * values are never painted, which an effect cannot promise.
 *
 * `deps` compare like an effect's and must not be rebuilt on every render.
 * `reset` may only read and set this component's own state: it runs in render.
 */
export function useResetOn(deps: readonly unknown[], reset: () => void): void {
  const [seen, setSeen] = useState<readonly unknown[] | null>(null);
  const changed = seen === null || deps.some((dep, i) => !Object.is(dep, seen[i]));
  if (!changed) return;
  setSeen(deps);
  reset();
}
