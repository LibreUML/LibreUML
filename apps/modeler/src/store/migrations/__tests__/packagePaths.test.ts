/** Files saved before a package was its path keep saying what they said. */
import { describe, expect, it } from 'vitest';
import type { DiagramView, SemanticModel, ViewNode } from '../../../core/domain/vfs/vfs.types';
import { packagePaths } from '../../../core/domain/vfs/packages';
import { migrateModel, CURRENT_SCHEMA_VERSION } from '../schema';

type Old = { packages?: Record<string, object>; classes?: Record<string, object>; relations?: Record<string, object>; packageNames?: string[] };
const old = ({ packages = {}, classes = {}, relations = {}, packageNames = [] }: Old): SemanticModel => ({
  id: 'm', name: 'M', version: '1.0.0', schemaVersion: 1, createdAt: 1, updatedAt: 1,
  packages: Object.fromEntries(Object.entries(packages).map(([id, p]) => [id, {
    id, kind: 'PACKAGE', packageIds: [], classIds: [], interfaceIds: [], enumIds: [], dataTypeIds: [], ...p,
  }])),
  classes: Object.fromEntries(Object.entries(classes).map(([id, c]) => [id, {
    id, kind: 'CLASS', name: id, attributeIds: [], operationIds: [], ...c,
  }])),
  interfaces: {}, enums: {}, dataTypes: {}, attributes: {}, operations: {}, relations, packageNames,
}) as unknown as SemanticModel;
const drawing = (...nodes: [elementId: string, inside?: string][]): DiagramView => ({
  diagramId: 'd', edges: [],
  nodes: nodes.map(([elementId, inside]) => ({
    id: `v-${elementId}`, elementId, x: 10, y: 10, parentPackageId: inside ? `v-${inside}` : null,
  })) as ViewNode[],
});
const homes = (model: SemanticModel) => Object.fromEntries(Object.values(model.classes).map((c) => [c.id, c.packageName]));

describe('packages of a file from before', () => {
  it('get their path from what they were drawn in', () => {
    const model = old({
      packages: { a: { name: 'shop' }, b: { name: 'sales' }, c: { name: 'shop.sales.tax' } },
      classes: { Order: { packageName: 'shop.sales', packageId: 'b' }, Rate: { packageId: 'c' } },
    });
    const view = drawing(['a'], ['b', 'a'], ['c', 'b'], ['Order', 'b'], ['Rate', 'c']);
    migrateModel(model, [view]);

    expect(packagePaths(model)).toEqual(['shop', 'shop.sales', 'shop.sales.tax']);
    expect(homes(model)).toEqual({ Order: 'shop.sales', Rate: 'shop.sales.tax' });
    // The drawing did not change.
    expect(view).toEqual(drawing(['a'], ['b', 'a'], ['c', 'b'], ['Order', 'b'], ['Rate', 'c']));
    expect(model.schemaVersion).toBe(CURRENT_SCHEMA_VERSION);
    expect(JSON.stringify(model)).not.toMatch(/packageIds|classIds|packageId"|packageNames/);
  });

  it('are found by members that were given every whole name around them, joined', () => {
    const model = old({
      packages: { a: { name: 'shop' }, b: { name: 'shop.sales' } },
      classes: { Order: { packageName: 'shop.shop.sales' } },
    });
    migrateModel(model, [drawing(['a'], ['b', 'a'], ['Order', 'b'])]);
    expect(packagePaths(model)).toEqual(['shop', 'shop.sales']);
    expect(homes(model)).toEqual({ Order: 'shop.sales' });
  });

  it('drawn alone under their last part are the ones their members name', () => {
    const model = old({ packages: { b: { name: 'sales' } }, classes: { Order: { packageName: 'shop.sales' } } });
    migrateModel(model, [drawing(['b'], ['Order', 'b'])]);
    expect(packagePaths(model)).toEqual(['shop', 'shop.sales']);
    expect(model.packages.b.name).toBe('shop.sales');
  });

  it('that were only names in a list become packages', () => {
    const model = old({ packageNames: ['empty.inside', 'shop'], classes: { Order: { packageName: 'shop' } } });
    migrateModel(model);
    expect(packagePaths(model)).toEqual(['empty', 'empty.inside', 'shop']);
  });

  it('that were stored twice become one, with the lines and drawings of both', () => {
    const model = old({
      packages: { a: { name: 'shop' }, twin: { name: 'shop' }, b: { name: 'store' } },
      relations: { r: { id: 'r', kind: 'DEPENDENCY', sourceId: 'twin', targetId: 'b' } },
    });
    const other = drawing(['twin'], ['b']);
    migrateModel(model, [drawing(['a']), other]);
    expect(Object.keys(model.packages).sort()).toEqual(['a', 'b']);
    expect(model.relations.r.sourceId).toBe('a');
    expect(other.nodes.map((n) => n.elementId)).toEqual(['a', 'b']);
  });

  it('are left alone once they are paths', () => {
    const model = old({ packages: { a: { name: 'shop' }, b: { name: 'sales' } } });
    const views = [drawing(['a'], ['b', 'a'])];
    migrateModel(model, views);
    const once = structuredClone(model);
    migrateModel(model, views);
    expect(model).toEqual(once);
  });
});
