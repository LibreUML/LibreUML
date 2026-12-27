/**
 * What is exported and read back exports the same file again, for a diagram of
 * each kind that uses every element and option there is.
 */
import { describe, expect, it } from 'vitest';
import type { DiagramType, DiagramView, SemanticModel } from '../../../../core/domain/vfs/vfs.types';
import { XMI_SAMPLES } from '../../../__tests__/xmiSamples';
import { buildXmi } from '../../exportXmi';
import { readXmi, type XmiContents } from '../readXmi';

/** The lines of a file, in no order: elements can come back in another. */
const lines = (xmi: string) => xmi.split('\n').map((l) => l.trim()).sort();

function rebuilt({ model, diagrams, drawnIn, name }: XmiContents, modelId: string): string {
  const [diagram] = diagrams;
  const view = {
    diagramId: 'd',
    nodes: [
      ...diagram.elementIds.map((elementId, x) => ({ id: `vn-${elementId}`, elementId, x, y: 0, ...(drawnIn.has(elementId) ? { parentPackageId: `vn-${drawnIn.get(elementId)}` } : {}) })),
      ...diagram.notes.map((note, i) => ({ id: i === 0 ? 'note' : `note${i}`, elementId: '', x: 0, y: 0, content: note.text })),
    ],
    edges: Object.keys(model.relations).map((relationId) => ({ id: `ve-${relationId}`, relationId, waypoints: [] })),
  } as DiagramView;
  return buildXmi(diagram.type as DiagramType, { ...model, id: modelId } as SemanticModel, view, name);
}

describe.each(Object.entries(XMI_SAMPLES))('a %s diagram, exported and read', (_, build) => {
  const xmi = build();
  const contents = readXmi(xmi, '');

  it('exports the same again', () => {
    expect(lines(rebuilt(contents, 'shop'))).toEqual(lines(xmi));
  });

  it('leaves nothing unread', () => {
    expect(Object.fromEntries(contents.unread)).toEqual({});
  });

  it('is one diagram', () => {
    expect(contents.diagrams).toHaveLength(1);
  });
});
