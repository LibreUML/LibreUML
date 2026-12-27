/**
 * Package diagrams in a real browser, on both surfaces: packages made, nested,
 * renamed and joined on the canvas, and what Problems says of them.
 */
import { test, expect, type Page } from '@playwright/test';
import { dragFromTo, nodeRect, waitClickable } from './fixtures';

type Harness = {
  loadArchitecture: (p: unknown, m: unknown, f: string) => void;
  setConnectionMode: (m: string) => void;
  stageTexts: () => string[];
  modelDump: (c: string) => Record<string, unknown> | null;
  projectDump: (c: string) => Record<string, unknown> | null;
};
type Pkg = { id: string; name: string };
type Line = { kind: string; sourceId: string; targetId: string };

async function seed(page: Page, standalone: boolean) {
  await page.goto('/__e2e');
  await page.waitForFunction(() => !!window.__libreumlE2E);
  await page.evaluate((own) => {
    const at = { createdAt: 1, updatedAt: 1 };
    const model = {
      id: 'm', name: 'M', version: '1.0.0', schemaVersion: 2, interfaces: {}, enums: {}, dataTypes: {},
      attributes: {}, operations: {}, actors: {}, useCases: {}, activityNodes: {}, objectInstances: {},
      nodes: {}, artifacts: {}, components: {}, relations: {},
      packages: Object.fromEntries([['shop', 'shop'], ['store', 'store'], ['tax', 'tax']].map(([id, name]) => [id, { id, kind: 'PACKAGE', name }])),
      classes: { order: { id: 'order', kind: 'CLASS', name: 'Order', packageName: 'shop', attributeIds: [], operationIds: [] } },
      ...at,
    };
    const file = {
      id: 'e2e-file', name: 'Layers', parentId: null, type: 'FILE', extension: '.luml', diagramType: 'PACKAGE_DIAGRAM',
      isExternal: false, standalone: own, ...(own ? { localModel: structuredClone(model) } : {}), ...at,
      content: {
        diagramId: 'e2e-file', edges: [],
        nodes: [
          { id: 'vn-shop', elementId: 'shop', x: 60, y: 60, width: 340, height: 320 },
          { id: 'vn-order', elementId: 'order', x: 30, y: 60, parentPackageId: 'vn-shop' },
          { id: 'vn-store', elementId: 'store', x: 520, y: 60 },
          { id: 'vn-tax', elementId: 'tax', x: 520, y: 260 },
        ],
      },
    };
    (window.__libreumlE2E as unknown as Harness).loadArchitecture(
      { id: 'p', projectName: 'P', version: '1.0.0', domainModelId: 'm', nodes: { 'e2e-file': file }, ...at }, model, 'e2e-file',
    );
  }, standalone);
  await waitClickable(page, 'vn-tax');
  await page.getByRole('button', { name: 'No thanks' }).click().catch(() => {});
}

/** On the tab of a package, clear of its arrow. */
const tab = async (page: Page, id: string) => {
  const r = (await nodeRect(page, id))!;
  return { x: r.x + 14, y: r.y + 12 };
};
const texts = (page: Page) => page.evaluate(() => (window.__libreumlE2E as unknown as Harness).stageTexts());

for (const standalone of [true, false]) {
  test.describe(`Packages — ${standalone ? 'standalone file' : 'project model'}`, () => {
    test.beforeEach(({ page }) => seed(page, standalone));

    const dump = <T>(page: Page, collection: string) => page.evaluate(
      ([c, own]) => {
        const h = window.__libreumlE2E as unknown as Harness;
        return Object.values((own ? h.modelDump(c as string) : h.projectDump(c as string)) ?? {});
      },
      [collection, standalone] as const,
    ) as Promise<T[]>;
    const paths = async (page: Page) => (await dump<Pkg>(page, 'packages')).map((p) => p.name).sort();
    const home = async (page: Page) => (await dump<{ packageName?: string }>(page, 'classes'))[0].packageName;
    const connect = async (page: Page, mode: string, from: string, to: string) => {
      await page.evaluate((m) => (window.__libreumlE2E as unknown as Harness).setConnectionMode(m), mode);
      const [a, b] = [(await nodeRect(page, from))!, (await nodeRect(page, to))!];
      await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
      await dragFromTo(page, { x: a.x + a.width - 3, y: a.y + a.height / 2 }, { x: b.x + b.width / 2, y: b.y + b.height - 12 });
    };

    test('a package dropped on another is born in it, in one step', async ({ page }) => {
      const r = (await nodeRect(page, 'vn-shop'))!;
      const at = { x: r.x + r.width - 60, y: r.y + r.height - 40 };
      await page.evaluate(({ x, y }) => {
        const data = new DataTransfer();
        data.setData('application/libreuml-node', 'package');
        const init = { bubbles: true, cancelable: true, clientX: x, clientY: y, dataTransfer: data };
        const target = document.elementFromPoint(x, y)!;
        target.dispatchEvent(new DragEvent('dragover', init));
        target.dispatchEvent(new DragEvent('drop', init));
      }, at);
      await expect.poll(() => paths(page)).toEqual(['shop', 'shop.Package 1', 'store', 'tax']);
      // Inside, it only says its own name.
      await expect.poll(() => texts(page)).toContain('Package 1');
      await page.keyboard.press('Control+z');
      await expect.poll(() => paths(page)).toEqual(['shop', 'store', 'tax']);
    });

    test('dragged into another it moves there with what it holds, and says its new place', async ({ page }) => {
      const from = await tab(page, 'vn-shop');
      const target = (await nodeRect(page, 'vn-store'))!;
      const own = (await nodeRect(page, 'vn-shop'))!;
      // Its middle has to land on the other.
      await dragFromTo(page, from, {
        x: from.x + target.x + target.width / 2 - (own.x + own.width / 2),
        y: from.y + target.y + target.height / 2 - (own.y + own.height / 2),
      });
      await expect.poll(() => paths(page)).toEqual(['store', 'store.shop', 'tax']);
      await expect.poll(() => home(page)).toBe('store.shop');
      await page.screenshot({ path: `test-results/package-nested-${standalone ? 'file' : 'project'}.png` });
      await page.keyboard.press('Control+z');
      await expect.poll(() => paths(page)).toEqual(['shop', 'store', 'tax']);
      await expect.poll(() => home(page)).toBe('shop');
    });

    test('a double click renames it everywhere; a name that is taken is refused', async ({ page }) => {
      const rename = async (id: string, name: string) => {
        const at = await tab(page, id);
        await page.mouse.dblclick(at.x, at.y);
        await page.locator('input:focus, textarea:focus').fill(name);
        await page.keyboard.press('Enter');
      };
      await rename('vn-shop', 'sales');
      await expect.poll(() => home(page)).toBe('sales');
      await expect.poll(() => texts(page)).toContain('sales');
      await rename('vn-shop', 'store');
      await expect(page.getByText('Package "store" already exists')).toBeVisible();
      expect(await paths(page)).toEqual(['sales', 'store', 'tax']);
    });

    test('lines say what they were picked to be, and circles are a problem', async ({ page }) => {
      const lines = async () => (await dump<Line>(page, 'relations')).map((l) => `${l.sourceId} ${l.kind} ${l.targetId}`).sort();
      await connect(page, 'PACKAGE_IMPORT', 'vn-shop', 'vn-store');
      await expect.poll(lines).toEqual(['shop PACKAGE_IMPORT store']);
      await connect(page, 'ASSOCIATION', 'vn-tax', 'vn-shop');
      await connect(page, 'DEPENDENCY', 'vn-store', 'vn-tax');
      await expect.poll(lines).toEqual(['shop PACKAGE_IMPORT store', 'store DEPENDENCY tax', 'tax DEPENDENCY shop']);
      await expect.poll(() => texts(page)).toContain('«import»');

      await page.getByRole('button', { name: 'Show Bottom Panel' }).click();
      await page.getByRole('button', { name: /^Problems/ }).click();
      await expect(page.getByText(/Packages depend on each other in a circle: shop → store → tax → shop/)).toBeVisible();
      await page.screenshot({ path: `test-results/package-diagram-${standalone ? 'file' : 'project'}.png` });
    });
  });
}
