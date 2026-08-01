import { test, expect } from '@playwright/test';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';

const PACK_ROOT = process.env.HUNYUAN3D_ASSET_PACK_DIR;
const SCREENSHOT_DIR = process.env.HUNYUAN3D_E2E_SCREENSHOT_DIR ?? 'screenshots';

test.describe('official real MCP asset pack', () => {
  test.skip(!PACK_ROOT, 'HUNYUAN3D_ASSET_PACK_DIR is required for the real-pack E2E.');
  test.setTimeout(240_000);

  test('loads nine distinct generated assets, the rigged hero, and completes the game loop', async ({ page }) => {
    const pageErrors = [];
    const consoleErrors = [];
    page.on('pageerror', (error) => pageErrors.push(error.message));
    page.on('console', (message) => {
      if (message.type() === 'error') consoleErrors.push(message.text());
    });

    await page.goto('/?pack=/generated-pack/game_index.json&e2e=1', { waitUntil: 'domcontentloaded' });
    await expect(page.getByTestId('pack-status')).toHaveText('MCP PACK READY', { timeout: 180_000 });
    await expect(page.getByTestId('asset-count')).toHaveText('09');
    await expect(page.getByTestId('manifest-source')).toContainText('Hunyuan-mcp-webui / extend_asset_pack');
    await expect(page.getByTestId('start-button')).toBeEnabled();

    const runtime = await page.evaluate(() => ({
      loaded: window.__HUNYUAN3D_GAME__?.runtime?.loadedAssetCount,
      distinctLoaded: window.__HUNYUAN3D_GAME__?.runtime?.loadedDistinctAssetCount,
      clips: window.__HUNYUAN3D_GAME__?.runtime?.loadedClips,
      textures: window.__HUNYUAN3D_GAME__?.runtime?.textureRefs,
      fallback: window.__HUNYUAN3D_GAME__?.runtime?.fallbackCount,
      heroUri: window.__HUNYUAN3D_GAME__?.assets?.find((asset) => asset.id === 'nyra-forge-warden')?.uri,
      assetUris: window.__HUNYUAN3D_GAME__?.assets?.map((asset) => asset.uri),
      heroQa: window.__HUNYUAN3D_GAME__?.runtime?.lastQa,
      backdropReady: window.__HUNYUAN3D_GAME__?.runtime?.backdropReady,
      backdrop: window.__HUNYUAN3D_GAME__?.gameIndex?.scene?.backdrop,
      scene: window.__HUNYUAN3D_GAME__?.gameIndex?.scene,
    }));
    expect(runtime.loaded).toBe(11);
    expect(runtime.distinctLoaded).toBe(9);
    expect(runtime.clips).toBeGreaterThanOrEqual(7);
    expect(runtime.textures).toBeGreaterThanOrEqual(9);
    expect(runtime.fallback).toBe(0);
    expect(runtime.heroUri).toContain('/rigged_asset.glb');
    expect(new Set(runtime.assetUris).size).toBe(9);
    expect(runtime.heroQa.bounds.height).toBeGreaterThan(1.7);
    expect(runtime.heroQa.bounds.height).toBeLessThan(1.9);
    expect(runtime.heroQa.bounds.width).toBeLessThan(1.3);
    expect(runtime.heroQa.bounds.depth).toBeLessThan(0.6);
    expect(runtime.heroQa.counts.bones).toBeGreaterThanOrEqual(22);
    expect(runtime.heroQa.counts.animations).toBe(7);
    expect(runtime.heroQa.animationContract.missingRequired).toEqual([]);
    expect(runtime.heroQa.orientation.status).toBe('pass');
    expect(runtime.heroQa.orientation.corrected).toBe(false);
    expect(runtime.heroQa.animationMotion.status).toBe('pass');
    expect(runtime.heroQa.animationMotion.maxDisplacement).toBeGreaterThan(0.0001);
    expect(runtime.backdropReady).toBe(true);
    expect(runtime.backdrop.role).toBe('mcp_environment_reference');
    expect(runtime.backdrop.uri).toContain('/generated-pack/assets/last-forge-chamber/01_reference/output/image.png');
    expect(runtime.backdrop.provenance.entrypoint).toBe('mcp_stdio');
    expect(runtime.scene.spawn_points.gate).toEqual([3.7, 0, -2.7]);
    expect(runtime.scene.walkable_regions).toHaveLength(3);
    expect(runtime.scene.walkable_regions.map((region) => region.id)).toEqual(['west-platform', 'forge-approach', 'south-bridge']);
    await expect(page.getByTestId('qa-error-count')).toHaveText('0');

    await page.getByTestId('start-button').click();
    await expect(page.getByTestId('game-phase')).toHaveText('PLAYING');
    await expect(page.getByTestId('gate-route')).toHaveText('EMBER SEALS · CYAN MARKERS');
    await mkdir(SCREENSHOT_DIR, { recursive: true });
    await page.waitForTimeout(1000);
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'echoes-last-forge-real-pack-playing.png'), fullPage: true });
    const before = await page.getByTestId('player-position').textContent();
    await page.keyboard.down('w');
    await page.waitForTimeout(700);
    await page.keyboard.up('w');
    await expect.poll(() => page.getByTestId('player-position').textContent()).not.toBe(before);
    await expect(page.getByTestId('animation-state')).toHaveText(/idle|move|run/);

    await page.keyboard.down('a');
    await page.waitForTimeout(1_500);
    await page.keyboard.up('a');
    const blockedPosition = await page.getByTestId('player-position').textContent();
    expect(Number(blockedPosition.match(/x (-?\d+\.\d+)/)?.[1])).toBeGreaterThanOrEqual(-3.81);

    await page.evaluate(() => {
      const game = window.__HUNYUAN3D_GAME__.game;
      game.testCommand('collect');
      game.testCommand('collect');
      game.testCommand('collect');
      game.testCommand('teleport', 'enemy');
      game.testCommand('attack');
      game.testCommand('attack');
      game.testCommand('teleport', 'gate');
      game.testCommand('interact');
      game.testCommand('teleport', 'altar');
      game.testCommand('interact');
    });
    await expect(page.getByTestId('collect-count')).toHaveText('3 / 3');
    await expect(page.getByTestId('enemy-health')).toHaveText('0');
    await expect(page.getByTestId('gate-status')).toHaveText('OPEN');
    await expect(page.getByTestId('heart-status')).toHaveText('LIT');
    await expect(page.getByTestId('game-phase')).toHaveText('WON');

    await mkdir(SCREENSHOT_DIR, { recursive: true });
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'echoes-last-forge-real-pack-win.png'), fullPage: true });
    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });
});
