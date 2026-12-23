/**
 * The gestures every node inherits from the canvas, tried on every diagram type
 * the harness can seed, in a project file and in a standalone one. New node
 * kinds get these for free — so this is where one that misbehaves shows up.
 */
import { test, expect, dragFromTo, nodeCenter, nodeRect } from './fixtures';
import type { Page } from '@playwright/test';

interface Case {
  name: string;
  seed: (page: Page, standalone: boolean) => Promise<unknown>;
  /** The node the gestures are tried on, and one that must not be disturbed. */
  target: string;
  other: string;
  /** Lifelines only slide sideways, and are held by the head: their line draws messages. */
  sideways?: boolean;
}

type Api = Record<string, (...args: unknown[]) => void>;
const call = (method: string, ...args: unknown[]) => (page: Page) =>
  page.evaluate(([m, a]) => (window.__libreumlE2E as unknown as Api)[m as string](...(a as unknown[])), [method, args] as const);
const withSpec = (method: string, spec: object) => (page: Page, standalone: boolean) =>
  call(method, { ...spec, standalone })(page);

const CASES: Case[] = [
  {
    name: 'class',
    seed: withSpec('seed', {
      nodes: [
        { id: 'vn-a', elementId: 'cls-a', name: 'Alpha', x: 120, y: 120 },
        { id: 'vn-b', elementId: 'cls-b', name: 'Beta', x: 480, y: 360 },
      ],
    }),
    target: 'vn-a', other: 'vn-b',
  },
  {
    name: 'sequence',
    seed: withSpec('seedSequence', {
      diagramType: 'SEQUENCE_DIAGRAM',
      lifelines: [
        { id: 'll-a', vnId: 'vn-a', name: 'a', x: 140, y: 80 },
        { id: 'll-b', vnId: 'vn-b', name: 'b', x: 460, y: 80 },
      ],
    }),
    target: 'vn-a', other: 'vn-b', sideways: true,
  },
  {
    name: 'activity',
    seed: withSpec('seedActivity', {
      nodes: [
        { id: 'act-a', vnId: 'vn-a', activityType: 'ACTION', name: 'Pay', x: 140, y: 120 },
        { id: 'act-b', vnId: 'vn-b', activityType: 'ACTION', name: 'Ship', x: 460, y: 320 },
      ],
    }),
    target: 'vn-a', other: 'vn-b',
  },
  {
    name: 'entity-relationship',
    seed: withSpec('seedEr', {
      entities: [
        { id: 'e-a', vnId: 'vn-a', name: 'Order', x: 140, y: 120 },
        { id: 'e-b', vnId: 'vn-b', name: 'Item', x: 460, y: 320 },
      ],
    }),
    target: 'vn-a', other: 'vn-b',
  },
  {
    name: 'architecture',
    seed: (page, standalone) => call('seedArchitecture', 'CONTEXT', standalone)(page),
    target: 'vn-user', other: 'vn-shop',
  },
];

/** The id of the node a pointer at this page position would hit. */
const shapeAt = (page: Page, at: { x: number; y: number }) =>
  page.evaluate(({ x, y }) => {
    type Hit = { id: () => string; getParent: () => Hit | null };
    const stage = (window as unknown as { Konva: { stages: { container: () => HTMLElement; getIntersection: (p: object) => Hit | null }[] } }).Konva.stages[0];
    const box = stage.container().getBoundingClientRect();
    let shape = stage.getIntersection({ x: x - box.left, y: y - box.top });
    while (shape && !shape.id()) shape = shape.getParent();
    return shape?.id() ?? null;
  }, at);

/** Waits until the node is drawn and can be hit, then returns where it is. */
async function ready(page: Page, id: string) {
  await expect.poll(async () => (await nodeRect(page, id))?.width ?? 0).toBeGreaterThan(0);
  await expect.poll(async () => shapeAt(page, nodeCenter((await nodeRect(page, id))!))).toBe(id);
  return (await nodeRect(page, id))!;
}

let errors: string[] = [];

test.beforeEach(async ({ page }) => {
  errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/__e2e');
  await page.waitForFunction(() => !!window.__libreumlE2E);
});

test.afterEach(() => expect(errors).toEqual([]));

for (const c of CASES) {
  for (const standalone of [false, true]) {
    test.describe(`${c.name} diagram, ${standalone ? 'standalone' : 'project'} file`, () => {
      test.beforeEach(async ({ page }) => {
        await c.seed(page, standalone);
        await ready(page, c.other);
      });

      test('right click offers a menu', async ({ page }) => {
        const at = nodeCenter(await ready(page, c.target));
        const before = await page.getByRole('button').count();
        await page.mouse.click(at.x, at.y, { button: 'right' });
        await expect.poll(() => page.getByRole('button').count()).toBeGreaterThan(before);
      });

      test('dragging moves that node and nothing else', async ({ page }) => {
        const target = await ready(page, c.target);
        const other = await ready(page, c.other);
        // The middle of the head is the natural place to take a lifeline by.
        const from = c.sideways ? { x: nodeCenter(target).x, y: target.y + 16 } : nodeCenter(target);
        await dragFromTo(page, from, { x: from.x + 70, y: from.y + 50 });

        await expect.poll(async () => Math.round((await nodeRect(page, c.target))!.x - target.x)).toBeGreaterThan(40);
        const moved = (await nodeRect(page, c.target))!;
        if (c.sideways) expect(Math.abs(moved.y - target.y)).toBeLessThan(2);
        else expect(moved.y - target.y).toBeGreaterThan(25);
        expect((await nodeRect(page, c.other))!).toEqual(other);
      });

      test('Delete takes it off the diagram and one undo brings it back', async ({ page }) => {
        const at = nodeCenter(await ready(page, c.target));
        await page.mouse.click(at.x, at.y);
        await page.keyboard.press('Delete');
        await expect.poll(async () => !!(await nodeRect(page, c.target))).toBe(false);
        expect(await nodeRect(page, c.other)).toBeTruthy();

        await page.keyboard.press('Control+z');
        await expect.poll(async () => !!(await nodeRect(page, c.target))).toBe(true);
      });
    });
  }
}

test('a sequence message is still drawn from the line under the head', async ({ page }) => {
  await CASES.find((c) => c.name === 'sequence')!.seed(page, true);
  const a = await ready(page, 'vn-a');
  const b = await ready(page, 'vn-b');
  await dragFromTo(page, { x: a.x + a.width / 2, y: a.y + 120 }, { x: b.x + b.width / 2, y: b.y + 120 });

  await expect
    .poll(() => page.evaluate(() => Object.keys((window.__libreumlE2E as unknown as { modelDump: (c: string) => object }).modelDump('messages') ?? {}).length))
    .toBe(1);
  expect((await nodeRect(page, 'vn-a'))!.x).toBe(a.x);
});
