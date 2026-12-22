import { describe, expect, it } from 'vitest';
import { dataFormatsFor } from '../exportFormats';

describe('dataFormatsFor', () => {
  it('offers only images for architecture diagrams', () => {
    expect(dataFormatsFor('ARCHITECTURE_DIAGRAM')).toEqual([]);
  });

  it('offers SQL instead of XMI for ER, and XMI for the UML ones', () => {
    expect(dataFormatsFor('ER_DIAGRAM')).toEqual(['sql', 'json']);
    expect(dataFormatsFor('CLASS_DIAGRAM')).toEqual(['xmi', 'json']);
    expect(dataFormatsFor(undefined)).toEqual(['xmi', 'json']);
  });
});
