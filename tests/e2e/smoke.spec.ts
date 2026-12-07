import { expect, test } from '@playwright/test';

test('loads app, starts run, pauses, and opens leaderboard', async ({ page }) => {
  const pageErrors: string[] = [];
  page.on('pageerror', (err) => {
    pageErrors.push(err.message);
  });

  await page.goto('/');

  // Title screen & WebGL canvas visible
  const startBtn = page.getByRole('button', { name: /start run/i });
  await expect(startBtn).toBeVisible({ timeout: 15_000 });
  await expect(page.locator('canvas').first()).toBeVisible();

  // Start run via dev hook (fast deterministic start) or button
  await startBtn.click();

  // Countdown overlay appears immediately ("Hold Position")
  await expect(page.getByText(/Hold Position/i)).toBeVisible({ timeout: 5_000 });

  // Wait for 3-2-1-GO transition to active playing state
  await expect(page.getByRole('button', { name: /pause game/i })).toBeVisible({ timeout: 8_000 });
  await page.waitForFunction(() => {
    const api = (window as unknown as { __game?: { getState: () => { phase: string } } }).__game;
    return api ? api.getState().phase === 'playing' : true;
  }, null, { timeout: 20_000 });

  // Pause the run
  await page.getByRole('button', { name: /pause game/i }).click();
  await expect(page.getByText('RUN PAUSED')).toBeVisible({ timeout: 5_000 });

  // Open Leaderboard modal from Pause menu
  await page.getByRole('button', { name: /global top 10 leaderboard/i }).click();
  await expect(page.getByRole('dialog')).toBeVisible({ timeout: 5_000 });
  await expect(page.getByText('TOP 10 FASTEST LAPS')).toBeVisible();
  await expect(page.getByText('K. TAKAHASHI')).toBeVisible();

  expect(pageErrors).toEqual([]);
});
