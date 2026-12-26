/**
 * Deleting a folder in a real browser: it asks, keeps the files unless told
 * otherwise, and Ctrl+Z puts everything back.
 */
import { test, expect } from './fixtures';

test.beforeEach(async ({ page }) => {
  await page.goto('/__e2e');
  await page.waitForFunction(() => !!window.__libreumlE2E);
  await page.evaluate(() => {
    const at = { createdAt: 1, updatedAt: 1 };
    const file = (id: string, name: string, parentId: string | null) => ({
      id, name, parentId, type: 'FILE', extension: '.luml', diagramType: 'CLASS_DIAGRAM',
      isExternal: false, standalone: false, content: { diagramId: id, nodes: [], edges: [] }, ...at,
    });
    const nodes = {
      docs: { id: 'docs', type: 'FOLDER', name: 'Docs', parentId: null, ...at },
      orders: file('orders', 'Orders', 'docs'),
      home: file('home', 'Home', null),
    };
    const model = {
      id: 'm', name: 'M', version: '1.0.0', packages: {}, classes: {}, interfaces: {}, enums: {}, dataTypes: {},
      attributes: {}, operations: {}, actors: {}, useCases: {}, activityNodes: {}, objectInstances: {},
      components: {}, nodes: {}, artifacts: {}, relations: {}, ...at,
    };
    const api = window.__libreumlE2E as unknown as { loadArchitecture: (p: unknown, m: unknown, f: string) => void };
    api.loadArchitecture({ id: 'p', projectName: 'P', version: '1.0.0', domainModelId: 'm', nodes, ...at }, model, 'home');
  });
});

test('a folder goes alone unless its files are asked for, and Ctrl+Z brings it back', async ({ page }) => {
  const tree = (name: string) => page.getByText(name, { exact: true });
  const askToDelete = async () => {
    await tree('Docs').click({ button: 'right' });
    await page.getByRole('button', { name: 'Delete', exact: true }).click();
    return page.getByRole('alertdialog');
  };

  let ask = await askToDelete();
  await expect(ask.getByRole('checkbox')).not.toBeChecked();
  await ask.getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(tree('Docs')).toHaveCount(0);
  // Its file is now at the root of the project.
  await expect(tree('Orders')).toBeVisible();
  await page.keyboard.press('Control+z');
  await expect(tree('Docs')).toBeVisible();

  ask = await askToDelete();
  await ask.getByRole('checkbox').check();
  await ask.getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(tree('Docs')).toHaveCount(0);
  await expect(tree('Orders')).toHaveCount(0);
  await page.keyboard.press('Control+z');
  // Only the arrow before the name opens a folder.
  await tree('Docs').locator('xpath=preceding-sibling::button').click();
  await expect(tree('Orders')).toBeVisible();
});
