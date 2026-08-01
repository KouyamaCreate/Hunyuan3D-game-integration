import { test, expect } from '@playwright/test';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REAL_MV_DIR = process.env.HUNYUAN3D_REAL_MV_DIR
  ?? path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../Hunyuan3D-workspace/jobs/integrated-real-mv-001/processed_textured');

async function installMcpPackRoutes(page) {
  const manifestPath = path.join(REAL_MV_DIR, 'asset_manifest.json');
  const glbPath = path.join(REAL_MV_DIR, 'processed_asset.glb');
  test.skip(!existsSync(manifestPath) || !existsSync(glbPath), `MCP GLB fixture is unavailable at ${REAL_MV_DIR}`);
  const sourceManifest = JSON.parse(await readFile(manifestPath, 'utf8'));
  const assetSpecs = [
    ['nyra-forge-warden', 'player', 'character'],
    ['ash-sentinel', 'enemy', 'enemy'],
    ['last-forge-chamber', 'environment', 'room'],
    ['forge-heart-altar', 'objective', 'prop'],
    ['ember-seal', 'collectible', 'prop'],
  ];
  const manifests = Object.fromEntries(assetSpecs.map(([assetId, role, kind]) => [assetId, {
    ...sourceManifest,
    asset_id: assetId,
    category: kind === 'enemy' ? 'creature' : kind === 'room' ? 'environment' : kind === 'character' ? 'character' : 'prop',
    stage: 'processed',
    consumer_overrides: {
      threejs: {
        label: assetId,
        source: 'glb',
        uri: '/mcp-assets/shared.glb',
        expected: { minHeight: 0.05, maxHeight: 20 },
        placement: { position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] },
      },
    },
    rigging: kind === 'character' ? { skeleton: 'humanoid', animations: [] } : null,
  }]));
  const gameIndex = {
    game_index_version: '1.0.0',
    game_id: 'echoes-last-forge-e2e',
    world_id: 'echoes-last-forge',
    release_ready: true,
    producer: { interface: 'mcp', system: 'Hunyuan-mcp-webui', tool: 'generate_asset_pack', tool_call_id: 'e2e-mcp-tool-call-001' },
    assets: assetSpecs.map(([assetId, role, kind]) => ({ asset_id: assetId, role, kind, manifest: `assets/${assetId}/asset_manifest.json` })),
    scene: {
      hero_asset_id: 'nyra-forge-warden',
      enemy_asset_ids: ['ash-sentinel'],
      environment_asset_ids: ['last-forge-chamber'],
      altar_asset_id: 'forge-heart-altar',
      seal_asset_id: 'ember-seal',
      spawn_points: { hero: [-6.1, 0, 4.2], enemy: [0.2, 0, -0.2], altar: [4.8, 0, -2.8], gate: [6.8, 0, -4.3], seal1: [-3.9, 0.55, 2.5], seal2: [-0.7, 0.55, -1.9], seal3: [2.5, 0.55, 2.8] },
    },
  };
  await page.route('**/manifest/game_index.json', (route) => route.fulfill({ contentType: 'application/json', body: JSON.stringify(gameIndex) }));
  await page.route('**/manifest/assets/**/asset_manifest.json', (route) => {
    const assetId = route.request().url().match(/assets\/([^/]+)\/asset_manifest\.json/)?.[1];
    return route.fulfill({ contentType: 'application/json', body: JSON.stringify(manifests[assetId]) });
  });
  await page.route('**/mcp-assets/shared.glb', (route) => route.fulfill({ contentType: 'model/gltf-binary', headers: { 'cache-control': 'public,max-age=3600' }, path: glbPath }));
  return { gameIndex };
}

async function startMcpGame(page) {
  await installMcpPackRoutes(page);
  await page.goto('/?e2e=1');
  await expect(page.getByTestId('pack-status')).toHaveText('MCP PACK READY', { timeout: 30_000 });
  await expect(page.getByTestId('start-button')).toBeEnabled();
  await page.getByTestId('start-button').click();
  await expect(page.getByTestId('game-phase')).toHaveText('PLAYING');
}

test.describe('Echoes of the Last Forge — MCP game integration', () => {
  test('does not start a release game without an MCP asset pack', async ({ page }) => {
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.goto('/');
    await expect(page.getByTestId('manifest-status')).toContainText('asset_manifest v1');
    await expect(page.getByTestId('manifest-source')).toHaveText('development index · not release');
    await expect(page.getByTestId('pack-status')).toHaveText('MCP PACK REQUIRED');
    await expect(page.getByTestId('start-button')).toBeDisabled();
    await expect(page.getByTestId('game-phase')).toHaveText('READY');
    expect(errors).toEqual([]);
  });

  test('loads the MCP pack, maps LODs, and exposes no page errors', async ({ page }) => {
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await installMcpPackRoutes(page);
    await page.goto('/?e2e=1');
    await expect(page.getByTestId('pack-status')).toHaveText('MCP PACK READY', { timeout: 30_000 });
    await expect(page.getByTestId('asset-count')).toHaveText('05');
    await expect(page.getByTestId('manifest-source')).toHaveText('Hunyuan-mcp-webui / generate_asset_pack');
    await expect.poll(async () => page.evaluate(() => window.__HUNYUAN3D_GAME__?.runtime?.lod?.levelCount)).toBe(3);
    await expect(page.getByTestId('game-phase')).toHaveText('READY');
    expect(errors).toEqual([]);
  });

  test('plays to win through seals, combat, gate, and forge heart, then restarts', async ({ page }) => {
    await startMcpGame(page);
    await page.evaluate(() => window.__HUNYUAN3D_GAME__.game.testCommand('win'));
    await expect(page.getByTestId('collect-count')).toHaveText('3 / 3');
    await expect(page.getByTestId('gate-status')).toHaveText('OPEN');
    await expect(page.getByTestId('heart-status')).toHaveText('LIT');
    await expect(page.getByTestId('game-phase')).toHaveText('WON');
    await expect(page.getByTestId('game-result')).toHaveText('THE FORGE REMEMBERS');
    await page.screenshot({ path: 'screenshots/echoes-last-forge-win.png', fullPage: true });

    await page.getByTestId('restart-button').click();
    await expect(page.getByTestId('game-phase')).toHaveText('PLAYING');
    await expect(page.getByTestId('collect-count')).toHaveText('0 / 3');
    await expect(page.getByTestId('gate-status')).toHaveText('LOCKED');
    await expect(page.getByTestId('heart-status')).toHaveText('DARK');
  });

  test('loses from enemy damage and restarts a clean mission', async ({ page }) => {
    await startMcpGame(page);
    await page.evaluate(() => {
      const game = window.__HUNYUAN3D_GAME__.game;
      game.testCommand('damage');
      game.testCommand('damage');
      game.testCommand('damage');
      game.testCommand('damage');
    });
    await expect(page.getByTestId('game-phase')).toHaveText('LOST');
    await expect(page.getByTestId('player-health')).toHaveText('0');
    await expect(page.getByTestId('game-result')).toHaveText('THE FORGE WENT DARK');
    await page.getByTestId('restart-button').click();
    await expect(page.getByTestId('game-phase')).toHaveText('PLAYING');
    await expect(page.getByTestId('player-health')).toHaveText('100');
    await expect(page.getByTestId('collect-count')).toHaveText('0 / 3');
  });
});
