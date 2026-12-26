/**
 * Drawing a sequence diagram with the pointer: press on a lifeline, release on
 * one, type the name.
 */
import { test, expect, nodeRect, dragFromTo, waitClickable } from './fixtures';
import type { Page } from '@playwright/test';

const SEQ = {
  diagramType: 'SEQUENCE_DIAGRAM',
  lifelines: [
    { id: 'llA', vnId: 'vn-a', name: 'Alpha', x: 100, y: 60 },
    { id: 'llB', vnId: 'vn-b', name: 'Beta', x: 420, y: 60 },
  ],
  messages: [],
};

interface Message {
  name: string;
  sourceLifelineId: string;
  targetLifelineId: string;
  sequenceNumber: number;
}

const messages = async (page: Page): Promise<Message[]> =>
  Object.values(
    ((await page.evaluate(() => (window.__libreumlE2E as unknown as { modelDump: (c: string) => unknown })
      .modelDump('messages'))) ?? {}) as Record<string, Message>,
  ).sort((a, b) => a.sequenceNumber - b.sequenceNumber);

async function seed(page: Page) {
  await page.goto('/__e2e');
  await page.waitForFunction(() => !!window.__libreumlE2E);
  await page.evaluate((s) => (window.__libreumlE2E as unknown as { seedSequence: (s: unknown) => void })
    .seedSequence(s), SEQ);
  await waitClickable(page, 'vn-a');
}

/** A point on the lifeline's line, `below` pixels under the top of its head. */
async function onLine(page: Page, vnId: string, below: number) {
  const r = (await nodeRect(page, vnId))!;
  return { x: r.x + r.width / 2, y: r.y + below };
}

const nameEditor = (page: Page) => page.locator('input:focus');

test('a drawn message asks for its name where it was drawn', async ({ page }) => {
  await seed(page);

  await dragFromTo(page, await onLine(page, 'vn-a', 100), await onLine(page, 'vn-b', 100));
  await expect(nameEditor(page)).toHaveValue('sync message');
  await page.keyboard.type('login');
  await page.keyboard.press('Enter');

  expect(await messages(page)).toMatchObject([{ name: 'login', sourceLifelineId: 'llA', targetLifelineId: 'llB' }]);
});

test('escape keeps the placeholder name', async ({ page }) => {
  await seed(page);

  await dragFromTo(page, await onLine(page, 'vn-a', 100), await onLine(page, 'vn-b', 100));
  await expect(nameEditor(page)).toHaveValue('sync message');
  await page.keyboard.press('Escape');

  await expect(nameEditor(page)).toHaveCount(0);
  expect((await messages(page))[0].name).toBe('sync message');
});

test('an empty diagram has room to draw well below the first message', async ({ page }) => {
  await seed(page);

  await dragFromTo(page, await onLine(page, 'vn-a', 340), await onLine(page, 'vn-b', 340));

  expect(await messages(page)).toHaveLength(1);
});

test('dragging down a lifeline draws a message to itself', async ({ page }) => {
  await seed(page);

  await dragFromTo(page, await onLine(page, 'vn-a', 100), await onLine(page, 'vn-a', 160));
  await expect(nameEditor(page)).toBeVisible();

  expect(await messages(page)).toMatchObject([{ sourceLifelineId: 'llA', targetLifelineId: 'llA' }]);
});

test('a press with no mouse move before it still draws', async ({ page }) => {
  await seed(page);
  const from = await onLine(page, 'vn-a', 100);
  const to = await onLine(page, 'vn-b', 100);

  // A finger sends a press with no hover before it. Rest the pointer elsewhere
  // (so no anchor is remembered), then press on the line without telling the
  // canvas the pointer travelled there.
  await page.mouse.move(5, 5);
  await page.evaluate(({ x, y }) => {
    const canvas = document.elementFromPoint(x, y)!;
    canvas.dispatchEvent(new MouseEvent('mousedown', { clientX: x, clientY: y, button: 0, bubbles: true }));
  }, from);
  await page.mouse.move(to.x, to.y, { steps: 8 });
  await page.evaluate(({ x, y }) => {
    const canvas = document.elementFromPoint(x, y)!;
    canvas.dispatchEvent(new MouseEvent('mouseup', { clientX: x, clientY: y, button: 0, bubbles: true }));
  }, to);

  expect(await messages(page)).toHaveLength(1);
});

test('dragging with the right button pans and draws nothing', async ({ page }) => {
  await seed(page);
  const from = await onLine(page, 'vn-a', 100);

  await page.mouse.move(from.x, from.y);
  await page.mouse.down({ button: 'right' });
  await page.mouse.move(from.x, from.y + 80, { steps: 8 });
  await page.mouse.up({ button: 'right' });

  expect(await messages(page)).toHaveLength(0);
});
