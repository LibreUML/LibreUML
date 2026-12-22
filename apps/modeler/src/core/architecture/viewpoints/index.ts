import type { Viewpoint } from '../types';
import { C4_VIEWPOINT } from './c4';

/**
 * The viewpoints the product ships. Adding one is adding an entry here and a
 * data file next to `c4.ts`; the repository, projection and validation read
 * whatever this returns.
 */
const BUILT_IN: readonly Viewpoint[] = [C4_VIEWPOINT];

const registry = new Map<string, Viewpoint>(BUILT_IN.map((v) => [v.id, v]));

export function getViewpoint(id: string): Viewpoint | undefined {
  return registry.get(id);
}

export function listViewpoints(): Viewpoint[] {
  return [...registry.values()];
}

export { C4_VIEWPOINT };
