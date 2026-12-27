/**
 * Object diagrams in a real browser, on both surfaces: objects of the model's
 * classes, the values of their slots and the links between them.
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
type Obj = { id: string; name: string; classifierId?: string; slots: Record<string, string> };
type Line = { id: string; kind: string; sourceId: string; targetId: string };

async function seed(page: Page, standalone: boolean) {
  await page.goto('/__e2e');
  await page.waitForFunction(() => !!window.__libreumlE2E);
  await page.evaluate((own) => {
    const at = { createdAt: 1, updatedAt: 1 };
    const model = {
      id: 'm', name: 'M', version: '1.0.0', packages: {}, interfaces: {}, enums: {}, dataTypes: {},
      operations: {}, actors: {}, useCases: {}, activityNodes: {}, components: {}, nodes: {}, artifacts: {}, relations: {},
      classes: {
        customer: { id: 'customer', kind: 'CLASS', name: 'Customer', attributeIds: ['mail'], operationIds: [] },
        order: { id: 'order', kind: 'CLASS', name: 'Order', attributeIds: [], operationIds: [] },
      },
      attributes: { mail: { id: 'mail', kind: 'ATTRIBUTE', name: 'email', type: 'String', visibility: 'private' } },
      objectInstances: {
        ana: { id: 'ana', kind: 'OBJECT_INSTANCE', name: 'ana', classifierId: 'customer', slots: {} },
        first: { id: 'first', kind: 'OBJECT_INSTANCE', name: 'first', classifierId: 'order', slots: {} },
      },
      ...at,
    };
    const file = {
      id: 'e2e-file', name: 'Objects', parentId: null, type: 'FILE', extension: '.luml', diagramType: 'OBJECT_DIAGRAM',
      isExternal: false, standalone: own, ...(own ? { localModel: structuredClone(model) } : {}), ...at,
      content: {
        diagramId: 'e2e-file', edges: [],
        nodes: [
          { id: 'vn-ana', elementId: 'ana', x: 100, y: 150 },
          { id: 'vn-first', elementId: 'first', x: 520, y: 150 },
        ],
      },
    };
    (window.__libreumlE2E as unknown as Harness).loadArchitecture(
      { id: 'p', projectName: 'P', version: '1.0.0', domainModelId: 'm', nodes: { 'e2e-file': file }, ...at }, model, 'e2e-file',
    );
  }, standalone);
  await waitClickable(page, 'vn-ana');
  await page.getByRole('button', { name: 'No thanks' }).click().catch(() => {});
}

const middle = async (page: Page, id: string) => {
  const r = (await nodeRect(page, id))!;
  return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
};
const texts = (page: Page) => page.evaluate(() => (window.__libreumlE2E as unknown as Harness).stageTexts());

for (const standalone of [true, false]) {
  test.describe(`Objects — ${standalone ? 'standalone file' : 'project model'}`, () => {
    test.beforeEach(({ page }) => seed(page, standalone));

    const dump = <T>(page: Page, collection: string) => page.evaluate(
      ([c, own]) => {
        const h = window.__libreumlE2E as unknown as Harness;
        return Object.values((own ? h.modelDump(c as string) : h.projectDump(c as string)) ?? {});
      },
      [collection, standalone] as const,
    ) as Promise<T[]>;
    const object = async (page: Page, name: string) => (await dump<Obj>(page, 'objectInstances')).find((o) => o.name === name);

    test('a double click fills the slots, shown under «name : Class»', async ({ page }) => {
      const at = await middle(page, 'vn-ana');
      await page.mouse.dblclick(at.x, at.y);
      const panel = page.getByTestId('object-props');
      await panel.getByLabel('email : String').fill('ana@shop.co');
      await panel.getByRole('button', { name: 'Save' }).click();

      await expect.poll(async () => (await object(page, 'ana'))?.slots).toEqual({ mail: 'ana@shop.co' });
      await expect.poll(() => texts(page)).toEqual(expect.arrayContaining(['ana : Customer', 'email = ana@shop.co']));
      await page.keyboard.press('Control+z');
      await expect.poll(async () => (await object(page, 'ana'))?.slots).toEqual({});
    });

    test('a class dragged from the explorer becomes an object of it, undone in one step', async ({ page }) => {
      await page.evaluate(() => {
        const data = new DataTransfer();
        data.setData('application/libreuml-existing-node', 'customer');
        const init = { bubbles: true, cancelable: true, clientX: 500, clientY: 480, dataTransfer: data };
        const target = document.elementFromPoint(500, 480)!;
        target.dispatchEvent(new DragEvent('dragover', init));
        target.dispatchEvent(new DragEvent('drop', init));
      });
      await expect.poll(async () => (await object(page, 'customer'))?.classifierId).toBe('customer');
      await expect.poll(() => texts(page)).toContain('customer : Customer');
      await page.keyboard.press('Control+z');
      await expect.poll(async () => (await dump(page, 'objectInstances')).length).toBe(2);
    });

    test('two objects are linked, and Problems says no association allows it', async ({ page }) => {
      await page.evaluate(() => (window.__libreumlE2E as unknown as Harness).setConnectionMode('ASSOCIATION'));
      const r = (await nodeRect(page, 'vn-ana'))!;
      await dragFromTo(page, { x: r.x + r.width - 3, y: r.y + r.height / 2 }, await middle(page, 'vn-first'));
      await expect.poll(async () => (await dump<Line>(page, 'relations')).map((l) => `${l.sourceId} ${l.kind} ${l.targetId}`))
        .toEqual(['ana ASSOCIATION first']);
      await page.getByRole('button', { name: 'Show Bottom Panel' }).click();
      await page.getByRole('button', { name: /^Problems/ }).click();
      await expect(page.getByText('No association of their classes allows the link between “ana” and “first”')).toBeVisible();
      await page.screenshot({ path: `test-results/object-diagram-${standalone ? 'file' : 'project'}.png` });
    });
  });
}
