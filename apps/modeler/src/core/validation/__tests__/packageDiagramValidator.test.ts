import { beforeAll, describe, expect, it } from 'vitest';
import i18n from '../../../i18n/config';
import type { SemanticModel } from '../../domain/vfs/vfs.types';
import { packageCircles, packageDiagramValidator, packageLineRefusal } from '../package-diagram.validator';

const model = (...lines: [from: string, kind: string, to: string][]) => ({
  packages: Object.fromEntries(['a', 'b', 'c', 'a.x'].map((id) => [id, { id, kind: 'PACKAGE', name: id }])),
  relations: Object.fromEntries(lines.map(([sourceId, kind, targetId], i) => [`r${i}`, { id: `r${i}`, kind, sourceId, targetId }])),
}) as unknown as SemanticModel;
const check = (m: SemanticModel, shown = ['a', 'b', 'c', 'a.x']) => packageDiagramValidator.validatePackages(shown, m);

describe('rules between packages', () => {
  beforeAll(async () => { await i18n.changeLanguage('en'); });

  it('finds each circle once, by its shortest way back', () => {
    const line = (sourceId: string, targetId: string) => ({ sourceId, targetId });
    expect(packageCircles([line('a', 'b'), line('b', 'c'), line('c', 'a'), line('b', 'a')])).toEqual([['a', 'b', 'a'], ['c', 'a', 'b', 'c']]);
    expect(packageCircles([line('a', 'b'), line('b', 'c'), line('a', 'c')])).toEqual([]);
    expect(packageCircles([line('a', 'a')])).toEqual([]);
  });

  it('warns about packages that need each other, whatever the kind of line', () => {
    const m = model(['a', 'DEPENDENCY', 'b'], ['b', 'PACKAGE_IMPORT', 'c'], ['c', 'PACKAGE_ACCESS', 'a']);
    expect(check(m)).toEqual({ isValid: true, errors: [], warnings: ['Packages depend on each other in a circle: a → b → c → a'] });
    // What a diagram does not show is not its problem.
    expect(check(m, ['a', 'b']).warnings).toEqual([]);
  });

  it('refuses merges in a circle, or between a package and its insides', () => {
    expect(check(model(['a', 'PACKAGE_MERGE', 'b'], ['b', 'PACKAGE_MERGE', 'a']))).toMatchObject({
      isValid: false, errors: ['Package merges cannot form a circle: a → b → a'], warnings: [],
    });
    const m = model();
    expect(packageLineRefusal(m, 'a', 'a.x', 'PACKAGE_MERGE')).toBe('mergeInside');
    expect(packageLineRefusal(m, 'a.x', 'a', 'PACKAGE_MERGE')).toBe('mergeInside');
    expect(packageLineRefusal(m, 'a', 'a.x', 'PACKAGE_IMPORT')).toBeUndefined();
    expect(packageLineRefusal(m, 'a', 'a', 'DEPENDENCY')).toBe('self');
  });
});
