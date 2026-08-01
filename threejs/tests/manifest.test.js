import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import {
  adaptLegacyAsset,
  isMcpReleaseIndex,
  isSafeRelativeAssetPath,
  normalizeAssetManifest,
  resolveAssetArtifactUrl,
  validateAssetManifest,
  validateGameIndex,
} from '../src/manifest.js';
import { isRuntimeHelperNodeName } from '../src/asset-pack.js';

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

  const malformedPath = validateAssetManifest({
    ...canonicalManifest,
    artifacts: [{ id: 'hero-mesh', kind: 'mesh', role: 'render_mesh', path: 123 }],
  });
  assert.equal(malformedPath.valid, false);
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

test('accepts the non-humanoid creature category and MCP release provenance', () => {
  const creature = validateAssetManifest({
    ...canonicalManifest,
    asset_id: 'ash-sentinel',
    category: 'creature',
    consumer_overrides: { threejs: { source: 'glb', uri: '/mcp-assets/ash-sentinel.glb' } },
  });
  assert.equal(creature.valid, true);
  assert.equal(isMcpReleaseIndex({
    game_index_version: '1.0.0',
    release_ready: true,
    producer: { interface: 'mcp', system: 'Hunyuan-mcp-webui', tool: 'generate_asset_pack', tool_call_id: 'call-001' },
    assets: [],
  }), true);
  assert.equal(isMcpReleaseIndex({ release_ready: false, producer: {} }), false);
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


test('resolves artifact paths relative to the per-asset manifest URL', () => {
  const manifestUrl = 'https://example.test/generated-pack/assets/hero/asset_manifest.json';
  assert.equal(

    resolveAssetArtifactUrl('processed_asset.glb', manifestUrl),
    'https://example.test/generated-pack/assets/hero/processed_asset.glb',
  );
  const runtimeAsset = normalizeAssetManifest({
    ...canonicalManifest,
    artifacts: [{ id: 'hero-mesh', kind: 'mesh', role: 'render_mesh', path: 'processed_asset.glb' }],
    consumer_overrides: { threejs: {} },
  }, {}, manifestUrl);
  assert.equal(runtimeAsset.uri, 'https://example.test/generated-pack/assets/hero/processed_asset.glb');
});

test('prefers the rigged GLB and merges game-index Three.js overrides', () => {
  const manifestUrl = 'https://example.test/generated-pack/assets/hero/output/asset_manifest.json';
  const runtimeAsset = normalizeAssetManifest({
    ...canonicalManifest,
    stage: 'rigged',
    artifacts: [
      { id: 'processed', kind: 'mesh', role: 'processed_glb', path: 'processed_asset.glb' },
      { id: 'rigged', kind: 'mesh', role: 'rigged_glb', path: 'rigged_asset.glb' },
    ],
    mesh: { artifact_id: 'processed' },
    rigging: {
      rigged_artifact_id: 'rigged',
      animations: [{ name: 'idle' }, { name: 'walk' }],
    },
    consumer_overrides: { threejs: { expected: { requiresSkeleton: true } } },
  }, {
    asset_id: 'hero',
    role: 'player',
    consumer_overrides: {
      threejs: {
        display_height: 1.8,
        placement: { position: [1, 0, 2] },
      },
    },
  }, manifestUrl);
  assert.equal(runtimeAsset.uri, 'https://example.test/generated-pack/assets/hero/output/rigged_asset.glb');
  assert.equal(runtimeAsset.consumerOverrides.expected.requiresSkeleton, true);
  assert.equal(runtimeAsset.consumerOverrides.display_height, 1.8);
  assert.deepEqual(runtimeAsset.consumerOverrides.placement.position, [1, 0, 2]);
  assert.deepEqual(runtimeAsset.mesh.lods, []);
});
test('keeps Blender runtime helper nodes out of visible rendering', () => {
  assert.equal(isRuntimeHelperNodeName('H3D_NAVMESH_HINT'), true);
  assert.equal(isRuntimeHelperNodeName('H3D_COLLIDER'), true);
  assert.equal(isRuntimeHelperNodeName('H3D_OCCLUDER'), true);
  assert.equal(isRuntimeHelperNodeName('last-forge-chamber_H3D_COLLIDER.001'), true);
  assert.equal(isRuntimeHelperNodeName('LOD0'), false);
  assert.equal(isRuntimeHelperNodeName('Nyra_H3D_Humanoid'), false);
});

test('keeps artifact and manifest path traversal and absolute path rejection', () => {
  for (const unsafe of ['../secret.glb', '/secret.glb', 'https://evil.test/asset.glb', 'C:\\secret.glb', '%2e%2e/secret.glb']) {
    assert.equal(isSafeRelativeAssetPath(unsafe), false, unsafe);
    assert.equal(resolveAssetArtifactUrl(unsafe, 'https://example.test/pack/asset_manifest.json'), null, unsafe);
  }
});
