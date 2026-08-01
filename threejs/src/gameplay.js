export const GAME_RULES = Object.freeze({
  maxHealth: 100,
  maxStamina: 100,
  enemyHealth: 100,
  contactDamage: 25,
  attackDamage: 50,
  timeLimitSeconds: 360,
  sealCount: 3,
  sealScore: 150,
  sentinelDefeatScore: 300,
  gateScore: 250,
  escapeScore: 500,
  pickupRadius: 0.8,
  interactionRadius: 1.7,
  attackRadius: 1.85,
  enemyDetectionRadius: 5.2,
  stealthDetectionRadius: 2.5,
  enemyContactRadius: 0.88,
  enemySpeed: 1.65,
  damageCooldownSeconds: 1.1,
  attackCooldownSeconds: 0.55,
  dodgeCooldownSeconds: 0.6,
  dodgeStamina: 35,
  sprintStaminaPerSecond: 28,
  staminaRegenPerSecond: 22,
  dodgeDistance: 1.35,
  dodgeInvulnerabilitySeconds: 0.58,
  // Deprecated aliases kept for the pre-forge compatibility test contract.
  targetCollectibles: 3,
  pointsPerCollectible: 100,
  collectibleRadius: 0.78,
  dangerRadius: 0.85,
});

export function createMissionState() {
  return {
    phase: 'ready',
    chapter: 'I · THE LAST FORGE',
    objective: 'Enter the forge chamber and recover three ember seals.',
    reason: 'The last forge is waiting in the dark.',
    health: GAME_RULES.maxHealth,
    stamina: GAME_RULES.maxStamina,
    score: 0,
    seals: 0,
    sealTotal: GAME_RULES.sealCount,
    hasKey: false,
    gateUnlocked: false,
    heartIgnited: false,
    remainingSeconds: GAME_RULES.timeLimitSeconds,
    enemyHealth: GAME_RULES.enemyHealth,
    enemyMode: 'patrol',
    stealth: false,
    sprinting: false,
    dodging: false,
  };
}

export function nextObjective(state) {
  if (state.seals < state.sealTotal) return `Recover ember seals · ${state.seals}/${state.sealTotal}`;
  if (state.enemyHealth > 0) return "Break the Ash Sentinel's core to awaken the gate.";
  if (!state.gateUnlocked) return 'Reach the forge gate and unlock it with E.';
  if (!state.heartIgnited) return 'Stand at the forge heart and ignite it with E.';
  return 'The last forge is alive.';
}

export function collectSeal(state, seal) {
  if (state.phase !== 'playing' || seal.collected) return { state, event: null };
  const seals = Math.min(state.sealTotal, state.seals + 1);
  const hasKey = seals >= state.sealTotal;
  const next = {
    ...state,
    seals,
    hasKey,
    score: state.score + GAME_RULES.sealScore,
    objective: nextObjective({ ...state, seals, hasKey }),
    reason: hasKey ? 'Three seals resonate. The forge gate can now be awakened.' : `Ember seal recovered · ${seals}/${state.sealTotal}`,
  };
  return { state: next, event: { type: 'seal-collected', complete: hasKey } };
}

export function collectPickup(state, pickup) {
  if (pickup?.kind === 'seal' || pickup?.kind === 'shard') return collectSeal(state, pickup);
  return { state, event: null };
}

export function applyEnemyContact(state) {
  if (state.phase !== 'playing' || state.dodging) return state;
  const health = Math.max(0, state.health - GAME_RULES.contactDamage);
  if (health === 0) return { ...state, health, phase: 'lost', enemyMode: 'attack', reason: 'The Ash Sentinel consumed your last ember.', objective: 'The forge has gone silent.' };
  return { ...state, health, reason: 'Ash burns through your guard. Dodge or strike back.' };
}

export function applyPulseAttack(state, inRange) {
  if (state.phase !== 'playing' || !inRange || state.enemyHealth <= 0) return { state, hit: false, defeated: state.enemyHealth <= 0 };
  const enemyHealth = Math.max(0, state.enemyHealth - GAME_RULES.attackDamage);
  const defeated = enemyHealth === 0;
  const next = { ...state, enemyHealth, enemyMode: defeated ? 'defeated' : 'staggered', score: state.score + (defeated ? GAME_RULES.sentinelDefeatScore : 50), objective: nextObjective({ ...state, enemyHealth }), reason: defeated ? 'The sentinel core is broken. The forge gate is waking.' : 'The pulse cracks the sentinel shell.' };
  return { state: next, hit: true, defeated };
}

export function interactWithGate(state, inRange) {
  if (state.phase !== 'playing' || !inRange) return { state, event: null };
  if (state.seals < state.sealTotal) return { state: { ...state, reason: 'The gate needs all three ember seals.' }, event: { type: 'gate-locked' } };
  if (state.enemyHealth > 0) return { state: { ...state, reason: 'The Ash Sentinel still guards the gate.' }, event: { type: 'gate-guarded' } };
  return { state: { ...state, gateUnlocked: true, score: state.score + GAME_RULES.gateScore, objective: 'Stand at the forge heart and ignite it with E.', reason: 'The bronze gate opens onto the final forge heart.' }, event: { type: 'gate-unlocked' } };
}

export function igniteForge(state, inRange) {
  if (state.phase !== 'playing' || !inRange || !state.gateUnlocked) return { state, event: null };
  return { state: { ...state, heartIgnited: true, phase: 'won', score: state.score + GAME_RULES.escapeScore, objective: 'The last forge is alive.', reason: 'Nyra relit the heart. The drowned sky-forge answers with light.' }, event: { type: 'victory' } };
}

export function advanceTimer(state, deltaSeconds) {
  if (state.phase !== 'playing') return state;
  const remainingSeconds = Math.max(0, state.remainingSeconds - deltaSeconds);
  if (remainingSeconds === 0) return { ...state, remainingSeconds, phase: 'lost', objective: 'The forge collapsed into ash.', reason: 'The tide reached the last forge before the seals were restored.' };
  return { ...state, remainingSeconds };
}

export function spendSprintStamina(state, deltaSeconds, sprinting) {
  if (state.phase !== 'playing') return state;
  if (!sprinting || state.stamina <= 0) return { ...state, sprinting: false };
  const stamina = Math.max(0, state.stamina - GAME_RULES.sprintStaminaPerSecond * deltaSeconds);
  return { ...state, stamina, sprinting: stamina > 0 };
}

export function regenerateStamina(state, deltaSeconds, activeAction = false) {
  if (state.phase !== 'playing' || activeAction) return state;
  return { ...state, stamina: Math.min(GAME_RULES.maxStamina, state.stamina + GAME_RULES.staminaRegenPerSecond * deltaSeconds) };
}

export function performDodge(state) {
  if (state.phase !== 'playing' || state.stamina < GAME_RULES.dodgeStamina || state.dodging) return { state, accepted: false };
  return { state: { ...state, stamina: state.stamina - GAME_RULES.dodgeStamina, dodging: true, reason: 'Nyra slips through the ash cloud.' }, accepted: true };
}

export function finishDodge(state) {
  return state.dodging ? { ...state, dodging: false } : state;
}

export function enemyPerceptionDistance(stealth) {
  return stealth ? GAME_RULES.stealthDetectionRadius : GAME_RULES.enemyDetectionRadius;
}
