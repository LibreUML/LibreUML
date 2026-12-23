/**
 * Architecture diagrams and the decision register in a real browser: the line
 * dragged to empty canvas, the key in the SVG, and a decision written from the
 * selected element until it is sealed.
 */
import type { Page } from '@playwright/test';
import { test, expect, dragFromTo, nodeCenter, nodeRect } from './fixtures';

type Dump = Record<string, Record<string, unknown>>;
const dump = (page: Page, collection: string): Promise<Dump> =>
  page.evaluate((c) => (window.__libreumlE2E as unknown as { projectDump: (n: string) => Dump }).projectDump(c) ?? {}, collection);
const names = async (page: Page) => Object.values(await dump(page, 'archElements')).map((e) => e.name);
const stageTexts = (page: Page) =>
  page.evaluate(() => (window.__libreumlE2E as unknown as { stageTexts: () => string[] }).stageTexts());

test.beforeEach(async ({ page }) => {
  await page.goto('/__e2e');
  await page.waitForFunction(() => !!window.__libreumlE2E);
  await page.evaluate(() => (window.__libreumlE2E as unknown as { seedArchitecture: () => void }).seedArchitecture());
  await expect.poll(async () => (await nodeRect(page, 'vn-shop'))?.width ?? 0).toBeGreaterThan(0);
});

test('a line dropped on empty canvas creates the element and names the relationship', async ({ page }) => {
  const shop = (await nodeRect(page, 'vn-shop'))!;
  const anchor = { x: shop.x + shop.width, y: shop.y + shop.height / 2 };
  await page.mouse.move(anchor.x, anchor.y);
  await dragFromTo(page, anchor, { x: anchor.x + 220, y: anchor.y });

  await page.getByRole('button', { name: 'External System' }).click();
  await page.keyboard.type('Charges cards');
  await page.keyboard.press('Enter');

  await expect.poll(() => names(page)).toContain('External System 1');
  const relations = Object.values(await dump(page, 'archRelations'));
  expect(relations.map((r) => r.label).sort()).toEqual(['Buys from', 'Charges cards']);
});

test('the SVG export carries the key', async ({ page }) => {
  const svg = () => page.evaluate(() => (window.__libreumlE2E as unknown as { exportSvg: () => string }).exportSvg());
  await expect.poll(svg).toContain('>Key<');
  expect(await svg()).toContain('>Software System<');
  expect(await svg()).toContain('>Relationship<');
  expect(await svg()).not.toContain('>Summarises inner relationships<');
});

test('a decision about the selected element is written, linked and sealed', async ({ page }) => {
  const shop = nodeCenter((await nodeRect(page, 'vn-shop'))!);
  const about = page.getByRole('button', { name: 'Decisions about this' });
  // A freshly seeded diagram can miss the first click (see hitCanvasFreshness.spec).
  await expect(async () => {
    await page.mouse.click(shop.x, shop.y);
    await expect(about).toBeVisible({ timeout: 1000 });
  }).toPass();
  await about.click();
  await page.getByRole('button', { name: 'Write a decision about this' }).click();

  await page.locator('#adr-title').fill('Sell only online');
  await page.locator('#adr-context').fill('There is no physical shop.');
  await page.locator('#adr-decision').fill('One web shop.');
  await page.getByRole('button', { name: 'Accept…' }).click();
  await page.getByRole('button', { name: 'Accept and seal' }).click();

  await expect
    .poll(async () => Object.values(await dump(page, 'decisions')))
    .toMatchObject([{ number: 1, status: 'ACCEPTED', title: 'Sell only online', links: [{ id: 'shop' }] }]);
  await expect(page.locator('#adr-title')).toHaveCount(0);
});

test('a container diagram says its title and bounds the system it opens', async ({ page }) => {
  await page.evaluate(() => (window.__libreumlE2E as unknown as { seedArchitecture: (l: string) => void }).seedArchitecture('CONTAINER'));
  await expect.poll(async () => (await nodeRect(page, 'arch-frame'))?.width ?? 0).toBeGreaterThan(0);

  const frame = (await nodeRect(page, 'arch-frame'))!;
  const inside = nodeCenter((await nodeRect(page, 'vn-web'))!);
  const outside = nodeCenter((await nodeRect(page, 'vn-user'))!);
  const holds = (p: { x: number; y: number }) =>
    p.x > frame.x && p.x < frame.x + frame.width && p.y > frame.y && p.y < frame.y + frame.height;
  expect(holds(inside)).toBe(true);
  expect(holds(outside)).toBe(false);

  const svg = await page.evaluate(() => (window.__libreumlE2E as unknown as { exportSvg: () => string }).exportSvg());
  expect(svg).toContain('>Container diagram: Shop<');
  expect(svg).toContain('>Shop<');
});

/** Right-clicks a node, retrying while a fresh diagram still misses the first click. */
async function openMenu(page: Page, id: string, item: string) {
  await expect.poll(async () => (await nodeRect(page, id))?.width ?? 0).toBeGreaterThan(0);
  const at = nodeCenter((await nodeRect(page, id))!);
  await expect(async () => {
    await page.mouse.click(at.x, at.y, { button: 'right' });
    await expect(page.getByRole('button', { name: item })).toBeVisible({ timeout: 1000 });
  }).toPass();
}

const gone = (page: Page, id: string) => expect.poll(() => nodeRect(page, id)).toBeFalsy();

// The same gestures on both surfaces: a file of the project and a standalone one.
for (const standalone of [false, true]) {
  test.describe(standalone ? 'on a standalone file' : 'on a project file', () => {
    const read = (page: Page, collection: string): Promise<Dump> =>
      standalone
        ? page.evaluate((c) => (window.__libreumlE2E as unknown as { modelDump: (n: string) => Dump }).modelDump(c) ?? {}, collection)
        : dump(page, collection);
    const present = async (page: Page) => Object.values(await read(page, 'archElements')).map((e) => e.name);

    test.beforeEach(async ({ page }) => {
      await page.evaluate((s) => (window.__libreumlE2E as unknown as { seedArchitecture: (l: string, s: boolean) => void }).seedArchitecture('CONTEXT', s), standalone);
    });

  test('removing from the diagram hides the element, which can be shown again', async ({ page }) => {
    await openMenu(page, 'vn-user', 'Remove from Diagram');
    await expect(page.getByRole('button', { name: 'Edit Note' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Duplicate' })).toHaveCount(0);
    await page.getByRole('button', { name: 'Remove from Diagram' }).click();

    await gone(page, 'vn-user');
    expect(await present(page)).toContain('Customer');
    expect(Object.keys(await read(page, 'archRelations'))).toEqual(['uses']);

    await page.mouse.click(700, 120, { button: 'right' });
    await expect(page.getByRole('button', { name: 'Add Class' })).toHaveCount(0);
    await page.getByRole('button', { name: 'Show the hidden element' }).click();
    await expect.poll(async () => (await nodeRect(page, 'vn-user'))?.width ?? 0).toBeGreaterThan(0);
  });

  test('the Delete key only takes a selected element off the diagram', async ({ page }) => {
    const user = nodeCenter((await nodeRect(page, 'vn-user'))!);
    await expect(async () => {
      await page.mouse.click(user.x, user.y);
      await expect(page.getByRole('button', { name: 'Remove from Diagram' })).toBeVisible({ timeout: 1000 });
    }).toPass();
    await page.keyboard.press('Delete');

    await gone(page, 'vn-user');
    expect(await present(page)).toContain('Customer');
    expect(Object.keys(await read(page, 'archRelations'))).toEqual(['uses']);
  });

  test('the Delete key on a selected line removes the relationship, and undo brings it back', async ({ page }) => {
    const midpoint = () => page.evaluate(() => {
      const api = window.__libreumlE2E as unknown as {
        getView: () => { edges: { id: string }[] };
        edgeMidpoint: (id: string) => { x: number; y: number } | null;
      };
      const line = api.getView().edges[0];
      return line ? api.edgeMidpoint(line.id) : null;
    });
    await expect(async () => {
      const mid = (await midpoint())!;
      await page.mouse.click(mid.x, mid.y + 20); // the middle itself holds the handle that bends the line
      await page.keyboard.press('Delete');
      expect(Object.keys(await read(page, 'archRelations'))).toEqual([]);
    }).toPass();
    await page.keyboard.press('Control+z');
    await expect.poll(async () => Object.keys(await read(page, 'archRelations'))).toEqual(['uses']);
  });
  });
}

test('deleting a system that has parts says what goes and waits for a yes', async ({ page }) => {
  await openMenu(page, 'vn-shop', 'Delete from Model');
  await page.getByRole('button', { name: 'Delete from Model' }).click();
  await expect(page.getByText('"Shop" will be deleted. So will the element inside it.')).toBeVisible();

  await page.keyboard.press('Escape');
  await expect(page.getByRole('alertdialog')).toHaveCount(0);
  expect(await names(page)).toContain('Shop');

  // At once: two quick right-clicks must still give a menu, not the name editor.
  await openMenu(page, 'vn-shop', 'Delete from Model');
  await page.getByRole('button', { name: 'Delete from Model' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Delete', exact: true }).click();
  await expect.poll(() => names(page)).toEqual(['Customer']);
  await gone(page, 'vn-shop');
});

test('a diagram whose system was deleted says so instead of showing leftovers', async ({ page }) => {
  await page.evaluate(() => (window.__libreumlE2E as unknown as { seedArchitecture: (l: string) => void }).seedArchitecture('ORPHAN'));
  await expect(page.getByTestId('arch-orphan')).toBeVisible();
  await gone(page, 'vn-user');
});

test('a full browser storage is said out loud, and a copy can be taken', async ({ page }) => {
  // Fill the storage to the last character, then change something.
  await page.evaluate(() => {
    let chunk = 'x'.repeat(1 << 20);
    for (let i = 0; chunk.length > 0; i++) {
      try { localStorage.setItem(`filler-${i}`, chunk); } catch { chunk = chunk.slice(0, chunk.length >> 1); }
    }
  });
  await openMenu(page, 'vn-user', 'Properties…');
  await page.getByRole('button', { name: 'Properties…' }).click();
  await page.locator('#arch-desc').fill('A long enough description that no longer fits in what is left of the storage.'.repeat(4));
  await page.getByRole('button', { name: 'Save' }).click();

  const banner = page.getByTestId('save-failure');
  await expect(banner).toContainText('NOT being saved');
  const closingAsks = () => page.evaluate(() => {
    const e = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(e);
    return e.defaultPrevented;
  });
  expect(await closingAsks()).toBe(true);
  const download = page.waitForEvent('download');
  await banner.getByRole('button', { name: 'Download a copy' }).click();
  expect((await download).suggestedFilename()).toBe('e2e.luml.zip');

  // Once there is room again the change is written by itself and the notice goes.
  await page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('filler-')).forEach((k) => localStorage.removeItem(k)));
  await expect(banner).toHaveCount(0, { timeout: 10_000 });
  expect(await closingAsks()).toBe(false);
  expect(await page.evaluate(() => localStorage.getItem('libreuml-vfs-storage'))).toContain('A long enough description');
});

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

test('opening a level from a standalone file joins it to the project first', async ({ page }) => {
  await page.evaluate(() => (window.__libreumlE2E as unknown as { seedArchitecture: (l: string, s: boolean) => void }).seedArchitecture('CONTEXT', true));
  await openMenu(page, 'vn-shop', 'Open containers');
  await page.getByRole('button', { name: 'Open containers' }).last().click();
  const ask = page.getByRole('alertdialog');
  await expect(ask).toContainText('part of the project');
  expect(await names(page)).toEqual([]);

  await ask.getByRole('button', { name: 'Add and open' }).click();
  await expect.poll(() => names(page)).toContain('Shop');
  await expect.poll(async () => (await nodeRect(page, 'arch-frame'))?.width ?? 0).toBeGreaterThan(0);
});

test('a neighbour dropped on the boundary is moved off it', async ({ page }) => {
  await page.evaluate(() => (window.__libreumlE2E as unknown as { seedArchitecture: (l: string) => void }).seedArchitecture('CONTAINER'));
  await expect.poll(async () => (await nodeRect(page, 'arch-frame'))?.width ?? 0).toBeGreaterThan(0);
  const user = (await nodeRect(page, 'vn-user'))!;
  const web = (await nodeRect(page, 'vn-web'))!;
  const before = nodeCenter(user);
  // Konva draws its hit canvas a frame late: dragging before that pans the stage.
  await expect.poll(() => shapeAt(page, before)).toBe('vn-user');
  await dragFromTo(page, before, { x: web.x + web.width - 10, y: web.y + 10 });

  await expect
    .poll(async () => {
      const f = (await nodeRect(page, 'arch-frame'))!;
      const u = (await nodeRect(page, 'vn-user'))!;
      const apart = u.x >= f.x + f.width || u.x + u.width <= f.x || u.y >= f.y + f.height || u.y + u.height <= f.y;
      const w = (await nodeRect(page, 'vn-web'))!;
      return { apart, moved: Math.abs(u.x - user.x) + Math.abs(u.y - user.y) > 20, stagePanned: Math.abs(w.x - web.x) > 1 };
    })
    .toEqual({ apart: true, moved: true, stagePanned: false });
});

test('the context of a system shows only who talks to it', async ({ page }) => {
  await page.evaluate(() => (window.__libreumlE2E as unknown as { seedArchitecture: (l: string) => void }).seedArchitecture('CONTEXT'));
  await openMenu(page, 'vn-shop', 'Open system context');
  await page.getByRole('button', { name: 'Open system context' }).last().click();

  await expect.poll(() => stageTexts(page)).toContain('System Context diagram: Shop');
  expect(await stageTexts(page)).toEqual(expect.arrayContaining(['Shop', 'Customer']));
  // The system is a box among the others, not a boundary around its parts.
  expect(await stageTexts(page)).not.toContain('Web app');
  expect(await nodeRect(page, 'arch-frame')).toBeFalsy();
});

test('the floating toolbar offers both levels of a system, and never takes a subject off', async ({ page }) => {
  const seed = (level: string) =>
    page.evaluate((l) => (window.__libreumlE2E as unknown as { seedArchitecture: (x: string) => void }).seedArchitecture(l), level);
  const select = async (id: string) => {
    await expect.poll(async () => (await nodeRect(page, id))?.width ?? 0).toBeGreaterThan(0);
    const at = nodeCenter((await nodeRect(page, id))!);
    await expect(async () => {
      await page.mouse.click(at.x, at.y);
      await expect(page.getByRole('button', { name: 'Open containers' })).toBeVisible({ timeout: 1000 });
    }).toPass();
  };
  const remove = page.getByRole('button', { name: 'Remove from Diagram' });

  await seed('CONTEXT');
  await select('vn-shop');
  await expect(page.getByRole('button', { name: 'Open system context' })).toBeVisible();
  await expect(remove).toBeVisible();

  await seed('SYSTEM_CONTEXT');
  await page.mouse.click(10, 400);
  await select('vn-shop');
  await expect(page.getByRole('button', { name: 'Open system context' })).toHaveCount(0);
  await expect(remove).toHaveCount(0);
});

test('a repository written in Spanish shows no English on the diagram, the export or the report', async ({ page }) => {
  await page.evaluate(() => (window.__libreumlE2E as unknown as { seedArchitecture: (l: string) => void }).seedArchitecture('CONTAINER'));
  await expect.poll(() => stageTexts(page)).toContain('Container diagram: Shop');

  await page.mouse.click(700, 500, { button: 'right' });
  await page.getByRole('button', { name: 'Write diagrams in español' }).click();

  await expect.poll(() => stageTexts(page)).toContain('Diagrama de contenedores: Shop');
  const english = /\b(Person|Software System|Container|Component|Key|Relationship|diagram)\b/;
  expect((await stageTexts(page)).filter((t) => english.test(t))).toEqual([]);
  const svg = await page.evaluate(() => (window.__libreumlE2E as unknown as { exportSvg: () => string }).exportSvg());
  expect(svg).toContain('>Leyenda<');
  expect(svg).not.toContain('>Key<');
  expect(svg).not.toContain('Software System');
  // The findings are the interface's, not the diagram's: one row per notation rule.
  await expect(page.locator('button[title*="2 elements have no description: "]')).toBeVisible();
  await expect(page.locator('button[title*="No technology: Web app."]')).toBeVisible();

  // Taken back in one step.
  await page.keyboard.press('Control+z');
  await expect.poll(() => stageTexts(page)).toContain('Container diagram: Shop');
});

test.describe('a dynamic diagram', () => {
  type Scenarios = Record<string, { name: string; steps: { sourceId: string; targetId: string; label: string }[] }>;
  const steps = async (page: Page) =>
    ((await dump(page, 'archScenarios')) as unknown as Scenarios).buy.steps.map((s) => `${s.sourceId}>${s.targetId}:${s.label}`);
  const svgOf = (page: Page) => page.evaluate(() => (window.__libreumlE2E as unknown as { exportSvg: () => string }).exportSvg());

  test.beforeEach(async ({ page }) => {
    await page.evaluate(() => (window.__libreumlE2E as unknown as { seedArchitecture: (l: string) => void }).seedArchitecture('DYNAMIC'));
    await expect(page.getByTestId('arch-steps')).toBeVisible();
    await expect.poll(async () => (await nodeRect(page, 'vn-bank'))?.width ?? 0).toBeGreaterThan(0);
  });

  /** Drags from one side of a node to the middle of another, asking again while the canvas is fresh. */
  async function drawLine(page: Page, from: string, to: string) {
    await expect(async () => {
      const a = (await nodeRect(page, from))!;
      const anchor = { x: a.x + a.width / 2, y: from === 'vn-user' ? a.y + a.height : a.y };
      await page.mouse.move(anchor.x, anchor.y);
      await dragFromTo(page, anchor, nodeCenter((await nodeRect(page, to))!));
      await expect(page.getByTestId('arch-step-prompt')).toBeVisible({ timeout: 1000 });
    }).toPass();
  }

  test('lines drawn become numbered steps, asked for on the spot and reordered from the keyboard', async ({ page }) => {
    await drawLine(page, 'vn-user', 'vn-shop');
    await page.keyboard.type('Orders a book');
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('arch-step-prompt')).toHaveCount(0);
    await expect.poll(() => steps(page)).toEqual(['user>shop:Orders a book']);

    // A step between two elements nothing relates says so, and is fixed in one click.
    const panel = page.getByTestId('arch-steps');
    await panel.getByLabel('From').selectOption('shop');
    await panel.getByLabel('To').selectOption('bank');
    await panel.getByLabel('What happens?').fill('Charges the card');
    await panel.getByRole('button', { name: 'Add step' }).click();
    await expect.poll(() => steps(page)).toHaveLength(2);
    await panel.getByRole('button', { name: 'Create relationship' }).click();
    await expect.poll(async () => Object.values(await dump(page, 'archRelations')).map((r) => r.label).sort())
      .toEqual(['Buys from', 'Charges the card']);
    await expect(panel.getByRole('button', { name: 'Create relationship' })).toHaveCount(0);

    await expect.poll(() => stageTexts(page)).toEqual(expect.arrayContaining(['1. Orders a book', '2. Charges the card']));
    await panel.getByLabel('Text of step 2').focus();
    await page.keyboard.press('Alt+ArrowUp');
    await expect.poll(() => steps(page)).toEqual(['shop>bank:Charges the card', 'user>shop:Orders a book']);
    await expect.poll(() => stageTexts(page)).toEqual(expect.arrayContaining(['1. Charges the card', '2. Orders a book']));

    await panel.getByTestId('arch-step-2').getByTitle(/Drag to reorder/).dragTo(panel.getByTestId('arch-step-1'));
    await expect.poll(() => steps(page)).toEqual(['user>shop:Orders a book', 'shop>bank:Charges the card']);

    expect(await svgOf(page)).toContain('>Dynamic diagram: Buy a book<');
    expect(await svgOf(page)).toContain('>Step, numbered in order<');

    await panel.getByRole('button', { name: 'Delete step 2' }).click();
    await expect.poll(() => steps(page)).toEqual(['user>shop:Orders a book']);
  });

  test('the text of a step is edited in the panel and Escape leaves it as it was', async ({ page }) => {
    await drawLine(page, 'vn-user', 'vn-shop');
    await page.keyboard.press('Escape');
    await expect.poll(() => steps(page)).toEqual(['user>shop:']);
    const field = page.getByTestId('arch-steps').getByLabel('Text of step 1');
    await field.fill('Asks for the catalogue');
    await field.press('Enter');
    await expect.poll(() => steps(page)).toEqual(['user>shop:Asks for the catalogue']);
    await field.fill('Something else');
    await field.press('Escape');
    await expect(field).toHaveValue('Asks for the catalogue');
    expect(await steps(page)).toEqual(['user>shop:Asks for the catalogue']);
  });
});

test.describe('the lines of a dynamic diagram', () => {
  type Scenarios = Record<string, { steps: { sourceId: string; targetId: string; label: string }[] }>;
  const steps = async (page: Page) =>
    ((await dump(page, 'archScenarios')) as unknown as Scenarios).buy.steps.map((s) => `${s.sourceId}>${s.targetId}:${s.label}`);
  const midpoint = (page: Page) => page.evaluate(() => {
    const api = window.__libreumlE2E as unknown as {
      getView: () => { edges: { id: string; relationId: string }[] };
      edgeMidpoint: (id: string) => { x: number; y: number } | null;
    };
    const line = api.getView().edges.find((e) => e.relationId === 'step:user>shop');
    return line ? api.edgeMidpoint(line.id) : null;
  });

  test.beforeEach(async ({ page }) => {
    await page.evaluate(() => (window.__libreumlE2E as unknown as { seedArchitecture: (l: string) => void }).seedArchitecture('DYNAMIC'));
    await expect.poll(async () => (await nodeRect(page, 'vn-bank'))?.width ?? 0).toBeGreaterThan(0);
    const panel = page.getByTestId('arch-steps');
    for (const text of ['Orders', 'Pays']) {
      await panel.getByLabel('From').selectOption('user');
      await panel.getByLabel('To').selectOption('shop');
      await panel.getByLabel('What happens?').fill(text);
      await panel.getByRole('button', { name: 'Add step' }).click();
    }
    await expect.poll(() => steps(page)).toEqual(['user>shop:Orders', 'user>shop:Pays']);
    await expect.poll(async () => !!(await midpoint(page))).toBe(true);
  });

  test('one line holds both steps, and asking for it opens the panel on the first', async ({ page }) => {
    expect((await stageTexts(page)).join('|')).toContain('1. Orders\n2. Pays');
    const panel = page.getByTestId('arch-steps');
    await panel.getByRole('button', { name: 'Collapse steps' }).click();
    await expect(panel.getByTestId('arch-step-1')).toHaveCount(0);
    await expect(async () => {
      const mid = (await midpoint(page))!;
      const at = { x: mid.x, y: mid.y + 20 }; // the middle itself holds the handle that bends the line
      await page.mouse.click(at.x, at.y, { button: 'right' });
      await expect(panel.getByLabel('Text of step 1')).toBeFocused({ timeout: 1000 });
    }).toPass();
    await expect(panel.getByTestId('arch-step-1')).toHaveAttribute('aria-current', 'step');
  });

  test('deleting the line takes its steps as one undo step', async ({ page }) => {
    await expect(async () => {
      const mid = (await midpoint(page))!;
      const at = { x: mid.x, y: mid.y + 20 }; // the middle itself holds the handle that bends the line
      await page.mouse.click(at.x, at.y);
      await page.keyboard.press('Delete');
      expect(await steps(page)).toEqual([]);
    }).toPass();
    await page.keyboard.press('Control+z');
    await expect.poll(() => steps(page)).toEqual(['user>shop:Orders', 'user>shop:Pays']);
  });

  test('the floating toolbar of a step line goes to its steps and offers no reversal', async ({ page }) => {
    const properties = page.getByRole('button', { name: 'Properties', exact: true });
    await expect(async () => {
      const mid = (await midpoint(page))!;
      await page.mouse.click(mid.x, mid.y + 20);
      await expect(properties).toBeVisible({ timeout: 1000 });
    }).toPass();
    await expect(page.getByRole('button', { name: 'Reverse', exact: false })).toHaveCount(0);
    await properties.click();
    await expect(page.getByTestId('arch-steps').getByLabel('Text of step 1')).toBeFocused();
    await expect(page.getByTestId('arch-relation-props')).toHaveCount(0);
  });

  test('deleting an element that takes part says how many steps go', async ({ page }) => {
    await openMenu(page, 'vn-user', 'Delete from Model');
    await page.getByRole('button', { name: 'Delete from Model' }).click();
    await expect(page.getByText('2 steps of scenarios go with it.')).toBeVisible();
  });
});

test('a dynamic diagram is created from a new file, and found again from the explorer', async ({ page }) => {
  await page.getByTitle('New File').first().click();
  await page.locator('#fileName').fill('Return a book');
  await page.locator('#fileName').press('Tab');
  await page.getByRole('button', { name: 'Architecture', exact: false }).last().click();
  await page.getByRole('radio', { name: 'Dynamic' }).click();
  await page.getByRole('button', { name: 'Create Diagram' }).click();

  const panel = page.getByTestId('arch-steps');
  await expect(panel).toContainText('Return a book');
  await expect
    .poll(async () => Object.values(await dump(page, 'archScenarios')).map((s) => s.name))
    .toEqual(['Return a book']);

  await panel.getByRole('button', { name: 'Scenario properties' }).click();
  const dialog = page.getByTestId('arch-scenario-props');
  await dialog.locator('#arch-sname').fill('Send it back');
  await dialog.getByRole('button', { name: 'Save' }).click();
  await expect(panel).toContainText('Send it back');

  // Another tab, then back through the explorer: the same diagram, not a second one.
  await page.getByTestId('arch-repository').waitFor();
  await page.getByText('E2E.luml').first().dblclick();
  await expect(panel).toHaveCount(0);
  await page.getByTestId('arch-repository').getByRole('button', { name: /Send it back/ }).click();
  await expect(panel).toBeVisible();
  await expect(page.getByText('E2E.luml').first()).toBeVisible();
});
