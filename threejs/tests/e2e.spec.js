import { test, expect } from '@playwright/test';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REAL_MV_DIR = process.env.HUNYUAN3D_REAL_MV_DIR
  ?? path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    '../../../Hunyuan3D-workspace/jobs/integrated-real-mv-001/processed_textured',
  );

async function installReal2mvRoutes(page) {
  const manifestPath = path.join(REAL_MV_DIR, 'asset_manifest.json');
  const glbPath = path.join(REAL_MV_DIR, 'processed_asset.glb');
  test.skip(!existsSync(manifestPath) || !existsSync(glbPath), `2mv GLB fixture is unavailable at ${REAL_MV_DIR}`);

  const realManifest = JSON.parse(await readFile(manifestPath, 'utf8'));
  const assetId = realManifest.asset_id;
  const manifestPathInIndex = `assets/${assetId}/asset_manifest.json`;
  const manifest = {
    ...realManifest,
    consumer_overrides: {
      threejs: {
        label: 'Real 2mv LOD fixture',
        expected: { requiresPBR: true, requiresTextures: true, minHeight: 0.1, maxHeight: 10 },
        fallback: 'procedural',
      },
    },
  };
  const gameIndex = {
    game_index_version: '1.0.0',
    game_id: 'real-2mv-game-e2e',
    assets: [{ asset_id: assetId, role: 'player', kind: realManifest.category, manifest: manifestPathInIndex }],
    scene: { hero_asset_id: assetId },
  };

  await page.route('**/manifest/game_index.json', (route) => route.fulfill({
    contentType: 'application/json',
    body: JSON.stringify(gameIndex),
  }));
  await page.route(`**/manifest/${manifestPathInIndex}`, (route) => route.fulfill({
    contentType: 'application/json',
    body: JSON.stringify(manifest),
  }));
  await page.route('**/processed_asset.glb', (route) => route.fulfill({
    contentType: 'model/gltf-binary',
    path: glbPath,
  }));
  return { assetId };
}

test.describe('Three.js vertical slice', () => {
  test('boots the manifest-driven scene and captures a screenshot', async ({ page }) => {
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.goto('/');
    await expect(page.getByTestId('manifest-status')).toContainText('asset_manifest v1');
    await expect(page.getByTestId('manifest-source')).toHaveText('game index + MCP v1');
    await expect(page.getByTestId('scene-ready')).toContainText(/ready|fallback/i);
    await expect(page.getByTestId('game-phase')).toHaveText('READY');
    await expect(page.getByTestId('asset-row-hero')).toContainText(/sample GLB|fallback|loading/i);
    await expect(page.getByTestId('asset-count')).toHaveText('07');
    await expect(page.getByTestId('qa-meter-fill')).toHaveCSS('width', /.+/);
    await page.screenshot({ path: 'screenshots/vertical-slice.png', fullPage: true });
    expect(errors).toEqual([]);
  });

  test('moves the player, respects the interaction probe, and exposes QA details', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByTestId('scene-ready')).toContainText(/ready|fallback/i);
    await page.getByTestId('start-button').click();
    await expect(page.getByTestId('game-phase')).toHaveText('PLAYING');
    const initialPosition = await page.getByTestId('player-position').textContent();
    await page.keyboard.down('d');
    await page.waitForTimeout(250);
    await page.keyboard.up('d');
    await expect(page.getByTestId('player-position')).not.toHaveText(initialPosition);
    await page.getByRole('button', { name: /Trigger console probe/i }).click();
    await expect(page.getByTestId('interaction-status')).toHaveText('Signal console synced');
    await page.getByRole('button', { name: /Show last QA details/i }).click();
    await expect(page.getByTestId('qa-log')).toBeVisible();
    await expect(page.getByTestId('qa-log')).toContainText('signal-console');
  });

  test('maps the real 2mv GLB LOD0/1/2 into one THREE.LOD controller', async ({ page }) => {
    const { assetId } = await installReal2mvRoutes(page);

    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.goto('/');
    await expect(page.getByTestId('manifest-status')).toContainText('asset_manifest v1 · valid');
    await expect(page.getByTestId(`asset-row-${assetId}`)).toContainText(/pass|warn/);
    await expect.poll(async () => page.evaluate(() => window.__HUNYUAN3D_GAME__?.runtime?.lod)).toMatchObject({
      type: 'THREE.LOD',
      source: 'manifest',
      mapped: true,
      levelCount: 3,
      mappedNodes: ['LOD0', 'LOD1', 'LOD2'],
      duplicateRenderNodes: 0,
    });
    expect(errors).toEqual([]);
  });

  test('plays the real 2mv game from start to victory and can restart', async ({ page }) => {
    const { assetId } = await installReal2mvRoutes(page);
    await page.goto('/');
    await expect(page.getByTestId(`asset-row-${assetId}`)).toContainText(/pass|warn/);
    await expect.poll(async () => page.evaluate(() => window.__HUNYUAN3D_GAME__?.runtime?.lod?.levelCount)).toBe(3);
    await page.getByTestId('start-button').click();
    await expect(page.getByTestId('game-phase')).toHaveText('PLAYING');

    await page.keyboard.down('d');
    await expect.poll(
      async () => page.getByTestId('collect-count').textContent(),
      { timeout: 20_000, intervals: [250] },
    ).toBe('3 / 3');
    await page.keyboard.up('d');

    await expect(page.getByTestId('game-phase')).toHaveText('WON');
    await expect(page.getByTestId('collect-count')).toHaveText('3 / 3');
    await expect(page.getByTestId('game-score')).toHaveText('300');
    await expect(page.getByTestId('game-result')).toHaveText('RUN COMPLETE');
    await page.screenshot({ path: 'screenshots/signal-run-win.png', fullPage: true });

    await page.getByTestId('restart-button').click();
    await expect(page.getByTestId('game-phase')).toHaveText('PLAYING');
    await expect(page.getByTestId('collect-count')).toHaveText('0 / 3');
    await expect(page.getByTestId('game-score')).toHaveText('000');
  });
});
