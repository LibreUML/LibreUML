/** Entity-relationship elements. The rules live in erModelOps. */
import type { ErCardinality, IRErAttribute, IRErEntity, IRErRelationship } from '../../core/domain/vfs/vfs.types';
import {
  applyCreateErEntity,
  applyUpdateErEntity,
  applyDeleteErEntity,
  applyCreateErRelationship,
  applyUpdateErRelationship,
  applyDeleteErRelationship,
  applyAddErAttribute,
  applyUpdateErAttribute,
  applyDeleteErAttribute,
  applySetErAttributes,
  applyCreateErParticipation,
  applyUpdateErParticipation,
  type ErAttributeInput,
} from '../erModelOps';
import { newId, type OpsContext } from './context';

type NewEntity = Omit<IRErEntity, 'id' | 'kind' | 'attributeIds'> & { attributeIds?: string[] };
type NewRelationship = Omit<IRErRelationship, 'id' | 'kind' | 'attributeIds'> & { attributeIds?: string[] };

export function erOps({ commit, read }: OpsContext) {
  const entity = (id: string) => read()?.erEntities?.[id]?.name ?? id;
  const relationship = (id: string) => read()?.erRelationships?.[id]?.name ?? id;
  const attribute = (id: string) => read()?.erAttributes?.[id]?.name ?? id;

  return {
    createErEntity: (data: NewEntity): string => {
      const id = newId();
      commit(`Create Entity: ${data.name}`, (model) => applyCreateErEntity(model, id, data));
      return id;
    },
    updateErEntity: (id: string, patch: Partial<IRErEntity>) => {
      commit(`Update Entity: ${entity(id)}`, (model) => applyUpdateErEntity(model, id, patch));
    },
    /** Cascades: attributes and participations go with it. */
    deleteErEntity: (id: string) => {
      commit(`Delete Entity: ${entity(id)}`, (model) => applyDeleteErEntity(model, id));
    },

    createErRelationship: (data: NewRelationship): string => {
      const id = newId();
      commit(`Create Relationship: ${data.name}`, (model) => applyCreateErRelationship(model, id, data));
      return id;
    },
    updateErRelationship: (id: string, patch: Partial<IRErRelationship>) => {
      commit(`Update Relationship: ${relationship(id)}`, (model) => applyUpdateErRelationship(model, id, patch));
    },
    /** Cascades: attributes and participations go with it; entities survive. */
    deleteErRelationship: (id: string) => {
      commit(`Delete Relationship: ${relationship(id)}`, (model) => applyDeleteErRelationship(model, id));
    },

    addErAttribute: (ownerId: string, data: Omit<IRErAttribute, 'id' | 'kind'>): string => {
      const id = newId();
      commit(`Add Attribute: ${data.name}`, (model) => applyAddErAttribute(model, ownerId, id, data));
      return id;
    },
    updateErAttribute: (id: string, patch: Partial<IRErAttribute>) => {
      commit(`Update Attribute: ${attribute(id)}`, (model) => applyUpdateErAttribute(model, id, patch));
    },
    /** Cascades into sub-attributes and removes the slot in the owner. */
    deleteErAttribute: (id: string) => {
      commit(`Delete Attribute: ${attribute(id)}`, (model) => applyDeleteErAttribute(model, id));
    },
    setErAttributes: (ownerId: string, attrs: ErAttributeInput[]) => {
      commit('Edit Attributes', (model) => applySetErAttributes(model, ownerId, attrs, newId));
    },

    createErParticipation: (
      relationshipId: string,
      entityId: string,
      cardinality: ErCardinality,
      role?: string,
    ): string => {
      const id = newId();
      commit('Link Entity', (model) =>
        applyCreateErParticipation(model, id, relationshipId, entityId, cardinality, role));
      return id;
    },
    setErParticipation: (id: string, patch: { cardinality?: ErCardinality; role?: string }) => {
      commit('Edit Participation', (model) => applyUpdateErParticipation(model, id, patch));
    },
  };
}
