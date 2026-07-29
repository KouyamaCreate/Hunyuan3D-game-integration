import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { inspectThreeModel } from './qa.js';

const COLORS = {
  ink: 0x080b15,
  floor: 0x151a2d,
  wall: 0x1e2741,
  cyan: 0x4ee7ff,
  violet: 0x8867ff,
  pink: 0xff4fa3,
  amber: 0xffc857,
  hero: 0x89e4ff,
  enemy: 0xff547d,
};

export function selectRuntimeAsset(manifest) {
  const assets = manifest.assets ?? [];
  return assets.find((asset) => asset.id === 'hero' && asset.uri)
    ?? assets.find((asset) => asset.uri)
    ?? assets.find((asset) => asset.id === 'hero')
    ?? null;
}

export const GAME_RULES = Object.freeze({
  timeLimitSeconds: 60,
  targetCollectibles: 3,
  pointsPerCollectible: 100,
  collectibleRadius: 0.78,
  dangerRadius: 0.85,
});

export function evaluateGameOutcome({ collected, total, remainingSeconds, enemyHit }) {
  if (enemyHit) return { phase: 'lost', reason: 'The sentinel caught you.' };
  if (collected >= total) return { phase: 'won', reason: 'All signal cores secured.' };
  if (remainingSeconds <= 0) return { phase: 'lost', reason: 'Time expired.' };
  return null;
}

const LOD_NODE_PATTERN = /^LOD(\d+)$/i;
const DEFAULT_LOD_DISTANCE = 10;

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
    const distance = Number.isFinite(Number(requestedDistance)) && Number(requestedDistance) >= 0
      ? Number(requestedDistance)
      : level * DEFAULT_LOD_DISTANCE;
    entries.push({ level, node, distance });
  }
  return { entries, warnings };
}

function inferredLodEntries(namedNodes) {
  return namedNodes.map(({ level, node }) => ({
    level,
    node: node.name,
    distance: level * DEFAULT_LOD_DISTANCE,
  }));
}

/**
 * Convert the processor's same-GLB LOD nodes into one THREE.LOD controller.
 * The returned QA data is intentionally serializable for browser diagnostics.
 */
export function mapManifestLods(root, manifest = {}) {
  const namedNodes = getNamedLodNodes(root);
  const rawEntries = manifest?.mesh?.lods;
  const normalized = normalizeLodEntries(rawEntries);
  let entries = normalized.entries;
  let warnings = [...normalized.warnings];
  let source = entries.length > 0 ? 'manifest' : 'node-name-fallback';

  if (entries.length === 0 && namedNodes.length > 0) {
    entries = inferredLodEntries(namedNodes);
    warnings.push('manifest.mesh.lods is missing or invalid; LOD levels were inferred from node names.');
  }

  const resolveMatches = (candidateEntries) => candidateEntries.map((entry) => ({
    entry,
    node: root.getObjectByName(entry.node),
  }));

  let matches = resolveMatches(entries);
  if (matches.length > 0 && matches.every(({ node }) => !node) && namedNodes.length > 0 && source === 'manifest') {
    entries = inferredLodEntries(namedNodes);
    matches = resolveMatches(entries);
    source = 'node-name-fallback';
    warnings.push('manifest.mesh.lods did not match GLB nodes; LOD levels were inferred from node names.');
  }

  const missingNodes = matches.filter(({ node }) => !node).map(({ entry }) => entry.node);
  if (missingNodes.length > 0) {
    warnings.push(`GLB LOD nodes were not found: ${missingNodes.join(', ')}.`);
  }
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
      qa: {
        status: 'fallback',
        type: 'THREE.LOD',
        source: entries.length > 0 ? source : 'none',
        mapped: false,
        fallback: 'original-scene',
        expectedLevelCount: entries.length,
        levelCount: 0,
        mappedNodes: [],
        missingNodes,
        ignoredNodes: [],
        duplicateRenderNodes: 0,
        warnings,
      },
    };
  }

  root.updateMatrixWorld(true);
  const lod = new THREE.LOD();
  lod.name = `${root.name || 'asset'}-THREE.LOD`;
  root.add(lod);
  const mappedNodeSet = new Set();
  for (const { entry, node } of matched) {
    node.visible = false;
    // attach() preserves transforms if a future processor nests LOD nodes.
    lod.attach(node);
    lod.addLevel(node, entry.distance);
    mappedNodeSet.add(node);
  }

  const ignoredNodes = namedNodes
    .map(({ node }) => node)
    .filter((node) => !mappedNodeSet.has(node) && node.parent && node.parent !== lod);
  for (const node of ignoredNodes) {
    node.parent.remove(node);
  }
  lod.levels[0]?.object && (lod.levels[0].object.visible = true);

  if (ignoredNodes.length > 0) {
    warnings.push(`Ignored ${ignoredNodes.length} unlisted GLB LOD node(s) to prevent duplicate rendering.`);
  }
  const duplicateRenderNodes = namedNodes
    .map(({ node }) => node)
    .filter((node) => node.parent && node.parent !== lod).length;
  if (duplicateRenderNodes > 0) {
    warnings.push(`${duplicateRenderNodes} LOD node(s) remain outside THREE.LOD.`);
  }

  const mappedNodes = lod.levels.map(({ object }) => object.name);
  const qa = {
    status: warnings.length > 0 ? 'warning' : 'pass',
    type: 'THREE.LOD',
    source,
    mapped: true,
    fallback: warnings.length > 0 ? 'manifest-with-warnings' : null,
    expectedLevelCount: entries.length,
    levelCount: lod.levels.length,
    mappedNodes,
    missingNodes,
    ignoredNodes: ignoredNodes.map((node) => node.name),
    duplicateRenderNodes,
    warnings,
  };
  return { root, lods: [lod], mapped: true, source, warnings, qa };
}

function standardMaterial(color, options = {}) {
  return new THREE.MeshStandardMaterial({
    color,
    roughness: options.roughness ?? 0.46,
    metalness: options.metalness ?? 0.24,
    emissive: options.emissive ?? 0x000000,
    emissiveIntensity: options.emissiveIntensity ?? 0,
  });
}

function addBox(parent, size, position, material, options = {}) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(...size), material);
  mesh.position.set(...position);
  mesh.castShadow = options.castShadow ?? true;
  mesh.receiveShadow = options.receiveShadow ?? true;
  parent.add(mesh);
  return mesh;
}

function addCylinder(parent, radius, height, position, material, options = {}) {
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, height, options.segments ?? 24), material);
  mesh.position.set(...position);
  mesh.castShadow = options.castShadow ?? true;
  mesh.receiveShadow = options.receiveShadow ?? true;
  parent.add(mesh);
  return mesh;
}

function makeCharacterProxy() {
  const root = new THREE.Group();
  root.name = 'hero-proxy';
  const bodyMaterial = standardMaterial(COLORS.hero, { metalness: 0.52, roughness: 0.3 });
  const darkMaterial = standardMaterial(0x222a48, { metalness: 0.7, roughness: 0.22 });
  const glowMaterial = standardMaterial(COLORS.cyan, { emissive: COLORS.cyan, emissiveIntensity: 1.7, metalness: 0.1, roughness: 0.22 });
  addBox(root, [0.7, 0.9, 0.48], [0, 1.0, 0], bodyMaterial);
  addBox(root, [0.48, 0.42, 0.42], [0, 1.72, 0], darkMaterial);
  addBox(root, [0.26, 0.14, 0.06], [0, 1.76, -0.22], glowMaterial, { castShadow: false });
  addBox(root, [0.14, 0.55, 0.14], [-0.42, 1.02, 0], darkMaterial);
  addBox(root, [0.14, 0.55, 0.14], [0.42, 1.02, 0], darkMaterial);
  addBox(root, [0.18, 0.62, 0.18], [-0.2, 0.22, 0], bodyMaterial);
  addBox(root, [0.18, 0.62, 0.18], [0.2, 0.22, 0], bodyMaterial);
  root.userData.isHeroProxy = true;
  return root;
}

function makeEnemy() {
  const root = new THREE.Group();
  root.name = 'enemy-scout';
  const body = standardMaterial(COLORS.enemy, { metalness: 0.38, roughness: 0.32 });
  const dark = standardMaterial(0x27152d, { metalness: 0.66, roughness: 0.24 });
  const glow = standardMaterial(COLORS.pink, { emissive: COLORS.pink, emissiveIntensity: 1.8, metalness: 0.05 });
  addBox(root, [0.82, 0.94, 0.52], [0, 0.95, 0], body);
  addBox(root, [0.54, 0.4, 0.46], [0, 1.68, 0], dark);
  addBox(root, [0.3, 0.11, 0.05], [0, 1.7, -0.24], glow, { castShadow: false });
  addCylinder(root, 0.11, 0.54, [-0.24, 0.2, 0], dark);
  addCylinder(root, 0.11, 0.54, [0.24, 0.2, 0], dark);
  root.userData.isEnemy = true;
  return root;
}

function addRoom(scene) {
  const floorMaterial = standardMaterial(COLORS.floor, { roughness: 0.72, metalness: 0.14 });
  addBox(scene, [12, 0.12, 8], [0, -0.08, 0], floorMaterial, { castShadow: false });
  addBox(scene, [12, 3.2, 0.12], [0, 1.55, -3.95], standardMaterial(COLORS.wall, { roughness: 0.84 }), { castShadow: false });
  addBox(scene, [0.12, 3.2, 8], [-5.95, 1.55, 0], standardMaterial(0x202945, { roughness: 0.84 }), { castShadow: false });
  addBox(scene, [0.12, 3.2, 8], [5.95, 1.55, 0], standardMaterial(0x202945, { roughness: 0.84 }), { castShadow: false });

  const neonCyan = standardMaterial(COLORS.cyan, { emissive: COLORS.cyan, emissiveIntensity: 1.7, metalness: 0.12, roughness: 0.22 });
  const neonViolet = standardMaterial(COLORS.violet, { emissive: COLORS.violet, emissiveIntensity: 1.4, metalness: 0.12, roughness: 0.22 });
  for (const x of [-4.9, 4.9]) addBox(scene, [0.035, 2.4, 0.04], [x, 1.3, -3.86], neonViolet, { castShadow: false, receiveShadow: false });
  for (const x of [-4.3, -2.15, 0, 2.15, 4.3]) addBox(scene, [1.2, 0.025, 0.035], [x, 0.01, -3.86], neonCyan, { castShadow: false, receiveShadow: false });

  const gridMaterial = new THREE.LineBasicMaterial({ color: 0x2c4167, transparent: true, opacity: 0.48 });
  for (let x = -5; x <= 5; x += 1) {
    const points = [new THREE.Vector3(x, 0.002, -3.7), new THREE.Vector3(x, 0.002, 3.6)];
    scene.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(points), gridMaterial));
  }
  for (let z = -3; z <= 3; z += 1) {
    const points = [new THREE.Vector3(-5.5, 0.003, z), new THREE.Vector3(5.5, 0.003, z)];
    scene.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(points), gridMaterial));
  }
}

function addProps(scene, interactive) {
  const teal = standardMaterial(0x35bdc4, { roughness: 0.38, metalness: 0.54 });
  const crate = standardMaterial(0x936f45, { roughness: 0.82, metalness: 0.08 });
  const barrel = standardMaterial(0x495a82, { roughness: 0.48, metalness: 0.7 });
  const console = new THREE.Group();
  console.name = 'signal-console';
  addBox(console, [1.05, 0.82, 0.58], [0, 0.42, 0], teal);
  addBox(console, [0.72, 0.42, 0.035], [0, 0.88, -0.31], standardMaterial(COLORS.cyan, { emissive: COLORS.cyan, emissiveIntensity: 1.5, roughness: 0.2 }), { castShadow: false });
  addBox(console, [0.14, 0.1, 0.04], [-0.29, 0.68, -0.33], standardMaterial(COLORS.amber, { emissive: COLORS.amber, emissiveIntensity: 1.2 }), { castShadow: false });
  console.position.set(-1.65, 0, 0.1);
  console.userData.interactable = true;
  console.userData.interactionId = 'signal-console';
  interactive.push(console);
  scene.add(console);

  const crateMesh = addBox(scene, [0.95, 0.82, 0.95], [2.8, 0.41, -1.75], crate);
  crateMesh.name = 'prop-crate';
  const barrelMesh = addCylinder(scene, 0.42, 0.95, [-3.8, 0.48, -2.25], barrel);
  barrelMesh.name = 'prop-barrel';
  addBox(scene, [1.4, 0.12, 0.68], [3.75, 0.07, 1.9], standardMaterial(0x37466a, { roughness: 0.66, metalness: 0.36 }));
  addCylinder(scene, 0.13, 1.8, [3.2, 0.9, 1.9], standardMaterial(0x596a94, { roughness: 0.4, metalness: 0.75 }));
  addBox(scene, [0.6, 0.6, 0.08], [3.2, 1.86, 1.9], standardMaterial(COLORS.violet, { emissive: COLORS.violet, emissiveIntensity: 1.4, roughness: 0.2 }), { castShadow: false });
  addBox(scene, [0.9, 0.05, 0.9], [-3.5, 0.025, 1.85], standardMaterial(0x28375c, { roughness: 0.65, metalness: 0.3 }));
  return { console };
}

function addMissionCollectibles(scene) {
  const positions = [
    [-1.15, 0.34, 1.2],
    [0.25, 0.34, 1.2],
    [1.65, 0.34, 1.2],
  ];
  return positions.map(([x, y, z], index) => {
    const core = new THREE.Group();
    core.name = `signal-core-${index + 1}`;
    core.position.set(x, y, z);
    core.userData.collectible = true;
    core.userData.collected = false;
    core.userData.baseY = y;
    const material = standardMaterial(index === 1 ? COLORS.amber : COLORS.cyan, {
      emissive: index === 1 ? COLORS.amber : COLORS.cyan,
      emissiveIntensity: 2.2,
      metalness: 0.18,
      roughness: 0.2,
    });
    const crystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.2, 0), material);
    crystal.castShadow = true;
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(0.32, 0.018, 8, 28),
      standardMaterial(COLORS.violet, { emissive: COLORS.violet, emissiveIntensity: 1.7, metalness: 0.25, roughness: 0.2 }),
    );
    ring.rotation.x = Math.PI / 2;
    ring.castShadow = false;
    core.add(crystal, ring);
    scene.add(core);
    return core;
  });
}

function setupLights(scene) {
  scene.add(new THREE.HemisphereLight(0x7d91c9, 0x101322, 1.45));
  const key = new THREE.DirectionalLight(0xc7d8ff, 3.4);
  key.position.set(-3.5, 6, 4);
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  key.shadow.camera.left = -7;
  key.shadow.camera.right = 7;
  key.shadow.camera.top = 7;
  key.shadow.camera.bottom = -7;
  scene.add(key);
  const cyan = new THREE.PointLight(COLORS.cyan, 14, 7, 2);
  cyan.position.set(-3.8, 2.2, -2.4);
  scene.add(cyan);
  const pink = new THREE.PointLight(COLORS.pink, 12, 6, 2);
  pink.position.set(3.8, 1.8, -1.8);
  scene.add(pink);
}

function createRenderer(canvas) {
  try {
    const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(canvas.clientWidth || 800, canvas.clientHeight || 600, false);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    return renderer;
  } catch (error) {
    return { error };
  }
}

export function createGameScene({ canvas, viewport, manifest, callbacks = {} }) {
  const heroAsset = selectRuntimeAsset(manifest);
  const runtimeAssetId = heroAsset?.id ?? 'hero';
  const heroSpawn = heroAsset?.consumerOverrides?.spawn ?? [-2.4, 0, 1.2];
  const heroDisplayHeight = heroAsset?.consumerOverrides?.display_height ?? 1.72;
  const state = { x: heroSpawn[0], z: heroSpawn[2], speed: 2.7, animation: 'Idle', loadedClips: 0, textureRefs: 0, lod: null, lastQa: null };
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(COLORS.ink);
  scene.fog = new THREE.Fog(COLORS.ink, 7, 18);
  const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 50);
  camera.position.set(-5.1, 4.7, 6.4);
  const rendererResult = createRenderer(canvas);
  const renderer = rendererResult.error ? null : rendererResult;
  if (!renderer) viewport.classList.add('no-webgl');

  addRoom(scene);
  setupLights(scene);
  const hero = new THREE.Group();
  hero.name = 'hero-runtime';
  hero.position.set(state.x, 0, state.z);
  const heroProxy = makeCharacterProxy();
  hero.add(heroProxy);
  scene.add(hero);

  const enemy = makeEnemy();
  const enemyOrigin = { x: 2.35, z: -2.25 };
  enemy.position.set(enemyOrigin.x, 0, enemyOrigin.z);
  scene.add(enemy);
  const interactive = [];
  const { console: signalConsole } = addProps(scene, interactive);
  const collectibles = addMissionCollectibles(scene);
  const mixers = [];
  const lodControllers = [];
  const keys = new Set();
  const clock = new THREE.Clock();
  let disposed = false;
  let pulse = 0;
  const mission = {
    phase: 'ready',
    score: 0,
    collected: 0,
    total: collectibles.length,
    remainingSeconds: GAME_RULES.timeLimitSeconds,
    reason: 'Collect every signal core before the timer expires.',
  };
  let lastGameStateSignature = '';

  function getGameState() {
    return {
      ...mission,
      remainingSeconds: Math.max(0, Math.ceil(mission.remainingSeconds)),
    };
  }

  function emitGameState(force = false) {
    const snapshot = getGameState();
    const signature = `${snapshot.phase}:${snapshot.score}:${snapshot.collected}:${snapshot.remainingSeconds}:${snapshot.reason}`;
    if (force || signature !== lastGameStateSignature) {
      lastGameStateSignature = signature;
      callbacks.onGameState?.(snapshot);
    }
  }

  function resetMissionItems() {
    collectibles.forEach((item) => {
      item.visible = true;
      item.userData.collected = false;
      item.position.y = item.userData.baseY;
      item.rotation.set(0, 0, 0);
    });
  }

  function resetPlayer() {
    state.x = heroSpawn[0];
    state.z = heroSpawn[2];
    hero.position.set(state.x, 0, state.z);
    callbacks.onPlayerMove?.(state);
  }

  function startMission() {
    resetPlayer();
    resetMissionItems();
    mission.phase = 'playing';
    mission.score = 0;
    mission.collected = 0;
    mission.remainingSeconds = GAME_RULES.timeLimitSeconds;
    mission.reason = 'Collect every signal core before the timer expires.';
    callbacks.onInteraction?.({ message: 'Mission started · recover the signal cores', active: true });
    emitGameState(true);
  }

  function finishMission(outcome) {
    mission.phase = outcome.phase;
    mission.reason = outcome.reason;
    callbacks.onInteraction?.({ message: outcome.reason, active: outcome.phase === 'won' });
    emitGameState(true);
  }

  const obstacles = [
    { x: 2.8, z: -1.75, halfX: 0.55, halfZ: 0.55 },
    { x: -3.8, z: -2.25, halfX: 0.5, halfZ: 0.5 },
  ];

  const setAssetUpdate = (id, update) => callbacks.onAssetUpdate?.({ id, ...update });
  if (heroAsset?.uri) {
    setAssetUpdate(runtimeAssetId, { status: 'loading', label: 'loading sample GLB' });
    const loader = new GLTFLoader();
    loader.load(heroAsset.uri, (gltf) => {
      if (disposed) return;
      const model = gltf.scene;
      state.loadedClips = gltf.animations.length;
      model.traverse((node) => {
        if (node.isMesh) {
          node.castShadow = true;
          node.receiveShadow = true;
        }
      });
      const box = new THREE.Box3().setFromObject(model);
      const size = new THREE.Vector3();
      box.getSize(size);
      if (size.y > 0) model.scale.setScalar(heroDisplayHeight / size.y);
      const adjustedBox = new THREE.Box3().setFromObject(model);
      model.position.y -= adjustedBox.min.y;
      const lodMapping = mapManifestLods(model, heroAsset);
      lodControllers.push(...lodMapping.lods);
      for (const lod of lodMapping.lods) lod.update(camera);
      const rawQa = inspectThreeModel(model, THREE, { ...heroAsset.expected, animationCount: gltf.animations.length });
      const qa = {
        ...rawQa,
        lod: lodMapping.qa,
        warnings: [...rawQa.warnings, ...lodMapping.warnings],
      };
      if (lodMapping.warnings.length > 0 && qa.status === 'pass') qa.status = 'warning';
      state.lod = lodMapping.qa;
      state.lastQa = qa;
      state.textureRefs = rawQa.textureNames.length;
      hero.remove(heroProxy);
      hero.add(model);
      const mixer = new THREE.AnimationMixer(model);
      mixers.push(mixer);
      const idle = gltf.animations.find((clip) => /idle/i.test(clip.name)) ?? gltf.animations[0];
      if (idle) mixer.clipAction(idle).play();
      setAssetUpdate(runtimeAssetId, {
        status: qa.status,
        label: qa.status === 'pass' ? 'sample GLB loaded' : 'sample GLB loaded with QA notes',
        details: qa,
      });
      callbacks.onRuntimeMetrics?.(state);
    }, (event) => {
      const progress = event.total ? Math.round((event.loaded / event.total) * 100) : null;
      callbacks.onAssetProgress?.({ id: runtimeAssetId, progress });
    }, () => {
      heroProxy.visible = true;
      setAssetUpdate(runtimeAssetId, {
        status: 'fallback',
        label: 'remote GLB unavailable · proxy active',
        details: { warnings: ['Remote sample GLB could not be fetched; the procedural proxy keeps the slice playable.'] },
      });
      callbacks.onRuntimeMetrics?.(state);
    });
  } else {
    setAssetUpdate(runtimeAssetId, { status: 'fallback', label: 'proxy active · no GLB uri configured' });
  }

  for (const asset of manifest.assets ?? []) {
    if (asset.id === 'hero') continue;
    if (asset.source === 'procedural') {
      setAssetUpdate(asset.id, { status: 'static', label: 'procedural preview active', details: { counts: { meshes: 1 } } });
    }
  }

  function canMoveTo(x, z) {
    if (x < -5.25 || x > 5.25 || z < -3.35 || z > 3.25) return false;
    return !obstacles.some((obstacle) => Math.abs(x - obstacle.x) < obstacle.halfX + 0.4 && Math.abs(z - obstacle.z) < obstacle.halfZ + 0.4);
  }

  function triggerInteraction(force = false) {
    if (mission.phase !== 'playing') {
      callbacks.onInteraction?.({ message: 'Start the mission first', active: false });
      return;
    }
    let closest = null;
    let closestDistance = Infinity;
    for (const item of interactive) {
      const distance = Math.hypot(item.position.x + hero.position.x * 0 - hero.position.x, item.position.z - hero.position.z);
      if (distance < closestDistance) { closest = item; closestDistance = distance; }
    }
    if (!closest || (!force && closestDistance > 1.8)) {
      callbacks.onInteraction?.({ message: 'No interactable in range', active: false });
      return;
    }
    pulse = 1;
    signalConsole.children.forEach((child) => {
      if (child.isMesh && child.material?.emissive) child.material.emissive.setHex(COLORS.amber);
    });
    callbacks.onInteraction?.({ message: 'Signal console synced', active: true, id: closest.userData.interactionId, distance: closestDistance });
  }

  function restartMission() {
    startMission();
  }

  function advanceMission(delta) {
    const elapsed = clock.elapsedTime;
    enemy.position.x = enemyOrigin.x + Math.sin(elapsed * 0.8) * 1.1;
    enemy.position.z = enemyOrigin.z + Math.cos(elapsed * 1.1) * 0.28;
    enemy.position.y = Math.sin(elapsed * 2.2) * 0.045;
    collectibles.forEach((item, index) => {
      if (!item.visible) return;
      item.rotation.y += delta * (1.8 + index * 0.15);
      item.rotation.z = Math.sin(elapsed * 2.4 + index) * 0.08;
      item.position.y = item.userData.baseY + Math.sin(elapsed * 2.8 + index * 0.8) * 0.055;
    });
    if (mission.phase !== 'playing') return;

    mission.remainingSeconds = Math.max(0, mission.remainingSeconds - delta);
    for (const item of collectibles) {
      if (!item.visible || item.userData.collected) continue;
      const distance = Math.hypot(item.position.x - hero.position.x, item.position.z - hero.position.z);
      if (distance <= GAME_RULES.collectibleRadius) {
        item.visible = false;
        item.userData.collected = true;
        mission.collected += 1;
        mission.score += GAME_RULES.pointsPerCollectible;
        callbacks.onInteraction?.({ message: `Signal core secured · ${mission.collected}/${mission.total}`, active: true });
        emitGameState(true);
      }
    }
    const enemyHit = Math.hypot(enemy.position.x - hero.position.x, enemy.position.z - hero.position.z) <= GAME_RULES.dangerRadius;
    const outcome = evaluateGameOutcome({
      collected: mission.collected,
      total: mission.total,
      remainingSeconds: mission.remainingSeconds,
      enemyHit,
    });
    if (outcome) finishMission(outcome);
    else emitGameState();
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
    const movement = new THREE.Vector3(
      (keys.has('d') || keys.has('arrowright') ? 1 : 0) - (keys.has('a') || keys.has('arrowleft') ? 1 : 0),
      0,
      (keys.has('s') || keys.has('arrowdown') ? 1 : 0) - (keys.has('w') || keys.has('arrowup') ? 1 : 0),
    );
    if (mission.phase === 'playing' && movement.lengthSq() > 0) {
      movement.normalize().multiplyScalar(state.speed * delta);
      const nextX = state.x + movement.x;
      const nextZ = state.z + movement.z;
      if (canMoveTo(nextX, state.z)) state.x = nextX;
      if (canMoveTo(state.x, nextZ)) state.z = nextZ;
      hero.position.set(state.x, 0, state.z);
      state.animation = 'Walk';
      callbacks.onPlayerMove?.(state);
    } else {
      state.animation = 'Idle';
    }
    heroProxy.rotation.y = movement.lengthSq() > 0 ? Math.atan2(movement.x, movement.z) : heroProxy.rotation.y;
    advanceMission(delta);
    pulse = Math.max(0, pulse - delta * 1.8);
    if (pulse === 0) {
      signalConsole.children.forEach((child) => {
        if (child.isMesh && child.material?.emissive) child.material.emissive.setHex(COLORS.cyan);
      });
    }
    for (const mixer of mixers) mixer.update(delta);
    for (const lod of lodControllers) lod.update(camera);
    camera.position.lerp(new THREE.Vector3(state.x - 3.0, 4.0, state.z + 5.2), 0.055);
    camera.lookAt(state.x, 0.8, state.z - 0.15);
    if (renderer) renderer.render(scene, camera);
    callbacks.onAnimation?.(state.animation);
    if (renderer) requestAnimationFrame(animate);
  }

  const onKeyDown = (event) => {
    const key = event.key.toLowerCase();
    if (['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(key)) {
      keys.add(key);
      event.preventDefault();
    }
    if (key === 'e') triggerInteraction(false);
  };
  const onKeyUp = (event) => keys.delete(event.key.toLowerCase());
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('resize', resize);
  resize();
  animate();
  emitGameState(true);
  callbacks.onReady?.({ engine: renderer ? 'WebGL' : 'DOM fallback', renderer: renderer?.info?.render?.name ?? 'WebGLRenderer' });

  return {
    reset: restartMission,
    start: startMission,
    restart: restartMission,
    interact: () => triggerInteraction(true),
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
