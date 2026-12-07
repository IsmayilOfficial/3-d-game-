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

test('runs cinematic replay mode with camera presets and transport controls', async ({ page }) => {
  const pageErrors: string[] = [];
  page.on('pageerror', (err) => {
    pageErrors.push(err.message);
  });

  await page.goto('/');
  await expect(page.getByRole('button', { name: /start run/i })).toBeVisible({ timeout: 15_000 });

  // Start immediately via dev hook and drive briefly so full-run ghost frames are recorded
  await page.evaluate(() => {
    const api = (window as unknown as {
      __game?: { start: (opts?: { skipCountdown?: boolean }) => void };
    }).__game;
    api?.start({ skipCountdown: true });
  });

  await page.keyboard.down('KeyW');
  await page.waitForFunction(() => {
    const api = (window as unknown as { __game?: { getState: () => { elapsedTime: number } } }).__game;
    return api ? api.getState().elapsedTime >= 0.06 : false;
  }, null, { timeout: 20_000 });
  await page.keyboard.up('KeyW');

  await page.evaluate(() => {
    const api = (window as unknown as {
      __game?: { startReplay: () => void };
    }).__game;
    api?.startReplay();
  });

  await expect(page.getByText('CINEMATIC REPLAY')).toBeVisible({ timeout: 5_000 });
  await expect(page.getByText('AUTO DIRECTOR')).toBeVisible();

  await page.getByRole('button', { name: /^trackside$/i }).click();
  await expect(page.getByText('TRACKSIDE CAM')).toBeVisible();

  await page.getByRole('button', { name: /^chopper$/i }).click();
  await expect(page.getByText('HELICOPTER CAM')).toBeVisible();

  await page.getByRole('button', { name: /^hood$/i }).click();
  await expect(page.getByText('HOOD CAM')).toBeVisible();

  await page.getByRole('button', { name: /^2x$/i }).click();

  const slowMoBtn = page.getByRole('button', { name: /toggle slow-mo 0\.25x/i });
  await expect(slowMoBtn).toHaveAttribute('aria-pressed', 'false');
  await slowMoBtn.click();
  await expect(slowMoBtn).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByText('SLOW-MO 0.25x')).toBeVisible();
  await slowMoBtn.click();
  await expect(slowMoBtn).toHaveAttribute('aria-pressed', 'false');

  await page.getByRole('button', { name: /restart replay from beginning/i }).click();

  // Exit replay back to post-race results modal and verify Replay CTA button
  await page.getByRole('button', { name: /back to results/i }).click();
  await expect(page.getByText('SUMMIT REACHED')).toBeVisible({ timeout: 5_000 });
  const watchReplayBtn = page.getByRole('button', { name: /watch cinematic replay/i });
  await expect(watchReplayBtn).toBeVisible();

  await watchReplayBtn.click();
  await expect(page.getByText('CINEMATIC REPLAY')).toBeVisible({ timeout: 5_000 });

  // Enter Photo Mode from Replay HUD
  await page.getByRole('button', { name: /photo mode/i }).click();
  await expect(page.getByTestId('replay-hud')).toBeHidden({ timeout: 5_000 });

  // Capture screenshot via exposed WebGL canvas.toDataURL() downloader and verify PNG download
  const [download, dataUrl] = await Promise.all([
    page.waitForEvent('download'),
    page.evaluate(() => {
      const api = (window as unknown as {
        __game?: { captureScreenshot: () => string | null };
      }).__game;
      return api?.captureScreenshot() ?? null;
    }),
  ]);
  expect(download.suggestedFilename()).toMatch(/^apex-strider-photo-.*\.png$/);
  expect(dataUrl).toMatch(/^data:image\/png;base64,/);

  // Also verify Capture Screenshot button & Exit Photo Mode
  await page.getByRole('button', { name: /exit photo mode/i }).click();
  await expect(page.getByTestId('replay-hud')).toBeVisible({ timeout: 5_000 });

  expect(pageErrors).toEqual([]);
});
