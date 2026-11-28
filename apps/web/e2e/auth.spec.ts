import { expect, test } from '@playwright/test';
import { ADMIN, OPERATOR, localKeys, login, storageDump } from './support';

test.beforeAll(() => {
  test.skip(!ADMIN.password || !OPERATOR.password, 'Set DEMO_ADMIN_PASSWORD and DEMO_OPERATOR_PASSWORD (see .env).');
});

test('rejects wrong credentials without leaving a session', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('Correo').fill(ADMIN.email);
  await page.getByLabel('Contraseña').fill('definitely-wrong');
  await page.getByRole('button', { name: 'Iniciar sesión' }).click();
  await expect(page.locator('#login-message')).not.toBeEmpty();
  await expect(page.getByRole('heading', { name: 'Control de flota' })).toBeVisible();
  expect(await storageDump(page)).not.toContain('token');
});

test('keeps the token out of localStorage and survives a reload in the same tab', async ({ page }) => {
  await login(page, ADMIN);
  expect((await localKeys(page)).join(' ')).not.toMatch(/token|session/i);
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Centro de operaciones' })).toBeVisible();
});

test('logout returns to login and wipes locally cached fleet data', async ({ page }) => {
  await login(page, ADMIN);
  await expect.poll(() => localKeys(page)).not.toEqual([]);
  await page.getByRole('button', { name: 'Cerrar sesión' }).click();
  await expect(page.getByRole('heading', { name: 'Control de flota' })).toBeVisible();
  expect((await localKeys(page)).filter(k => k.startsWith('simon:'))).toEqual([]);
  expect(await page.evaluate(() => sessionStorage.length)).toBe(0);
});

test('switching identity in the same browser does not reuse the previous cache', async ({ page }) => {
  await login(page, ADMIN);
  await expect.poll(() => storageDump(page)).toContain('DEV-DEMO-');
  await page.getByRole('button', { name: 'Cerrar sesión' }).click();
  await login(page, OPERATOR);
  await expect(page.getByText('DEV-****-0001').first()).toBeVisible();
  expect(await storageDump(page)).not.toContain('DEV-DEMO-');
});
