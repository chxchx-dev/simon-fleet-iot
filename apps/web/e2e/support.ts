import { expect, type Page } from '@playwright/test';

export const API_URL = process.env.E2E_API_URL ?? 'http://localhost:8080';

export const ADMIN = { email: 'admin@demo.local', password: process.env.DEMO_ADMIN_PASSWORD ?? '' };
export const OPERATOR = { email: 'operator@demo.local', password: process.env.DEMO_OPERATOR_PASSWORD ?? '' };
export const SUPERADMIN = { email: 'super@demo.local', password: process.env.DEMO_SUPERADMIN_PASSWORD ?? '' };

export async function login(page: Page, user: { email: string; password: string }) {
  await page.goto('/');
  await page.getByLabel('Correo').fill(user.email);
  await page.getByLabel('Contraseña').fill(user.password);
  await page.getByRole('button', { name: 'Iniciar sesión' }).click();
  await expect(page.getByRole('heading', { name: 'Centro de operaciones' })).toBeVisible();
}

/** Everything the page keeps in local and session storage, as one string for leak checks. */
export function storageDump(page: Page): Promise<string> {
  return page.evaluate(() => JSON.stringify({ local: { ...localStorage }, session: { ...sessionStorage } }));
}

export async function localKeys(page: Page): Promise<string[]> {
  return page.evaluate(() => Object.keys(localStorage));
}
