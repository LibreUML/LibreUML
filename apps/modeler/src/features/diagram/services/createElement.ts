/**
 * The model element behind a node created from a diagram's menu, named after
 * the ones the model already has.
 */
import { getNextVFSName } from '../../../canvas/hooks/dropConfig';
import type { SemanticModel } from '../../../core/domain/vfs/vfs.types';
import type { ModelOperations } from '../../../store/modelOps';

export type CreatableKind =
  | 'CLASS'
  | 'ABSTRACT_CLASS'
  | 'INTERFACE'
  | 'ENUM'
  | 'ACTOR'
  | 'USE_CASE'
  | 'SYSTEM_BOUNDARY'
  | 'UC_MODULE'
  | 'DOMAIN_ENTITY'
  | 'ER_ENTITY'
  | 'ER_RELATIONSHIP';

/**
 * @param isExternal marks elements of a file brought from outside the project;
 *   actors, use cases and domain entities have no such mark.
 * @returns the id of the new element
 */
export function createModelElement(
  kind: CreatableKind,
  ops: ModelOperations,
  model: SemanticModel,
  isExternal = false,
): string {
  const next = (records: Record<string, { name: string }> | undefined, prefix: string) =>
    getNextVFSName(Object.values(records ?? {}).map((r) => r.name), prefix);
  const classes = (abstract: boolean) =>
    Object.fromEntries(Object.entries(model.classes).filter(([, c]) => !!c.isAbstract === abstract));
  const mark = isExternal ? { isExternal: true } : {};

  switch (kind) {
    case 'CLASS':
      return ops.createClass({ name: next(classes(false), 'Class'), attributeIds: [], operationIds: [], ...mark });
    case 'ABSTRACT_CLASS':
      return ops.createAbstractClass({ name: next(classes(true), 'Abstract'), attributeIds: [], operationIds: [], ...mark });
    case 'INTERFACE':
      return ops.createInterface({ name: next(model.interfaces, 'Interface'), operationIds: [], ...mark });
    case 'ENUM':
      return ops.createEnum({ name: next(model.enums, 'Enum'), literals: [], ...mark });
    case 'ACTOR':
      return ops.createActor({ name: next(model.actors, 'Actor') });
    case 'USE_CASE':
      return ops.createUseCase({ name: next(model.useCases, 'UseCase'), extensionPoints: [] });
    case 'SYSTEM_BOUNDARY':
      return ops.createSystemBoundary({ name: next(model.systemBoundaries, 'System') });
    case 'UC_MODULE':
      return ops.createUCModule({ name: next(model.ucModules, 'Module') });
    case 'DOMAIN_ENTITY':
      return ops.createDomainEntity({ name: next(model.domainEntities, 'Entity'), attributeIds: [] });
    case 'ER_ENTITY':
      return ops.createErEntity({ name: next(model.erEntities, 'Entity'), ...mark });
    case 'ER_RELATIONSHIP':
      return ops.createErRelationship({ name: next(model.erRelationships, 'Relationship'), ...mark });
  }
}
