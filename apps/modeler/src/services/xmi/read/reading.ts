/** What the readers of each part of a file share. */
import type { IRElement, RelationKind, SemanticModel } from '../../../core/domain/vfs/vfs.types';
import type { XmiFile } from './document';

export interface Reading {
  file: XmiFile;
  /** Filled as the file is read, with the ids of the file. */
  model: SemanticModel;
  /** Use cases, actors and modules → the boundary or module they are drawn in. */
  drawnIn: Map<string, string>;
}

/** The part every element has: its id, name, documentation and stereotypes. */
export function named({ file }: Reading, el: Element): Pick<IRElement, 'id' | 'name' | 'documentation' | 'stereotypes'> {
  file.take(el);
  const id = file.idOf(el);
  // A comment inside an element and about it is its documentation.
  const documentation = file.children(el, 'ownedComment')
    .filter((c) => file.ref(c, 'annotatedElement') === id).map((c) => file.text(file.take(c))).join('\n');
  const stereotypes = file.stereotypesOf(el);
  return {
    id, name: (el.getAttribute('name') ?? '').trim(),
    ...(documentation ? { documentation } : {}), ...(stereotypes.length > 0 ? { stereotypes } : {}),
  };
}

const COLLECTIONS = [
  'classes', 'interfaces', 'enums', 'dataTypes', 'packages', 'actors', 'useCases', 'systemBoundaries', 'domainEntities',
  'objectInstances', 'components', 'nodes', 'artifacts', 'stateVertices', 'activityNodes',
] as const;

/** Whether a line can end there. */
export const isRead = (model: SemanticModel, id: string | undefined): id is string =>
  !!id && COLLECTIONS.some((all) => !!(model[all] as Record<string, unknown> | undefined)?.[id]);

export function relate(
  reading: Reading, el: Element, kind: RelationKind, sourceId: string | undefined, targetId: string | undefined,
  more: Record<string, unknown> = {},
): void {
  const { file, model } = reading;
  if (!isRead(model, sourceId) || !isRead(model, targetId)) return;
  const id = file.idOf(file.take(el));
  const name = el.getAttribute('name')?.trim();
  const given = Object.fromEntries(Object.entries(more).filter(([, value]) => value !== undefined && value !== ''));
  model.relations[id] = { id, kind, sourceId, targetId, ...(name ? { name } : {}), ...given };
}
