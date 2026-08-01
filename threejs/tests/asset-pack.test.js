import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { correctHumanoidOrientation } from '../src/asset-pack.js';

function humanoidFixture(inverted = false) {
  const model = new THREE.Group();
  const pelvis = new THREE.Bone();
  pelvis.name = 'pelvis';
  const head = new THREE.Bone();
  head.name = 'head';
  head.position.y = 1;
  const footL = new THREE.Bone();
  footL.name = 'footL';
  footL.position.y = -1;
  const footR = new THREE.Bone();
  footR.name = 'footR';
  footR.position.y = -1;
  pelvis.add(head, footL, footR);
  model.add(pelvis);
  if (inverted) model.rotation.x = Math.PI;
  return model;
}

test('keeps an upright humanoid orientation unchanged', () => {
  const model = humanoidFixture();
  const result = correctHumanoidOrientation(model);
  assert.equal(result.status, 'pass');
  assert.equal(result.corrected, false);
});

test('corrects an upside-down humanoid before it reaches gameplay', () => {
  const model = humanoidFixture(true);
  const result = correctHumanoidOrientation(model);
  assert.equal(result.status, 'corrected');
  assert.equal(result.corrected, true);

  model.updateMatrixWorld(true);
  const headY = model.getObjectByName('head').getWorldPosition(new THREE.Vector3()).y;
  const footY = model.getObjectByName('footL').getWorldPosition(new THREE.Vector3()).y;
  assert.ok(headY > footY);
});
