/** Exporting a diagram as XMI from the Export window. */
import { readFile } from 'node:fs/promises';
import { test, expect } from '@playwright/test';
import { seedDiagram } from './fixtures';

test('a standalone file exports the model it carries', async ({ page }) => {
  await seedDiagram(page, { nodes: [{ id: 'vn-a', elementId: 'OrderLine', name: 'OrderLine', x: 100, y: 100 } as never] });
  await page.getByRole('button', { name: 'No thanks' }).click().catch(() => {});

  await page.getByRole('button', { name: 'Export', exact: true }).click();
  await page.getByText('Export Diagram...').click();
  await page.getByRole('button', { name: 'XMI', exact: true }).click();
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export', exact: true }).last().click();

  const xml = await readFile((await (await download).path())!, 'utf-8');
  expect(xml).toContain('name="OrderLine"');
});
