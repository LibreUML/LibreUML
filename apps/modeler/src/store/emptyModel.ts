/** A model with nothing in it, in the current format. */
import type { SemanticModel } from '../core/domain/vfs/vfs.types';
import { CURRENT_SCHEMA_VERSION } from './migrations/schema';

export function emptyModel(name = 'Domain Model', id: string = crypto.randomUUID()): SemanticModel {
  const now = Date.now();
  return {
    id, name, version: '1.0.0', schemaVersion: CURRENT_SCHEMA_VERSION,
    packages: {}, classes: {}, interfaces: {}, enums: {}, dataTypes: {},
    attributes: {}, operations: {}, actors: {}, useCases: {}, activityNodes: {},
    objectInstances: {}, components: {}, nodes: {}, artifacts: {}, lifelines: {}, messages: {},
    activations: {}, interactionFragments: {}, stateInvariants: {}, interactionUses: {}, gates: {},
    generalOrderings: {}, timeConstraints: {}, coregions: {}, continuations: {}, relations: {},
    createdAt: now, updatedAt: now,
  };
}

/** The model a loose file starts with. */
export const emptyFileModel = (fileName: string): SemanticModel => emptyModel(`${fileName} (standalone)`);
