import { access, readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REQUIRED_ASSETS = Object.freeze({
  'nyra-forge-warden': { role: 'player', kind: 'character', displayHeight: 1.8, expected: { requiresSkeleton: true, requiresPBR: true, requiresTextures: true, requiresAnimations: ['idle', 'walk', 'run', 'attack', 'dodge', 'hit', 'death'], minHeight: 0.5, maxHeight: 3 } },
  'ash-sentinel': { role: 'enemy', kind: 'enemy', displayHeight: 2.4, expected: { requiresPBR: true, requiresTextures: true, minHeight: 0.2, maxHeight: 5 } },
  'last-forge-chamber': { role: 'room', kind: 'room', displayHeight: 4.2, placement: { position: [0, -0.95, 1.5], rotation: [0, 0, 0], scale: [0.45, 0.3, 0.45] }, expected: { requiresPBR: true, requiresTextures: true, minHeight: 0.5, maxHeight: 20 } },
  'forge-heart-altar': { role: 'objective', kind: 'prop', displayHeight: 1.45, expected: { requiresPBR: true, requiresTextures: true, minHeight: 0.2, maxHeight: 3 } },
  'ember-seal': { role: 'collectible', kind: 'prop', displayHeight: 0.5, expected: { requiresPBR: true, requiresTextures: true, minHeight: 0.05, maxHeight: 1.5 } },
});

const OPTIONAL_ASSETS = Object.freeze({
  'forge-arch-gate': { role: 'landmark', kind: 'environment', displayHeight: 4.2, placement: { position: [3.7, 0, -2.7], rotation: [0, 0, 0], scale: [1.0, 1.0, 1.0] }, expected: { requiresPBR: true, requiresTextures: true, minHeight: 0.5, maxHeight: 12 } },
  'forge-bridge-segment': { role: 'landmark', kind: 'environment', displayHeight: 1.8, placement: { position: [-3.0, -0.05, -2.45], rotation: [0, 0.08, 0], scale: [1.25, 0.8, 1.25] }, expected: { requiresPBR: true, requiresTextures: true, minHeight: 0.3, maxHeight: 8 } },
  'forge-wall-buttress': { role: 'landmark', kind: 'environment', displayHeight: 3.0, placement: { position: [3.25, 0, 1.15], rotation: [0, -0.55, 0], scale: [0.8, 1.0, 0.8] }, expected: { requiresPBR: true, requiresTextures: true, minHeight: 0.5, maxHeight: 10 } },
  'ember-furnace': { role: 'landmark', kind: 'prop', displayHeight: 1.4, placement: { position: [-3.05, 0, -0.55], rotation: [0, 0.35, 0], scale: [1.0, 1.0, 1.0] }, expected: { requiresPBR: true, requiresTextures: true, minHeight: 0.2, maxHeight: 4 } },
});

const SCENE = Object.freeze({
  hero_asset_id: 'nyra-forge-warden',
  enemy_asset_ids: ['ash-sentinel'],
  environment_asset_ids: ['last-forge-chamber', 'forge-arch-gate', 'forge-bridge-segment', 'forge-wall-buttress', 'ember-furnace'],
  altar_asset_id: 'forge-heart-altar',
  seal_asset_id: 'ember-seal',
  bounds: { min_x: -4.5, max_x: 4.5, min_z: -3.2, max_z: 3.2 },
  walkable_regions: [
    { id: 'west-platform', min_x: -3.8, max_x: 2.35, min_z: -2.15, max_z: 2.45 },
    { id: 'forge-approach', min_x: 1.8, max_x: 4.05, min_z: -2.85, max_z: -1.15 },
    { id: 'south-bridge', min_x: 0.8, max_x: 2.4, min_z: -1.85, max_z: -0.75 },
  ],
  spawn_points: {
    hero: [-3.2, 0, 2.2],
    enemy: [0, 0, 0],
    altar: [3, 0, -1.8],
    gate: [3.7, 0, -2.7],
    seal1: [-2, 0.05, 1.4],
    seal2: [-0.5, 0.05, -1.2],
    seal3: [1.7, 0.05, 1.6],
  },
});

function safeRelative(value) {
  return typeof value === 'string' && value.length > 0 && !path.isAbsolute(value) && !value.split(/[\\/]/).includes('..');
}

async function readJson(filePath) {
  return JSON.parse(await readFile(filePath, 'utf8'));
}

async function exists(filePath) {
  try {
    await access(filePath);
    return true;
  } catch {
    return false;
  }
}

async function sha256(filePath) {
  return createHash('sha256').update(await readFile(filePath)).digest('hex');
}

export async function buildGameIndex(packRoot) {
  const root = path.resolve(packRoot);
  const handoffPath = path.join(root, 'handoff_manifest.json');
  const handoff = await readJson(handoffPath);
  const packState = await readJson(path.join(root, 'asset_pack.json'));
  if (handoff.schema_version !== '1.0.0') throw new Error('handoff_manifest schema_version must be 1.0.0');
  const metrics = handoff.generation_metrics ?? {};
  if (metrics.entrypoint !== 'mcp_stdio' || metrics.execution_mode !== 'real' || metrics.official !== true) {
    throw new Error('release game index requires an official real MCP stdio handoff');
  }
  if (metrics.server !== 'Hunyuan-mcp-webui' || !metrics.tool || !metrics.call_id) {
    throw new Error('handoff manifest lacks public MCP producer provenance');
  }

  const byId = new Map((handoff.assets ?? []).map((asset) => [asset.asset_id, asset]));
  const environmentState = (packState.assets ?? []).find((asset) => asset.asset_id === 'last-forge-chamber');
  const referenceStage = environmentState?.stages?.find((stage) => stage.name === 'reference');
  const backdropPath = referenceStage?.artifacts?.find((artifact) => /\.(?:png|jpe?g|webp)$/i.test(artifact));
  if (referenceStage?.status !== 'succeeded' || !safeRelative(backdropPath)) throw new Error('MCP environment reference backdrop is not ready');
  const backdropFile = path.join(root, ...backdropPath.split('/'));
  if (!(await exists(backdropFile))) throw new Error('MCP environment reference backdrop is missing');
  const backdropSha256 = await sha256(backdropFile);
  if (referenceStage.metrics?.output_hashes?.[backdropPath] !== backdropSha256) throw new Error('MCP environment reference backdrop hash mismatch');
  const assets = [];
  for (const [assetId, game] of Object.entries(REQUIRED_ASSETS)) {
    const handoffAsset = byId.get(assetId);
    if (!handoffAsset || handoffAsset.status !== 'ready') throw new Error(`required MCP handoff asset is not ready: ${assetId}`);
    if (!safeRelative(handoffAsset.request_path)) throw new Error(`unsafe handoff request path: ${assetId}`);
    const outputDirectory = path.posix.dirname(handoffAsset.request_path) + '/output';
    const manifest = `${outputDirectory}/asset_manifest.json`;
    const manifestPath = path.join(root, ...manifest.split('/'));
    if (!(await exists(manifestPath))) throw new Error(`asset manifest is missing: ${manifest}`);
    const assetManifest = await readJson(manifestPath);
    if (assetManifest.schema_version !== '1.0.0' || assetManifest.asset_id !== assetId) {
      throw new Error(`asset manifest identity mismatch: ${assetId}`);
    }
    if (!['processed', 'rigged', 'qa_passed'].includes(assetManifest.stage)) {
      throw new Error(`asset manifest stage is not game-ready: ${assetId}`);
    }
    const preferredArtifactId = assetManifest.rigging?.rigged_artifact_id ?? assetManifest.mesh?.artifact_id;
    const preferredArtifact = assetManifest.artifacts?.find((artifact) => artifact.id === preferredArtifactId);
    if (!preferredArtifact || preferredArtifact.kind !== 'mesh' || !safeRelative(preferredArtifact.path)) {
      throw new Error(`game mesh artifact is invalid: ${assetId}`);
    }
    if (!(await exists(path.join(path.dirname(manifestPath), preferredArtifact.path)))) {
      throw new Error(`game mesh artifact is missing: ${assetId}/${preferredArtifact.path}`);
    }
    assets.push({
      asset_id: assetId,
      label: assetId.split('-').map((part) => part[0].toUpperCase() + part.slice(1)).join(' '),
      role: game.role,
      kind: game.kind,
      manifest,
      consumer_overrides: {
        threejs: {
          source: 'glb',
          display_height: game.displayHeight,
          ...(game.placement ? { placement: game.placement } : {}),
          expected: game.expected,
        },
      },
    });
  }

  for (const [assetId, game] of Object.entries(OPTIONAL_ASSETS)) {
    const handoffAsset = byId.get(assetId);
    if (!handoffAsset) continue;
    if (handoffAsset.status !== 'ready') throw new Error('optional MCP handoff asset is not ready: ' + assetId);
    if (!safeRelative(handoffAsset.request_path)) throw new Error('unsafe optional handoff request path: ' + assetId);
    const outputDirectory = path.posix.dirname(handoffAsset.request_path) + '/output';
    const manifest = outputDirectory + '/asset_manifest.json';
    const manifestPath = path.join(root, ...manifest.split('/'));
    if (!(await exists(manifestPath))) throw new Error('optional asset manifest is missing: ' + manifest);
    const assetManifest = await readJson(manifestPath);
    if (assetManifest.schema_version !== '1.0.0' || assetManifest.asset_id !== assetId) {
      throw new Error('optional asset manifest identity mismatch: ' + assetId);
    }
    if (!['processed', 'rigged', 'qa_passed'].includes(assetManifest.stage)) {
      throw new Error('optional asset manifest stage is not game-ready: ' + assetId);
    }
    const preferredArtifactId = assetManifest.rigging?.rigged_artifact_id ?? assetManifest.mesh?.artifact_id;
    const preferredArtifact = assetManifest.artifacts?.find((artifact) => artifact.id === preferredArtifactId);
    if (!preferredArtifact || preferredArtifact.kind !== 'mesh' || !safeRelative(preferredArtifact.path)) {
      throw new Error('optional game mesh artifact is invalid: ' + assetId);
    }
    if (!(await exists(path.join(path.dirname(manifestPath), preferredArtifact.path)))) {
      throw new Error('optional game mesh artifact is missing: ' + assetId + '/' + preferredArtifact.path);
    }
    assets.push({
      asset_id: assetId,
      label: assetId.split('-').map((part) => part[0].toUpperCase() + part.slice(1)).join(' '),
      role: game.role,
      kind: game.kind,
      manifest,
      consumer_overrides: {
        threejs: {
          source: 'glb',
          display_height: game.displayHeight,
          ...(game.placement ? { placement: game.placement } : {}),
          expected: game.expected,
        },
      },
    });
  }

  return {
    game_index_version: '1.0.0',
    game_id: 'echoes-last-forge-threejs',
    world_id: 'echoes-last-forge',
    release_ready: true,
    pack_status: 'ready',
    producer: {
      interface: 'mcp',
      system: metrics.server,
      tool: metrics.tool,
      tool_call_id: metrics.call_id,
    },
    assets,
    scene: {
      ...SCENE,
      backdrop: {
        path: backdropPath,
        role: 'mcp_environment_reference',
        asset_id: 'last-forge-chamber',
        sha256: backdropSha256,
        provenance: referenceStage.metrics?.provenance ?? {},
      },
    },
  };
}

async function main() {
  const packRoot = process.argv[2] ?? process.env.HUNYUAN3D_ASSET_PACK_DIR;
  if (!packRoot) throw new Error('usage: npm run build:pack-index -- /absolute/path/to/mcp-pack');
  const index = await buildGameIndex(packRoot);
  const output = path.join(path.resolve(packRoot), 'game_index.json');
  await writeFile(output, JSON.stringify(index, null, 2) + '\n', 'utf8');
  console.log(JSON.stringify({ status: 'ready', output, assets: index.assets.length, tool_call_id: index.producer.tool_call_id }));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  });
}
