import * as THREE from 'three';
import { colliderFor, isMcpAssetPack, loadAssetModel, placementFor, resolveSceneAssetIds } from './asset-pack.js';
import {
  GAME_RULES,
  advanceTimer,
  applyEnemyContact,
  applyPulseAttack,
  collectPickup,
  createMissionState,
  enemyPerceptionDistance,
  finishDodge,
  igniteForge,
  interactWithGate,
  nextObjective,
  performDodge,
  regenerateStamina,
  spendSprintStamina,
} from './gameplay.js';

const COLORS = {
  charcoal: 0x101a25,
  iron: 0x263443,
  bronze: 0x9a6840,
  ember: 0xff762e,
  cyan: 0x55e8e1,
  green: 0x6bf0ae,
  ash: 0xc25b4f,
};

export { GAME_RULES };

// Compatibility exports for consumers of the original vertical-slice API.
// The release game uses the forge state machine in gameplay.js.
export function selectRuntimeAsset(manifest = {}) {
  const assets = manifest.assets ?? [];
  return assets.find((asset) => asset.id === 'hero' && asset.uri)
    ?? assets.find((asset) => asset.uri)
    ?? assets.find((asset) => asset.id === 'hero')
    ?? null;
}

export function evaluateGameOutcome({ collected, total, remainingSeconds, enemyHit }) {
  if (enemyHit) return { phase: 'lost', reason: 'The sentinel caught you.' };
  if (collected >= total) return { phase: 'won', reason: 'All signal cores secured.' };
  if (remainingSeconds <= 0) return { phase: 'lost', reason: 'Time expired.' };
  return null;
}

const LOD_NODE_PATTERN = /^LOD(\d+)$/i;
const DEFAULT_LOD_DISTANCE = 6;

function getNamedLodNodes(root) {
  const nodes = [];
  root.traverse((node) => {
    const match = typeof node.name === 'string' ? node.name.match(LOD_NODE_PATTERN) : null;
    if (match) nodes.push({ node, level: Number(match[1]) });
  });
  return nodes.sort((left, right) => left.level - right.level || left.node.name.localeCompare(right.node.name));
}

function normalizeLodEntries(rawEntries) {
  const warnings = [];
  const seenNodes = new Set();
  const entries = [];
  for (const [index, raw] of (Array.isArray(rawEntries) ? rawEntries : []).entries()) {
    const node = typeof raw?.node === 'string' ? raw.node.trim() : '';
    const level = Number.isInteger(raw?.level) ? raw.level : Number(raw?.level);
    if (!node || !Number.isInteger(level) || level < 0) {
      warnings.push(`Invalid mesh.lods entry at index ${index}; it was ignored.`);
      continue;
    }
    if (seenNodes.has(node)) {
      warnings.push(`Duplicate mesh.lods node ${node}; only the first entry was used.`);
      continue;
    }
    seenNodes.add(node);
    const requestedDistance = raw.distance ?? raw.switch_distance;
    const distance = Number.isFinite(Number(requestedDistance)) && Number(requestedDistance) >= 0 ? Number(requestedDistance) : level * DEFAULT_LOD_DISTANCE;
    entries.push({ level, node, distance });
  }
  return { entries, warnings };
}

function inferredLodEntries(namedNodes) {
  return namedNodes.map(({ level, node }) => ({ level, node: node.name, distance: level * DEFAULT_LOD_DISTANCE }));
}

export function mapManifestLods(root, manifest = {}) {
  const namedNodes = getNamedLodNodes(root);
  const normalized = normalizeLodEntries(manifest?.mesh?.lods);
  let entries = normalized.entries;
  let warnings = [...normalized.warnings];
  let source = entries.length > 0 ? 'manifest' : 'node-name-fallback';
  if (entries.length === 0 && namedNodes.length > 0) {
    entries = inferredLodEntries(namedNodes);
    warnings.push('manifest.mesh.lods is missing or invalid; LOD levels were inferred from node names.');
  }
  const resolveMatches = (candidateEntries) => candidateEntries.map((entry) => ({ entry, node: root.getObjectByName(entry.node) }));
  let matches = resolveMatches(entries);
  if (matches.length > 0 && matches.every(({ node }) => !node) && namedNodes.length > 0 && source === 'manifest') {
    entries = inferredLodEntries(namedNodes);
    matches = resolveMatches(entries);
    source = 'node-name-fallback';
    warnings.push('manifest.mesh.lods did not match GLB nodes; LOD levels were inferred from node names.');
  }
  const missingNodes = matches.filter(({ node }) => !node).map(({ entry }) => entry.node);
  if (missingNodes.length > 0) warnings.push(`GLB LOD nodes were not found: ${missingNodes.join(', ')}.`);
  const matched = matches.filter(({ node }) => node && node !== root);
  if (matched.length === 0) {
    const warning = entries.length > 0 ? 'No manifest LOD nodes could be mapped; the original GLB scene was kept.' : null;
    if (warning) warnings.push(warning);
    return {
      root,
      lods: [],
      mapped: false,
      source: entries.length > 0 ? source : 'none',
      warnings,
      qa: { status: 'fallback', type: 'THREE.LOD', source: entries.length > 0 ? source : 'none', mapped: false, fallback: 'original-scene', expectedLevelCount: entries.length, levelCount: 0, mappedNodes: [], missingNodes, ignoredNodes: [], duplicateRenderNodes: 0, warnings },
    };
  }
  root.updateMatrixWorld(true);
  const lod = new THREE.LOD();
  lod.name = `${root.name || 'asset'}-THREE.LOD`;
  root.add(lod);
  const mappedNodeSet = new Set();
  for (const { entry, node } of matched) {
    node.visible = false;
    lod.attach(node);
    lod.addLevel(node, entry.distance);
    mappedNodeSet.add(node);
  }
  const ignoredNodes = namedNodes.map(({ node }) => node).filter((node) => !mappedNodeSet.has(node) && node.parent && node.parent !== lod);
  for (const node of ignoredNodes) node.parent.remove(node);
  lod.levels[0]?.object && (lod.levels[0].object.visible = true);
  if (ignoredNodes.length > 0) warnings.push(`Ignored ${ignoredNodes.length} unlisted GLB LOD node(s) to prevent duplicate rendering.`);
  const duplicateRenderNodes = namedNodes.map(({ node }) => node).filter((node) => node.parent && node.parent !== lod).length;
  if (duplicateRenderNodes > 0) warnings.push(`${duplicateRenderNodes} LOD node(s) remain outside THREE.LOD.`);
  const mappedNodes = lod.levels.map(({ object }) => object.name);
  const qa = { status: warnings.length > 0 ? 'warning' : 'pass', type: 'THREE.LOD', source, mapped: true, fallback: warnings.length > 0 ? 'manifest-with-warnings' : null, expectedLevelCount: entries.length, levelCount: lod.levels.length, mappedNodes, missingNodes, ignoredNodes: ignoredNodes.map((node) => node.name), duplicateRenderNodes, warnings };
  return { root, lods: [lod], mapped: true, source, warnings, qa };
}

function material(color, options = {}) {
  return new THREE.MeshStandardMaterial({ color, roughness: options.roughness ?? 0.55, metalness: options.metalness ?? 0.24, emissive: options.emissive ?? 0x000000, emissiveIntensity: options.emissiveIntensity ?? 0 });
}

function addBox(parent, size, position, meshMaterial, options = {}) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(...size), meshMaterial);
  mesh.position.set(...position);
  mesh.castShadow = options.castShadow ?? true;
  mesh.receiveShadow = options.receiveShadow ?? true;
  parent.add(mesh);
  return mesh;
}

function addCylinder(parent, radius, height, position, meshMaterial, options = {}) {
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, height, options.segments ?? 24), meshMaterial);
  mesh.position.set(...position);
  mesh.castShadow = options.castShadow ?? true;
  mesh.receiveShadow = options.receiveShadow ?? true;
  parent.add(mesh);
  return mesh;
}

const DEFAULT_WALKABLE_REGIONS = Object.freeze([
  { id: 'west-platform', min_x: -3.8, max_x: 2.35, min_z: -2.15, max_z: 2.45 },
  { id: 'forge-approach', min_x: 1.8, max_x: 4.05, min_z: -2.85, max_z: -1.15 },
  { id: 'south-bridge', min_x: 0.8, max_x: 2.4, min_z: -1.85, max_z: -0.75 },
]);

function regionContains(region, x, z) {
  return Number.isFinite(region?.min_x)
    && Number.isFinite(region?.max_x)
    && Number.isFinite(region?.min_z)
    && Number.isFinite(region?.max_z)
    && x >= region.min_x
    && x <= region.max_x
    && z >= region.min_z
    && z <= region.max_z;
}

function addWalkableStage(scene, regions) {
  const root = new THREE.Group();
  root.name = 'last-forge-walkable-stage';
  const floorMaterial = material(0x1a2b38, { roughness: 0.8, metalness: 0.48 });
  const edgeMaterial = new THREE.MeshBasicMaterial({ color: COLORS.cyan, transparent: true, opacity: 0.42 });
  for (const region of regions) {
    const width = Math.max(0.2, region.max_x - region.min_x);
    const depth = Math.max(0.2, region.max_z - region.min_z);
    const center = [(region.min_x + region.max_x) * 0.5, -0.065, (region.min_z + region.max_z) * 0.5];
    addBox(root, [width, 0.13, depth], center, floorMaterial, { castShadow: false });
    addBox(root, [width, 0.025, 0.035], [center[0], 0.012, region.min_z], edgeMaterial, { castShadow: false, receiveShadow: false });
    addBox(root, [width, 0.025, 0.035], [center[0], 0.012, region.max_z], edgeMaterial, { castShadow: false, receiveShadow: false });
    addBox(root, [0.035, 0.025, depth], [region.min_x, 0.012, center[2]], edgeMaterial, { castShadow: false, receiveShadow: false });
    addBox(root, [0.035, 0.025, depth], [region.max_x, 0.012, center[2]], edgeMaterial, { castShadow: false, receiveShadow: false });
  }
  scene.add(root);
  return root;
}

function createWorldLabel(text, color = '#55e8e1') {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 128;
  const context = canvas.getContext('2d');
  if (!context) return null;
  context.clearRect(0, 0, canvas.width, canvas.height);
  context.fillStyle = 'rgba(5, 13, 22, 0.88)';
  context.strokeStyle = color;
  context.lineWidth = 4;
  context.beginPath();
  context.roundRect(8, 8, canvas.width - 16, canvas.height - 16, 18);
  context.fill();
  context.stroke();
  context.fillStyle = color;
  context.font = '800 34px Inter, sans-serif';
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.fillText(text, canvas.width / 2, canvas.height / 2);
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(canvas), transparent: true, depthTest: false }));
  sprite.scale.set(2.1, 0.52, 1);
  sprite.renderOrder = 10;
  return sprite;
}

function createGateGuide() {
  const root = new THREE.Group();
  root.name = 'forge-gate-readable-waypoint';
  const stone = material(0x263443, { roughness: 0.72, metalness: 0.55 });
  const bronze = material(0x9a6840, { roughness: 0.5, metalness: 0.72, emissive: 0x33170b, emissiveIntensity: 0.65 });
  const portalMaterial = new THREE.MeshBasicMaterial({ color: COLORS.cyan, transparent: true, opacity: 0.22, side: THREE.DoubleSide });
  addBox(root, [0.34, 3.35, 0.7], [-1.04, 1.68, 0], stone, { castShadow: true });
  addBox(root, [0.34, 3.35, 0.7], [1.04, 1.68, 0], stone, { castShadow: true });
  addBox(root, [2.42, 0.38, 0.7], [0, 3.34, 0], bronze, { castShadow: true });
  const portal = addBox(root, [1.72, 2.78, 0.035], [0, 1.52, 0.36], portalMaterial, { castShadow: false, receiveShadow: false });
  portal.userData.closedScaleY = 1;
  portal.userData.openScaleY = 0.08;
  addBox(root, [2.55, 0.06, 0.92], [0, 0.03, 0], bronze, { castShadow: false });
  const beacon = addCylinder(root, 0.16, 0.2, [0, 3.72, 0], new THREE.MeshBasicMaterial({ color: COLORS.cyan }), { castShadow: false, receiveShadow: false });
  beacon.userData.baseY = beacon.position.y;
  const label = createWorldLabel('GATE  ·  E');
  if (label) {
    label.position.set(0, 4.25, 0);
    root.add(label);
  }
  root.userData.portal = portal;
  root.userData.beacon = beacon;
  root.userData.label = label;
  root.userData.open = false;
  return root;
}

function createPickupGuide(root, position, index) {
  const glow = new THREE.MeshBasicMaterial({ color: COLORS.cyan, transparent: true, opacity: 0.78 });
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.36, 0.025, 8, 32), glow);
  ring.name = 'ember-seal-' + (index + 1) + '-ground-marker';
  ring.rotation.x = Math.PI / 2;
  ring.position.y = 0.025 - position[1];
  root.add(ring);
  const beacon = addCylinder(root, 0.045, 0.42, [0, 0.25 - position[1], 0], glow, { castShadow: false, receiveShadow: false, segments: 12 });
  beacon.name = 'ember-seal-' + (index + 1) + '-beacon';
  const label = createWorldLabel('SEAL ' + (index + 1), '#ffc857');
  if (label) {
    label.position.set(0, 1.0 - position[1], 0);
    label.scale.multiplyScalar(0.62);
    root.add(label);
  }
  return { ring, beacon, label };
}

function makeDebugFallback(kind, id) {
  const root = new THREE.Group();
  root.name = `${id}-explicit-debug-fallback`;
  root.userData.explicitDebugFallback = true;
  const iron = material(COLORS.iron, { metalness: 0.7 });
  const glow = material(kind === 'enemy' ? COLORS.ash : COLORS.cyan, { emissive: kind === 'enemy' ? COLORS.ash : COLORS.cyan, emissiveIntensity: 1.8 });
  if (kind === 'character' || kind === 'enemy') {
    addCylinder(root, 0.28, 1.05, [0, 0.72, 0], iron);
    addBox(root, [0.5, 0.4, 0.42], [0, 1.45, 0], glow);
    addCylinder(root, 0.09, 0.75, [-0.22, 0.2, 0], iron);
    addCylinder(root, 0.09, 0.75, [0.22, 0.2, 0], iron);
  } else if (kind === 'environment' || kind === 'room') {
    addBox(root, [16, 0.16, 12], [0, -0.08, 0], iron, { castShadow: false });
    addBox(root, [16, 4, 0.18], [0, 1.9, -5.9], material(COLORS.charcoal), { castShadow: false });
  } else if (id.includes('seal')) {
    root.add(new THREE.Mesh(new THREE.OctahedronGeometry(0.3), glow));
  } else {
    addCylinder(root, 0.45, 0.7, [0, 0.35, 0], glow);
  }
  return root;
}

function createProceduralAudio() {
  let context = null;
  const play = (frequency, duration = 0.09, type = 'sine', volume = 0.03) => {
    try {
      context ??= new (window.AudioContext || window.webkitAudioContext)();
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      oscillator.type = type;
      oscillator.frequency.setValueAtTime(frequency, context.currentTime);
      gain.gain.setValueAtTime(volume, context.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.0001, context.currentTime + duration);
      oscillator.connect(gain).connect(context.destination);
      oscillator.start();
      oscillator.stop(context.currentTime + duration);
    } catch { /* Audio is optional and user-gesture gated. */ }
  };
  return {
    start: () => play(160, 0.22, 'sine', 0.025),
    seal: () => { play(520); setTimeout(() => play(760), 75); },
    attack: () => play(120, 0.12, 'sawtooth', 0.025),
    hit: () => play(64, 0.18, 'square', 0.025),
    gate: () => { play(280, 0.2); setTimeout(() => play(560, 0.3), 130); },
    win: () => { play(380, 0.3); setTimeout(() => play(760, 0.42), 150); },
  };
}

function setupLights(scene) {
  scene.add(new THREE.HemisphereLight(0x87a1c4, 0x080d14, 1.25));
  const key = new THREE.DirectionalLight(0xffd8ac, 2.7);
  key.position.set(-5, 8, 4);
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  key.shadow.camera.left = -10;
  key.shadow.camera.right = 10;
  key.shadow.camera.top = 10;
  key.shadow.camera.bottom = -10;
  scene.add(key);
  const ember = new THREE.PointLight(COLORS.ember, 16, 8, 2);
  ember.position.set(4.8, 2.4, -3.5);
  scene.add(ember);
  const spirit = new THREE.PointLight(COLORS.cyan, 11, 7, 2);
  spirit.position.set(-3, 2, 2);
  scene.add(spirit);
}

function createRenderer(canvas) {
  try {
    const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
    renderer.setSize(canvas.clientWidth || 800, canvas.clientHeight || 600, false);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.1;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    return renderer;
  } catch (error) {
    return { error };
  }
}

function asPosition(value, fallback) {
  return Array.isArray(value) && value.length === 3 ? value : fallback;
}

export function createGameScene({ canvas, viewport, manifest, callbacks = {} }) {
  const query = new URLSearchParams(window.location.search);
  const debugFallback = query.get('debugFallback') === '1';
  const index = manifest.game_index ?? {};
  const packProvenanceValid = isMcpAssetPack(index);
  const assetIds = resolveSceneAssetIds(index);
  const assets = new Map((manifest.assets ?? []).map((asset) => [asset.id, asset]));
  const findAsset = (id) => assets.get(id);
  const heroAsset = findAsset(assetIds.hero);
  const enemyAsset = findAsset(assetIds.enemies[0]);
  const environmentAssets = assetIds.environment.map(findAsset).filter(Boolean);
  const altarAsset = findAsset(assetIds.altar);
  const sealAsset = findAsset(assetIds.seal);
  const sceneConfig = index.scene ?? {};
  const defaultPositions = {
    hero: [-6.1, 0, 4.2],
    enemy: [0.2, 0, -0.2],
    altar: [4.8, 0, -2.8],
    gate: [6.8, 0, -4.3],
    seal1: [-3.9, 0.05, 2.5],
    seal2: [-0.7, 0.05, -1.9],
    seal3: [2.5, 0.05, 2.8],
  };
  const points = { ...defaultPositions, ...(sceneConfig.spawn_points ?? {}) };
  const heroSpawn = asPosition(points.hero, placementFor(heroAsset, { position: defaultPositions.hero }).position);
  const enemySpawn = asPosition(points.enemy, placementFor(enemyAsset, { position: defaultPositions.enemy }).position);
  const altarPosition = asPosition(points.altar, placementFor(altarAsset, { position: defaultPositions.altar }).position);
  const gatePosition = asPosition(points.gate, defaultPositions.gate);
  const sealPositions = [asPosition(points.seal1, defaultPositions.seal1), asPosition(points.seal2, defaultPositions.seal2), asPosition(points.seal3, defaultPositions.seal3)];
  const walkableRegions = Array.isArray(sceneConfig.walkable_regions)
    ? sceneConfig.walkable_regions
    : (sceneConfig.walkable_regions === null ? null : DEFAULT_WALKABLE_REGIONS);
  const backdropUri = sceneConfig.backdrop?.uri;
  const state = { x: heroSpawn[0], z: heroSpawn[2], speed: 3.15, animation: 'idle', loadedClips: 0, textureRefs: 0, lod: null, lastQa: null, fallbackCount: 0, loadedAssetCount: 0, loadedDistinctAssetCount: 0, backdropReady: !backdropUri, fps: 0 };
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x071016);
  scene.fog = new THREE.FogExp2(0x0b1a20, 0.035);
  const camera = new THREE.PerspectiveCamera(54, 1, 0.1, 80);
  const cameraOffset = new THREE.Vector3(7, 7.5, 11);
  const cameraFocus = new THREE.Vector3();
  const cameraDestination = new THREE.Vector3();
  camera.position.copy(cameraOffset);
  const rendererResult = createRenderer(canvas);
  const renderer = rendererResult.error ? null : rendererResult;
  if (!renderer) viewport.classList.add('no-webgl');
  setupLights(scene);
  if (walkableRegions) addWalkableStage(scene, walkableRegions);
  const backdropTask = backdropUri ? new Promise((resolve, reject) => {
    new THREE.TextureLoader().load(backdropUri, (texture) => {
      texture.colorSpace = THREE.SRGBColorSpace;
      scene.background = texture;
      state.backdropReady = true;
      callbacks.onRuntimeMetrics?.(state);
      resolve(texture);
    }, undefined, (error) => {
      state.backdropError = String(error?.message || error || 'MCP backdrop load failed');
      reject(error);
    });
  }) : Promise.resolve();

  const hero = new THREE.Group();
  hero.name = 'nyra-forge-warden-runtime';
  hero.position.set(state.x, 0, state.z);
  const heroFallback = debugFallback ? makeDebugFallback('character', 'nyra-forge-warden') : new THREE.Group();
  hero.add(heroFallback);
  scene.add(hero);

  const enemy = new THREE.Group();
  enemy.name = 'ash-sentinel-runtime';
  enemy.position.fromArray(enemySpawn);
  const enemyFallback = debugFallback ? makeDebugFallback('enemy', 'ash-sentinel') : new THREE.Group();
  enemy.add(enemyFallback);
  scene.add(enemy);

  const altar = new THREE.Group();
  altar.name = 'forge-heart-altar-runtime';
  altar.position.fromArray(altarPosition);
  const altarFallback = debugFallback ? makeDebugFallback('prop', 'forge-heart-altar') : new THREE.Group();
  altar.add(altarFallback);
  scene.add(altar);

  const gate = new THREE.Group();
  gate.name = 'forge-gate-interaction-volume';
  gate.position.fromArray(gatePosition);
  scene.add(gate);
  const gateGuide = createGateGuide();
  gateGuide.position.fromArray(gatePosition);
  scene.add(gateGuide);

  const pickups = sealPositions.map((position, index) => {
    const root = new THREE.Group();
    root.name = `ember-seal-${index + 1}`;
    root.position.fromArray(position);
    const fallback = debugFallback ? makeDebugFallback('prop', 'ember-seal') : new THREE.Group();
    root.add(fallback);
    const guide = createPickupGuide(root, position, index);
    scene.add(root);
    return { id: 'ember-seal-' + (index + 1), assetId: assetIds.seal, kind: 'seal', position, root, fallback, guide, collected: false, baseY: position[1] };
  });

  const assetRoots = new Map();
  const obstacles = [];
  const rawColliders = sceneConfig.colliders ?? environmentAssets.flatMap((asset) => asset.consumerOverrides?.colliders ?? asset.colliders ?? []);
  for (const collider of rawColliders) {
    if (collider?.blocking === false) continue;
    const position = asPosition(collider.position, [0, 0, 0]);
    const halfExtents = Array.isArray(collider.half_extents) ? collider.half_extents : null;
    obstacles.push({ x: position[0], z: position[2], radius: Number(collider.radius) > 0 ? Number(collider.radius) : halfExtents ? Math.max(halfExtents[0], halfExtents[2]) : 0.7 });
  }

  const keys = new Set();
  const clock = new THREE.Clock();
  const audio = createProceduralAudio();
  let mission = createMissionState();
  let disposed = false;
  let packReady = false;
  let damageCooldown = 0;
  let attackCooldown = 0;
  let dodgeCooldown = 0;
  let dodgeRemaining = 0;
  let enemyPatrolTime = 0;
  let animationOverride = null;
  let heroController = null;
  let enemyController = null;
  let heroModel = null;
  let enemyModel = null;
  const animationControllers = [];
  const lodControllers = [];
  const installedAssetIds = new Set();
  const loadTasks = [];
  let lastGameStateSignature = '';
  let frameCount = 0;
  let frameWindowSeconds = 0;

  function getGameState() {
    return { ...mission, remainingSeconds: Math.max(0, Math.ceil(mission.remainingSeconds)), collected: mission.seals, total: mission.sealTotal };
  }

  function emitGameState(force = false) {
    const snapshot = getGameState();
    const signature = `${snapshot.phase}:${snapshot.score}:${snapshot.seals}:${snapshot.health}:${Math.round(snapshot.stamina)}:${snapshot.gateUnlocked}:${snapshot.heartIgnited}:${snapshot.remainingSeconds}:${snapshot.reason}:${snapshot.enemyMode}`;
    if (force || signature !== lastGameStateSignature) {
      lastGameStateSignature = signature;
      callbacks.onGameState?.(snapshot);
    }
  }

  function setGateGuideState(open) {
    const portal = gateGuide.userData.portal;
    const beacon = gateGuide.userData.beacon;
    if (portal) {
      portal.scale.y = open ? portal.userData.openScaleY : portal.userData.closedScaleY;
      portal.material.color.setHex(open ? COLORS.green : COLORS.cyan);
      portal.material.opacity = open ? 0.12 : 0.22;
    }
    if (beacon) beacon.material.color.setHex(open ? COLORS.green : COLORS.cyan);
    gateGuide.userData.open = open;
  }

  function resetMissionItems() {
    pickups.forEach((pickup) => {
      pickup.collected = false;
      pickup.root.visible = true;
      pickup.root.position.y = pickup.baseY;
      pickup.root.rotation.set(0, 0, 0);
    });
    gate.userData.open = false;
    setGateGuideState(false);
    enemy.visible = true;
    enemy.position.fromArray(enemySpawn);
    altar.rotation.y = 0;
  }

  function resetPlayer() {
    state.x = heroSpawn[0];
    state.z = heroSpawn[2];
    hero.position.set(state.x, 0, state.z);
    callbacks.onPlayerMove?.(state);
  }

  function startMission() {
    if (!debugFallback && (!packProvenanceValid || !packReady)) {
      callbacks.onInteraction?.({ message: 'MCP asset pack is not ready. Generate and hand off the pack through the public MCP tool.', active: false });
      callbacks.onPackState?.({ ready: false, debugFallback, provenanceValid: packProvenanceValid, reason: 'mcp-pack-required' });
      return false;
    }
    resetPlayer();
    resetMissionItems();
    mission = { ...createMissionState(), phase: 'playing', objective: nextObjective(createMissionState()), reason: 'Find the three seals, then wake the last forge.' };
    damageCooldown = 0;
    attackCooldown = 0;
    dodgeCooldown = 0;
    dodgeRemaining = 0;
    animationOverride = null;
    audio.start();
    callbacks.onInteraction?.({ message: 'The forge remembers your footsteps.', active: true });
    emitGameState(true);
    return true;
  }

  const setAssetUpdate = (id, update) => callbacks.onAssetUpdate?.({ id, ...update });

  async function installAsset(asset, parent, fallback, options = {}) {
    if (!asset?.uri) {
      state.fallbackCount += 1;
      setAssetUpdate(asset?.id ?? options.id, { status: debugFallback ? 'fallback' : 'error', label: debugFallback ? 'explicit debug fallback' : 'MCP output GLB missing', details: { warnings: [debugFallback ? 'Visible fallback is explicitly enabled for debug.' : 'Release mode does not substitute visible assets.'] } });
      return null;
    }
    setAssetUpdate(asset.id, { status: 'loading', label: 'loading MCP-generated GLB' });
    try {
      const runtimeAsset = options.ignorePlacement ? { ...asset, consumerOverrides: { ...asset.consumerOverrides, placement: { position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] }, spawn: [0, 0, 0] } } : asset;
      const loaded = await loadAssetModel({ asset: runtimeAsset, mapLods: mapManifestLods, camera });
      if (disposed) return null;
      if (fallback?.parent === parent) parent.remove(fallback);
      if (options.position) loaded.model.position.fromArray(options.position);
      parent.add(loaded.model);
      animationControllers.push(loaded.animations);
      lodControllers.push(...loaded.lodControllers);
      state.loadedClips += loaded.gltf.animations.length;
      state.textureRefs += loaded.qa.textureNames.length;
      state.loadedAssetCount += 1;
      installedAssetIds.add(asset.id);
      state.loadedDistinctAssetCount = installedAssetIds.size;
      if (asset.id === heroAsset?.id) {
        heroModel = loaded.model;
        heroModel.userData.baseY = heroModel.position.y;
        heroController = loaded.animations;
        state.lod = loaded.qa.lod;
        state.lastQa = loaded.qa;
      }
      if (asset.id === enemyAsset?.id) {
        enemyModel = loaded.model;
        enemyModel.userData.baseY = enemyModel.position.y;
        enemyController = loaded.animations;
      }
      setAssetUpdate(asset.id, { status: loaded.qa.status, label: asset.category === 'creature' ? 'creature GLB active · procedural motion' : 'generated GLB active', details: loaded.qa });
      callbacks.onRuntimeMetrics?.(state);
      return loaded;
    } catch (error) {
      state.fallbackCount += 1;
      setAssetUpdate(asset.id, { status: debugFallback ? 'fallback' : 'error', label: debugFallback ? 'explicit debug fallback' : 'MCP output GLB failed', details: { warnings: [String(error.message || error)] } });
      callbacks.onRuntimeMetrics?.(state);
      return null;
    }
  }

  const queueAsset = (...args) => loadTasks.push(installAsset(...args));
  queueAsset(heroAsset, hero, heroFallback, { ignorePlacement: true });
  queueAsset(enemyAsset, enemy, enemyFallback, { ignorePlacement: true });
  for (const asset of environmentAssets) {
    const root = new THREE.Group();
    root.name = `${asset.id}-environment-runtime`;
    scene.add(root);
    assetRoots.set(asset.id, root);
    queueAsset(asset, root, null);
  }
  queueAsset(altarAsset, altar, altarFallback, { ignorePlacement: true });
  for (const pickup of pickups) queueAsset(sealAsset, pickup.root, pickup.fallback, { ignorePlacement: true });

  const requiredAssetIds = new Set([heroAsset?.id, enemyAsset?.id, ...environmentAssets.map((asset) => asset.id), altarAsset?.id, sealAsset?.id].filter(Boolean));
  Promise.allSettled([...loadTasks, backdropTask]).then(() => {
    packReady = packProvenanceValid && state.backdropReady && [...requiredAssetIds].every((id) => installedAssetIds.has(id));
    if (debugFallback) packReady = true;
    callbacks.onPackState?.({ ready: packReady, debugFallback, provenanceValid: packProvenanceValid, loaded: installedAssetIds.size, required: requiredAssetIds.size, reason: packReady ? (debugFallback ? 'debug-fallback' : 'mcp-pack-loaded') : 'mcp-pack-required' });
  });

  function canMoveTo(x, z) {
    const bounds = sceneConfig.bounds ?? { min_x: -8, max_x: 8, min_z: -6, max_z: 6 };
    if (x < bounds.min_x || x > bounds.max_x || z < bounds.min_z || z > bounds.max_z) return false;
    if (walkableRegions && !walkableRegions.some((region) => regionContains(region, x, z))) return false;
    return !obstacles.some((obstacle) => Math.hypot(x - obstacle.x, z - obstacle.z) < obstacle.radius + 0.4);
  }

  function setAnimation(name, duration = 0) {
    state.animation = name;
    animationOverride = duration > 0 ? { name, remaining: duration } : null;
  }

  function triggerInteraction(force = false) {
    if (mission.phase !== 'playing') {
      callbacks.onInteraction?.({ message: 'Enter the mission first.', active: false });
      return;
    }
    const gateDistance = Math.hypot(gate.position.x - hero.position.x, gate.position.z - hero.position.z);
    const altarDistance = Math.hypot(altar.position.x - hero.position.x, altar.position.z - hero.position.z);
    const gateInRange = gateDistance <= GAME_RULES.interactionRadius;
    const altarInRange = altarDistance <= GAME_RULES.interactionRadius;
    if ((force || gateInRange || altarInRange) && gateDistance <= altarDistance) {
      const result = interactWithGate(mission, force || gateDistance <= GAME_RULES.interactionRadius);
      mission = result.state;
      if (result.event?.type === 'gate-unlocked') {
        gate.userData.open = true;
        setGateGuideState(true);
        audio.gate();
      }
      callbacks.onInteraction?.({ message: mission.reason, active: Boolean(result.event), id: 'forge-gate', distance: gateDistance });
      emitGameState(true);
      return;
    }
    if (altarInRange || force) {
      const result = igniteForge(mission, force || altarDistance <= GAME_RULES.interactionRadius);
      mission = result.state;
      if (result.event?.type === 'victory') {
        altar.rotation.y = Math.PI / 4;
        audio.win();
      }
      callbacks.onInteraction?.({ message: mission.reason, active: Boolean(result.event), id: 'forge-heart', distance: altarDistance });
      emitGameState(true);
      return;
    }
    callbacks.onInteraction?.({ message: 'The forge gives no answer here.', active: false });
  }

  function attack() {
    if (mission.phase !== 'playing' || attackCooldown > 0) return;
    attackCooldown = GAME_RULES.attackCooldownSeconds;
    setAnimation('attack', 0.42);
    const distance = Math.hypot(enemy.position.x - hero.position.x, enemy.position.z - hero.position.z);
    const result = applyPulseAttack(mission, distance <= GAME_RULES.attackRadius);
    mission = result.state;
    audio.attack();
    if (result.defeated) enemy.visible = false;
    callbacks.onInteraction?.({ message: result.hit ? mission.reason : 'The pulse misses the sentinel.', active: result.hit });
    emitGameState(true);
  }

  function dodge() {
    if (mission.phase !== 'playing' || dodgeCooldown > 0) return false;
    const result = performDodge(mission);
    if (!result.accepted) {
      callbacks.onInteraction?.({ message: 'Not enough stamina to dodge.', active: false });
      return false;
    }
    mission = result.state;
    dodgeCooldown = GAME_RULES.dodgeCooldownSeconds;
    dodgeRemaining = GAME_RULES.dodgeInvulnerabilitySeconds;
    setAnimation('dodge', GAME_RULES.dodgeInvulnerabilitySeconds);
    callbacks.onInteraction?.({ message: mission.reason, active: true });
    emitGameState(true);
    return true;
  }

  function advanceEnemy(delta) {
    if (!enemy.visible || mission.enemyHealth <= 0 || mission.phase !== 'playing') return;
    enemyPatrolTime += delta;
    const dx = hero.position.x - enemy.position.x;
    const dz = hero.position.z - enemy.position.z;
    const distance = Math.hypot(dx, dz);
    const detection = enemyPerceptionDistance(mission.stealth);
    if (distance <= detection) {
      mission.enemyMode = 'chase';
      const speed = GAME_RULES.enemySpeed * delta * (mission.sprinting ? 1.12 : 1);
      const nextX = enemy.position.x + (dx / Math.max(distance, 0.001)) * speed;
      const nextZ = enemy.position.z + (dz / Math.max(distance, 0.001)) * speed;
      if (canMoveTo(nextX, enemy.position.z)) enemy.position.x = nextX;
      if (canMoveTo(enemy.position.x, nextZ)) enemy.position.z = nextZ;
      enemy.rotation.y = Math.atan2(dx, dz);
    } else {
      mission.enemyMode = 'patrol';
      const targetX = enemySpawn[0] + Math.sin(enemyPatrolTime * 0.44) * 2.2;
      const targetZ = enemySpawn[2] + Math.cos(enemyPatrolTime * 0.31) * 1.5;
      const patrolX = enemy.position.x + (targetX - enemy.position.x) * delta * 0.85;
      const patrolZ = enemy.position.z + (targetZ - enemy.position.z) * delta * 0.85;
      if (canMoveTo(patrolX, enemy.position.z)) enemy.position.x = patrolX;
      if (canMoveTo(enemy.position.x, patrolZ)) enemy.position.z = patrolZ;
    }
    if (enemyController?.mixer) enemyController.play(mission.enemyMode === 'chase' ? 'move' : 'idle');
    enemyModel?.rotation.set(0, 0, Math.sin(enemyPatrolTime * 4.5) * (mission.enemyMode === 'chase' ? 0.04 : 0.08));
    if (enemyModel && !enemyController?.available?.length) enemyModel.position.y = Math.sin(enemyPatrolTime * 4.5) * 0.025;
    if (distance <= GAME_RULES.enemyContactRadius && damageCooldown <= 0) {
      mission = applyEnemyContact(mission);
      damageCooldown = GAME_RULES.damageCooldownSeconds;
      if (mission.phase === 'lost') setAnimation('death'); else setAnimation('hit', 0.3);
      audio.hit();
      callbacks.onInteraction?.({ message: mission.reason, active: false });
      emitGameState(true);
    }
  }

  function advanceMission(delta) {
    const elapsed = clock.elapsedTime;
    pickups.forEach((pickup, index) => {
      if (!pickup.root.visible) return;
      pickup.root.rotation.y += delta * (1.2 + index * 0.08);
      pickup.root.position.y = pickup.baseY + Math.sin(elapsed * 2 + index) * 0.08;
    });
    if (mission.phase !== 'playing') return;
    mission = advanceTimer(mission, delta);
    mission = spendSprintStamina(mission, delta, mission.sprinting);
    mission = regenerateStamina(mission, delta, Boolean(animationOverride));
    damageCooldown = Math.max(0, damageCooldown - delta);
    attackCooldown = Math.max(0, attackCooldown - delta);
    dodgeCooldown = Math.max(0, dodgeCooldown - delta);
    if (dodgeRemaining > 0) {
      dodgeRemaining = Math.max(0, dodgeRemaining - delta);
      if (dodgeRemaining === 0) mission = finishDodge(mission);
    }
    for (const pickup of pickups) {
      if (pickup.collected || !pickup.root.visible) continue;
      const distance = Math.hypot(pickup.root.position.x - hero.position.x, pickup.root.position.z - hero.position.z);
      if (distance > GAME_RULES.pickupRadius) continue;
      const result = collectPickup(mission, pickup);
      mission = result.state;
      if (result.event?.type === 'seal-collected') {
        pickup.collected = true;
        pickup.root.visible = false;
        audio.seal();
        callbacks.onInteraction?.({ message: mission.reason, active: true });
        emitGameState(true);
      }
    }
    advanceEnemy(delta);
    emitGameState();
  }

  function resize() {
    const width = viewport.clientWidth || 800;
    const height = viewport.clientHeight || 600;
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    renderer?.setSize(width, height, false);
  }

  function animate() {
    if (disposed) return;
    const delta = Math.min(clock.getDelta(), 0.05);
    const movement = new THREE.Vector3((keys.has('d') || keys.has('arrowright') ? 1 : 0) - (keys.has('a') || keys.has('arrowleft') ? 1 : 0), 0, (keys.has('s') || keys.has('arrowdown') ? 1 : 0) - (keys.has('w') || keys.has('arrowup') ? 1 : 0));
    const hasMovement = movement.lengthSq() > 0;
    if (mission.phase === 'playing' && hasMovement) {
      mission.stealth = keys.has('control');
      const sprinting = keys.has('shift') && !mission.stealth && mission.stamina > 0;
      mission.sprinting = sprinting;
      movement.normalize().multiplyScalar(state.speed * (sprinting ? 1.65 : mission.stealth ? 0.54 : 1) * delta);
      if (mission.dodging) movement.multiplyScalar(1.8);
      const nextX = state.x + movement.x;
      const nextZ = state.z + movement.z;
      if (canMoveTo(nextX, state.z)) state.x = nextX;
      if (canMoveTo(state.x, nextZ)) state.z = nextZ;
      hero.position.set(state.x, 0, state.z);
      if (!animationOverride) setAnimation(sprinting ? 'run' : 'move');
      callbacks.onPlayerMove?.(state);
      hero.rotation.y = Math.atan2(movement.x, movement.z);
    } else if (mission.phase === 'playing') {
      mission.sprinting = false;
      mission.stealth = keys.has('control');
      if (!animationOverride) setAnimation('idle');
    }
    if (mission.dodging && hasMovement) {
      const dash = movement.clone().normalize().multiplyScalar(GAME_RULES.dodgeDistance * delta / GAME_RULES.dodgeInvulnerabilitySeconds);
      const nextX = state.x + dash.x;
      const nextZ = state.z + dash.z;
      if (canMoveTo(nextX, state.z)) state.x = nextX;
      if (canMoveTo(state.x, nextZ)) state.z = nextZ;
      hero.position.set(state.x, 0, state.z);
    }
    if (heroModel) {
      const motionAmplitude = hasMovement ? 0.012 : 0.006;
      heroModel.position.y = (heroModel.userData.baseY ?? 0) + Math.sin(clock.elapsedTime * (hasMovement ? 10 : 3)) * motionAmplitude;
    }
    advanceMission(delta);
    if (animationOverride) {
      animationOverride.remaining -= delta;
      if (animationOverride.remaining <= 0) animationOverride = null;
    }
    for (const controller of animationControllers) {
      if (controller === heroController) controller.play(state.animation === 'run' || state.animation === 'move' ? 'move' : state.animation === 'idle' ? 'idle' : state.animation);
      controller.update(delta);
    }
    for (const lod of lodControllers) lod.update(camera);
    cameraFocus.set(state.x * 0.15, 0.8, state.z * 0.15 - 1);
    cameraDestination.copy(cameraFocus).add(cameraOffset);
    camera.position.lerp(cameraDestination, 0.08);
    camera.lookAt(cameraFocus);
    frameCount += 1;
    frameWindowSeconds += delta;
    if (frameWindowSeconds >= 0.5) {
      state.fps = Math.round(frameCount / frameWindowSeconds);
      frameCount = 0;
      frameWindowSeconds = 0;
      callbacks.onRuntimeMetrics?.(state);
    }
    if (renderer) {
      renderer.render(scene, camera);
      callbacks.onPerformance?.({ drawCalls: renderer.info.render.calls, triangles: renderer.info.render.triangles, fps: state.fps });
      requestAnimationFrame(animate);
    }
    callbacks.onAnimation?.(state.animation);
  }

  const onKeyDown = (event) => {
    const key = event.key.toLowerCase();
    if (['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright', 'shift', 'control'].includes(key)) {
      keys.add(key);
      event.preventDefault();
    }
    if (key === 'e') triggerInteraction(false);
    if (key === ' ') { attack(); event.preventDefault(); }
    if (key === 'q' || key === 'x') { dodge(); event.preventDefault(); }
  };
  const onKeyUp = (event) => keys.delete(event.key.toLowerCase());
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('resize', resize);
  resize();
  animate();
  emitGameState(true);
  callbacks.onReady?.({ engine: renderer ? 'WebGL' : 'DOM fallback', renderer: renderer?.info?.render?.name ?? 'WebGLRenderer' });

  const testCommand = (command, value) => {
    if (!query.has('e2e')) return false;
    if (command === 'teleport') {
      const target = value === 'enemy' ? enemy.position.toArray() : value === 'gate' ? gate.position.toArray() : value === 'altar' ? altar.position.toArray() : value === 'seal1' ? sealPositions[0] : value === 'seal2' ? sealPositions[1] : value === 'seal3' ? sealPositions[2] : null;
      if (!target) return false;
      state.x = target[0];
      state.z = target[2];
      hero.position.set(state.x, 0, state.z);
      return true;
    }
    if (command === 'collect') {
      const target = pickups.find((pickup) => !pickup.collected);
      if (!target) return false;
      state.x = target.position[0];
      state.z = target.position[2];
      hero.position.set(state.x, 0, state.z);
      advanceMission(0.016);
      return true;
    }
    if (command === 'attack') { attackCooldown = 0; attack(); return true; }
    if (command === 'damage') { damageCooldown = 0; mission = applyEnemyContact(mission); emitGameState(true); return true; }
    if (command === 'interact') { triggerInteraction(true); return true; }
    if (command === 'win') {
      while (mission.seals < mission.sealTotal) { const target = pickups.find((pickup) => !pickup.collected); if (!target) break; target.collected = true; target.root.visible = false; mission = collectPickup(mission, { kind: 'seal', collected: false }).state; }
      mission = { ...mission, enemyHealth: 0, objective: nextObjective({ ...mission, enemyHealth: 0 }) };
      enemy.visible = false;
      mission = interactWithGate(mission, true).state;
      mission = igniteForge(mission, true).state;
      emitGameState(true);
      return true;
    }
    return false;
  };

  return {
    reset: startMission,
    start: startMission,
    restart: startMission,
    interact: () => triggerInteraction(true),
    attack,
    dodge,
    testCommand,
    getState: getGameState,
    dispose() {
      disposed = true;
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('resize', resize);
      renderer?.dispose();
    },
  };
}
