/**
 * What is dropped from the palette ends up under the pointer. Each node is
 * grabbed exactly where it was dropped and moved: if it does not move, it was
 * not there.
 */
import { test, expect } from './fixtures';
import type { Page } from '@playwright/test';

test.use({ locale: 'es-ES', viewport: { width: 1400, height: 900 } });

const storedNodes = (page: Page, fileName: string) =>
  page.evaluate((name) => {
    const state = JSON.parse(localStorage.getItem('libreuml-vfs-storage')!).state.project;
    const file = (Object.values(state.nodes) as { name: string; content: { nodes: { x: number; y: number }[] } }[])
      .find((n) => n.name === name)!;
    return file.content.nodes.map((n) => ({ x: n.x, y: n.y }));
  }, fileName);

async function newDiagram(page: Page, type: RegExp) {
  await page.goto('/');
  await page.getByRole('button', { name: /Continuar localmente/ }).click();
  await page.getByRole('button', { name: /Crear proyecto/i }).first().click();
  await page.getByPlaceholder('Mi Proyecto UML').fill('Prueba');
  await page.getByRole('button', { name: 'Crear Proyecto', exact: true }).last().click();
  await page.getByRole('button', { name: 'No, gracias' }).click();
  await page.getByRole('button', { name: 'Nuevo archivo' }).first().click();
  await page.locator('#fileName').fill('dibujo');
  await page.getByRole('button', { name: type }).click();
  await page.getByRole('button', { name: 'Crear Diagrama' }).click();
  await page.keyboard.press('Escape');
  await page.locator('button[title*="erramientas"], button[aria-label*="erramientas"]').first().click();
}

for (const [diagram, type, tool] of [
  ['use case', /Casos de uso/, 'Actor'],
  ['use case', /Casos de uso/, 'Caso de Uso'],
  ['class', /^Clases/, 'Clase'],
  ['class', /^Clases/, 'Interfaz'],
] as const) {
  test(`a ${tool} dropped on a ${diagram} diagram is under the pointer`, async ({ page }) => {
    await newDiagram(page, type);
    const canvas = page.locator('canvas').first();
    const box = (await canvas.boundingBox())!;
    const at = { x: 400, y: 300 };

    await page
      .locator(`div[draggable="true"][title="${tool}"]`)
      .first()
      .dragTo(canvas, { targetPosition: at, force: true });
    await expect.poll(async () => (await storedNodes(page, 'dibujo')).length).toBe(1);
    const [before] = await storedNodes(page, 'dibujo');

    await page.mouse.move(box.x + at.x, box.y + at.y);
    await page.mouse.down();
    await page.mouse.move(box.x + at.x + 100, box.y + at.y + 60, { steps: 10 });
    await page.mouse.up();

    await expect
      .poll(async () => (await storedNodes(page, 'dibujo'))[0].x)
      .toBeGreaterThan(before.x + 50);
  });
}
