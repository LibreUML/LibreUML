import type { RelationKind } from '../../core/domain/vfs/vfs.types';

/**
 * Palette connection mode → the `RelationKind` persisted on the IR.
 *
 * This lived in two copies, one in `useConnectionDraw` (which decides whether a
 * drag is legal) and one in `useCanvasEventHandlers` (which creates the
 * relation). Two copies of the same table is one bug away from the draw path
 * and the create path disagreeing about what the user is drawing, so it lives
 * here now and both import it.
 */
export const TOOL_TO_RELATION_KIND: Record<string, RelationKind> = {
  ASSOCIATION:    'ASSOCIATION',
  INHERITANCE:    'GENERALIZATION',
  IMPLEMENTATION: 'REALIZATION',
  DEPENDENCY:     'DEPENDENCY',
  AGGREGATION:    'AGGREGATION',
  COMPOSITION:    'COMPOSITION',
  GENERALIZATION: 'GENERALIZATION',
  INCLUDE:        'INCLUDE',
  EXTEND:         'EXTEND',
  PACKAGE_IMPORT: 'PACKAGE_IMPORT',
  PACKAGE_MERGE:  'PACKAGE_MERGE',
  PACKAGE_ACCESS: 'PACKAGE_ACCESS',
  // Activity diagrams (A1)
  CONTROL_FLOW:   'CONTROL_FLOW',
  OBJECT_FLOW:    'OBJECT_FLOW',
  // Activity diagrams (v1.1)
  EXCEPTION_HANDLER: 'EXCEPTION_HANDLER',
  // State machines
  TRANSITION: 'TRANSITION',
  // Component diagrams: an interface is required through a usage
  USAGE: 'USAGE',
  // Deployment diagrams
  DEPLOYMENT: 'DEPLOYMENT',
  MANIFESTATION: 'MANIFESTATION',
  // ER diagrams
  ER_PARTICIPATION: 'ER_PARTICIPATION',
  // «Relacionar»: entity → entity creates the relationship + 2 participations (erCommands).
  ER_RELATE: 'ER_PARTICIPATION',
};

/**
 * What a line with a package at an end is, given the tool picked: «import»,
 * «access» and «merge» only join two packages, and those are joined by nothing
 * but them and a plain dependency.
 */
export function packageLineKind(picked: RelationKind | undefined, bothPackages: boolean): RelationKind | undefined {
  const forPackages = !!picked?.startsWith('PACKAGE_');
  if (bothPackages) return forPackages ? picked : 'DEPENDENCY';
  return forPackages ? 'DEPENDENCY' : undefined;
}
