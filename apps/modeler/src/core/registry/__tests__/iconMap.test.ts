import { describe, it, expect } from 'vitest';
import { iconMap } from '../icon-map';
import { diagramRegistry } from '../diagram-registry';

describe('palette icons', () => {
  it('every tool with a lucide name has its icon', () => {
    const missing = Object.values(diagramRegistry)
      .flatMap((r) => [...r.tools.nodes, ...r.tools.edges, ...(r.tools.fragments ?? []), ...(r.tools.structure ?? [])])
      .map((tool) => tool.icon)
      // Lowercase names belong to tools drawn without an icon component.
      .filter((icon) => /^[A-Z]/.test(icon) && !iconMap[icon]);
    expect([...new Set(missing)]).toEqual([]);
  });
});
