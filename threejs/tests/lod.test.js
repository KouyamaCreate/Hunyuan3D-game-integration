import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { mapManifestLods } from '../src/scene.js';

function makeLodRoot(names = ['LOD0', 'LOD1', 'LOD2']) {
  const root = new THREE.Group();
  root.name = 'fixture-asset';
  for (const name of names) {
    const node = new THREE.Group();
    node.name = name;
    node.add(new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial()));
    root.add(node);
  }
  return root;
}

test('maps manifest.mesh.lods into one THREE.LOD without duplicate scene nodes', () => {
  const root = makeLodRoot();
  const result = mapManifestLods(root, {
    mesh: {
      lods: [
        { level: 0, node: 'LOD0', ratio: 1.0 },
        { level: 1, node: 'LOD1', ratio: 0.5 },
        { level: 2, node: 'LOD2', ratio: 0.25 },
      ],
    },
  });

  assert.equal(result.mapped, true);
  assert.equal(result.lods.length, 1);
  assert.equal(result.lods[0].isLOD, true);
  assert.deepEqual(result.lods[0].levels.map(({ object }) => object.name), ['LOD0', 'LOD1', 'LOD2']);
  assert.deepEqual(result.lods[0].levels.map(({ distance }) => distance), [0, 10, 20]);
  assert.equal(root.children.filter((child) => child.name.startsWith('LOD')).length, 0);
  assert.equal(root.children.filter((child) => child.isLOD).length, 1);
  assert.equal(result.qa.duplicateRenderNodes, 0);
});

test('infers named LOD nodes when mesh.lods metadata is unavailable', () => {
  const root = makeLodRoot();
  const result = mapManifestLods(root, {});

  assert.equal(result.mapped, true);
  assert.equal(result.source, 'node-name-fallback');
  assert.equal(result.qa.fallback, 'manifest-with-warnings');
  assert.match(result.warnings.join(' '), /inferred from node names/);
  assert.equal(result.qa.duplicateRenderNodes, 0);
});

test('keeps the original scene when no LOD nodes are available', () => {
  const root = makeLodRoot(['body']);
  const result = mapManifestLods(root, { mesh: { lods: [{ level: 0, node: 'LOD0' }] } });

  assert.equal(result.mapped, false);
  assert.equal(result.lods.length, 0);
  assert.equal(result.root, root);
  assert.equal(result.qa.fallback, 'original-scene');
  assert.equal(root.children[0].name, 'body');
});
