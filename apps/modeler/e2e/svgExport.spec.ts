/**
 * The SVG export is the canvas replayed as vectors (ADR-0020). These specs seed
 * real diagrams of the types the old hand-written exporter could not draw —
 * activity (swimlanes, control flow) and sequence (lifelines, messages,
 * fragments) — and check the file says what the canvas shows.
 */
import { test, expect, type Page } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';

const OUT = process.env.SVG_EXPORT_OUT; // optional: keep the files to look at them

const ACTIVITY = {
  activityName: 'Onboarding',
  partitions: [
    { id: 'p-left', vnId: 'vn-p-left', name: 'Customer', index: 0, width: 240 },
    { id: 'p-right', vnId: 'vn-p-right', name: 'Support', index: 1, width: 240 },
  ],
  nodes: [
    { id: 'n-start', vnId: 'vn-start', x: 100, y: 30, activityType: 'INITIAL', partitionId: 'p-left' },
    { id: 'n-form', vnId: 'vn-form', x: 60, y: 100, activityType: 'ACTION', name: 'Fill form', partitionId: 'p-left' },
    { id: 'n-check', vnId: 'vn-check', x: 60, y: 220, activityType: 'ACTION', name: 'Check data', partitionId: 'p-right' },
    { id: 'n-dec', vnId: 'vn-dec', x: 110, y: 330, activityType: 'DECISION', partitionId: 'p-right' },
    { id: 'n-end', vnId: 'vn-end', x: 100, y: 420, activityType: 'ACTIVITY_FINAL', partitionId: 'p-right' },
  ],
  flows: [
    { id: 'f1', source: 'n-start', target: 'n-form' },
    { id: 'f2', source: 'n-form', target: 'n-check' },
    { id: 'f3', source: 'n-check', target: 'n-dec' },
    { id: 'f4', source: 'n-dec', target: 'n-end', guard: 'ok' },
  ],
};

const SEQUENCE = {
  diagramType: 'SEQUENCE_DIAGRAM',
  lifelines: [
    { id: 'llA', vnId: 'vn-a', name: 'Alpha', x: 160, y: 70 },
    { id: 'llB', vnId: 'vn-b', name: 'Beta', x: 460, y: 70 },
  ],
  messages: [
    { id: 'm1', name: 'doWork', messageKind: 'SYNC', sourceLifelineId: 'llA', targetLifelineId: 'llB', sequenceNumber: 1 },
    { id: 'm2', name: 'result', messageKind: 'REPLY', sourceLifelineId: 'llB', targetLifelineId: 'llA', sequenceNumber: 2 },
  ],
  activations: [{ id: 'act1', lifelineId: 'llB', startMessageId: 'm1', endMessageId: 'm2' }],
  fragments: [{ id: 'f1', fragmentKind: 'OPT', coveredLifelineIds: ['llA', 'llB'], messageIds: ['m1'] }],
};

const ER = {
  entities: [
    { id: 'e1', vnId: 'vn-e1', name: 'Student', x: 100, y: 200, attributeIds: ['a1'] },
    { id: 'e2', vnId: 'vn-e2', name: 'Course', x: 520, y: 200, attributeIds: [] },
  ],
  relationships: [{ id: 'r1', vnId: 'vn-r1', name: 'enrolls', x: 320, y: 190 }],
  attributes: [{ id: 'a1', vnId: 'vn-a1', name: 'id', ownerVnId: 'vn-e1', x: 0, y: -90, isKey: true }],
  participations: [
    { id: 'p1', relationshipId: 'r1', entityId: 'e1', min: 0, max: null },
    { id: 'p2', relationshipId: 'r1', entityId: 'e2', min: 1, max: 1 },
  ],
};

type Api = Record<string, (...a: unknown[]) => unknown>;

async function seed(page: Page, fn: 'seedActivity' | 'seedSequence' | 'seedEr', spec: unknown, waitFor: string) {
  await page.goto('/__e2e');
  await page.waitForFunction(() => !!window.__libreumlE2E);
  await page.evaluate(([f, s]) => (window.__libreumlE2E as unknown as Api)[f as string](s), [fn, spec] as const);
  await page.waitForFunction((id) => {
    const r = window.__libreumlE2E?.nodeRect(id);
    return !!r && r.width > 0;
  }, waitFor);
}

const exportSvg = (page: Page) => page.evaluate(() => (window.__libreumlE2E as unknown as Api).exportSvg() as string);

/** Opens the file as an image: the browser itself must accept it. */
async function decodes(page: Page, svg: string): Promise<{ w: number; h: number }> {
  return page.evaluate(async (markup) => {
    const url = URL.createObjectURL(new Blob([markup], { type: 'image/svg+xml' }));
    const img = new Image();
    await new Promise<void>((res, rej) => { img.onload = () => res(); img.onerror = () => rej(new Error('SVG does not decode')); img.src = url; });
    return { w: img.naturalWidth, h: img.naturalHeight };
  }, svg);
}

function keep(name: string, svg: string) {
  if (!OUT) return;
  mkdirSync(OUT, { recursive: true });
  writeFileSync(`${OUT}/${name}.svg`, svg);
}

test.describe('SVG export — drawn from the canvas', () => {
  test('activity diagram: lanes, actions, control nodes, flows and guards', async ({ page }) => {
    await seed(page, 'seedActivity', ACTIVITY, 'vn-form');
    const svg = await exportSvg(page);
    keep('activity', svg);

    for (const label of ['Customer', 'Support', 'Fill form', 'Check data', '[ok]']) {
      expect(svg, label).toContain(`>${label}</text>`);
    }
    expect(svg).not.toContain('NaN');
    expect(svg).not.toContain('undefined');
    // Lanes + 2 actions + 3 control nodes + flows: far more than one class box.
    expect((svg.match(/<path /g) ?? []).length).toBeGreaterThan(10);
    const { w, h } = await decodes(page, svg);
    expect(w).toBeGreaterThan(300);
    expect(h).toBeGreaterThan(300);
  });

  test('sequence diagram: lifelines, messages, activation and fragment', async ({ page }) => {
    await seed(page, 'seedSequence', SEQUENCE, 'vn-a');
    const svg = await exportSvg(page);
    keep('sequence', svg);

    for (const label of ['Alpha', 'Beta', 'doWork', 'result']) {
      expect(svg, label).toContain(label);
    }
    expect(svg).toContain('opt');
    expect(svg).not.toContain('NaN');
    // The dashed reply line survives as a dash pattern.
    expect(svg).toMatch(/stroke-dasharray="[\d. ]+"/);
    await decodes(page, svg);
  });

  for (const notation of ['CHEN', 'CROWS_FOOT'] as const) {
    test(`ER ${notation}: entities, relationship, attribute and participations`, async ({ page }) => {
      await seed(page, 'seedEr', { ...ER, notation }, 'vn-e1');
      const svg = await exportSvg(page);
      keep(`er-${notation.toLowerCase()}`, svg);
      for (const label of ['Student', 'Course', 'id']) expect(svg, label).toContain(label);
      expect(svg).not.toContain('NaN');
      await decodes(page, svg);
    });
  }

  test('the crop is the painted area, so a lane taller than its nodes is not cut', async ({ page }) => {
    await seed(page, 'seedActivity', ACTIVITY, 'vn-form');
    const bounds = await page.evaluate(() => (window.__libreumlE2E as unknown as Api).exportBounds() as { y: number; height: number });
    // The lowest node sits near y=420 inside the lane; the crop reaches below it.
    expect(bounds.y + bounds.height).toBeGreaterThan(450);
  });
});
