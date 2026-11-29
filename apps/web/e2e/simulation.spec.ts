import { expect, test, type Page } from '@playwright/test';
import { ADMIN, OPERATOR, SUPERADMIN, login } from './support';

// Needs the stack with simulation routes enabled (see docs/TESTING.md). The test leaves the
// vehicle as it found it: it clears the accident it creates.

const PANEL = 'Simulación de pruebas';

async function openPanelOnFirstVehicle(page: Page) {
  await page.getByRole('list', { name: 'Vehículos' }).getByRole('button').first().click();
  await page.getByText(PANEL).click();
  await expect(page.getByText('Solo para pruebas:')).toBeVisible();
}

test('superadmin raises and clears an accident from the panel', async ({ page }) => {
  test.skip(!SUPERADMIN.password, 'Set DEMO_SUPERADMIN_PASSWORD (see .env).');
  await login(page, SUPERADMIN);
  await expect(page.getByText('Super administrador', { exact: true })).toBeVisible();
  await openPanelOnFirstVehicle(page);
  const panel = page.locator('details.sim');

  // Start from a known state: a previous run may have left an accident open.
  await panel.getByRole('button', { name: 'Resolver accidente' }).click();
  await expect(panel.getByText(/Hecho\.|No hay un accidente activo/)).toBeVisible();

  await panel.getByRole('button', { name: 'Accidente', exact: true }).click();
  await expect(panel.getByText(/Hecho\..*accidente registrado/)).toBeVisible();
  await expect(page.locator('.detail').getByText('Accidente reportado')).toBeVisible();

  await panel.getByRole('button', { name: 'Accidente', exact: true }).click();
  await expect(panel.getByText(/ya está activo/)).toBeVisible();

  await panel.getByRole('button', { name: 'Resolver accidente' }).click();
  await expect(panel.getByText(/Hecho\..*accidente resuelto/)).toBeVisible();
});

for (const [name, user] of [['admin', ADMIN], ['operator', OPERATOR]] as const) {
  test(`${name} does not get the simulation panel`, async ({ page }) => {
    test.skip(!user.password, 'Set the demo passwords (see .env).');
    await login(page, user);
    await page.getByRole('list', { name: 'Vehículos' }).getByRole('button').first().click();
    await expect(page.getByText(PANEL)).toHaveCount(0);
  });
}
