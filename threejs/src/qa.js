const TEXTURE_KEYS = ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'emissiveMap'];

export function inspectThreeModel(root, THREE, expected = {}) {
  const counts = { meshes: 0, materials: 0, pbrMaterials: 0, texturedMaterials: 0, bones: 0, animations: 0 };
  const textureNames = new Set();
  const materialNames = new Set();
  const bounds = new THREE.Box3().setFromObject(root);
  const size = new THREE.Vector3();
  bounds.getSize(size);

  root.traverse((node) => {
    if (node.isBone) counts.bones += 1;
    if (!node.isMesh) return;
    counts.meshes += 1;
    const materials = Array.isArray(node.material) ? node.material : [node.material];
    for (const material of materials.filter(Boolean)) {
      counts.materials += 1;
      materialNames.add(material.name || material.type || 'unnamed');
      if (material.isMeshStandardMaterial || material.isMeshPhysicalMaterial) counts.pbrMaterials += 1;
      const keys = TEXTURE_KEYS.filter((key) => material[key]);
      if (keys.length > 0) counts.texturedMaterials += 1;
      for (const key of keys) textureNames.add(material[key].name || key);
    }
  });

  counts.animations = expected.animationCount ?? 0;
  const warnings = [];
  const errors = [];
  const height = Number.isFinite(size.y) ? size.y : 0;

  if (counts.meshes === 0) errors.push('No mesh primitives found.');
  if (expected.requiresSkeleton && counts.bones === 0) errors.push('Expected a skeleton, but no bones were found.');
  if (expected.requiresPBR && counts.pbrMaterials === 0) errors.push('Expected a PBR material, but none was found.');
  if (expected.requiresTextures && counts.texturedMaterials === 0) warnings.push('No texture maps are attached to the materials.');
  if (expected.minHeight && height < expected.minHeight) errors.push(`Model height ${height.toFixed(3)}m is below ${expected.minHeight}m.`);
  if (expected.maxHeight && height > expected.maxHeight) warnings.push(`Model height ${height.toFixed(3)}m exceeds ${expected.maxHeight}m.`);
  if (expected.requiresAnimations?.length && counts.animations === 0) errors.push('Expected animation clips, but none were loaded.');
  if (expected.requiresAnimations?.length && counts.animations < expected.requiresAnimations.length) {
    warnings.push(`Loaded ${counts.animations}/${expected.requiresAnimations.length} expected animation clips.`);
  }

  return {
    pass: errors.length === 0,
    status: errors.length > 0 ? 'error' : warnings.length > 0 ? 'warning' : 'pass',
    errors,
    warnings,
    bounds: { width: size.x, height: size.y, depth: size.z },
    counts,
    textureNames: [...textureNames],
    materialNames: [...materialNames],
  };
}

export function summarizeQa(results) {
  const values = Object.values(results);
  return {
    total: values.length,
    pass: values.filter((result) => result.status === 'pass' || result.status === 'static').length,
    warning: values.filter((result) => result.status === 'warning' || result.status === 'fallback').length,
    error: values.filter((result) => result.status === 'error').length,
  };
}
