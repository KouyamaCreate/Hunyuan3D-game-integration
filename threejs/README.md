# Hunyuan3D Game Integration / Echoes of the Last Forge

Three.js consumer for the MCP-produced Hunyuan3D asset pack. This repository is the game/runtime layer: it does not run Hunyuan3D generation or Blender processing.

## Release boundary

Visible release geometry is accepted only when the loaded `game_index.json` has:

- `release_ready: true`
- `producer.interface: "mcp"`
- `producer.system: "Hunyuan-mcp-webui"`
- a non-empty public `producer.tool` and `producer.tool_call_id`
- one v1 `asset_manifest` per scene asset

The normal game path consumes only the MCP handoff pack. Direct worker output, copied exploratory images, and procedural visible geometry are not release inputs. Primitive meshes are available only with the explicit `?debugFallback=1` switch for diagnostics; the Start button remains locked without a valid MCP pack.

## World and gameplay

`Echoes of the Last Forge` is an atmospheric action-adventure slice based on MCP-generated world art and assets. The MCP pack supplies:

- `nyra-forge-warden`: humanoid player with idle, walk, run, attack, dodge, hit, and death contract
- `ash-sentinel`: non-humanoid `creature` enemy; rig is optional and runtime motion is whole-body procedural
- `last-forge-chamber`: generated environment kit with visible landmarks plus collider/navmesh metadata
- `forge-heart-altar`: objective prop
- `ember-seal`: one generated collectible instanced three times

The player explores the chamber, sprints, uses stamina, dodges, attacks the Sentinel, collects all three seals, opens the forge gate, and ignites the heart. Enemy pursuit, damage, defeat, timer loss, win, lose, and restart are exposed in the HUD and tested in Playwright.

Controls: `WASD` / arrows move, `Shift` sprint, `Ctrl` quiet movement, `Q` or `X` dodge, `Space` attack, `E` interact.

## Setup

~~~bash
npm install
npm run build:pack-index -- /absolute/path/to/echoes-last-forge-release-v1
HUNYUAN3D_ASSET_PACK_DIR=/absolute/path/to/echoes-last-forge-release-v1 npm run dev
~~~

`build:pack-index` validates the official real MCP stdio provenance, five required ready handoff assets plus any ready optional landmark/prop assets, canonical per-asset manifests, preferred mesh artifacts, and the SHA-256 of the MCP environment reference backdrop. For the character it selects `rigging.rigged_artifact_id`, so the game loads the animated GLB rather than the static processed GLB. The checked-in public/manifest/game_index.json remains intentionally release_ready: false. Set HUNYUAN3D_ASSET_PACK_DIR to the external MCP handoff pack root; Vite mounts that directory read-only at /generated-pack/. Then open:

    http://localhost:5173/?pack=/generated-pack/game_index.json

The pack root must contain game_index.json, each per-asset manifest at the path named by game_index.assets[].manifest, and each GLB at the path named by that manifest's artifacts[].path. The browser never receives an absolute filesystem path. Artifact paths are resolved relative to the per-asset asset_manifest.json URL and must remain relative and traversal-free. The same read-only mount is available to vite preview.

## Verification

```bash
npm test
npm run build

npm run test:e2e
```


The browser keeps the generated PBR maps and applies a non-destructive display stabilization pass (category-aware blur/saturation/roughness) at runtime because Paint21 atlases can contain high-frequency projection noise on MPS-generated meshes. The external GLB and MCP handoff remain unchanged. The viewport is fixed to the browser height while side panels scroll independently, so the MCP backdrop keeps its intended aspect ratio.

The Playwright suite routes a real processed GLB fixture as an MCP-provenance pack without copying it into Git. It checks the pack gate, creature loading, LOD mapping, no page errors, play-to-win, play-to-lose, and restart. Set `HUNYUAN3D_REAL_MV_DIR` when the fixture is stored elsewhere; the fixture-dependent cases skip if it is unavailable.

The official pack test is opt-in because it uses external generated files:

```bash
HUNYUAN3D_ASSET_PACK_DIR=/absolute/path/to/echoes-last-forge-release-v1 \
HUNYUAN3D_E2E_SCREENSHOT_DIR=/absolute/path/to/qa \
  npx playwright test tests/real-pack.spec.js
```

## Contract notes

The consumer supports canonical `asset_manifest` v1 and game-specific `game_index` v1. `category: "character"` activates the humanoid animation contract. `category: "creature"` is the non-humanoid enemy path: skeleton and animation clips are not required, while the game applies AI pursuit, collision damage, and whole-body procedural motion. `mesh.lods` is mapped to one `THREE.LOD`; collider, occluder, and navmesh hints remain invisible runtime data.

Generated model files, texture files, model weights, and screenshots are not redistributed by this repository. Their license and provenance remain the responsibility of the MCP/processing handoff manifests.
