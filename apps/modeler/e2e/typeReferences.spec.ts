/**
 * Renaming a class in a real browser: what mentions it as a type follows, on the
 * canvas, on both surfaces, and one Ctrl+Z takes all of it back.
 */
import { test, expect, type Page } from '@playwright/test';
import { nodeRect, waitClickable } from './fixtures';

type Harness = {
  loadArchitecture: (p: unknown, m: unknown, f: string) => void;
  stageTexts: () => string[];
};

async function seed(page: Page, standalone: boolean) {
  await page.goto('/__e2e');
  await page.waitForFunction(() => !!window.__libreumlE2E);
  await page.evaluate((own) => {
    const at = { createdAt: 1, updatedAt: 1 };
    const model = {
      id: 'm', name: 'M', version: '1.0.0', packages: {}, interfaces: {}, enums: {}, dataTypes: {}, operations: {},
      actors: {}, useCases: {}, activityNodes: {}, objectInstances: {}, components: {}, nodes: {}, artifacts: {}, relations: {},
      classes: {
        person: { id: 'person', kind: 'CLASS', name: 'Persona', attributeIds: [], operationIds: [] },
        house: { id: 'house', kind: 'CLASS', name: 'Casa', attributeIds: ['owner'], operationIds: [] },
      },
      // Saved before types pointed anywhere: only the text.
      attributes: { owner: { id: 'owner', kind: 'ATTRIBUTE', name: 'dueno', type: 'Persona', visibility: 'private' } },
      ...at,
    };
    const file = {
      id: 'e2e-file', name: 'Classes', parentId: null, type: 'FILE', extension: '.luml', diagramType: 'CLASS_DIAGRAM',
      isExternal: false, standalone: own, ...(own ? { localModel: structuredClone(model) } : {}), ...at,
      content: {
        diagramId: 'e2e-file', edges: [],
        nodes: [{ id: 'vn-person', elementId: 'person', x: 120, y: 140 }, { id: 'vn-house', elementId: 'house', x: 520, y: 140 }],
      },
    };
    (window.__libreumlE2E as unknown as Harness).loadArchitecture(
      { id: 'p', projectName: 'P', version: '1.0.0', domainModelId: 'm', nodes: { 'e2e-file': file }, ...at }, model, 'e2e-file',
    );
  }, standalone);
  await waitClickable(page, 'vn-person');
  await page.getByRole('button', { name: 'No thanks' }).click().catch(() => {});
}

const texts = (page: Page) =>
  page.evaluate(() => (window.__libreumlE2E as unknown as Harness).stageTexts().join(' | '));

for (const standalone of [true, false]) {
  test(`renaming a class renames the types that mention it — ${standalone ? 'standalone file' : 'project model'}`, async ({ page }) => {
    await seed(page, standalone);
    const r = (await nodeRect(page, 'vn-person'))!;
    await page.mouse.click(r.x + r.width / 2, r.y + r.height / 2, { button: 'right' });
    await page.getByText('Edit Properties', { exact: false }).first().click();
    await page.locator('input[value="Persona"]').first().fill('Cliente');
    await page.getByRole('button', { name: 'Save', exact: false }).first().click();

    await expect.poll(() => texts(page)).toMatch(/dueno\s*:\s*Cliente/);
    await page.keyboard.press('Control+z');
    await expect.poll(() => texts(page)).toMatch(/dueno\s*:\s*Persona/);
    await expect.poll(() => texts(page)).not.toContain('Cliente');
  });
}

for (const standalone of [true, false]) {
  test(`renaming a concept renames the attributes typed with it — ${standalone ? 'standalone file' : 'project model'}`, async ({ page }) => {
    await page.goto('/__e2e');
    await page.waitForFunction(() => !!window.__libreumlE2E);
    await page.evaluate((own) => {
      const at = { createdAt: 1, updatedAt: 1 };
      const model = {
        id: 'm', name: 'M', version: '1.0.0', packages: {}, classes: {}, interfaces: {}, enums: {}, dataTypes: {}, attributes: {}, operations: {},
        actors: {}, useCases: {}, activityNodes: {}, objectInstances: {}, components: {}, nodes: {}, artifacts: {}, relations: {},
        domainEntities: {
          sale: { id: 'sale', kind: 'DOMAIN_ENTITY', name: 'Venta', attributeIds: ['of'] },
          item: { id: 'item', kind: 'DOMAIN_ENTITY', name: 'Producto', attributeIds: [] },
        },
        // As it was written before attributes had a type.
        domainAttributes: { of: { id: 'of', kind: 'DOMAIN_ATTRIBUTE', name: 'vendido: Producto' } },
        ...at,
      };
      const file = {
        id: 'e2e-file', name: 'Domain', parentId: null, type: 'FILE', extension: '.luml', diagramType: 'DOMAIN_MODEL_DIAGRAM',
        isExternal: false, standalone: own, ...(own ? { localModel: structuredClone(model) } : {}), ...at,
        content: {
          diagramId: 'e2e-file', edges: [],
          nodes: [{ id: 'vn-sale', elementId: 'sale', x: 120, y: 140 }, { id: 'vn-item', elementId: 'item', x: 480, y: 140 }],
        },
      };
      (window.__libreumlE2E as unknown as Harness).loadArchitecture(
        { id: 'p', projectName: 'P', version: '1.0.0', domainModelId: 'm', nodes: { 'e2e-file': file }, ...at }, model, 'e2e-file',
      );
    }, standalone);
    await waitClickable(page, 'vn-item');
    await page.getByRole('button', { name: 'No thanks' }).click().catch(() => {});
    await expect.poll(() => texts(page)).toContain('vendido: Producto');

    const open = async (id: string) => {
      const r = (await nodeRect(page, id))!;
      await page.mouse.click(r.x + r.width / 2, r.y + r.height / 2, { button: 'right' });
      await page.getByText('Edit Properties', { exact: false }).first().click();
    };
    await open('vn-item');
    await page.locator('input[value="Producto"]').first().fill('Articulo');
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await expect.poll(() => texts(page)).toContain('vendido: Articulo');

    // The dialog writes name and type as one text.
    await open('vn-sale');
    await expect(page.locator('input[value="vendido: Articulo"]')).toBeVisible();
    await page.getByRole('button', { name: 'Add', exact: true }).click();
    await page.getByPlaceholder('name: Type').last().fill('fecha: Dia');
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await expect.poll(() => texts(page)).toContain('fecha: Dia');

    await page.keyboard.press('Control+z');
    await page.keyboard.press('Control+z');
    await expect.poll(() => texts(page)).toContain('vendido: Producto');
  });
}
