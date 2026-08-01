import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { inspectThreeModel } from './qa.js';

const softenedTextureCache = new Map();

function softenTexture(texture, category) {
  if (typeof document === 'undefined' || !texture?.image) return texture;
  const image = texture.image;
  const width = image.width || image.videoWidth;
  const height = image.height || image.videoHeight;
  if (!width || !height) return texture;
  const key = `${texture.uuid}:${category}`;
  if (softenedTextureCache.has(key)) return softenedTextureCache.get(key);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  if (!context) return texture;
  const filter = category === 'character' ? 'blur(2px) saturate(0.72) contrast(0.92)' : 'blur(5px) saturate(0.58) contrast(0.88)';
  context.filter = filter;
  context.drawImage(image, 0, 0, width, height);
  const softened = new THREE.CanvasTexture(canvas);
  softened.colorSpace = texture.colorSpace;
  softened.flipY = texture.flipY;
  softened.wrapS = texture.wrapS;
  softened.wrapT = texture.wrapT;
  softened.minFilter = texture.minFilter;
  softened.magFilter = texture.magFilter;
  softened.anisotropy = texture.anisotropy;
  softened.needsUpdate = true;
  softenedTextureCache.set(key, softened);
  return softened;
}

function stabilizeVisualMaterials(model, asset) {
  const category = asset.category ?? 'unknown';
  model.traverse((node) => {
    if (!node.isMesh) return;
    const materials = Array.isArray(node.material) ? node.material : [node.material];
    for (const material of materials.filter(Boolean)) {
      if (material.map?.image) material.map = softenTexture(material.map, category);
      if ('roughness' in material) material.roughness = Math.max(Number(material.roughness) || 0, category === 'character' ? 0.48 : 0.62);
      if ('metalness' in material) material.metalness = Math.min(Number(material.metalness) || 0, 0.62);
      material.needsUpdate = true;
    }
  });
}

export const ANIMATION_CONTRACT = Object.freeze({
  idle: ['Idle', 'idle', 'Stand', 'Breathe'],
  move: ['Walk', 'walk', 'Run', 'run'],
  attack: ['Attack', 'attack', 'Punch', 'Shoot'],
  dodge: ['Dodge', 'dodge', 'Roll', 'roll'],
  hit: ['Hit', 'hit', 'Damage'],
  death: ['Death', 'death', 'Die'],
});

export function isMcpAssetPack(index = {}) {
  const producer = index.producer ?? {};
  return producer.interface === 'mcp'
    && producer.system === 'Hunyuan-mcp-webui'
    && typeof producer.tool === 'string'
    && producer.tool.length > 0
    && typeof producer.tool_call_id === 'string'
    && producer.tool_call_id.length > 0
    && index.release_ready === true;
}

export function resolveSceneAssetIds(index = {}) {
  const scene = index.scene ?? {};
  return {
    hero: scene.hero_asset_id ?? 'nyra-forge-warden',
    enemies: scene.enemy_asset_ids ?? (scene.enemy_asset_id ? [scene.enemy_asset_id] : ['ash-sentinel']),
    environment: scene.environment_asset_ids ?? (scene.room_asset_id ? [scene.room_asset_id] : ['last-forge-chamber']),
    altar: scene.altar_asset_id ?? 'forge-heart-altar',
    seal: scene.seal_asset_id ?? 'ember-seal',
    props: scene.prop_asset_ids ?? [],
  };
}

export function placementFor(asset, fallback = {}) {
  const placement = asset?.consumerOverrides?.placement ?? {};
  const spawn = placement.position ?? asset?.consumerOverrides?.spawn ?? fallback.position ?? [0, 0, 0];
  return {
    position: spawn,
    rotation: placement.rotation ?? fallback.rotation ?? [0, 0, 0],
    scale: placement.scale ?? fallback.scale ?? [1, 1, 1],
  };
}

export function colliderFor(asset, fallbackRadius = 0.55) {
  const collider = asset?.consumerOverrides?.collider ?? asset?.collider ?? {};
  return {
    shape: collider.shape ?? 'sphere',
    radius: Number(collider.radius) > 0 ? Number(collider.radius) : fallbackRadius,
    halfExtents: Array.isArray(collider.half_extents) ? collider.half_extents : null,
    blocking: collider.blocking !== false,
  };
}

export function selectClip(clips, stateName) {
  const aliases = ANIMATION_CONTRACT[stateName] ?? [stateName];
  return aliases
    .map((alias) => clips.find((clip) => clip.name.toLowerCase() === alias.toLowerCase()))
    .find(Boolean) ?? null;
}

export function isRuntimeHelperNodeName(value = '') {
  return /(?:^|[_.-])H3D[_.-]?(?:OCCLUDER|COLLIDER|NAVMESH_HINT)(?:$|[_.-])/i.test(String(value))
    || /^H3D_(?:OCCLUDER|COLLIDER|NAVMESH_HINT)$/i.test(String(value));
}

export function createAnimationController(model, clips = [], contract = ANIMATION_CONTRACT) {
  if (!clips.length) {
    return {
      mixer: null,
      available: [],
      missing: Object.keys(contract),
      play() {},
      update() {},
    };
  }
  const mixer = new THREE.AnimationMixer(model);
  const actions = new Map();
  for (const stateName of Object.keys(contract)) {
    const aliases = contract[stateName] ?? [stateName];
    const clip = aliases.map((alias) => clips.find((item) => item.name.toLowerCase() === alias.toLowerCase())).find(Boolean) ?? null;
    if (clip) actions.set(stateName, mixer.clipAction(clip));
  }
  let active = null;
  return {
    mixer,
    available: [...actions.keys()],
    missing: Object.keys(contract).filter((name) => !actions.has(name)),
    play(stateName) {
      const next = actions.get(stateName) ?? actions.get('idle') ?? actions.values().next().value;
      if (!next || next === active) return;
      active?.fadeOut(0.16);
      next.reset().fadeIn(0.16).play();
      active = next;
    },
    update(delta) {
      mixer.update(delta);
    },
  };
}

function normalizeModel(model, displayHeight) {
  const box = new THREE.Box3().setFromObject(model);
  const size = box.getSize(new THREE.Vector3());
  if (displayHeight && size.y > 0) model.scale.multiplyScalar(displayHeight / size.y);
  const adjusted = new THREE.Box3().setFromObject(model);
  if (Number.isFinite(adjusted.min.y)) model.position.y -= adjusted.min.y;
}

export async function loadAssetModel({
  asset,
  loader = new GLTFLoader(),
  mapLods,
  camera,
}) {
  if (!asset?.uri) throw new Error(`No GLB URI configured for ${asset?.id ?? 'unknown asset'}.`);
  const gltf = await loader.loadAsync(asset.uri);
  const model = gltf.scene;
  model.name ||= `${asset.id}-model`;
  model.traverse((node) => {
    if (isRuntimeHelperNodeName(node.name) || node.parent?.userData?.hunyuanRuntimeHelper) {
      node.visible = false;
      node.userData.hunyuanRuntimeHelper = true;
      return;
    }
    if (node.isMesh) {
      node.castShadow = asset.gameRole !== 'room';
      node.receiveShadow = true;
    }
  });
  stabilizeVisualMaterials(model, asset);
  normalizeModel(model, asset.consumerOverrides?.display_height);
  const placement = placementFor(asset);
  model.position.fromArray(placement.position);
  model.rotation.fromArray(placement.rotation);
  model.scale.multiply(new THREE.Vector3().fromArray(placement.scale));
  const lod = mapLods?.(model, asset);
  for (const controller of lod?.lods ?? []) controller.update(camera);
  const isHumanoid = asset.category === 'character' || asset.gameRole === 'player';
  const animationContract = isHumanoid ? ANIMATION_CONTRACT : {};
  const qa = inspectThreeModel(model, THREE, {
    ...asset.expected,
    animationCount: gltf.animations.length,
  });
  const animations = createAnimationController(model, gltf.animations, animationContract);
  const required = isHumanoid ? (asset.expected?.requiresAnimations ?? asset.rigging?.animations ?? []) : [];
  const missingRequired = required.filter((name) => !gltf.animations.some((clip) => clip.name.toLowerCase() === name.toLowerCase()));
  const warnings = [...qa.warnings, ...(lod?.warnings ?? [])];
  if (missingRequired.length) warnings.push(`Missing required humanoid animation clips: ${missingRequired.join(', ')}.`);
  return {
    model,
    gltf,
    animations,
    lodControllers: lod?.lods ?? [],
    collider: colliderFor(asset),
    qa: {
      ...qa,
      status: warnings.length && qa.status === 'pass' ? 'warning' : qa.status,
      warnings,
      lod: lod?.qa ?? null,
      animationContract: {
        mode: isHumanoid ? 'humanoid' : 'creature_procedural',
        available: animations.available,
        missing: animations.missing,
        missingRequired,
      },
      creatureMotion: !isHumanoid && asset.gameRole === 'enemy' ? 'whole_body_procedural' : null,
    },
  };
}
