import test from 'node:test';
import assert from 'node:assert/strict';
import { GAME_RULES, evaluateGameOutcome } from '../src/scene.js';

test('declares a clear only after every signal core is secured', () => {
  assert.deepEqual(evaluateGameOutcome({
    collected: GAME_RULES.targetCollectibles - 1,
    total: GAME_RULES.targetCollectibles,
    remainingSeconds: 12,
    enemyHit: false,
  }), null);
  assert.deepEqual(evaluateGameOutcome({
    collected: GAME_RULES.targetCollectibles,
    total: GAME_RULES.targetCollectibles,
    remainingSeconds: 12,
    enemyHit: false,
  }), { phase: 'won', reason: 'All signal cores secured.' });
});

test('the sentinel takes priority over a simultaneous clear', () => {
  assert.deepEqual(evaluateGameOutcome({
    collected: GAME_RULES.targetCollectibles,
    total: GAME_RULES.targetCollectibles,
    remainingSeconds: 12,
    enemyHit: true,
  }), { phase: 'lost', reason: 'The sentinel caught you.' });
});

test('the timer ends an otherwise active run', () => {
  assert.deepEqual(evaluateGameOutcome({
    collected: 1,
    total: GAME_RULES.targetCollectibles,
    remainingSeconds: 0,
    enemyHit: false,
  }), { phase: 'lost', reason: 'Time expired.' });
});
