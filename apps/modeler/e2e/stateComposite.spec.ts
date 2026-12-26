/**
 * Composite states in a real browser: what the mouse puts inside a state
 * belongs to it, on both surfaces.
 */
import { test, expect, type Page } from '@playwright/test';
import { dragFromTo, getView, nodeRect, waitClickable } from './fixtures';

const SPEC = {
  vertices: [
    { id: 'start', vnId: 'vn-start', type: 'INITIAL', x: 40, y: 230 },
    { id: 'open', vnId: 'vn-open', type: 'STATE', name: 'Open', x: 160, y: 160 },
    { id: 'paid', vnId: 'vn-paid', type: 'STATE', name: 'Paid', x: 440, y: 200 },
    { id: 'end', vnId: 'vn-end', type: 'FINAL', x: 640, y: 228 },
  ],
  transitions: [{ id: 't1', source: 'start', target: 'open' }],
};

type Harness = {
  seedStates: (s: unknown) => void;
  modelDump: (c: string) => Record<string, unknown> | null;
  projectDump: (c: string) => Record<string, unknown> | null;
};

const box = async (page: Page, id: string) => (await nodeRect(page, id))!;
const middle = async (page: Page, id: string) => {
  const r = await box(page, id);
  return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
};
const viewNode = async (page: Page, id: string) => (await getView(page)).nodes.find((n) => n.id === id)!;

for (const standalone of [true, false]) {
  test.describe(`Composite states — ${standalone ? 'standalone file' : 'project model'}`, () => {
    test.beforeEach(async ({ page }) => {
      await page.goto('/__e2e');
      await page.waitForFunction(() => !!window.__libreumlE2E);
      await page.evaluate(([spec, own]) => (window.__libreumlE2E as unknown as Harness)
        .seedStates({ ...(spec as object), standalone: own }), [SPEC, standalone] as const);
      await waitClickable(page, 'vn-open');
      await page.getByRole('button', { name: 'No thanks' }).click().catch(() => {});
    });

    const vertices = (page: Page) => page.evaluate((own) => {
      const h = window.__libreumlE2E as unknown as Harness;
      return Object.values((own ? h.modelDump('stateVertices') : h.projectDump('stateVertices')) ?? {});
    }, standalone) as Promise<{ id: string; name: string; parentStateId?: string }[]>;
    const holderOf = async (page: Page, id: string) => (await vertices(page)).find((v) => v.id === id)?.parentStateId;

    /** Drags Paid onto Open. */
    const nest = async (page: Page) => {
      await dragFromTo(page, await middle(page, 'vn-paid'), await middle(page, 'vn-open'));
      await expect.poll(() => holderOf(page, 'paid')).toBe('open');
      await waitClickable(page, 'vn-paid');
    };

    test('takes in a state dropped on another, growing to hold it, in one undo step', async ({ page }) => {
      const alone = await box(page, 'vn-open');
      await nest(page);
      expect((await viewNode(page, 'vn-paid')).parentPackageId).toBe('vn-open');
      const holder = await box(page, 'vn-open');
      const held = await box(page, 'vn-paid');
      expect(holder.height).toBeGreaterThan(alone.height);
      expect(held.x).toBeGreaterThanOrEqual(holder.x);
      expect(held.y).toBeGreaterThan(holder.y + 20);
      expect(held.x + held.width).toBeLessThanOrEqual(holder.x + holder.width);
      expect(held.y + held.height).toBeLessThanOrEqual(holder.y + holder.height);

      await page.keyboard.press('Control+z');
      await expect.poll(() => holderOf(page, 'paid')).toBeUndefined();
      expect(await viewNode(page, 'vn-paid')).toMatchObject({ x: 440, y: 200 });
      expect((await viewNode(page, 'vn-paid')).parentPackageId ?? null).toBeNull();
    });

    test('carries its insides when moved, and lets them go when they are dragged out', async ({ page }) => {
      await nest(page);
      const inside = await viewNode(page, 'vn-paid');
      const before = await box(page, 'vn-paid');
      const title = await box(page, 'vn-open');
      await dragFromTo(page, { x: title.x + title.width / 2, y: title.y + 12 }, { x: title.x + title.width / 2 + 200, y: title.y + 132 });
      await expect.poll(async () => (await box(page, 'vn-paid')).x).toBeGreaterThan(before.x + 150);
      expect(await viewNode(page, 'vn-paid')).toMatchObject({ x: inside.x, y: inside.y, parentPackageId: 'vn-open' });
      expect(await holderOf(page, 'paid')).toBe('open');

      await waitClickable(page, 'vn-paid');
      await dragFromTo(page, await middle(page, 'vn-paid'), { x: 700, y: 520 });
      await expect.poll(() => holderOf(page, 'paid')).toBeUndefined();
      expect((await viewNode(page, 'vn-paid')).parentPackageId ?? null).toBeNull();
      const freed = await middle(page, 'vn-paid');
      expect(Math.abs(freed.x - 700)).toBeLessThan(20);
      expect(Math.abs(freed.y - 520)).toBeLessThan(20);
    });

    test('a state dropped from the palette onto a state is born inside it, in one undo step', async ({ page }) => {
      const at = await middle(page, 'vn-open');
      await page.evaluate(({ x, y }) => {
        const canvas = document.querySelector('canvas')!;
        const dataTransfer = new DataTransfer();
        dataTransfer.setData('application/libreuml-node', 'sm_state');
        for (const type of ['dragover', 'drop']) {
          canvas.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer, clientX: x, clientY: y }));
        }
      }, at);

      await expect.poll(async () => (await vertices(page)).length).toBe(5);
      const born = (await vertices(page)).find((v) => !['start', 'open', 'paid', 'end'].includes(v.id))!;
      expect(born.parentStateId).toBe('open');
      expect((await getView(page)).nodes.find((n) => n.elementId === born.id)!.parentPackageId).toBe('vn-open');

      await page.keyboard.press('Control+z');
      await expect.poll(async () => (await vertices(page)).length).toBe(4);
      expect((await getView(page)).nodes.length).toBe(4);
    });

    test('keeps a state inside when it is moved within its holder', async ({ page }) => {
      await nest(page);
      const before = await box(page, 'vn-paid');
      const from = await middle(page, 'vn-paid');
      await dragFromTo(page, from, { x: from.x + 24, y: from.y + 16 });
      await expect.poll(async () => (await box(page, 'vn-paid')).x).toBeGreaterThan(before.x + 10);
      expect((await viewNode(page, 'vn-paid')).parentPackageId).toBe('vn-open');
      expect(await holderOf(page, 'paid')).toBe('open');
    });

    test('duplicates a nested state beside itself, inside the same holder', async ({ page }) => {
      await nest(page);
      const at = await middle(page, 'vn-paid');
      await page.mouse.click(at.x, at.y, { button: 'right' });
      await page.getByRole('button', { name: /^Duplicate/ }).click();
      await expect.poll(async () => (await vertices(page)).length).toBe(5);
      const copy = (await vertices(page)).find((v) => v.name === 'Paid 2')!;
      expect(copy.parentStateId).toBe('open');
      expect((await getView(page)).nodes.find((n) => n.elementId === copy.id)!.parentPackageId).toBe('vn-open');
    });

    test('resizes a composite by its corner, never below what it holds', async ({ page }) => {
      await nest(page);
      const small = await box(page, 'vn-open');
      const select = async () => {
        const at = await box(page, 'vn-open');
        await page.mouse.click(700, 520);
        await page.mouse.click(at.x + at.width * 0.25, at.y + 12);
      };
      await select();
      await dragFromTo(page, { x: small.x + small.width - 1, y: small.y + small.height - 1 }, { x: small.x + 320, y: small.y + 220 });
      await expect.poll(async () => (await viewNode(page, 'vn-open')).width ?? 0).toBeGreaterThan(280);
      const big = await box(page, 'vn-open');
      expect(big.width).toBeGreaterThan(small.width + 100);

      await select();
      await dragFromTo(page, { x: big.x + big.width - 1, y: big.y + big.height - 1 }, { x: big.x + 20, y: big.y + 20 });
      await expect.poll(async () => (await box(page, 'vn-open')).width).toBeLessThan(big.width - 100);
      const held = await box(page, 'vn-paid');
      const least = await box(page, 'vn-open');
      expect(least.x + least.width).toBeGreaterThanOrEqual(held.x + held.width);
      expect(least.y + least.height).toBeGreaterThanOrEqual(held.y + held.height);
    });

    test('lays out the diagram around a composite without scattering what it holds', async ({ page }) => {
      await nest(page);
      const inside = await viewNode(page, 'vn-paid');
      const before = await viewNode(page, 'vn-open');
      await page.getByRole('button', { name: 'View', exact: true }).click();
      await page.getByText('Magic Layout').click();
      await expect.poll(async () => (await viewNode(page, 'vn-open')).y).not.toBe(before.y);
      expect(await viewNode(page, 'vn-paid')).toMatchObject({ x: inside.x, y: inside.y, parentPackageId: 'vn-open' });
      // The transitions of this file's own model rank what they join: the start comes first.
      expect((await viewNode(page, 'vn-open')).y).toBeGreaterThan((await viewNode(page, 'vn-start')).y + 50);
    });

    test('Delete takes a composite and what is drawn in it off the diagram, not out of the model', async ({ page }) => {
      await nest(page);
      const holder = await box(page, 'vn-open');
      await page.mouse.click(700, 520);
      await page.mouse.click(holder.x + holder.width / 2, holder.y + 12);
      await page.keyboard.press('Delete');
      await expect.poll(async () => (await getView(page)).nodes.map((n) => n.id).sort()).toEqual(['vn-end', 'vn-start']);
      expect((await getView(page)).edges).toEqual([]);
      expect((await vertices(page)).length).toBe(4);

      await page.keyboard.press('Control+z');
      await expect.poll(async () => (await getView(page)).nodes.length).toBe(4);
    });

    if (!standalone) {
      test('"Delete from Model" takes a composite with everything inside it', async ({ page }) => {
        await nest(page);
        const holder = await box(page, 'vn-open');
        await page.mouse.click(holder.x + holder.width / 2, holder.y + 12, { button: 'right' });
        await page.getByRole('button', { name: 'Delete from Model' }).click();
        await expect.poll(async () => (await vertices(page)).map((v) => v.id).sort()).toEqual(['end', 'start']);
        expect((await getView(page)).nodes.map((n) => n.id).sort()).toEqual(['vn-end', 'vn-start']);

        await page.keyboard.press('Control+z');
        await expect.poll(async () => (await vertices(page)).length).toBe(4);
        expect(await holderOf(page, 'paid')).toBe('open');
      });
    }
  });
}
