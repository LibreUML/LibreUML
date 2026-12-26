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
