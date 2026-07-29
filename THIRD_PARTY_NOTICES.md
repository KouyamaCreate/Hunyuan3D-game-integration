# Third-party notices

## Repository boundary

This repository contains original Three.js/Unity integration code, schemas, documentation, and synthetic JSON fixtures. It does not include Tencent Hunyuan3D source code, model weights, checkpoints, generated GLB files, generated screenshots, or third-party game assets.

The root MIT license does not relicense any external dependency, runtime, model, input asset, or generated output.

## Runtime and development dependencies

- Three.js is installed from npm and remains under its upstream MIT license.
- Vite is installed from npm and remains under its upstream MIT license.
- Playwright is installed from npm and remains under its upstream Apache License 2.0.
- Node.js and Python remain under their respective upstream licenses.
- Unity Editor is not distributed here. Its installation and use remain subject to Unity's applicable software terms. The Unity integration scripts in this repository are independently authored and MIT-licensed.

Exact dependency versions are recorded in `threejs/package-lock.json` and `unity/Packages/manifest.json`.

## Hunyuan3D inputs and outputs

Hunyuan3D-generated assets are accepted only as user-supplied runtime inputs. If an input or output is subject to Tencent Hunyuan terms, model-card conditions, third-party rights, or prompt/input rights, those conditions continue to apply. This repository does not grant rights to those materials. See the official Tencent repository and license before distributing or hosting them.

The browser E2E reads real GLB fixtures from `HUNYUAN3D_REAL_MV_DIR`; those files are intentionally excluded from Git.

This notice is a provenance map, not legal advice.
