import type { Viewpoint } from '../types';

/**
 * The C4 viewpoint: people and software systems, then the containers of a
 * system, then the components of a container. Pure data — a new viewpoint is
 * written the same way, with no change to the core.
 *
 * C4 is Simon Brown's model for describing software architecture; the names of
 * the levels follow it.
 */
export const C4_VIEWPOINT: Viewpoint = {
  id: 'C4',
  elementTypes: {
    PERSON: { parents: [null], canBeExternal: true },
    SYSTEM: { parents: [null], canBeExternal: true },
    CONTAINER: { parents: ['SYSTEM'], canBeExternal: false },
    COMPONENT: { parents: ['CONTAINER'], canBeExternal: false },
  },
  relationTypes: {
    // One kind of relation in C4: "uses", always with a verb.
    USES: { pairs: [['*', '*']] },
  },
  levels: {
    CONTEXT: {
      scopeType: null,
      memberTypes: ['PERSON', 'SYSTEM'],
      neighbourTypes: [],
    },
    CONTAINER: {
      scopeType: 'SYSTEM',
      memberTypes: ['CONTAINER'],
      neighbourTypes: ['PERSON', 'SYSTEM'],
    },
    COMPONENT: {
      scopeType: 'CONTAINER',
      memberTypes: ['COMPONENT'],
      neighbourTypes: ['PERSON', 'SYSTEM', 'CONTAINER'],
    },
  },
  rules: {
    forbidHierarchicalRelations: true,
    labelRequired: true,
    externalIsAtomic: true,
  },
};
