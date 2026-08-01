import fs from 'node:fs';
import path from 'node:path';
import { defineConfig } from 'vite';

const PACK_PREFIX = '/generated-pack';

export function resolveExternalAssetPackRoot(configuredRoot, cwd = process.cwd()) {
  if (!configuredRoot || typeof configuredRoot !== 'string') return null;
  const candidate = path.resolve(cwd, configuredRoot);
  try {
    const realRoot = fs.realpathSync(candidate);
    return fs.statSync(realRoot).isDirectory() ? realRoot : null;
  } catch {
    return null;
  }
}

function isSafePackRelativePath(value) {
  if (!value || value.startsWith('/') || value.startsWith('~') || value.includes('\\') || value.includes('\0')) return false;
  let decoded;
  try {
    decoded = decodeURIComponent(value);
  } catch {
    return false;
  }
  if (decoded.startsWith('/') || decoded.startsWith('~') || decoded.includes('..') || decoded.includes('\\') || decoded.includes('\0')) return false;
  if (/^[A-Za-z]:[\\/]/.test(decoded) || /^[A-Za-z][A-Za-z\d+.-]*:/.test(decoded)) return false;
  return decoded.split('/').every((segment) => segment.length > 0 && segment !== '.');
}

function isWithinRoot(root, candidate) {
  const prefix = root.endsWith(path.sep) ? root : root + path.sep;
  return candidate === root || candidate.startsWith(prefix);
}

function mimeType(filePath) {
  return {
    '.json': 'application/json; charset=utf-8',
    '.glb': 'model/gltf-binary',
    '.gltf': 'model/gltf+json; charset=utf-8',
    '.bin': 'application/octet-stream',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.webp': 'image/webp',
  }[path.extname(filePath).toLowerCase()] ?? 'application/octet-stream';
}

function sendText(response, status, message) {
  response.statusCode = status;
  response.setHeader('content-type', 'text/plain; charset=utf-8');
  response.end(message);
}

export function createReadOnlyAssetPackMiddleware(packRoot) {
  return (request, response, next) => {
    if (!['GET', 'HEAD'].includes(request.method ?? 'GET')) {
      response.setHeader('allow', 'GET, HEAD');
      sendText(response, 405, 'External asset pack is read-only.');
      return;
    }

    const rawPath = String(request.url ?? '').split('?', 1)[0];
    if (!rawPath.startsWith('/')) {
      sendText(response, 403, 'Unsafe asset path.');
      return;
    }
    let relativePath;
    try {
      relativePath = decodeURIComponent(rawPath.slice(1));
    } catch {
      sendText(response, 403, 'Unsafe asset path.');
      return;
    }
    if (!isSafePackRelativePath(relativePath)) {
      sendText(response, 403, 'Unsafe asset path.');
      return;
    }

    const candidate = path.resolve(packRoot, relativePath);
    let realPath;
    try {
      realPath = fs.realpathSync(candidate);
      if (!isWithinRoot(packRoot, realPath)) {
        sendText(response, 403, 'Asset path escapes the configured pack root.');
        return;
      }
      if (!fs.statSync(realPath).isFile()) {
        sendText(response, 404, 'Asset file not found.');
        return;
      }
    } catch {
      sendText(response, 404, 'Asset file not found.');
      return;
    }

    const size = fs.statSync(realPath).size;
    response.statusCode = 200;
    response.setHeader('content-type', mimeType(realPath));
    response.setHeader('content-length', size);
    response.setHeader('cache-control', 'no-store');
    response.setHeader('x-content-type-options', 'nosniff');
    if (request.method === 'HEAD') {
      response.end();
      return;
    }
    const stream = fs.createReadStream(realPath);
    stream.on('error', (error) => {
      if (!response.headersSent) sendText(response, 500, 'Asset read failed.');
      else response.destroy(error);
    });
    stream.pipe(response);
  };
}

export function externalAssetPackPlugin({ env = process.env, cwd = process.cwd() } = {}) {
  const configuredRoot = env.HUNYUAN3D_ASSET_PACK_DIR;
  const packRoot = resolveExternalAssetPackRoot(configuredRoot, cwd);

  const install = (server) => {
    if (packRoot) server.middlewares.use(PACK_PREFIX, createReadOnlyAssetPackMiddleware(packRoot));
  };

  return {
    name: 'hunyuan3d-external-asset-pack',
    configureServer: install,
    configurePreviewServer: install,
    configResolved(config) {
      if (configuredRoot && !packRoot) {
        config.logger.warn('[hunyuan3d-external-asset-pack] HUNYUAN3D_ASSET_PACK_DIR is unavailable: ' + configuredRoot);
      }
    },
  };
}

export default defineConfig({
  plugins: [externalAssetPackPlugin()],
});
