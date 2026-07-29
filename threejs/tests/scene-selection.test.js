import test from 'node:test';
import assert from 'node:assert/strict';
import { selectRuntimeAsset } from '../src/scene.js';

test('prefers a loadable hero asset', () => {
  const selected = selectRuntimeAsset({
    assets: [
      { id: 'prop', uri: '/prop.glb' },
      { id: 'hero', uri: '/hero.glb' },
    ],
  });
  assert.equal(selected.id, 'hero');
});

test('falls back to the first loadable non-hero asset', () => {
  const selected = selectRuntimeAsset({
    assets: [
      { id: 'placeholder' },
      { id: 'generated-prop', uri: '/processed_asset.glb' },
    ],
  });
  assert.equal(selected.id, 'generated-prop');
});
