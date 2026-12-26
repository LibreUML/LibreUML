/**
 * State machine diagrams in a real browser, on both surfaces: a file that owns
 * its model and one that draws the project's.
 */
import { readFile } from 'node:fs/promises';
import { test, expect, type Page } from '@playwright/test';
import { dragFromTo, edgeMidpoint, getView, nodeRect, waitClickable } from './fixtures';

const SPEC = {
  vertices: [
    { id: 'start', vnId: 'vn-start', type: 'INITIAL', x: 40, y: 230 },
    { id: 'open', vnId: 'vn-open', type: 'STATE', name: 'Open', entry: 'lock()', x: 140, y: 200 },
    { id: 'paid', vnId: 'vn-paid', type: 'STATE', name: 'Paid', x: 440, y: 200 },
    { id: 'end', vnId: 'vn-end', type: 'FINAL', x: 640, y: 228 },
  ],
  transitions: [
    { id: 't1', source: 'start', target: 'open' },
    { id: 't2', source: 'open', target: 'paid', trigger: 'pay', guard: 'total > 0' },
  ],
};

type Harness = {
  seedStates: (s: unknown) => void;
  setConnectionMode: (m: string) => void;
  stageTexts: () => string[];
  modelDump: (c: string) => Record<string, unknown> | null;
  projectDump: (c: string) => Record<string, unknown> | null;
};

async function seed(page: Page, standalone: boolean) {
  await page.goto('/__e2e');
  await page.waitForFunction(() => !!window.__libreumlE2E);
  await page.evaluate(([spec, own]) => (window.__libreumlE2E as unknown as Harness)
    .seedStates({ ...(spec as object), standalone: own }), [SPEC, standalone] as const);
  await waitClickable(page, 'vn-open');
  await page.getByRole('button', { name: 'No thanks' }).click().catch(() => {});
}

const texts = (page: Page) => page.evaluate(() => (window.__libreumlE2E as unknown as Harness).stageTexts());
const middle = async (page: Page, id: string) => {
  const r = (await nodeRect(page, id))!;
  return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
};

for (const standalone of [true, false]) {
  test.describe(`State machine — ${standalone ? 'standalone file' : 'project model'}`, () => {
    test.beforeEach(async ({ page }) => seed(page, standalone));

    const dump = (page: Page, collection: string) => page.evaluate(
      ([c, own]) => {
        const h = window.__libreumlE2E as unknown as Harness;
        return Object.values((own ? h.modelDump(c as string) : h.projectDump(c as string)) ?? {});
      },
      [collection, standalone] as const,
    ) as Promise<Record<string, unknown>[]>;

    test('paints the states, their behaviours and the transition labels', async ({ page }) => {
      const t = await texts(page);
      expect(t).toEqual(expect.arrayContaining(['Open', 'Paid', 'entry / lock()', 'pay [total > 0]']));
    });

    const openLineDialog = async (page: Page, edgeId: string) => {
      const at = (await edgeMidpoint(page, edgeId))!;
      await page.mouse.click(at.x, at.y, { button: 'right' });
      await expect(page.getByRole('button', { name: 'Guardar' })).toBeVisible();
    };

    test('a transition stays a transition in the line dialog, and only turns round where that means something', async ({ page }) => {
      await openLineDialog(page, 've-t1');
      // What it is follows from what it joins: there is no other kind to pick.
      await expect(page.getByRole('combobox')).toHaveCount(0);
      await expect(page.getByText('Open', { exact: true }).last()).toBeVisible();

      await page.getByRole('button', { name: 'Cambiar Dirección' }).click();
      await page.getByRole('button', { name: 'Guardar' }).click();
      const kept = (await dump(page, 'relations')).find((r) => r.id === 't1')!;
      expect(kept).toMatchObject({ kind: 'TRANSITION', sourceId: 'start', targetId: 'open' });
    });

    test('draws a transition in one undo step, and the Delete key only takes a state off the diagram', async ({ page }) => {
      await page.evaluate(() => (window.__libreumlE2E as unknown as Harness).setConnectionMode('TRANSITION'));
      const paid = (await nodeRect(page, 'vn-paid'))!;
      await dragFromTo(page, { x: paid.x + paid.width - 4, y: paid.y + paid.height / 2 }, await middle(page, 'vn-end'));
      await expect.poll(async () => (await dump(page, 'relations')).length).toBe(3);
      expect((await dump(page, 'relations')).some((r) => r.kind === 'TRANSITION' && r.sourceId === 'paid' && r.targetId === 'end')).toBe(true);
      await page.keyboard.press('Control+z');
      await expect.poll(async () => (await dump(page, 'relations')).length).toBe(2);

      await page.evaluate(() => (window.__libreumlE2E as unknown as Harness).setConnectionMode(''));
      const where = await middle(page, 'vn-paid');
      await page.mouse.click(where.x, where.y);
      await page.keyboard.press('Delete');
      await expect.poll(async () => (await getView(page)).nodes.length).toBe(3);
      expect((await dump(page, 'stateVertices')).length).toBe(4);
    });

    if (!standalone) {
      test('"Delete from Model" takes the state and its transitions, and one Ctrl+Z restores them', async ({ page }) => {
        const where = await middle(page, 'vn-open');
        await page.mouse.click(where.x, where.y, { button: 'right' });
        await page.getByRole('button', { name: 'Delete from Model' }).click();
        await expect.poll(async () => (await dump(page, 'stateVertices')).length).toBe(3);
        expect(await dump(page, 'relations')).toEqual([]);
        expect((await getView(page)).nodes.map((n) => n.id)).not.toContain('vn-open');

        await page.keyboard.press('Control+z');
        await expect.poll(async () => (await dump(page, 'stateVertices')).length).toBe(4);
        expect((await dump(page, 'relations')).length).toBe(2);
        expect((await getView(page)).nodes.map((n) => n.id)).toContain('vn-open');
      });
    }

    test('refuses a transition that leaves the final state', async ({ page }) => {
      await page.evaluate(() => (window.__libreumlE2E as unknown as Harness).setConnectionMode('TRANSITION'));
      const end = (await nodeRect(page, 'vn-end'))!;
      await dragFromTo(page, { x: end.x + 3, y: end.y + end.height / 2 }, await middle(page, 'vn-paid'));
      await page.waitForTimeout(300);
      expect((await dump(page, 'relations')).length).toBe(2);
    });

    test('opens a transition\'s properties on double-click and writes its label', async ({ page }) => {
      const at = await page.evaluate(() => (window.__libreumlE2E as unknown as { edgeMidpoint: (id: string) => { x: number; y: number } }).edgeMidpoint('ve-t2'));
      await expect(async () => {
        await page.mouse.dblclick(at.x, at.y);
        await expect(page.getByText('When and what happens')).toBeVisible({ timeout: 1000 });
      }).toPass({ timeout: 10_000 });
      // Brackets typed by habit are not written twice.
      await page.getByText('Guard', { exact: true }).locator('xpath=following-sibling::input').fill('[total > 10]');
      await page.getByText('Effect', { exact: true }).locator('xpath=following-sibling::input').fill('charge()');
      await page.getByRole('button', { name: 'Save' }).click();
      await expect.poll(() => texts(page)).toContain('pay [total > 10] / charge()');
    });

    test('names the machine from the canvas menu', async ({ page }) => {
      await page.mouse.click(400, 480, { button: 'right' });
      await page.getByRole('button', { name: 'State machine properties…' }).click();
      await page.getByLabel('Machine name').fill('Order life cycle');
      await page.getByRole('button', { name: 'Save' }).click();
      await expect.poll(async () => (await dump(page, 'stateMachines'))[0]?.name).toBe('Order life cycle');
      expect((await dump(page, 'stateMachines')).length).toBe(1);
    });

    test('adds a state from the canvas menu in one undo step', async ({ page }) => {
      await page.mouse.click(400, 480, { button: 'right' });
      await page.getByText('Add state', { exact: true }).click();
      await expect.poll(async () => (await dump(page, 'stateVertices')).length).toBe(5);
      expect((await getView(page)).nodes.length).toBe(5);

      await page.keyboard.press('Control+z');
      await expect.poll(async () => (await dump(page, 'stateVertices')).length).toBe(4);
      expect((await getView(page)).nodes.length).toBe(4);
    });

    test('renames a state where it is drawn on double-click', async ({ page }) => {
      const where = await middle(page, 'vn-open');
      await page.mouse.dblclick(where.x, where.y);
      const input = page.locator('input:focus');
      await expect(input).toHaveValue('Open');
      await input.fill('Draft');
      await input.press('Enter');
      await expect.poll(() => texts(page)).toContain('Draft');
      expect((await dump(page, 'stateVertices')).find((v) => v.id === 'open')).toMatchObject({ name: 'Draft', entry: 'lock()' });
      // In place: no dialog was opened to do it.
      await expect(page.getByRole('button', { name: 'Save' })).toHaveCount(0);
    });

    test('exports the machine as XMI', async ({ page }) => {
      await page.getByRole('button', { name: 'Export', exact: true }).click();
      await page.getByText('Export Diagram...').click();
      await page.getByRole('button', { name: 'XMI', exact: true }).click();
      const download = page.waitForEvent('download');
      await page.getByRole('button', { name: 'Export', exact: true }).last().click();

      const xml = await readFile((await (await download).path())!, 'utf-8');
      expect(xml).toContain('uml:StateMachine');
      expect(xml).toContain('name="Open"');
      expect(xml).toContain('uml:SignalEvent');
    });

    test('edits a state\'s behaviours in its properties', async ({ page }) => {
      const where = await middle(page, 'vn-open');
      await page.mouse.click(where.x, where.y, { button: 'right' });
      await page.getByText('Properties…', { exact: true }).click();
      const exit = page.getByText('On exit', { exact: true }).locator('xpath=following-sibling::input');
      await exit.fill('unlock()');
      await page.getByRole('button', { name: 'Save' }).click();

      await expect.poll(() => texts(page)).toContain('exit / unlock()');
      expect((await dump(page, 'stateVertices')).find((v) => v.id === 'open')).toMatchObject({ entry: 'lock()', exit: 'unlock()' });
    });
  });
}
