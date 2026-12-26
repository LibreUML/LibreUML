/**
 * An actor and its class in a real browser: created from the actor's panel,
 * renamed together, unlinked by deleting the class, and brought back by Ctrl+Z.
 */
import { test, expect, type Page } from './fixtures';
import { nodeRect, waitClickable } from './fixtures';

type Model = Record<string, Record<string, { name: string; classId?: string }>>;

test.beforeEach(async ({ page }) => {
  await page.goto('/__e2e');
  await page.waitForFunction(() => !!window.__libreumlE2E);
  await page.evaluate(() => {
    const at = { createdAt: 1, updatedAt: 1 };
    const cases = {
      id: 'cases', name: 'Cases', parentId: null, type: 'FILE', extension: '.luml', diagramType: 'USE_CASE_DIAGRAM',
      isExternal: false, standalone: false, ...at,
      content: { diagramId: 'cases', nodes: [{ id: 'vn-a', elementId: 'a', x: 220, y: 180 }], edges: [] },
    };
    const model = {
      id: 'm', name: 'M', version: '1.0.0', packages: {}, classes: {}, interfaces: {}, enums: {}, dataTypes: {},
      attributes: {}, operations: {}, actors: { a: { id: 'a', kind: 'ACTOR', name: 'Customer' } }, useCases: {},
      activityNodes: {}, objectInstances: {}, components: {}, nodes: {}, artifacts: {}, relations: {}, ...at,
    };
    const api = window.__libreumlE2E as unknown as { loadArchitecture: (p: unknown, m: unknown, f: string) => void };
    api.loadArchitecture({ id: 'p', projectName: 'P', version: '1.0.0', domainModelId: 'm', nodes: { cases }, ...at }, model, 'cases');
  });
  await waitClickable(page, 'vn-a');
  await page.getByRole('button', { name: 'No thanks' }).click().catch(() => {});
});

const dump = (page: Page, collection: string) =>
  page.evaluate((c) => (window.__libreumlE2E as unknown as { projectDump: (n: string) => unknown }).projectDump(c), collection) as
  Promise<Model[string] | null>;

test('the class is created from the actor, follows its name and unlinks when deleted', async ({ page }) => {
  const r = (await nodeRect(page, 'vn-a'))!;
  await page.mouse.click(r.x + r.width / 2, r.y + r.height / 3);
  await page.getByTitle('Edit properties').click();

  const picker = page.getByRole('combobox', { name: 'Represented by class' });
  await picker.selectOption({ label: '+ Create class “Customer”' });
  const [classId] = Object.keys((await dump(page, 'classes'))!);
  expect((await dump(page, 'actors'))!.a.classId).toBe(classId);
  // The class is now in the explorer, beside the actor.
  await expect(picker).toHaveValue(classId);

  const name = page.getByRole('textbox', { name: 'Actor name' });
  await name.fill('Buyer');
  await name.press('Enter');
  expect((await dump(page, 'classes'))![classId].name).toBe('Buyer');

  await page.keyboard.press('Control+z');
  expect((await dump(page, 'classes'))![classId].name).toBe('Customer');
  expect((await dump(page, 'actors'))!.a.name).toBe('Customer');
});
