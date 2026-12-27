/**
 * Through the menus of a real browser: an actor's class goes out in the XMI file
 * and comes back linked when that file is opened.
 */
import { readFile } from 'node:fs/promises';
import { test, expect, waitClickable } from './fixtures';

type Records = Record<string, { name: string; classId?: string }>;

test('an actor and its class survive exporting to XMI and opening the file', async ({ page }) => {
  await page.goto('/__e2e');
  await page.waitForFunction(() => !!window.__libreumlE2E);
  await page.evaluate(() => {
    const at = { createdAt: 1, updatedAt: 1 };
    const file = {
      id: 'd', name: 'Cases', parentId: null, type: 'FILE', extension: '.luml', diagramType: 'USE_CASE_DIAGRAM',
      isExternal: false, standalone: false, ...at,
      content: { diagramId: 'd', nodes: [{ id: 'vn-a', elementId: 'a', x: 220, y: 180 }], edges: [] },
    };
    const model = {
      id: 'm', name: 'M', version: '1.0.0', packages: {}, interfaces: {}, enums: {}, dataTypes: {},
      classes: { c: { id: 'c', kind: 'CLASS', name: 'Account', attributeIds: ['n'], operationIds: [] } },
      attributes: { n: { id: 'n', kind: 'ATTRIBUTE', name: 'email', type: 'String', visibility: 'private' } },
      operations: {}, actors: { a: { id: 'a', kind: 'ACTOR', name: 'Customer', classId: 'c' } }, useCases: {},
      activityNodes: {}, objectInstances: {}, components: {}, nodes: {}, artifacts: {}, relations: {}, ...at,
    };
    const api = window.__libreumlE2E as unknown as { loadArchitecture: (p: unknown, m: unknown, f: string) => void };
    api.loadArchitecture({ id: 'p', projectName: 'P', version: '1.0.0', domainModelId: 'm', nodes: { d: file }, ...at }, model, 'd');
  });
  await waitClickable(page, 'vn-a');
  await page.getByRole('button', { name: 'No thanks' }).click().catch(() => {});
  const dump = (collection: string) => page.evaluate(
    (c) => (window.__libreumlE2E as unknown as { projectDump: (n: string) => unknown }).projectDump(c), collection,
  ) as Promise<Records>;

  await page.getByRole('button', { name: 'Export', exact: true }).click();
  await page.getByText('Export Diagram').first().click();
  await page.getByRole('button', { name: 'XMI' }).click();
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: /^Export/ }).last().click();
  const path = await (await download).path();
  const xmi = await readFile(path, 'utf8');
  expect(xmi).toContain('xmi:type="uml:Abstraction"');

  await page.getByRole('button', { name: 'File', exact: true }).click();
  await page.getByText(/^Open File/).first().click();
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: /Add to Project/ }).click();
  await (await chooser).setFiles({ name: 'cases.xmi', mimeType: 'application/xml', buffer: Buffer.from(xmi) });

  // The project has them already: the file brings one more drawing, of the same two.
  await expect.poll(async () => (await page.getByText(/1 diagram imported/).count())).toBeGreaterThan(0);
  expect(await dump('actors')).toEqual({ a: expect.objectContaining({ name: 'Customer', classId: 'c' }) });
  expect(Object.keys(await dump('classes'))).toEqual(['c']);
});

test('a file of another tool becomes a diagram for each thing it describes', async ({ page }) => {
  await page.goto('/__e2e');
  await page.waitForFunction(() => !!window.__libreumlE2E);
  await page.evaluate(() => {
    const at = { createdAt: 1, updatedAt: 1 };
    const file = {
      id: 'd', name: 'Empty', parentId: null, type: 'FILE', extension: '.luml', diagramType: 'CLASS_DIAGRAM',
      isExternal: false, standalone: false, ...at, content: { diagramId: 'd', nodes: [], edges: [] },
    };
    const model = {
      id: 'm', name: 'M', version: '1.0.0', packages: {}, interfaces: {}, enums: {}, dataTypes: {}, classes: {}, attributes: {},
      operations: {}, actors: {}, useCases: {}, activityNodes: {}, objectInstances: {}, components: {}, nodes: {}, artifacts: {}, relations: {}, ...at,
    };
    const api = window.__libreumlE2E as unknown as { loadArchitecture: (p: unknown, m: unknown, f: string) => void };
    api.loadArchitecture({ id: 'p', projectName: 'P', version: '1.0.0', domainModelId: 'm', nodes: { d: file }, ...at }, model, 'd');
  });
  await page.getByRole('button', { name: 'No thanks' }).click().catch(() => {});
  await page.getByRole('button', { name: 'File', exact: true }).click();
  await page.getByText(/^Open File/).first().click();
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: /Add to Project/ }).click();
  await (await chooser).setFiles('src/services/xmi/__tests__/files/enterprise-architect.xmi');

  await expect(page.getByText(/3 diagrams imported.*InformationFlow/)).toBeVisible();
  const dump = (collection: string) => page.evaluate(
    (c) => (window.__libreumlE2E as unknown as { projectDump: (n: string) => unknown }).projectDump(c), collection,
  ) as Promise<Records>;
  expect(Object.values(await dump('classes')).map((c) => c.name).sort()).toEqual(['Order', 'OrderLine']);
  await page.keyboard.press('Control+z');
  await expect.poll(async () => Object.keys(await dump('classes'))).toEqual([]);
});
