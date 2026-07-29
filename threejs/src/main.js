import './styles.css';
import { createGameScene } from './scene.js';
import { loadGameManifests } from './manifest.js';
import { summarizeQa } from './qa.js';

const $ = (selector) => document.querySelector(selector);
const assetResults = {};
let latestQaDetails = {};
let latestRuntime = {};
let game;

function setText(selector, value) {
  const element = $(selector);
  if (element) element.textContent = value;
}

function statusLabel(status) {
  return {
    loading: 'loading',
    pass: 'pass',
    static: 'static',
    warning: 'warn',
    fallback: 'fallback',
    error: 'error',
  }[status] ?? status;
}

function renderAssetList(assets) {
  const list = $('[data-testid="asset-list"]');
  list.innerHTML = '';
  for (const asset of assets ?? []) {
    const row = document.createElement('div');
    row.className = 'asset-row status-pending';
    row.dataset.testid = `asset-row-${asset.id}`;
    row.dataset.assetId = asset.id;
    row.innerHTML = `
      <div class="asset-icon asset-icon-${asset.kind}">${asset.kind === 'character' ? '✦' : asset.kind === 'enemy' ? '◈' : asset.kind === 'room' ? '⌂' : '◆'}</div>
      <div class="asset-copy"><strong>${asset.label ?? asset.id}</strong><span>${asset.kind ?? 'asset'}</span></div>
      <span class="asset-status">queued</span>`;
    list.appendChild(row);
  }
  setText('[data-testid="asset-count"]', String(assets?.length ?? 0).padStart(2, '0'));
}

function updateAssetRow({ id, status, label, details }) {
  assetResults[id] = { status, label, details };
  latestQaDetails[id] = details ?? {};
  const row = document.querySelector(`[data-asset-id="${id}"]`);
  if (!row) return;
  row.className = `asset-row status-${status}`;
  const statusElement = row.querySelector('.asset-status');
  if (statusElement) statusElement.textContent = statusLabel(status);
  const copyLabel = row.querySelector('.asset-copy span');
  if (copyLabel && label) copyLabel.textContent = label;
  renderQaSummary();
}

function renderQaSummary() {
  const summary = summarizeQa(assetResults);
  setText('[data-testid="qa-summary"]', summary.error > 0 ? 'attention' : summary.warning > 0 ? 'review' : 'healthy');
  setText('[data-testid="qa-pass-count"]', String(summary.pass));
  setText('[data-testid="qa-warning-count"]', String(summary.warning));
  setText('[data-testid="qa-error-count"]', String(summary.error));
  const fill = $('[data-testid="qa-meter-fill"]');
  const done = summary.pass + summary.warning + summary.error;
  if (fill) fill.style.width = `${summary.total ? Math.round((done / summary.total) * 100) : 0}%`;
}

function renderManifest(loaded) {
  const firstManifest = loaded.manifests?.[0]?.manifest;
  const coordinate = firstManifest?.coordinate_system;
  setText('[data-testid="manifest-status"]', loaded.validation.valid ? 'asset_manifest v1 · valid' : 'asset_manifest v1 · review');
  setText('[data-testid="schema-version"]', firstManifest?.schema_version ?? '1.0.0');
  setText('[data-testid="coordinate-system"]', `${coordinate?.forward ?? '?'} / ${coordinate?.up ?? '?'}`);
  setText('[data-testid="unit-system"]', coordinate?.unit ?? 'meter');
  setText('[data-testid="manifest-source"]', loaded.source.includes('embedded') ? 'embedded fallback' : 'game index + MCP v1');
  renderAssetList(loaded.assets);
  if (loaded.validation.warnings.length > 0) latestQaDetails.manifest = { warnings: loaded.validation.warnings };
}

function renderGameState(state) {
  const phaseLabels = { ready: 'READY', playing: 'PLAYING', won: 'WON', lost: 'LOST' };
  const phase = phaseLabels[state.phase] ?? state.phase.toUpperCase();
  setText('[data-testid="game-phase"]', phase);
  setText('[data-testid="game-score"]', String(state.score).padStart(3, '0'));
  setText('[data-testid="game-timer"]', String(state.remainingSeconds).padStart(2, '0'));
  setText('[data-testid="collect-count"]', `${state.collected} / ${state.total}`);
  setText('[data-testid="game-objective"]', state.phase === 'won' ? 'Bay secured' : state.phase === 'lost' ? state.reason : 'Recover all signal cores');
  setText('[data-testid="game-result"]', state.phase === 'won' ? 'RUN COMPLETE' : 'SIGNAL LOST');
  setText('[data-testid="game-result-copy"]', state.reason);
  const progress = $('[data-testid="mission-progress"]');
  if (progress) progress.style.width = `${state.total ? Math.round((state.collected / state.total) * 100) : 0}%`;
  const startOverlay = $('[data-testid="start-overlay"]');
  if (startOverlay) startOverlay.hidden = state.phase !== 'ready';
  const resultOverlay = $('[data-testid="result-overlay"]');
  if (resultOverlay) resultOverlay.hidden = !['won', 'lost'].includes(state.phase);
  document.body.dataset.gamePhase = state.phase;
}

function wireUi() {
  $('[data-action="reset"]')?.addEventListener('click', () => game?.restart());
  $('[data-action="start"]')?.addEventListener('click', () => game?.start());
  document.querySelectorAll('[data-action="restart"]').forEach((button) => {
    button.addEventListener('click', () => game?.restart());
  });
  $('[data-action="interact"]')?.addEventListener('click', () => game?.interact());
  $('[data-action="toggle-qa"]').addEventListener('click', (event) => {
    const log = $('[data-testid="qa-log"]');
    log.hidden = !log.hidden;
    event.currentTarget.textContent = log.hidden ? 'Show last QA details' : 'Hide QA details';
    log.textContent = JSON.stringify(latestQaDetails, null, 2);
  });
}

async function bootstrap() {
  wireUi();
  const loaded = await loadGameManifests();
  const runtimeManifest = { schema_version: '1.0.0', game_index: loaded.index, assets: loaded.assets };
  renderManifest(loaded);
  game = createGameScene({
    canvas: $('#game-canvas'),
    viewport: $('[data-testid="viewport"]'),
    manifest: runtimeManifest,
    callbacks: {
      onReady: ({ engine }) => {
        setText('[data-testid="scene-ready"]', engine === 'WebGL' ? 'WebGL ready' : 'DOM fallback');
        $('[data-testid="no-webgl-card"]').hidden = engine === 'WebGL';
      },
      onAssetUpdate: updateAssetRow,
      onAssetProgress: ({ id, progress }) => {
        if (progress !== null) updateAssetRow({ id, status: 'loading', label: `loading sample GLB ${Math.min(100, progress)}%` });
      },
      onRuntimeMetrics: (runtime) => {
        latestRuntime = runtime;
        if (window.__HUNYUAN3D_GAME__) window.__HUNYUAN3D_GAME__.runtime = runtime;
        setText('[data-testid="clip-count"]', String(runtime.loadedClips));
        setText('[data-testid="texture-count"]', String(runtime.textureRefs));
        const renderer = $('#game-canvas').getContext('webgl2') || $('#game-canvas').getContext('webgl');
        if (renderer) {
          setText('[data-testid="draw-calls"]', 'live');
          setText('[data-testid="triangle-count"]', 'live');
        } else {
          setText('[data-testid="draw-calls"]', 'proxy');
          setText('[data-testid="triangle-count"]', 'proxy');
        }
        if (runtime.lastQa) latestQaDetails.hero = runtime.lastQa;
      },
      onGameState: renderGameState,
      onPlayerMove: (runtime) => setText('[data-testid="player-position"]', `x ${runtime.x.toFixed(1)} / z ${runtime.z.toFixed(1)}`),
      onAnimation: (animation) => setText('[data-testid="animation-state"]', animation),
      onInteraction: ({ message, active }) => {
        const toast = $('[data-testid="interaction-status"]');
        toast.textContent = message;
        toast.classList.toggle('is-active', Boolean(active));
      },
    },
  });
  renderQaSummary();
  window.__HUNYUAN3D_GAME__ = { gameIndex: loaded.index, manifests: loaded.manifests, assets: loaded.assets, validation: loaded.validation, runtime: latestRuntime, game };
  renderGameState(game.getState());
}

bootstrap().catch((error) => {
  setText('[data-testid="scene-ready"]', 'boot error');
  setText('[data-testid="manifest-status"]', 'manifest error');
  console.error(error);
});
