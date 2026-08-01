import test from 'node:test';
import assert from 'node:assert/strict';
import { GAME_RULES, evaluateGameOutcome } from '../src/scene.js';
import {
  advanceTimer,
  applyEnemyContact,
  applyPulseAttack,
  collectPickup,
  createMissionState,
  finishDodge,
  igniteForge,
  interactWithGate,
  performDodge,
  spendSprintStamina,
} from '../src/gameplay.js';

function playingState() {
  return { ...createMissionState(), phase: 'playing' };
}

test('three seals, sentinel defeat, gate, and heart form the win path', () => {
  let state = playingState();
  for (let index = 0; index < 3; index += 1) state = collectPickup(state, { kind: 'seal', collected: false }).state;
  assert.equal(state.seals, 3);
  assert.equal(state.hasKey, true);

  state = applyPulseAttack(state, true).state;
  state = applyPulseAttack(state, true).state;
  assert.equal(state.enemyHealth, 0);
  state = interactWithGate(state, true).state;
  assert.equal(state.gateUnlocked, true);
  state = igniteForge(state, true).state;
  assert.equal(state.phase, 'won');
  assert.equal(state.heartIgnited, true);
});

test('gate stays locked until all seals and the Sentinel are cleared', () => {
  let state = playingState();
  assert.equal(interactWithGate(state, true).event.type, 'gate-locked');
  for (let index = 0; index < 3; index += 1) state = collectPickup(state, { kind: 'seal', collected: false }).state;
  assert.equal(interactWithGate(state, true).event.type, 'gate-guarded');
});

test('dodge spends stamina and prevents contact damage during invulnerability', () => {
  let state = playingState();
  state = spendSprintStamina(state, 1, true);
  assert.equal(state.stamina, GAME_RULES.maxStamina - GAME_RULES.sprintStaminaPerSecond);
  const dodge = performDodge(state);
  assert.equal(dodge.accepted, true);
  const dodging = dodge.state;
  assert.equal(applyEnemyContact(dodging).health, dodging.health);
  assert.equal(finishDodge(dodging).dodging, false);
});

test('timer and damage produce a deterministic lose state', () => {
  let state = playingState();
  state = advanceTimer(state, GAME_RULES.timeLimitSeconds);
  assert.equal(state.phase, 'lost');
  state = { ...playingState(), health: GAME_RULES.contactDamage };
  assert.equal(applyEnemyContact(state).phase, 'lost');
});

test('legacy outcome helper remains available to existing consumers', () => {
  assert.deepEqual(evaluateGameOutcome({ collected: GAME_RULES.targetCollectibles - 1, total: GAME_RULES.targetCollectibles, remainingSeconds: 12, enemyHit: false }), null);
  assert.deepEqual(evaluateGameOutcome({ collected: GAME_RULES.targetCollectibles, total: GAME_RULES.targetCollectibles, remainingSeconds: 12, enemyHit: false }), { phase: 'won', reason: 'All signal cores secured.' });
  assert.deepEqual(evaluateGameOutcome({ collected: 0, total: GAME_RULES.targetCollectibles, remainingSeconds: 12, enemyHit: true }), { phase: 'lost', reason: 'The sentinel caught you.' });
});
