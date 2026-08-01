export const CANONICAL_SCHEMA_VERSION = '1.0.0';

export const DEFAULT_GAME_INDEX = {
  game_index_version: '1.0.0',
  game_id: 'Hunyuan3D-game-threejs',
  assets: [],
  scene: {},
};

const CATEGORIES = new Set(['prop', 'character', 'creature', 'environment', 'vehicle', 'unknown']);
const STAGES = new Set([
  'requested',
  'reference_images_generated',
  'shape_generated',
  'textured',
  'processed',
  'rigged',
  'game_imported',
  'qa_passed',
  'failed',
]);

export function isSafeRelativeAssetPath(value) {
  if (typeof value !== 'string' || value.length === 0) return false;
  let decoded = value;
  try {
    decoded = decodeURIComponent(value);
  } catch {
    return false;
  }
  if (decoded.startsWith('/') || decoded.startsWith('~') || decoded.includes('..') || decoded.includes('\\')) return false;
  if (/^[A-Za-z]:[\\/]/.test(decoded) || /^[A-Za-z][A-Za-z\\d+.-]*:/.test(decoded)) return false;
  return decoded.split('/').every((segment) => segment.length > 0 && segment !== '.');
}

export function resolveAssetArtifactUrl(artifactPath, manifestUrl = '') {
  if (!isSafeRelativeAssetPath(artifactPath)) return null;
  const fallbackBase = typeof window === 'undefined' ? null : window.location.href;
  const base = manifestUrl || fallbackBase;
  if (!base) return artifactPath;
  try {
    const resolved = new URL(artifactPath, new URL(base, typeof window === 'undefined' ? 'http://localhost/' : window.location.href));
    return resolved.toString();
  } catch {
    return null;
  }
}

export function validateAssetManifest(manifest) {
  const errors = [];
  const warnings = [];
  if (!manifest || typeof manifest !== 'object') {
    return { valid: false, errors: ['Asset manifest must be an object.'], warnings };
  }
  if (manifest.schema_version !== CANONICAL_SCHEMA_VERSION) errors.push('schema_version must be 1.0.0.');
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/.test(String(manifest.asset_id ?? ''))) errors.push('asset_id is missing or invalid.');
  if (!Number.isInteger(manifest.revision) || manifest.revision < 1) errors.push('revision must be an integer >= 1.');
  if (!CATEGORIES.has(manifest.category)) errors.push(`Unsupported category: ${manifest.category ?? 'missing'}.`);
  if (!STAGES.has(manifest.stage)) errors.push(`Unsupported stage: ${manifest.stage ?? 'missing'}.`);
  const coordinate = manifest.coordinate_system;
  if (coordinate?.unit !== 'meter' || !coordinate?.forward || !coordinate?.up) {
    errors.push('coordinate_system must include unit=meter, forward, and up.');
  }
  if (!Array.isArray(manifest.artifacts)) {
    errors.push('artifacts must be an array.');
  } else {
    for (const artifact of manifest.artifacts) {
      if (!artifact || typeof artifact !== 'object') {
        errors.push('Every artifact must be an object.');
        continue;
      }
      if (!artifact.id || !artifact.kind || !artifact.role || typeof artifact.path !== 'string' || !artifact.path) errors.push(`Artifact in ${manifest.asset_id} is incomplete.`);
      if (typeof artifact.path === 'string' && !isSafeRelativeAssetPath(artifact.path)) {
        errors.push(`Artifact path must be relative and traversal-free: ${artifact.path}.`);
      }
    }
  }
  if (manifest.consumer_overrides?.threejs && typeof manifest.consumer_overrides.threejs !== 'object') {
    errors.push('consumer_overrides.threejs must be an object.');
  }
  if (manifest.stage === 'failed') warnings.push(`${manifest.asset_id} is marked as failed by the producer.`);
  return { valid: errors.length === 0, errors, warnings };
}

export function validateGameIndex(index) {
  const errors = [];
  const warnings = [];
  if (!index || typeof index !== 'object') return { valid: false, errors: ['Game index must be an object.'], warnings };
  if (index.game_index_version !== '1.0.0') errors.push('game_index_version must be 1.0.0.');
  if (!Array.isArray(index.assets)) errors.push('Game index assets must be an array.');
  const ids = new Set();
  for (const entry of index.assets ?? []) {
    if (!entry || typeof entry !== 'object') {
      errors.push('Every game index entry must be an object.');
      continue;
    }
    if (!/^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/.test(String(entry.asset_id ?? ''))) errors.push('Game index asset_id is missing or invalid.');
    if (ids.has(entry.asset_id)) errors.push(`Duplicate game index asset_id: ${entry.asset_id}.`);
    ids.add(entry.asset_id);
    if (!isSafeRelativeAssetPath(entry.manifest)) {
      errors.push(`Game index manifest path must be relative and traversal-free: ${entry.asset_id ?? 'unknown'}.`);
    }
    if (!entry.role) warnings.push(`${entry.asset_id ?? 'unknown'} has no game role.`);
  }
  return { valid: errors.length === 0, errors, warnings };
}

export function isMcpReleaseIndex(index = {}) {
  const producer = index.producer ?? {};
  return producer.interface === 'mcp'
    && producer.system === 'Hunyuan-mcp-webui'
    && typeof producer.tool === 'string'
    && producer.tool.length > 0
    && typeof producer.tool_call_id === 'string'
    && producer.tool_call_id.length > 0
    && index.release_ready === true;
}

export function isLegacyAggregateManifest(manifest) {
  return Boolean(manifest && Array.isArray(manifest.assets) && !manifest.asset_id);
}

export function adaptLegacyAsset(asset) {
  const category = asset.kind === 'room' ? 'environment' : asset.kind === 'enemy' ? 'creature' : asset.kind === 'prop' ? 'prop' : 'character';
  const source = asset.source === 'procedural' ? 'procedural' : 'glb';
  return {
    schema_version: CANONICAL_SCHEMA_VERSION,
    asset_id: asset.id,
    revision: 1,
    category,
    stage: 'game_imported',
    coordinate_system: { unit: 'meter', forward: '-Z', up: '+Y' },
    artifacts: asset.uri
      ? [{ id: `${asset.id}-render-mesh`, kind: 'mesh', role: 'render_mesh', path: `legacy/${asset.id}.glb`, media_type: 'model/gltf-binary' }]
      : [],
    consumer_overrides: {
      threejs: {
        label: asset.label ?? asset.id,
        source,
        uri: asset.uri,
        expected: asset.expected ?? {},
      },
    },
  };
}

export function normalizeAssetManifest(manifest, indexEntry = {}, manifestUrl = '') {
  const override = {
    ...(manifest.consumer_overrides?.threejs ?? {}),
    ...(indexEntry.consumer_overrides?.threejs ?? {}),
  };
  const preferredMeshId = manifest.rigging?.rigged_artifact_id ?? manifest.mesh?.artifact_id;
  const meshArtifact = manifest.artifacts?.find((artifact) => artifact.id === preferredMeshId)
    ?? manifest.artifacts?.find((artifact) => artifact.role === 'rigged_glb')
    ?? manifest.artifacts?.find((artifact) => artifact.kind === 'mesh' || artifact.role === 'render_mesh');
  const runtimeMesh = manifest.mesh && (!preferredMeshId || manifest.mesh.artifact_id === preferredMeshId)
    ? manifest.mesh
    : manifest.mesh
      ? { ...manifest.mesh, lods: [] }
      : manifest.mesh;
  const artifactUri = meshArtifact?.path ? resolveAssetArtifactUrl(meshArtifact.path, manifestUrl) : null;
  const kind = indexEntry.kind ?? (indexEntry.role === 'room' ? 'room' : indexEntry.role === 'enemy' || manifest.category === 'creature' ? 'enemy' : manifest.category);
  return {
    ...manifest,
    mesh: runtimeMesh,
    id: manifest.asset_id,
    label: override.label ?? indexEntry.label ?? manifest.asset_id,
    kind,
    source: override.source ?? (override.uri || artifactUri ? 'glb' : 'procedural'),
    uri: override.uri ?? artifactUri,
    expected: override.expected ?? {},
    gameRole: indexEntry.role ?? manifest.category,
    manifestUrl,
    consumerOverrides: override,
  };
}

async function fetchJson(url) {
  const response = await fetch(url, { cache: 'no-store' });
  if (!response.ok) throw new Error(`HTTP ${response.status} for ${url}`);
  return response.json();
}

export async function loadGameManifests(indexUrl = (typeof window === 'undefined' ? '/manifest/game_index.json' : new URLSearchParams(window.location.search).get('pack') ?? '/manifest/game_index.json')) {
  try {
    const index = await fetchJson(indexUrl);
    const indexValidation = validateGameIndex(index);
    if (!indexValidation.valid) throw new Error(indexValidation.errors.join(' '));
    const backdrop = index.scene?.backdrop;
    const runtimeIndex = backdrop?.path ? {
      ...index,
      scene: {
        ...index.scene,
        backdrop: { ...backdrop, uri: resolveAssetArtifactUrl(backdrop.path, indexUrl) },
      },
    } : index;
    const loaded = await Promise.all((index.assets ?? []).map(async (entry) => {
      const indexBase = typeof window === 'undefined' ? 'http://localhost/' : window.location.href;
      const manifestUrl = new URL(entry.manifest, new URL(indexUrl, indexBase)).toString();
      try {
        const manifest = await fetchJson(manifestUrl);
        const validation = validateAssetManifest(manifest);
        if (!validation.valid) throw new Error(validation.errors.join(' '));
        return { entry, manifest, validation, asset: normalizeAssetManifest(manifest, entry, manifestUrl) };
      } catch (error) {
        const fallback = adaptLegacyAsset({ id: entry.asset_id, label: entry.label, kind: entry.kind ?? entry.role, source: 'procedural' });
        return {
          entry,
          manifest: fallback,
          validation: { valid: false, errors: [String(error.message || error)], warnings: ['MCP release pack manifest is unavailable; release mode will remain locked.'] },
          asset: normalizeAssetManifest(fallback, entry, manifestUrl),
          error,
        };
      }
    }));
    const errors = loaded.flatMap((item) => item.validation.errors);
    const warnings = [...indexValidation.warnings, ...loaded.flatMap((item) => item.validation.warnings)];
    return {
      index: runtimeIndex,
      manifests: loaded,
      assets: loaded.map((item) => item.asset),
      validation: { valid: errors.length === 0, errors, warnings },
      source: indexUrl,
    };
  } catch (error) {
    const fallback = { ...DEFAULT_GAME_INDEX, source: 'embedded-fallback' };
    return {
      index: fallback,
      manifests: [],
      assets: [],
      validation: { valid: false, errors: [String(error.message || error)], warnings: ['Embedded game index fallback is active.'] },
      source: 'embedded-fallback',
      error,
    };
  }
}

// Compatibility entry point for callers that still pass a single manifest URL.
// Legacy aggregate files are adapted in memory; new callers should use loadGameManifests().
export async function loadManifest(url = '/manifest/asset_manifest.json') {
  try {
    const manifest = await fetchJson(url);
    if (isLegacyAggregateManifest(manifest)) {
      const assets = manifest.assets.map((asset) => normalizeAssetManifest(adaptLegacyAsset(asset), { asset_id: asset.id, role: asset.kind }, url));
      return { manifest, assets, validation: { valid: true, errors: [], warnings: ['Legacy aggregate manifest adapted in memory.'] }, source: url, legacy: true };
    }
    const validation = validateAssetManifest(manifest);
    return { manifest, assets: [normalizeAssetManifest(manifest, {}, url)], validation, source: url, legacy: false };
  } catch (error) {
    return { manifest: null, assets: [], validation: { valid: false, errors: [String(error.message || error)], warnings: [] }, source: url, error };
  }
}

export function getAssetById(assets, id) {
  return (assets ?? []).find((asset) => asset.id === id || asset.asset_id === id);
}
