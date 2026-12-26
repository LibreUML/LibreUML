/** Choosing to work without an account is asked once, not on every reload. */
import { test, expect } from './fixtures';

test('a reload opens the editor again, not the sign-in page', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: /Continue locally|Continuar localmente/i }).click();
  await expect(page).not.toHaveURL(/\/login/);

  await page.reload();

  await expect(page.getByRole('button', { name: /Create project|Crear proyecto/i }).first()).toBeVisible();
  await expect(page).not.toHaveURL(/\/login/);
});
