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
    CONTAINER: { parents: ['SYSTEM'], canBeExternal: false, technologyExpected: true, runsOnItsOwn: true },
    COMPONENT: { parents: ['CONTAINER'], canBeExternal: false, technologyExpected: true },
  },
  relationTypes: {
    // One kind of relation in C4: "uses", always with a verb.
    USES: { pairs: [['*', '*']] },
  },
  levels: {
    // The system landscape: every person and system, with no one of them at the
    // centre. The stored name predates the context of a single system.
    CONTEXT: {
      scopeType: null,
      memberTypes: ['PERSON', 'SYSTEM'],
      neighbourTypes: [],
    },
    // One system and who talks to it, its insides out of sight.
    SYSTEM_CONTEXT: {
      scopeType: 'SYSTEM',
      memberTypes: [],
      neighbourTypes: ['PERSON', 'SYSTEM'],
      focus: true,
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
    // One scenario told as numbered messages between whoever takes part.
    DYNAMIC: {
      scopeType: null,
      memberTypes: ['PERSON', 'SYSTEM', 'CONTAINER', 'COMPONENT'],
      neighbourTypes: [],
      scenario: true,
      // Parts are born inside their whole, on the level that shows it.
      creates: ['PERSON', 'SYSTEM'],
    },
  },
  rules: {
    forbidHierarchicalRelations: true,
    labelRequired: true,
    externalIsAtomic: true,
    descriptionExpected: true,
    vagueLabels: [
      'uses', 'use', 'connects', 'connects to', 'depends on', 'interacts with',
      'usa', 'utiliza', 'conecta', 'conecta con', 'se conecta a', 'se conecta con', 'depende de', 'interactúa con',
    ],
  },
};
