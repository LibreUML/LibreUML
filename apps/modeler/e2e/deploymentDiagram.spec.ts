import { readFile } from 'node:fs/promises';
/**
 * Deployment diagrams in a real browser, on both surfaces: nodes that hold what
 * runs on them, and the lines between them.
 */
import { test, expect, type Page } from '@playwright/test';
import { dragFromTo, edgeMidpoint, getView, nodeRect, waitClickable } from './fixtures';

const SPEC = {
  elements: [
    { id: 'server', vnId: 'vn-server', kind: 'DEVICE', name: 'Server', x: 80, y: 120 },
    { id: 'db', vnId: 'vn-db', kind: 'EXECUTION_ENVIRONMENT', name: 'PostgreSQL', x: 480, y: 130 },
    { id: 'war', vnId: 'vn-war', kind: 'ARTIFACT', name: 'shop', fileName: 'shop.war', x: 140, y: 360 },
    { id: 'sql', vnId: 'vn-sql', kind: 'ARTIFACT', name: 'schema', x: 480, y: 360 },
  ],
  lines: [{ id: 'path', kind: 'ASSOCIATION', source: 'server', target: 'db', name: 'TCP/IP' }],
};

type Harness = {
  seedDeployment: (s: unknown) => void;
  setConnectionMode: (m: string) => void;
  stageTexts: () => string[];
  modelDump: (c: string) => Record<string, unknown> | null;
  projectDump: (c: string) => Record<string, unknown> | null;
};
type Element = { id: string; name: string; parentNodeId?: string; nodeType?: string; fileName?: string };
type Line = { id: string; kind: string; sourceId: string; targetId: string; name?: string };

/** A node's rect includes the depth of its box, drawn above and to the right of its face. */
const box = async (page: Page, id: string) => (await nodeRect(page, id))!;
const middle = async (page: Page, id: string) => {
  const r = await box(page, id);
  return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
};
/**
 * A drag that starts the way a hand does, a few pixels at a time: a first jump
 * that lands beside a connection dot of a short box is read as drawing a line.
 */
async function drag(page: Page, from: { x: number; y: number }, to: { x: number; y: number }) {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 60 });
  await page.mouse.up();
}
const viewNode = async (page: Page, id: string) => (await getView(page)).nodes.find((n) => n.id === id)!;

for (const standalone of [true, false]) {
  test.describe(`Deployment — ${standalone ? 'standalone file' : 'project model'}`, () => {
    test.beforeEach(async ({ page }) => {
      await page.goto('/__e2e');
      await page.waitForFunction(() => !!window.__libreumlE2E);
      await page.evaluate(([spec, own]) => (window.__libreumlE2E as unknown as Harness)
        .seedDeployment({ ...(spec as object), standalone: own }), [SPEC, standalone] as const);
      await waitClickable(page, 'vn-war');
      await page.getByRole('button', { name: 'No thanks' }).click().catch(() => {});
    });

    const dump = <T>(page: Page, collection: string) => page.evaluate(
      ([c, own]) => {
        const h = window.__libreumlE2E as unknown as Harness;
        return Object.values((own ? h.modelDump(c as string) : h.projectDump(c as string)) ?? {});
      },
      [collection, standalone] as const,
    ) as Promise<T[]>;
    const element = async (page: Page, id: string) =>
      [...(await dump<Element>(page, 'nodes')), ...(await dump<Element>(page, 'artifacts'))].find((e) => e.id === id);
    const lines = (page: Page) => dump<Line>(page, 'relations');
    const connect = async (page: Page, mode: string, from: string, to: string) => {
      await page.evaluate((m) => (window.__libreumlE2E as unknown as Harness).setConnectionMode(m), mode);
      const r = await box(page, from);
      await dragFromTo(page, { x: r.x + r.width - 4, y: r.y + r.height / 2 }, await middle(page, to));
    };
    /** Drags the war onto the server. */
    const nest = async (page: Page) => {
      await drag(page, await middle(page, 'vn-war'), await middle(page, 'vn-server'));
      await expect.poll(async () => (await element(page, 'war'))?.parentNodeId).toBe('server');
      await waitClickable(page, 'vn-war');
    };

    test('paints the keywords, the names and the protocol of a path', async ({ page }) => {
      const texts = await page.evaluate(() => (window.__libreumlE2E as unknown as Harness).stageTexts());
      expect(texts).toEqual(expect.arrayContaining([
        '«device»', 'Server', '«executionEnvironment»', 'PostgreSQL', '«artifact»', 'shop', 'shop.war', 'TCP/IP',
      ]));
    });

    test('the problems panel names the artifacts that run nowhere, until they do', async ({ page }) => {
      await connect(page, 'ASSOCIATION', 'vn-war', 'vn-server');
      await expect.poll(async () => (await lines(page)).length).toBe(2);
      await page.getByRole('button', { name: 'Show Bottom Panel' }).click();
      await page.getByRole('button', { name: /^Problems/ }).click();
      await expect(page.getByText('The artifact “schema” is not deployed on any node.')).toBeVisible();
      await expect(page.getByText('The artifact “shop” is not deployed on any node.')).toHaveCount(0);
    });

    test('an artifact dropped on a node is inside it, and one Ctrl+Z takes it out again', async ({ page }) => {
      await nest(page);
      expect((await viewNode(page, 'vn-war')).parentPackageId).toBe('vn-server');
      const holder = await box(page, 'vn-server');
      const held = await box(page, 'vn-war');
      expect(held.y).toBeGreaterThan(holder.y + 20);
      expect(held.y + held.height).toBeLessThanOrEqual(holder.y + holder.height);
      expect(held.x + held.width).toBeLessThanOrEqual(holder.x + holder.width);

      await page.keyboard.press('Control+z');
      await expect.poll(async () => (await element(page, 'war'))?.parentNodeId).toBeUndefined();
      expect(await viewNode(page, 'vn-war')).toMatchObject({ x: 140, y: 360 });
    });

    test('a node does not go inside an artifact', async ({ page }) => {
      const before = await viewNode(page, 'vn-db');
      await drag(page, await middle(page, 'vn-db'), await middle(page, 'vn-sql'));
      await expect.poll(async () => (await viewNode(page, 'vn-db')).y).toBeGreaterThan(before.y + 100);
      expect((await element(page, 'db'))?.parentNodeId).toBeUndefined();
    });

    test('a node dropped from the palette onto a node is born inside it', async ({ page }) => {
      const at = await middle(page, 'vn-server');
      await page.evaluate((point) => {
        const canvas = document.querySelector('canvas')!;
        const dataTransfer = new DataTransfer();
        dataTransfer.setData('application/libreuml-node', 'dp_environment');
        for (const type of ['dragover', 'drop']) {
          canvas.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, clientX: point.x, clientY: point.y, dataTransfer }));
        }
      }, at);
      await expect.poll(async () => (await dump<Element>(page, 'nodes')).length).toBe(3);
      const born = (await dump<Element>(page, 'nodes')).find((n) => n.id !== 'server' && n.id !== 'db')!;
      expect(born).toMatchObject({ nodeType: 'EXECUTION_ENVIRONMENT', parentNodeId: 'server' });
    });

    test('the path tool deploys an artifact on a node, and «deploy» refuses the other way round', async ({ page }) => {
      await connect(page, 'ASSOCIATION', 'vn-war', 'vn-server');
      await expect.poll(async () => (await lines(page)).length).toBe(2);
      expect((await lines(page)).find((l) => l.id !== 'path')).toMatchObject({ kind: 'DEPLOYMENT', sourceId: 'war', targetId: 'server' });
      await expect.poll(() => page.evaluate(() => (window.__libreumlE2E as unknown as Harness).stageTexts())).toContain('«deploy»');

      await connect(page, 'DEPLOYMENT', 'vn-db', 'vn-sql');
      await expect(page.getByText('«deploy» runs from an artifact to the node it runs on.')).toBeVisible();
      expect((await lines(page)).length).toBe(2);
    });

    test('double-clicking a path edits its protocol, and its line dialog offers no class relations', async ({ page }) => {
      const at = (await edgeMidpoint(page, 've-path'))!;
      await page.mouse.dblclick(at.x, at.y);
      const dialog = page.getByTestId('deployment-line-props');
      await expect(dialog).toBeVisible();
      await dialog.getByRole('textbox').fill('HTTPS');
      await dialog.getByRole('textbox').press('Enter');
      await expect.poll(async () => (await lines(page))[0].name).toBe('HTTPS');

      // A selected line puts a bend handle on its middle: click away first.
      await page.mouse.click(1000, 600);
      const again = (await edgeMidpoint(page, 've-path'))!;
      await page.mouse.click(again.x, again.y, { button: 'right' });
      await expect(page.getByRole('button', { name: 'Guardar' })).toBeVisible();
      await expect(page.getByRole('combobox')).toHaveCount(0);
    });

    test('changes a node kind and an artifact file from their properties', async ({ page }) => {
      const open = async (id: string) => {
        const at = await middle(page, id);
        await page.mouse.click(at.x, at.y, { button: 'right' });
        await page.getByRole('button', { name: 'Properties', exact: true }).click();
        return page.getByTestId('deployment-props');
      };
      const node = await open('vn-server');
      await node.getByRole('combobox').selectOption('NODE');
      await node.getByRole('button', { name: 'Save' }).click();
      await expect.poll(async () => (await element(page, 'server'))?.nodeType).toBe('NODE');

      const artifact = await open('vn-war');
      await artifact.getByLabel('File').fill('store.war');
      await artifact.getByRole('button', { name: 'Save' }).click();
      await expect.poll(async () => (await element(page, 'war'))?.fileName).toBe('store.war');
    });

    test('taking a node off the diagram takes what is drawn inside, and the model keeps both', async ({ page }) => {
      await nest(page);
      const where = await box(page, 'vn-server');
      await page.mouse.click(where.x + where.width / 2, where.y + 30);
      await page.keyboard.press('Delete');
      await expect.poll(async () => (await getView(page)).nodes.length).toBe(2);
      expect((await element(page, 'war'))?.parentNodeId).toBe('server');
    });

    test('a double click renames a node where its name is written', async ({ page }) => {
      const where = await box(page, 'vn-server');
      await page.mouse.dblclick(where.x + where.width / 2, where.y + where.height / 2);
      const editor = page.locator('input:focus');
      await expect(editor).toHaveValue('Server');
      await editor.fill('Web server');
      await editor.press('Enter');
      await expect.poll(async () => (await element(page, 'server'))?.name).toBe('Web server');
    });

    test('auto layout ranks the nodes by their paths and leaves what is inside where it is', async ({ page }) => {
      await nest(page);
      const inside = await viewNode(page, 'vn-war');
      await page.getByRole('button', { name: 'View', exact: true }).click();
      await page.getByText('Magic Layout').click();
      await expect.poll(async () => {
        const [server, db] = [await viewNode(page, 'vn-server'), await viewNode(page, 'vn-db')];
        return db.y - server.y;
      }).toBeGreaterThan(80);
      expect(await viewNode(page, 'vn-war')).toMatchObject({ x: inside.x, y: inside.y, parentPackageId: 'vn-server' });
    });

    if (!standalone) {
      test('"Delete from Model" takes the node with its insides and lines, and one Ctrl+Z restores them', async ({ page }) => {
        await nest(page);
        const where = await box(page, 'vn-server');
        await page.mouse.click(where.x + where.width / 2, where.y + 30, { button: 'right' });
        await page.getByRole('button', { name: /delete from model/i }).click();
        await expect.poll(async () => (await element(page, 'server'))).toBeUndefined();
        expect(await element(page, 'war')).toBeUndefined();
        expect(await lines(page)).toHaveLength(0);
        expect((await getView(page)).nodes).toHaveLength(2);
        await page.keyboard.press('Control+z');
        await expect.poll(async () => (await element(page, 'war'))?.parentNodeId).toBe('server');
        expect(await lines(page)).toHaveLength(1);
      });
    }
  });
}

const PARTS = {
  elements: [
    { id: 'server', vnId: 'vn-server', kind: 'DEVICE', name: 'Server', x: 80, y: 120 },
    { id: 'war', vnId: 'vn-war', kind: 'ARTIFACT', name: 'shop', x: 120, y: 360 },
    { id: 'orders', vnId: 'vn-orders', kind: 'COMPONENT', name: 'Orders', x: 480, y: 360 },
  ],
};

for (const standalone of [true, false]) {
  test.describe(`Deployment components — ${standalone ? 'standalone file' : 'project model'}`, () => {
    test.beforeEach(async ({ page }) => {
      await page.goto('/__e2e');
      await page.waitForFunction(() => !!window.__libreumlE2E);
      await page.evaluate(([spec, own]) => (window.__libreumlE2E as unknown as Harness)
        .seedDeployment({ ...(spec as object), standalone: own }), [PARTS, standalone] as const);
      await waitClickable(page, 'vn-orders');
      await page.getByRole('button', { name: 'No thanks' }).click().catch(() => {});
    });

    const dump = <T>(page: Page, collection: string) => page.evaluate(
      ([c, own]) => {
        const h = window.__libreumlE2E as unknown as Harness;
        return Object.values((own ? h.modelDump(c as string) : h.projectDump(c as string)) ?? {});
      },
      [collection, standalone] as const,
    ) as Promise<T[]>;
    const connect = async (page: Page, mode: string, from: string, to: string) => {
      await page.evaluate((m) => (window.__libreumlE2E as unknown as Harness).setConnectionMode(m), mode);
      const r = await box(page, from);
      await dragFromTo(page, { x: r.x + r.width - 4, y: r.y + r.height / 2 }, await middle(page, to));
    };
    const texts = (page: Page) => page.evaluate(() => (window.__libreumlE2E as unknown as Harness).stageTexts());

    test('an artifact manifests a component, and a component does not go on a node by itself', async ({ page }) => {
      expect(await texts(page)).toEqual(expect.arrayContaining(['«component»', 'Orders']));
      await connect(page, 'ASSOCIATION', 'vn-war', 'vn-orders');
      await expect.poll(async () => (await dump<Line>(page, 'relations')).length).toBe(1);
      expect((await dump<Line>(page, 'relations'))[0]).toMatchObject({ kind: 'MANIFESTATION', sourceId: 'war', targetId: 'orders' });
      await expect.poll(() => texts(page)).toContain('«manifest»');

      await connect(page, 'ASSOCIATION', 'vn-orders', 'vn-server');
      await expect(page.getByText('A component reaches a node through an artifact that manifests it.')).toBeVisible();
      expect(await dump<Line>(page, 'relations')).toHaveLength(1);
    });

    test('a component dragged or dropped onto a node stays outside it', async ({ page }) => {
      await drag(page, await middle(page, 'vn-orders'), await middle(page, 'vn-server'));
      await expect.poll(async () => (await viewNode(page, 'vn-orders')).x).toBeLessThan(300);
      expect((await viewNode(page, 'vn-orders')).parentPackageId ?? null).toBeNull();

      const where = await box(page, 'vn-server');
      await page.evaluate((point) => {
        const canvas = document.querySelector('canvas')!;
        const dataTransfer = new DataTransfer();
        dataTransfer.setData('application/libreuml-node', 'dp_component');
        for (const type of ['dragover', 'drop']) {
          canvas.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, clientX: point.x, clientY: point.y, dataTransfer }));
        }
      }, { x: where.x + 20, y: where.y + where.height - 8 });
      await expect.poll(async () => (await dump<Element>(page, 'components')).length).toBe(2);
      expect((await getView(page)).nodes.filter((n) => n.parentPackageId)).toHaveLength(0);
    });

    test('exports the diagram as XMI', async ({ page }) => {
      await connect(page, 'ASSOCIATION', 'vn-war', 'vn-orders');
      await expect.poll(async () => (await dump<Line>(page, 'relations')).length).toBe(1);

      await page.getByRole('button', { name: 'Export', exact: true }).click();
      await page.getByText('Export Diagram...').click();
      await page.getByRole('button', { name: 'XMI', exact: true }).click();
      const download = page.waitForEvent('download');
      await page.getByRole('button', { name: 'Export', exact: true }).last().click();

      const xml = await readFile((await (await download).path())!, 'utf-8');
      for (const part of ['uml:Device', 'uml:Artifact', 'uml:Component', 'uml:Manifestation']) expect(xml).toContain(part);
    });

    test('a component is renamed from its properties', async ({ page }) => {
      const at = await middle(page, 'vn-orders');
      await page.mouse.click(at.x, at.y, { button: 'right' });
      await page.getByRole('button', { name: 'Properties', exact: true }).click();
      const dialog = page.getByTestId('deployment-props');
      await dialog.getByLabel('Component name').fill('Billing');
      await dialog.getByRole('button', { name: 'Save' }).click();
      await expect.poll(async () => (await dump<Element>(page, 'components'))[0].name).toBe('Billing');

      await page.getByRole('button', { name: 'Show Bottom Panel' }).click();
      await page.getByRole('button', { name: /^Problems/ }).click();
      await expect(page.getByText('No artifact manifests the component “Billing”.')).toBeVisible();
    });
  });
}
