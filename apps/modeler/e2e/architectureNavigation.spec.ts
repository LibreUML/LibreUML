/**
 * Walking an architecture in a real browser: down through the mark on a box, up
 * through the path, always in the same tab, with the tree grouped by system.
 */
import type { Page } from '@playwright/test';
import { test, expect, nodeCenter, nodeRect } from './fixtures';

const exportSvg = (page: Page) => page.evaluate(() => (window.__libreumlE2E as unknown as { exportSvg: () => string }).exportSvg());

type Stage = {
  container: () => HTMLElement;
  find: (selector: string) => {
    text: () => string;
    visible: () => boolean;
    destroy: () => void;
    getParent: () => { findOne: (s: string) => { getClientRect: () => { x: number; y: number; width: number; height: number } } | undefined };
  }[];
};

/** Where the way-in mark of the box with this name is, or null. */
const markOf = (page: Page, name: string) =>
  page.evaluate((wanted) => {
    const stage = (window as unknown as { Konva: { stages: Stage[] } }).Konva.stages[0];
    const mark = stage.find('Text').filter((t) => t.text() === wanted).map((t) => t.getParent().findOne('.editor-only')).find(Boolean);
    if (!mark) return null;
    const rect = mark.getClientRect();
    const box = stage.container().getBoundingClientRect();
    return { x: box.left + rect.x + rect.width / 2, y: box.top + rect.y + rect.height / 2 };
  }, name);

/** The middle of the name on a box, whatever the box is called inside. */
const boxOf = (page: Page, name: string) =>
  page.evaluate((wanted) => {
    const stage = (window as unknown as { Konva: { stages: Stage[] } }).Konva.stages[0];
    const text = stage.find('Text').find((t) => t.text() === wanted) as unknown as { getClientRect: () => { x: number; y: number; width: number; height: number } };
    const rect = text.getClientRect();
    const box = stage.container().getBoundingClientRect();
    return { x: box.left + rect.x + rect.width / 2, y: box.top + rect.y + rect.height / 2 };
  }, name);

const markCount = (page: Page) =>
  page.evaluate(() => (window as unknown as { Konva: { stages: Stage[] } }).Konva.stages[0].find('.editor-only').length);

async function goInto(page: Page, name: string) {
  await expect.poll(() => markOf(page, name)).not.toBeNull();
  const path = page.getByTestId('arch-path');
  const before = await path.textContent();
  // A freshly drawn diagram can miss the first click (see hitCanvasFreshness.spec).
  await expect(async () => {
    const at = (await markOf(page, name))!;
    await page.mouse.click(at.x, at.y);
    await expect(path).not.toHaveText(before!, { timeout: 1000 });
  }).toPass();
}

test.beforeEach(async ({ page }) => {
  await page.goto('/__e2e');
  await page.waitForFunction(() => !!window.__libreumlE2E);
  await page.evaluate(() => (window.__libreumlE2E as unknown as { seedArchitecture: () => void }).seedArchitecture());
  await expect.poll(async () => (await nodeRect(page, 'vn-shop'))?.width ?? 0).toBeGreaterThan(0);
});

test('down through the boxes and back up through the path, in one tab', async ({ page }) => {
  const path = page.getByTestId('arch-path');
  const tabs = page.getByRole('button', { name: 'Close tab' });
  await expect(path).toHaveText('E2E.luml');

  await goInto(page, 'Shop');
  await expect(path.locator('[aria-current="page"]')).toHaveText('Shop · Context');
  await goInto(page, 'Shop');
  await expect(path.locator('[aria-current="page"]')).toHaveText('Containers');
  await expect(tabs).toHaveCount(1);

  await path.getByRole('button', { name: 'Shop · Context' }).click();
  await expect(path.locator('[aria-current="page"]')).toHaveText('Shop · Context');
  await path.getByRole('button', { name: 'E2E.luml' }).click();
  await expect(path).toHaveText('E2E.luml');
  await expect(tabs).toHaveCount(1);

  const tree = page.getByTestId('arch-tree');
  await expect(tree).toContainText('Shop');
  await expect(tree.getByText('Context', { exact: true })).toBeVisible();
  await expect(tree.getByText('Containers', { exact: true })).toBeVisible();
});

test('renaming a system renames its diagrams, and deleting it takes them', async ({ page }) => {
  const path = page.getByTestId('arch-path');
  await goInto(page, 'Shop');
  await path.getByRole('button', { name: 'E2E.luml' }).click();

  const shop = nodeCenter((await nodeRect(page, 'vn-shop'))!);
  await expect(async () => {
    await page.mouse.dblclick(shop.x, shop.y);
    await expect(page.locator('#arch-name')).toBeVisible({ timeout: 1000 });
  }).toPass();
  await page.locator('#arch-name').fill('Store');
  await page.keyboard.press('Enter');
  await goInto(page, 'Store');
  await expect(path.locator('[aria-current="page"]')).toHaveText('Store · Context');
  await expect(page.getByText('Store · Context').first()).toBeVisible();
  await expect(page.getByText('Shop · Context')).toHaveCount(0);

  await path.getByRole('button', { name: 'E2E.luml' }).click();
  const tree = page.getByTestId('arch-tree');
  await expect(tree.getByText('Context', { exact: true })).toBeVisible();
  const store = nodeCenter((await nodeRect(page, 'vn-shop'))!);
  await expect(async () => {
    await page.mouse.click(store.x, store.y, { button: 'right' });
    await expect(page.getByRole('button', { name: 'Delete from Model' })).toBeVisible({ timeout: 1000 });
  }).toPass();
  await page.getByRole('button', { name: 'Delete from Model' }).click();
  const ask = page.getByRole('alertdialog');
  await expect(ask.getByRole('checkbox')).toBeChecked();
  await ask.getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(tree.getByText('Context', { exact: true })).toHaveCount(0);

  await page.keyboard.press('Control+z');
  await expect(tree.getByText('Context', { exact: true })).toBeVisible();
});

test('the way-in mark is not part of the exported picture', async ({ page }) => {
  await expect.poll(() => markCount(page)).toBeGreaterThan(0);
  await expect.poll(() => exportSvg(page)).toContain('>Key<');
  const exported = await exportSvg(page);
  // It is back on screen once the export is done.
  expect(await page.evaluate(() => (window as unknown as { Konva: { stages: Stage[] } }).Konva.stages[0].find('.editor-only').every((n) => n.visible()))).toBe(true);
  // Taking the marks away changes nothing in the picture: they were never in it.
  await page.evaluate(() => (window as unknown as { Konva: { stages: Stage[] } }).Konva.stages[0].find('.editor-only').forEach((n) => n.destroy()));
  expect(await exportSvg(page)).toBe(exported);
});

test('several boxes are shown apart in a view of their own, which can grow', async ({ page }) => {
  await page.evaluate(() => {
    const at = { createdAt: 1, updatedAt: 1 };
    const element = (id: string, type: string, name: string, parentId?: string) => ({ id, viewpoint: 'C4', type, name, ...(parentId ? { parentId } : {}) });
    const uses = (id: string, sourceId: string, targetId: string) => ({ id, viewpoint: 'C4', type: 'USES', sourceId, targetId, label: id });
    const by = (all: { id: string }[]) => Object.fromEntries(all.map((x) => [x.id, x]));
    const model = {
      id: 'm', name: 'M', version: '1.0.0', packages: {}, classes: {}, interfaces: {}, enums: {}, dataTypes: {}, attributes: {}, operations: {},
      actors: {}, useCases: {}, activityNodes: {}, objectInstances: {}, components: {}, nodes: {}, artifacts: {}, relations: {}, ...at,
      archElements: by([
        element('shop', 'SYSTEM', 'Shop'), element('bank', 'SYSTEM', 'Bank'), element('web', 'CONTAINER', 'Web', 'shop'),
        element('api', 'CONTAINER', 'API', 'shop'), element('pay', 'CONTAINER', 'Payments', 'shop'),
      ]),
      archRelations: by([uses('asks', 'web', 'api'), uses('charges', 'api', 'pay'), uses('pays', 'pay', 'bank')]),
    };
    const place = (id: string, x: number, y: number) => ({ id: `vn-${id}`, elementId: id, x, y });
    const file = {
      id: 'all', name: 'Shop · Containers', parentId: null, type: 'FILE', extension: '.luml', diagramType: 'ARCHITECTURE_DIAGRAM', isExternal: false,
      standalone: false, ...at, content: {
        diagramId: 'all', archViewpoint: 'C4', archLevel: 'CONTAINER', archScopeId: 'shop', edges: [],
        nodes: [place('web', 40, 60), place('api', 40, 260), place('pay', 300, 260), place('bank', 300, 520)],
      },
    };
    (window.__libreumlE2E as unknown as { loadArchitecture: (p: unknown, m: unknown, f: string) => void })
      .loadArchitecture({ id: 'p', projectName: 'P', version: '1.0.0', domainModelId: 'm', nodes: { all: file }, ...at }, model, 'all');
  });
  await expect.poll(async () => (await nodeRect(page, 'vn-pay'))?.width ?? 0).toBeGreaterThan(0);
  await page.getByRole('button', { name: 'No thanks' }).click().catch(() => {});
  const names = () => page.evaluate(() => {
    const all = (window.__libreumlE2E as unknown as { stageTexts: () => string[] }).stageTexts();
    return ['Web', 'API', 'Payments', 'Bank'].filter((n) => all.includes(n));
  });
  await expect.poll(names).toEqual(['Web', 'API', 'Payments', 'Bank']);

  await expect(async () => {
    await page.keyboard.press('Escape');
    const [api, pay] = [await boxOf(page, 'API'), await boxOf(page, 'Payments')];
    await page.mouse.click(api.x, api.y);
    await page.keyboard.down('Control');
    await page.mouse.click(pay.x, pay.y);
    await page.keyboard.up('Control');
    await page.getByRole('button', { name: 'Separate view with the 2 selected' }).click({ timeout: 1000 });
  }).toPass();
  const path = page.getByTestId('arch-path');
  await expect(path.locator('[aria-current="page"]')).toHaveText('API, Payments');
  await expect.poll(names).toEqual(['API', 'Payments', 'Bank']);
  expect(await exportSvg(page)).toContain('Container diagram: Shop (partial view)');

  await expect(async () => {
    const at = await boxOf(page, 'API');
    await page.mouse.click(at.x, at.y, { button: 'right' });
    await page.getByText('Bring in 1 that connects to it').click({ timeout: 1000 });
  }).toPass();
  await expect.poll(names).toEqual(['Web', 'API', 'Payments', 'Bank']);
  await page.keyboard.press('Control+z');
  await expect.poll(names).toEqual(['API', 'Payments', 'Bank']);
  await path.getByRole('button', { name: 'Containers' }).click();
  await expect.poll(names).toEqual(['Web', 'API', 'Payments', 'Bank']);
});
