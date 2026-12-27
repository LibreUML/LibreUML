import { expect, it } from 'vitest';
import { packageLineKind } from '../relationKinds';

it.each([
  ['PACKAGE_MERGE', true, 'PACKAGE_MERGE'],
  ['ASSOCIATION', true, 'DEPENDENCY'],
  [undefined, true, 'DEPENDENCY'],
  ['PACKAGE_IMPORT', false, 'DEPENDENCY'],
  ['ASSOCIATION', false, undefined],
] as const)('with %s picked, between packages: %s, a line is %s', (picked, both, kind) => {
  expect(packageLineKind(picked, both)).toBe(kind);
});
