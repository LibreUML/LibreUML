/**
 * "Duplicate" in the node menu copies the element with the figure, and is not
 * offered where the element cannot be copied.
 */
import { test, expect, type Page } from '@playwright/test';
import { nodeRect, waitClickable } from './fixtures';

type Harness = {
  seedActivity: (spec: unknown) => void;
  seedSequence: (spec: unknown) => void;
  modelDump: (collection: string) => Record<string, unknown> | null;
  projectDump: (collection: string) => Record<string, unknown> | null;
};

async function open(page: Page, seed: 'seedActivity' | 'seedSequence', spec: object, vnId: string) {
  await page.goto('/__e2e');
  await page.waitForFunction(() => !!window.__libreumlE2E);
  await page.evaluate(([name, s]) => (window.__libreumlE2E as unknown as Harness)[name as 'seedActivity'](s), [seed, spec] as const);
  await waitClickable(page, vnId);
  await page.getByRole('button', { name: 'No thanks' }).click().catch(() => {});
}

async function menuOf(page: Page, vnId: string) {
  const r = (await nodeRect(page, vnId))!;
  await page.mouse.click(r.x + r.width / 2, r.y + Math.min(14, r.height / 2), { button: 'right' });
}

for (const standalone of [true, false]) {
  const where = standalone ? 'standalone file' : 'project model';

  test(`duplicates an action with its element — ${where}`, async ({ page }) => {
    await open(page, 'seedActivity', {
      standalone,
      nodes: [{ id: 'ship', vnId: 'vn-ship', activityType: 'ACTION', name: 'Ship', x: 200, y: 160 }],
    }, 'vn-ship');
    const names = () => page.evaluate((own) => {
      const h = window.__libreumlE2E as unknown as Harness;
      const all = (own ? h.modelDump('activityNodes') : h.projectDump('activityNodes')) ?? {};
      return Object.values(all).map((n) => (n as { name: string }).name).sort();
    }, standalone);

    await menuOf(page, 'vn-ship');
    await page.getByText('Duplicate', { exact: true }).click();

    await expect.poll(names).toEqual(['Ship', 'Ship 2']);
  });
}

test('offers no duplicate for a lifeline', async ({ page }) => {
  await open(page, 'seedSequence', {
    diagramType: 'SEQUENCE_DIAGRAM',
    lifelines: [{ id: 'a', vnId: 'vn-a', name: 'Client', x: 160, y: 80 }],
  }, 'vn-a');

  await menuOf(page, 'vn-a');

  await expect(page.getByText('Remove from Diagram', { exact: true })).toBeVisible();
  await expect(page.getByText('Duplicate', { exact: true })).toHaveCount(0);
});
