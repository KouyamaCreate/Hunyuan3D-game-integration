import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { Writable } from 'node:stream';
import os from 'node:os';
import path from 'node:path';
import { externalAssetPackPlugin } from '../vite.config.js';

class TestResponse extends Writable {
  constructor() {
    super();
    this.statusCode = 200;
    this.headers = {};
    this.chunks = [];
  }

  setHeader(name, value) {
    this.headers[name.toLowerCase()] = String(value);
  }

  get headersSent() {
    return this.writableEnded;
  }

  _write(chunk, encoding, callback) {
    this.chunks.push(Buffer.from(chunk));
    callback();
  }
}

function invokeMiddleware(middleware, url, method = 'GET') {
  const request = { url, method };
  const response = new TestResponse();
  return new Promise((resolve, reject) => {
    response.once('finish', () => resolve({
      status: response.statusCode,
      headers: response.headers,
      body: Buffer.concat(response.chunks),
    }));
    response.once('error', reject);
    middleware(request, response, () => reject(new Error('asset pack middleware unexpectedly called next()')));
  });
}

test('serves an external MCP pack consistently and read-only under /generated-pack/', async () => {
  const packRoot = await mkdtemp(path.join(os.tmpdir(), 'hunyuan3d-pack-fixture-'));
  const assetRoot = path.join(packRoot, 'assets', 'hero');
  await mkdir(assetRoot, { recursive: true });
  await writeFile(path.join(packRoot, 'game_index.json'), JSON.stringify({
    game_index_version: '1.0.0',
    assets: [{ asset_id: 'hero', role: 'player', manifest: 'assets/hero/asset_manifest.json' }],
  }));
  await writeFile(path.join(assetRoot, 'asset_manifest.json'), JSON.stringify({
    schema_version: '1.0.0',
    asset_id: 'hero',
    revision: 1,
    category: 'character',
    stage: 'processed',
    coordinate_system: { unit: 'meter', forward: '-Z', up: '+Y' },
    artifacts: [{ id: 'hero-mesh', kind: 'mesh', role: 'render_mesh', path: 'processed_asset.glb', media_type: 'model/gltf-binary' }],
  }));
  const glbBytes = Buffer.from('fixture-glb');
  await writeFile(path.join(assetRoot, 'processed_asset.glb'), glbBytes);

  let mountedMiddleware;
  externalAssetPackPlugin({
    env: { HUNYUAN3D_ASSET_PACK_DIR: packRoot },
    cwd: process.cwd(),
  }).configureServer({
    middlewares: {
      use(prefix, middleware) {
        assert.equal(prefix, '/generated-pack');
        mountedMiddleware = middleware;
      },
    },
  });
  assert.ok(mountedMiddleware);

  try {
    const index = await invokeMiddleware(mountedMiddleware, '/game_index.json');
    assert.equal(index.status, 200);
    assert.match(index.headers['content-type'], /application\/json/);
    assert.deepEqual(JSON.parse(index.body), {
      game_index_version: '1.0.0',
      assets: [{ asset_id: 'hero', role: 'player', manifest: 'assets/hero/asset_manifest.json' }],
    });

    const manifest = await invokeMiddleware(mountedMiddleware, '/assets/hero/asset_manifest.json');
    assert.equal(manifest.status, 200);
    assert.match(manifest.headers['content-type'], /application\/json/);
    assert.equal(JSON.parse(manifest.body).artifacts[0].path, 'processed_asset.glb');

    const glb = await invokeMiddleware(mountedMiddleware, '/assets/hero/processed_asset.glb');
    assert.equal(glb.status, 200);
    assert.equal(glb.headers['content-type'], 'model/gltf-binary');
    assert.deepEqual(glb.body, glbBytes);

    const head = await invokeMiddleware(mountedMiddleware, '/assets/hero/processed_asset.glb', 'HEAD');
    assert.equal(head.status, 200);
    assert.equal(head.body.length, 0);
    assert.equal(Number(head.headers['content-length']), glbBytes.length);

    const traversal = await invokeMiddleware(mountedMiddleware, '/%2e%2e/game_index.json');
    assert.equal(traversal.status, 403);
    const absolute = await invokeMiddleware(mountedMiddleware, '/%2Fetc%2Fpasswd');
    assert.equal(absolute.status, 403);
    const write = await invokeMiddleware(mountedMiddleware, '/game_index.json', 'POST');
    assert.equal(write.status, 405);
  } finally {
    await rm(packRoot, { recursive: true, force: true });
  }
});
