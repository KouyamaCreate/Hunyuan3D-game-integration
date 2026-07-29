import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import {
  adaptLegacyAsset,
  normalizeAssetManifest,
  validateAssetManifest,
  validateGameIndex,
} from '../src/manifest.js';

const canonicalManifest = {
  schema_version: '1.0.0',
  asset_id: 'hero',
  revision: 1,
  category: 'character',
  stage: 'game_imported',
  coordinate_system: { unit: 'meter', forward: '-Z', up: '+Y' },
  artifacts: [{ id: 'hero-mesh', kind: 'mesh', role: 'render_mesh', path: 'samples/hero.glb' }],
  consumer_overrides: { threejs: { uri: 'https://example.com/hero.glb', expected: { requiresSkeleton: true } } },
};

test('validates the MCP asset_manifest v1 contract', async () => {
  const fixture = JSON.parse(await readFile(new URL('../public/manifest/asset_manifest.json', import.meta.url), 'utf8'));
  const result = validateAssetManifest(fixture);
  assert.equal(result.valid, true);
  assert.deepEqual(result.errors, []);
});

test('rejects invalid canonical fields and unsafe artifact paths', () => {
  const result = validateAssetManifest({
    ...canonicalManifest,
    schema_version: '0.1.0',
    category: 'room',
    stage: 'unknown',
    coordinate_system: { unit: 'centimeter', forward: '-Z', up: '+Y' },
    artifacts: [{ id: 'hero-mesh', kind: 'mesh', role: 'render_mesh', path: '../hero.glb' }],
  });
  assert.equal(result.valid, false);
  assert.match(result.errors.join(' '), /schema_version/);
  assert.match(result.errors.join(' '), /category/);
  assert.match(result.errors.join(' '), /stage/);
  assert.match(result.errors.join(' '), /coordinate_system/);
  assert.match(result.errors.join(' '), /relative/);
});

test('validates the game-side multi-asset index separately', () => {
  const valid = validateGameIndex({
    game_index_version: '1.0.0',
    game_id: 'slice',
    assets: [
      { asset_id: 'hero', role: 'player', manifest: 'asset_manifest.json' },
      { asset_id: 'enemy', role: 'enemy', manifest: 'assets/enemy/asset_manifest.json' },
    ],
  });
  assert.equal(valid.valid, true);

  const invalid = validateGameIndex({
    game_index_version: '1.0.0',
    assets: [
      { asset_id: 'hero', manifest: 'asset_manifest.json' },
      { asset_id: 'hero', manifest: '../escape.json' },
    ],
  });
  assert.equal(invalid.valid, false);
  assert.match(invalid.errors.join(' '), /Duplicate/);
  assert.match(invalid.errors.join(' '), /traversal/);
});

test('every game index entry resolves to an MCP v1 asset manifest', async () => {
  const index = JSON.parse(await readFile(new URL('../public/manifest/game_index.json', import.meta.url), 'utf8'));
  assert.equal(validateGameIndex(index).valid, true);
  for (const entry of index.assets) {
    const manifest = JSON.parse(await readFile(new URL('../public/manifest/' + entry.manifest, import.meta.url), 'utf8'));
    assert.equal(manifest.asset_id, entry.asset_id);
    assert.equal(validateAssetManifest(manifest).valid, true);
  }
});

test('adapts the previous aggregate contract without making it canonical', () => {
  const adapted = adaptLegacyAsset({
    id: 'legacy-hero',
    label: 'Legacy hero',
    kind: 'character',
    uri: 'https://example.com/legacy.glb',
    expected: { requiresSkeleton: true },
  });
  assert.equal(validateAssetManifest(adapted).valid, true);
  const runtimeAsset = normalizeAssetManifest(adapted, { asset_id: 'legacy-hero', role: 'player' });
  assert.equal(runtimeAsset.id, 'legacy-hero');
  assert.equal(runtimeAsset.uri, 'https://example.com/legacy.glb');
  assert.equal(runtimeAsset.consumerOverrides.expected.requiresSkeleton, true);
});
