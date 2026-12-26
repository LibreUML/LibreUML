/**
 * What floats over the canvas, and a drag held on one axis, keep to their node
 * once the canvas is panned and zoomed.
 */
import { test, expect, gotoHarness, waitClickable, nodeRect, nodeCenter } from './fixtures';

test('the floating toolbar sits over its node after a zoom', async ({ page }) => {
  await gotoHarness(page);
  await waitClickable(page, 'vn-a');

  const check = async () => {
    const rect = (await nodeRect(page, 'vn-a'))!;
    const bar = page.getByRole('toolbar');
    await expect(bar).toBeVisible();
    await expect.poll(async () => {
      const box = (await bar.boundingBox())!;
      return Math.abs(box.x + box.width / 2 - (rect.x + rect.width / 2));
    }).toBeLessThan(3);
    const box = (await bar.boundingBox())!;
    expect(box.y + box.height).toBeLessThanOrEqual(rect.y + 2);
  };

  const first = nodeCenter((await nodeRect(page, 'vn-a'))!);
  await page.mouse.click(first.x, first.y);
  await check();
  const before = (await nodeRect(page, 'vn-a'))!;
  await page.mouse.move(first.x + 150, first.y + 120);
  await page.mouse.wheel(0, -240);
  await expect.poll(async () => (await nodeRect(page, 'vn-a'))!.width).not.toBeCloseTo(before.width, 0);
  await check();
});

test('a lifeline drags sideways only, on a zoomed canvas', async ({ page }) => {
  await page.goto('/__e2e');
  await page.waitForFunction(() => !!window.__libreumlE2E);
  await page.evaluate(() => (window.__libreumlE2E as unknown as { seedSequence: (s: unknown) => void }).seedSequence({
    diagramType: 'SEQUENCE_DIAGRAM',
    lifelines: [{ id: 'llA', vnId: 'vn-a', name: 'Alpha', x: 160, y: 70 }],
    messages: [],
    activations: [],
    fragments: [],
  }));
  await waitClickable(page, 'vn-a');
  const start = (await nodeRect(page, 'vn-a'))!;
  await page.mouse.move(400, 300);
  await page.mouse.wheel(0, -240);
  await expect.poll(async () => (await nodeRect(page, 'vn-a'))!.width).not.toBeCloseTo(start.width, 0);

  const before = (await nodeRect(page, 'vn-a'))!;
  const head = { x: before.x + before.width / 2, y: before.y + 12 };
  await page.mouse.move(head.x, head.y);
  await page.mouse.down();
  await page.mouse.move(head.x + 90, head.y + 80, { steps: 8 });
  // Held at its height while the button is still down, and it follows sideways.
  const during = (await nodeRect(page, 'vn-a'))!;
  await page.mouse.up();
  expect(Math.abs(during.y - before.y)).toBeLessThan(2);
  expect(during.x - before.x).toBeGreaterThan(60);
});
