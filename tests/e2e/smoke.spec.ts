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

  // Switch to Obsidian Ridge leaderboard tab and verify separate standings
  await page.getByRole('tab', { name: /obsidian ridge/i }).click();
  await expect(page.getByText('V. MOROZOV')).toBeVisible({ timeout: 5_000 });
  await expect(page.getByText('K. TAKAHASHI')).toBeHidden();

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
  const photoBar = page.getByTestId('photo-mode-bar');
  await expect(photoBar).toBeVisible();

  // Adjust Camera FOV (wide-angle / telephoto) and Depth of Field Gaussian blur pass
  const fovSlider = photoBar.getByLabel(/camera field of view/i);
  await fovSlider.fill('92');
  await expect(photoBar.getByText('92°')).toBeVisible();

  const dofSlider = photoBar.getByLabel(/depth of field/i);
  await expect(photoBar.getByText('OFF')).toBeVisible();

  // Toggle Vignette standalone (with DoF still OFF), then also combine with DoF
  const vignetteBtn = photoBar.getByRole('button', { name: /toggle vignette/i });
  await expect(vignetteBtn).toHaveAttribute('aria-pressed', 'false');
  await vignetteBtn.click();
  await expect(vignetteBtn).toHaveAttribute('aria-pressed', 'true');

  await dofSlider.fill('0.75');
  await expect(photoBar.getByText('75%')).toBeVisible();

  // Trigger screenshot capture via UI button while Vignette + DoF + custom FOV are active
  const [uiDownload] = await Promise.all([
    page.waitForEvent('download'),
    photoBar.getByRole('button', { name: /capture screenshot/i }).click(),
  ]);
  expect(uiDownload.suggestedFilename()).toMatch(/^apex-strider-photo-.*\.png$/);

  // Also verify programmatic WebGL canvas.toDataURL() return payload with DoF active
  const [hookDownload, dataUrl] = await Promise.all([
    page.waitForEvent('download'),
    page.evaluate(() => {
      const api = (window as unknown as {
        __game?: { captureScreenshot: () => string | null };
      }).__game;
      return api?.captureScreenshot() ?? null;
    }),
  ]);
  expect(hookDownload.suggestedFilename()).toMatch(/^apex-strider-photo-.*\.png$/);
  expect(dataUrl).toMatch(/^data:image\/png;base64,/);

  // Exit Photo Mode and verify Replay HUD returns
  await page.getByRole('button', { name: /exit photo mode/i }).click();
  await expect(page.getByTestId('replay-hud')).toBeVisible({ timeout: 5_000 });

  expect(pageErrors).toEqual([]);
});

test('switches track to Obsidian Ridge, selects Sunset weather & Cobalt paint, and renders badges', async ({ page }) => {
  const pageErrors: string[] = [];
  page.on('pageerror', (err) => {
    pageErrors.push(err.message);
  });

  await page.goto('/');
  const setupPanel = page.getByTestId('pre-race-setup');
  await expect(setupPanel).toBeVisible({ timeout: 15_000 });

  // Switch circuit to Obsidian Ridge
  await setupPanel.getByRole('button', { name: /obsidian ridge/i }).click();
  await expect(setupPanel.getByRole('button', { name: /obsidian ridge/i })).toHaveAttribute('aria-pressed', 'true');
  await expect(setupPanel.getByText(/G 21\.0s/i)).toBeVisible();

  // Select Sunset weather mode
  await setupPanel.getByRole('button', { name: /^sunset$/i }).click();
  await expect(setupPanel.getByRole('button', { name: /^sunset$/i })).toHaveAttribute('aria-pressed', 'true');

  // Select Electric Cobalt paint swatch
  await setupPanel.getByRole('button', { name: /paint: electric cobalt/i }).click();
  await expect(setupPanel.getByText('Electric Cobalt')).toBeVisible();

  // Confirm live engine state matches UI selections
  const state = await page.evaluate(() => {
    const api = (window as unknown as {
      __game?: { getState: () => { trackId: string; weatherMode: string; carPaint: string } };
    }).__game;
    return api?.getState() ?? null;
  });
  expect(state?.trackId).toBe('obsidian_ridge');
  expect(state?.weatherMode).toBe('sunset');
  expect(state?.carPaint).toBe('cobalt');

  // Start immediately and verify Sunset weather & Gold medal target pills appear on HUD
  await page.evaluate(() => {
    const api = (window as unknown as {
      __game?: { start: (opts?: { skipCountdown?: boolean }) => void };
    }).__game;
    api?.start({ skipCountdown: true });
  });

  await expect(page.getByText(/golden sunset/i)).toBeVisible({ timeout: 5_000 });
  await expect(page.getByText(/gold 21\.0s/i)).toBeVisible();

  // Open Settings modal and verify Weather & Paint controls are synced
  await page.getByRole('button', { name: /open settings/i }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('button', { name: /^sunset$/i })).toHaveAttribute('aria-pressed', 'true');
  await expect(dialog.getByRole('button', { name: /paint: electric cobalt/i })).toHaveAttribute('aria-pressed', 'true');

  expect(pageErrors).toEqual([]);
});

test('triggers handbrake drift, emits skid marks, and renders drift gauge', async ({ page }) => {
  const pageErrors: string[] = [];
  page.on('pageerror', (err) => {
    pageErrors.push(err.message);
  });

  await page.goto('/');
  await expect(page.getByRole('button', { name: /start run/i })).toBeVisible({ timeout: 15_000 });

  await page.evaluate(() => {
    const api = (window as unknown as {
      __game?: { start: (opts?: { skipCountdown?: boolean }) => void };
    }).__game;
    api?.start({ skipCountdown: true });
  });

  // Accelerate with Nitro Dash (KeyF) to reach drift speed immediately even under software WebGL
  await page.keyboard.down('KeyW');
  await page.keyboard.down('ShiftLeft');
  await page.keyboard.press('KeyF');
  await expect(page.getByTestId('speed-lines-overlay')).toBeVisible({ timeout: 10_000 });

  await page.keyboard.down('KeyD');
  await page.keyboard.down('KeyX');

  await page.waitForFunction(() => {
    const api = (window as unknown as {
      __game?: { getState: () => { isDrifting: boolean; skidCount: number } };
    }).__game;
    const s = api?.getState();
    return Boolean(s && s.isDrifting && s.skidCount > 0);
  }, null, { timeout: 25_000 });

  await expect(page.getByTestId('drift-gauge')).toBeVisible({ timeout: 5_000 });

  await page.keyboard.up('KeyX');
  await page.keyboard.up('KeyD');
  await page.keyboard.up('ShiftLeft');
  await page.keyboard.up('KeyW');

  expect(pageErrors).toEqual([]);
});
