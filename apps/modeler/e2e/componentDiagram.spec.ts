/**
 * Component diagrams in a real browser, on both surfaces: components, the balls
 * of their interfaces, the lines that provide and require them, and parts.
 */
import { test, expect, type Page } from '@playwright/test';
import { dragFromTo, getView, nodeRect, waitClickable } from './fixtures';

type Harness = {
  loadArchitecture: (p: unknown, m: unknown, f: string) => void;
  setConnectionMode: (m: string) => void;
  stageTexts: () => string[];
  modelDump: (c: string) => Record<string, unknown> | null;
  projectDump: (c: string) => Record<string, unknown> | null;
};
type Component = { id: string; name: string; parentComponentId?: string };
type Line = { id: string; kind: string; sourceId: string; targetId: string };

async function seed(page: Page, standalone: boolean) {
  await page.goto('/__e2e');
  await page.waitForFunction(() => !!window.__libreumlE2E);
  await page.evaluate((own) => {
    const at = { createdAt: 1, updatedAt: 1 };
    const component = (id: string, name: string) =>
      [id, { id, kind: 'COMPONENT', name, providedInterfaces: [], requiredInterfaces: [] }];
    const model = {
      id: 'm', name: 'M', version: '1.0.0', packages: {}, classes: {}, enums: {}, dataTypes: {},
      attributes: {}, operations: {}, actors: {}, useCases: {}, activityNodes: {}, objectInstances: {},
      nodes: {}, artifacts: {}, relations: {},
      interfaces: { pay: { id: 'pay', kind: 'INTERFACE', name: 'Payments', operationIds: [] } },
      components: Object.fromEntries([component('orders', 'Orders'), component('billing', 'Billing'), component('shop', 'Shop')]),
      ...at,
    };
    const file = {
      id: 'e2e-file', name: 'Components', parentId: null, type: 'FILE', extension: '.luml', diagramType: 'COMPONENT_DIAGRAM',
      isExternal: false, standalone: own, ...(own ? { localModel: structuredClone(model) } : {}), ...at,
      content: {
        diagramId: 'e2e-file', edges: [],
        nodes: [
          { id: 'vn-orders', elementId: 'orders', x: 80, y: 140 },
          { id: 'vn-pay', elementId: 'pay', x: 380, y: 150 },
          { id: 'vn-billing', elementId: 'billing', x: 620, y: 140 },
          { id: 'vn-shop', elementId: 'shop', x: 120, y: 340, width: 360, height: 180 },
        ],
      },
    };
    (window.__libreumlE2E as unknown as Harness).loadArchitecture(
      { id: 'p', projectName: 'P', version: '1.0.0', domainModelId: 'm', nodes: { 'e2e-file': file }, ...at }, model, 'e2e-file',
    );
  }, standalone);
  await waitClickable(page, 'vn-orders');
  await page.getByRole('button', { name: 'No thanks' }).click().catch(() => {});
}

const middle = async (page: Page, id: string) => {
  const r = (await nodeRect(page, id))!;
  return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
};
/** From the right or left dot of a box to the middle of another. */
async function connect(page: Page, mode: string, from: string, to: string, side: 'left' | 'right' = 'right') {
  await page.evaluate((m) => (window.__libreumlE2E as unknown as Harness).setConnectionMode(m), mode);
  const r = (await nodeRect(page, from))!;
  await dragFromTo(page, { x: side === 'right' ? r.x + r.width - 3 : r.x + 3, y: r.y + r.height / 2 }, await middle(page, to));
}

for (const standalone of [true, false]) {
  test.describe(`Components — ${standalone ? 'standalone file' : 'project model'}`, () => {
    test.beforeEach(({ page }) => seed(page, standalone));

    const dump = <T>(page: Page, collection: string) => page.evaluate(
      ([c, own]) => {
        const h = window.__libreumlE2E as unknown as Harness;
        return Object.values((own ? h.modelDump(c as string) : h.projectDump(c as string)) ?? {});
      },
      [collection, standalone] as const,
    ) as Promise<T[]>;
    const holder = async (page: Page, id: string) =>
      (await dump<Component>(page, 'components')).find((c) => c.id === id)?.parentComponentId;
    const lines = async (page: Page) =>
      (await dump<Line>(page, 'relations')).map((l) => `${l.sourceId} ${l.kind} ${l.targetId}`).sort();

    test('one component provides an interface and another requires it', async ({ page }) => {
      await connect(page, 'IMPLEMENTATION', 'vn-orders', 'vn-pay');
      await expect.poll(() => lines(page)).toEqual(['orders REALIZATION pay']);
      await waitClickable(page, 'vn-billing');
      await connect(page, 'USAGE', 'vn-billing', 'vn-pay', 'left');
      await expect.poll(() => lines(page)).toEqual(['billing USAGE pay', 'orders REALIZATION pay']);
      const texts = await page.evaluate(() => (window.__libreumlE2E as unknown as Harness).stageTexts());
      expect(texts).toEqual(expect.arrayContaining(['«component»', 'Orders', 'Billing', 'Payments']));
      // One socket, around the ball: the arc is the only line of eighteen points.
      await expect.poll(() => page.evaluate(() => {
        const { stages } = (window as unknown as { Konva: { stages: { find: (s: string) => { points: () => number[] }[] }[] } }).Konva;
        return stages.flatMap((s) => s.find('Line')).filter((line) => line.points().length === 36).length;
      })).toBe(1);
      await page.getByRole('button', { name: 'Show Bottom Panel' }).click();
      await page.getByRole('button', { name: /^Problems/ }).click();
      await page.screenshot({ path: `test-results/component-diagram-${standalone ? 'file' : 'project'}.png` });
    });

    test('a component dropped on another is a part of it, and one Ctrl+Z takes it out', async ({ page }) => {
      const from = await middle(page, 'vn-orders');
      const to = await middle(page, 'vn-shop');
      await page.mouse.move(from.x, from.y);
      await page.mouse.down();
      await page.mouse.move(to.x, to.y, { steps: 60 });
      await page.mouse.up();
      await expect.poll(() => holder(page, 'orders')).toBe('shop');
      expect((await getView(page)).nodes.find((n) => n.id === 'vn-orders')!.parentPackageId).toBe('vn-shop');

      await page.keyboard.press('Control+z');
      await expect.poll(() => holder(page, 'orders')).toBeUndefined();
    });

    test('the pane menu adds a component and an interface to the model', async ({ page }) => {
      for (const [entry, collection, count, x] of [['Add Component', 'components', 4, 900], ['Add Interface', 'interfaces', 2, 700]] as const) {
        // Empty canvas, under the diagram, and not where the last one landed.
        await page.mouse.click(x, 640, { button: 'right' });
        await page.getByText(entry, { exact: true }).click();
        await expect.poll(async () => (await dump(page, collection)).length).toBe(count);
        await page.keyboard.press('Escape');
      }
    });
  });
}
