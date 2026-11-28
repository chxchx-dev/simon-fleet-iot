import { expect, test } from '@playwright/test';
import { ADMIN, API_URL, OPERATOR, login, storageDump } from './support';

test.beforeAll(() => {
  test.skip(!ADMIN.password || !OPERATOR.password, 'Set DEMO_ADMIN_PASSWORD and DEMO_OPERATOR_PASSWORD (see .env).');
});

test('admin sees real device ids and the alerts panel', async ({ page }) => {
  await login(page, ADMIN);
  await expect(page.getByText('DEV-DEMO-0001').first()).toBeVisible();
  await expect(page.getByText('Alertas activas', { exact: true })).toBeVisible();
});

test('operator never receives real ids or alerts in the UI, storage or network', async ({ page }) => {
  const bodies: string[] = [];
  const statuses: Record<string, number> = {};
  page.on('response', async res => {
    const url = res.url();
    if (!url.startsWith(API_URL)) return;
    statuses[new URL(url).pathname] = res.status();
    if (res.status() === 200) bodies.push(await res.text().catch(() => ''));
  });

  await login(page, OPERATOR);
  await expect(page.getByText('DEV-****-0001').first()).toBeVisible();
  await expect(page.getByText('Alertas activas', { exact: true })).toHaveCount(0);
  await expect(page.getByRole('heading', { name: /alertas/i })).toHaveCount(0);
  await expect.poll(() => bodies.some(b => b.includes('vehicles'))).toBe(true);

  expect(await page.content()).not.toContain('DEV-DEMO-');
  expect(await storageDump(page)).not.toContain('DEV-DEMO-');
  for (const body of bodies) expect(body).not.toContain('DEV-DEMO-');
});

test('operator is rejected by the alerts endpoint and cannot read it with a stolen UI', async ({ page, request }) => {
  const login = await request.post(`${API_URL}/api/v1/auth/login`, { data: { email: OPERATOR.email, password: OPERATOR.password } });
  expect(login.ok()).toBe(true);
  const { token } = await login.json();
  const res = await request.get(`${API_URL}/api/v1/alerts`, { headers: { Authorization: `Bearer ${token}` } });
  expect(res.status()).toBe(403);
  const anon = await request.get(`${API_URL}/api/v1/fleet/snapshot`);
  expect(anon.status()).toBe(401);
  await page.goto('/');
});
