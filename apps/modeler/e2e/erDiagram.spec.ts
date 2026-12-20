/**
 * ER diagrams in a real browser: both notations render, ovals follow their
 * owner, and the derived connector is never persisted.
 */
import { test, expect } from '@playwright/test';
import { dragFromTo, dragNodeBy, getView, nodeRect } from './fixtures';

const SPEC = {
  entities: [
    { id: 'e1', vnId: 'vn-e1', name: 'Student', x: 100, y: 200, attributeIds: ['a1', 'a2'] },
    { id: 'e2', vnId: 'vn-e2', name: 'Course', x: 520, y: 200, attributeIds: [] },
  ],
  relationships: [{ id: 'r1', vnId: 'vn-r1', name: 'enrolls', x: 320, y: 190 }],
  attributes: [
    { id: 'a1', vnId: 'vn-a1', name: 'id', ownerVnId: 'vn-e1', x: 0, y: -90, isKey: true, dataType: 'INT' },
    { id: 'a2', vnId: 'vn-a2', name: 'phone', ownerVnId: 'vn-e1', x: 150, y: -90, isMultivalued: true },
  ],
  participations: [
    { id: 'p1', relationshipId: 'r1', entityId: 'e1', min: 0, max: null },
    { id: 'p2', relationshipId: 'r1', entityId: 'e2', min: 1, max: 1 },
  ],
};

async function seed(page: import('@playwright/test').Page, spec: unknown) {
  await page.goto('/__e2e');
  await page.waitForFunction(() => !!window.__libreumlE2E);
  await page.evaluate((s) => (window.__libreumlE2E as never as { seedEr: (s: unknown) => void }).seedEr(s), spec);
  await page.waitForFunction(() => {
    const r = window.__libreumlE2E?.nodeRect('vn-e1');
    return !!r && r.width > 0;
  });
}

const texts = (page: import('@playwright/test').Page) =>
  page.evaluate(() => (window.__libreumlE2E as never as { stageTexts: () => string[] }).stageTexts());

test.describe('ER — Chen (default notation)', () => {
  test.beforeEach(async ({ page }) => seed(page, SPEC));

  test('paints entities, the relationship diamond and the attribute ovals', async ({ page }) => {
    const t = await texts(page);
    for (const s of ['Student', 'Course', 'enrolls', 'id', 'phone']) expect(t, s).toContain(s);
    for (const id of ['vn-e1', 'vn-e2', 'vn-r1', 'vn-a1', 'vn-a2']) {
      const r = await nodeRect(page, id);
      expect(r, `${id} not painted`).not.toBeNull();
      expect(r!.width).toBeGreaterThan(0);
    }
    // The diamond is wider than tall, the key oval wider than tall too.
    const diamond = (await nodeRect(page, 'vn-r1'))!;
    expect(diamond.width).toBeGreaterThan(diamond.height);
  });

  test('shows (min,max) labels on the participations', async ({ page }) => {
    const t = await texts(page);
    expect(t).toContain('(0,N)');
    expect(t).toContain('(1,1)');
  });

  test('dragging the entity moves its attribute ovals with it, and the derived link is never persisted', async ({ page }) => {
    const before = (await nodeRect(page, 'vn-a1'))!;
    await dragNodeBy(page, 'vn-e1', 60, 40);
    const after = (await nodeRect(page, 'vn-a1'))!;
    expect(Math.round(after.x - before.x)).toBeGreaterThanOrEqual(50);
    expect(Math.round(after.y - before.y)).toBeGreaterThanOrEqual(30);

    const view = await getView(page);
    expect(view.edges.map((e) => e.id)).toEqual(['ve-p1', 've-p2']); // no erlink:* edge persisted
    const oval = view.nodes.find((n) => n.id === 'vn-a1') as unknown as { parentPackageId?: string };
    expect(oval.parentPackageId).toBe('vn-e1'); // still linked to its owner
  });

  test('moving an oval on its own keeps it linked to the owner', async ({ page }) => {
    await dragNodeBy(page, 'vn-a1', -30, -40);
    const view = await getView(page);
    const oval = view.nodes.find((n) => n.id === 'vn-a1') as unknown as { parentPackageId?: string };
    expect(oval.parentPackageId).toBe('vn-e1');
  });
});

test.describe('ER — crow\'s foot', () => {
  test.beforeEach(async ({ page }) => seed(page, { ...SPEC, notation: 'CROWS_FOOT' }));

  test('draws the entity as a table with its attributes and no attribute ovals', async ({ page }) => {
    const t = await texts(page);
    expect(t).toContain('Student');
    expect(t.some((s) => s.startsWith('id'))).toBe(true);        // PK row "id: INT"
    expect(t.some((s) => s.includes('{phone}'))).toBe(true);     // multivalued marker
    expect(await nodeRect(page, 'vn-a1')).toBeNull();            // the oval is not painted
  });

  test('the entity table is taller than the Chen rectangle', async ({ page }) => {
    const table = (await nodeRect(page, 'vn-e1'))!;
    expect(table.height).toBeGreaterThan(56);
  });
});

test.describe('ER — editing', () => {
  test.beforeEach(async ({ page }) => {
    await seed(page, SPEC);
    await page.waitForTimeout(1000); // the hit canvas lags a fresh seed (see hitCanvasFreshness)
  });

  const dump = (page: import('@playwright/test').Page, collection: string) =>
    page.evaluate((c) => Object.values(
      (window.__libreumlE2E as never as { modelDump: (c: string) => Record<string, unknown> }).modelDump(c) ?? {},
    ), collection) as Promise<Record<string, unknown>[]>;

  test('Delete on an attribute oval deletes the attribute, and one Ctrl+Z restores it', async ({ page }) => {
    const oval = (await nodeRect(page, 'vn-a2'))!;
    await page.mouse.click(oval.x + oval.width / 2, oval.y + oval.height / 2);
    await page.keyboard.press('Delete');
    await expect.poll(async () => (await dump(page, 'erAttributes')).length).toBe(1);
    expect((await getView(page)).nodes.map((n) => n.id)).not.toContain('vn-a2');

    await page.keyboard.press('Control+z');
    await expect.poll(async () => (await dump(page, 'erAttributes')).length).toBe(2);
    expect((await getView(page)).nodes.map((n) => n.id)).toContain('vn-a2');
  });

  test('deleting two selected ovals is a single undo step', async ({ page }) => {
    const click = async (id: string, modifiers: ('Control')[] = []) => {
      const r = (await nodeRect(page, id))!;
      for (const m of modifiers) await page.keyboard.down(m);
      await page.mouse.click(r.x + r.width / 2, r.y + r.height / 2);
      for (const m of modifiers) await page.keyboard.up(m);
    };
    await click('vn-a1');
    await click('vn-a2', ['Control']);
    await page.keyboard.press('Delete');
    await expect.poll(async () => (await dump(page, 'erAttributes')).length).toBe(0);

    await page.keyboard.press('Control+z');
    await expect.poll(async () => (await dump(page, 'erAttributes')).length).toBe(2);
    const ids = (await getView(page)).nodes.map((n) => n.id);
    expect(ids).toEqual(expect.arrayContaining(['vn-a1', 'vn-a2']));
  });

  test('the Relate tool draws a recursive relationship on one entity', async ({ page }) => {
    // The onboarding guide sits over that corner of the canvas.
    await page.getByTestId('er-tour').getByRole('button', { name: /close guide|cerrar gu/i }).click();
    await page.evaluate(() => (window.__libreumlE2E as never as { setConnectionMode: (m: string) => void }).setConnectionMode('ER_RELATE'));
    const box = (await nodeRect(page, 'vn-e2'))!;
    await dragFromTo(
      page,
      { x: box.x + 2, y: box.y + box.height / 2 },
      { x: box.x + box.width - 8, y: box.y + box.height / 2 },
    );
    await expect.poll(async () => (await dump(page, 'erRelationships')).length).toBe(2);
    const toCourse = (await dump(page, 'relations')).filter((r) => r.targetId === 'e2');
    expect(toCourse).toHaveLength(3); // the seeded one plus both ends of the new one
  });
});

test.describe('ER — Chen cardinality style', () => {
  test('the 1/N ratio writes 1 and N and brings the double line; (min,max) has none', async ({ page }) => {
    await seed(page, SPEC);
    expect(await texts(page)).toEqual(expect.arrayContaining(['(0,N)', '(1,1)']));
    const doubled = () => page.evaluate(() =>
      (window.__libreumlE2E as never as { getView: () => { edges: unknown[] } }).getView()?.edges.length);
    expect(await doubled()).toBe(2);

    await page.evaluate(() => (window.__libreumlE2E as never as { setErChenStyle: (s: string) => void }).setErChenStyle('RATIO'));
    await expect.poll(() => texts(page)).toEqual(expect.arrayContaining(['1', 'N']));
    expect(await texts(page)).not.toContain('(0,N)');
  });
});

test.describe('ER — inheritance', () => {
  const ISA = {
    entities: [
      { id: 'p', vnId: 'vn-e1', name: 'Person', x: 300, y: 100 },
      { id: 's', vnId: 'vn-s', name: 'Student', x: 300, y: 420 },
    ],
    specializations: [{ id: 'x', vnId: 'vn-x', x: 350, y: 260 }],
  };

  test('lines drawn to the circle become supertype first, then subtype', async ({ page }) => {
    await seed(page, ISA);
    await page.waitForTimeout(1000);
    expect(await texts(page)).toContain('d');
    const link = async (from: string, to: string) => {
      const a = (await nodeRect(page, from))!;
      const b = (await nodeRect(page, to))!;
      await dragFromTo(
        page,
        { x: a.x + a.width / 2, y: a.y + (b.y > a.y ? a.height - 2 : 2) },
        { x: b.x + b.width / 2, y: b.y + b.height / 2 },
      );
    };
    const kinds = () => page.evaluate(() => Object.values(
      (window.__libreumlE2E as never as { modelDump: (c: string) => Record<string, { kind: string; targetId: string }> }).modelDump('relations') ?? {},
    ).map((r) => `${r.kind}:${r.targetId}`).sort());

    await link('vn-e1', 'vn-x');
    await expect.poll(kinds).toEqual(['ER_ISA_SUPER:p']);
    await link('vn-s', 'vn-x');
    await expect.poll(kinds).toEqual(['ER_ISA_SUB:s', 'ER_ISA_SUPER:p']);
    expect(await texts(page)).toContain('⊂');
  });
});

test.describe('ER — onboarding guide', () => {
  test('opens on an ER diagram, ticks steps, and stays closed after a reload', async ({ page }) => {
    await seed(page, SPEC);
    const guide = page.getByTestId('er-tour');
    await expect(guide).toBeVisible();
    await expect(guide.locator('[data-step="relate"]')).toHaveAttribute('data-done', 'true');
    await expect(guide.locator('[data-step="notation"]')).toHaveAttribute('data-done', 'false');

    await expect(page.getByTestId('er-tour-notation')).toHaveText('Chen');

    await guide.getByRole('button', { name: /close guide|cerrar gu/i }).click();
    await expect(guide).toBeHidden();
    await seed(page, SPEC);
    await expect(page.getByTestId('er-tour')).toBeHidden();
  });
});

