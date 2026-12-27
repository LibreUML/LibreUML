/**
 * In a real browser: a lifeline drawn from the palette is told what it stands
 * for, and a domain entity gets its class.
 */
import { test, expect, nodeRect, waitClickable } from './fixtures';
import type { Page } from '@playwright/test';

type Records = Record<string, { name: string; classId?: string; represents?: string; participantKind?: string }>;

async function load(page: Page, diagramType: string, elementId: string, extra: Record<string, unknown>) {
  await page.goto('/__e2e');
  await page.waitForFunction(() => !!window.__libreumlE2E);
  await page.evaluate(({ diagramType, elementId, extra }) => {
    const at = { createdAt: 1, updatedAt: 1 };
    const file = {
      id: 'd', name: 'D', parentId: null, type: 'FILE', extension: '.luml', diagramType,
      isExternal: false, standalone: false, ...at,
      content: { diagramId: 'd', nodes: [{ id: 'vn-a', elementId, x: 220, y: 120 }], edges: [] },
    };
    const model = {
      id: 'm', name: 'M', version: '1.0.0', packages: {}, classes: {}, interfaces: {}, enums: {}, dataTypes: {},
      attributes: {}, operations: {}, actors: {}, useCases: {}, activityNodes: {}, objectInstances: {},
      components: {}, nodes: {}, artifacts: {}, relations: {}, ...extra, ...at,
    };
    const api = window.__libreumlE2E as unknown as { loadArchitecture: (p: unknown, m: unknown, f: string) => void };
    api.loadArchitecture({ id: 'p', projectName: 'P', version: '1.0.0', domainModelId: 'm', nodes: { d: file }, ...at }, model, 'd');
  }, { diagramType, elementId, extra });
  await waitClickable(page, 'vn-a');
  await page.getByRole('button', { name: 'No thanks' }).click().catch(() => {});
}

const dump = (page: Page, collection: string) =>
  page.evaluate((c) => (window.__libreumlE2E as unknown as { projectDump: (n: string) => unknown }).projectDump(c), collection) as
  Promise<Records>;

test('a lifeline is told which class it stands for, from its menu', async ({ page }) => {
  await load(page, 'SEQUENCE_DIAGRAM', 'l', {
    classes: { c: { id: 'c', kind: 'CLASS', name: 'Invoice', attributeIds: [], operationIds: [] } },
    lifelines: { l: { id: 'l', kind: 'LIFELINE', name: 'Lifeline 1', alias: 'Lifeline 1', participantKind: 'ANONYMOUS' } },
    messages: {}, activations: {}, interactionFragments: {},
  });
  const r = (await nodeRect(page, 'vn-a'))!;
  await page.mouse.click(r.x + r.width / 2, r.y + 12, { button: 'right' });
  await page.getByRole('button', { name: 'Properties…' }).click();
  await page.getByRole('combobox', { name: 'Represents' }).selectOption({ label: 'Invoice' });
  await page.screenshot({ path: 'test-results/shots/lifeline.png' });
  await page.getByRole('button', { name: 'Save' }).click();
  expect((await dump(page, 'lifelines')).l).toMatchObject({ represents: 'c', participantKind: 'CLASS', name: 'Invoice' });
  await expect.poll(() => page.evaluate(() =>
    (window.__libreumlE2E as unknown as { stageTexts: () => string[] }).stageTexts().join('|'))).toContain('Invoice');
});

test('an object and a class dragged from the model explorer become lifelines', async ({ page }) => {
  await load(page, 'SEQUENCE_DIAGRAM', 'l', {
    classes: { c: { id: 'c', kind: 'CLASS', name: 'Invoice', attributeIds: [], operationIds: [] } },
    objectInstances: { o: { id: 'o', kind: 'OBJECT_INSTANCE', name: 'first', classifierId: 'c', slots: {} } },
    lifelines: { l: { id: 'l', kind: 'LIFELINE', name: 'Lifeline 1', alias: 'Lifeline 1', participantKind: 'ANONYMOUS' } },
    messages: {}, activations: {}, interactionFragments: {},
  });
  const texts = () => page.evaluate(() => (window.__libreumlE2E as unknown as { stageTexts: () => string[] }).stageTexts());
  for (const [id, x] of [['o', 520], ['c', 760]] as const) {
    await page.evaluate(([elementId, clientX]) => {
      const data = new DataTransfer();
      data.setData('application/libreuml-existing-node', elementId as string);
      const init = { bubbles: true, cancelable: true, clientX: clientX as number, clientY: 420, dataTransfer: data };
      const target = document.elementFromPoint(clientX as number, 420)!;
      target.dispatchEvent(new DragEvent('dragover', init));
      target.dispatchEvent(new DragEvent('drop', init));
    }, [id, x] as const);
  }
  await expect.poll(texts).toEqual(expect.arrayContaining(['first : Invoice', 'Invoice']));
  await page.waitForTimeout(300); // the canvas paints on the next frame
  await page.screenshot({ path: 'test-results/shots/lifeline-object.png' });
  await page.keyboard.press('Control+z');
  await expect.poll(async () => Object.keys(await dump(page, 'lifelines')).length).toBe(2);
});

test('a domain entity gets a class from its panel', async ({ page }) => {
  await load(page, 'DOMAIN_MODEL_DIAGRAM', 'e', {
    domainEntities: { e: { id: 'e', kind: 'DOMAIN_ENTITY', name: 'Order', attributeIds: ['n'] } },
    domainAttributes: { n: { id: 'n', kind: 'DOMAIN_ATTRIBUTE', name: 'total' } },
  });
  const r = (await nodeRect(page, 'vn-a'))!;
  await page.mouse.click(r.x + r.width / 2, r.y + r.height / 2);
  await page.getByRole('toolbar').getByRole('button', { name: 'Edit properties' }).click();
  const picker = page.getByRole('combobox', { name: 'Represented by class' });
  await picker.selectOption({ label: '+ Create class “Order”' });
  const [classId] = Object.keys(await dump(page, 'classes'));
  await expect(picker).toHaveValue(classId);
  expect((await dump(page, 'domainEntities')).e.classId).toBe(classId);
  expect(Object.values(await dump(page, 'attributes')).map((a) => a.name)).toEqual(['total']);
  await page.screenshot({ path: 'test-results/shots/domain.png' });
});

test('two namesakes are declared different things from Problems', async ({ page }) => {
  await load(page, 'DOMAIN_MODEL_DIAGRAM', 'e', {
    classes: { c: { id: 'c', kind: 'CLASS', name: 'Order', attributeIds: [], operationIds: [] } },
    domainEntities: { e: { id: 'e', kind: 'DOMAIN_ENTITY', name: 'Order', attributeIds: [] } },
    domainAttributes: {},
  });
  await page.getByText('UML Validator').waitFor();
  // The error counter of the status bar opens the panel; its tooltip lists the findings.
  await page.getByTitle(/share a name/).click();
  const dismiss = page.getByRole('button', { name: 'Not the same' });
  await expect(dismiss).toBeVisible();
  await page.screenshot({ path: 'test-results/shots/namesake.png' });
  await dismiss.click();
  await expect(dismiss).toHaveCount(0);
  expect((await dump(page, 'domainEntities')).e).toMatchObject({ notTheNamesake: true });
});
