/** There is no server yet: the editor opens without asking anyone to sign in. */
import { test, expect } from './fixtures';

test('the app opens on the editor, not the sign-in page', async ({ page }) => {
  await page.goto('/');

  await expect(page.getByRole('button', { name: /Create project|Crear proyecto/i }).first()).toBeVisible();
  await expect(page).not.toHaveURL(/\/login/);
});

test('the sign-in page has a way back to working locally', async ({ page }) => {
  await page.goto('/login');
  await page.getByRole('button', { name: /Back to local mode|Volver al modo local/i }).click();

  await expect(page.getByRole('button', { name: /Create project|Crear proyecto/i }).first()).toBeVisible();
});
