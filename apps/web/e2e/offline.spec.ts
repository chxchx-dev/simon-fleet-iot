import { expect, test } from '@playwright/test';
import { ADMIN, localKeys, login } from './support';

test.beforeAll(() => {
  test.skip(!ADMIN.password, 'Set DEMO_ADMIN_PASSWORD (see .env).');
});

test('reloads without network from the cached shell and shows saved, dated data', async ({ page, context }) => {
  await login(page, ADMIN);
  await expect.poll(async () => (await localKeys(page)).some(k => k.startsWith('simon:snapshot'))).toBe(true);
  // The worker is registered in production builds only; wait until it controls this page and has cached the shell.
  await page.waitForFunction(async () => {
    const reg = await navigator.serviceWorker?.getRegistration();
    if (!reg?.active || !navigator.serviceWorker.controller) return false;
    const names = await caches.keys();
    return names.some(n => n.startsWith('simon-shell'));
  }, undefined, { timeout: 30_000 });
  await page.waitForTimeout(4_000); // lets the page share its on-demand chunks (map) with the worker

  await context.setOffline(true);
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Centro de operaciones' })).toBeVisible();
  await expect(page.getByText('Mostrando datos guardados.')).toBeVisible();
  await expect(page.getByText('Sin conexión').first()).toBeVisible();
  await expect(page.getByText('DEV-DEMO-0001').first()).toBeVisible();
  await expect(page.getByText(/Última sincronización/)).toContainText('UTC');
});

test('flags the loss of connection and recovers when the network returns', async ({ page, context }) => {
  await login(page, ADMIN);
  await expect(page.getByText('DEV-DEMO-0001').first()).toBeVisible();
  await expect(page.getByRole('status').filter({ hasText: 'En vivo' })).toBeVisible({ timeout: 30_000 });
  await context.setOffline(true);
  await expect(page.getByRole('status').filter({ hasText: 'Sin conexión' })).toBeVisible({ timeout: 30_000 });
  // The last known data stays on screen, dated, instead of being blanked or faked as live.
  await expect(page.getByText('DEV-DEMO-0001').first()).toBeVisible();
  await expect(page.getByText(/Última sincronización/)).toBeVisible();
  await context.setOffline(false);
  await expect(page.getByRole('status').filter({ hasText: 'En vivo' })).toBeVisible({ timeout: 45_000 });
});
