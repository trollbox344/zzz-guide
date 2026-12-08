// Each damage term as a pure function.
// Source: https://zenless-zone-zero.fandom.com/wiki/Damage (read 2026-11-28)
//         https://gist.github.com/Thereallo1026/b9caf4eb58405db2f79fc4b99d411baf (arkkus)

export const clamp = (v: number, lo: number, hi: number) => Math.min(Math.max(v, lo), hi);

/** 1 + ΣDMG% (all additive). */
export const dmgBonusMult = (totalDmgBonus: number) => 1 + totalDmgBonus;

/** Crit term. CRIT Rate is clamped to [0, 1]. */
export function critMult(critRate: number, critDmg: number) {
  const rate = clamp(critRate, 0, 1);
  return { nonCrit: 1, crit: 1 + critDmg, expected: 1 + rate * critDmg };
}

/**
 * LevelFactor / (LevelFactor + max(DEF × (1 − DEF reduction) × (1 − PEN Ratio) − PEN, 0)).
 * DEF reduction placement follows the task spec; the wiki formula has no DEF-reduction term.
 */
export function defMult(levelFactor: number, enemyDef: number, defReduction: number, penRatio: number, penFlat: number) {
  const effDef = Math.max(enemyDef * (1 - clamp(defReduction, 0, 1)) * (1 - clamp(penRatio, 0, 1)) - penFlat, 0);
  return levelFactor / (levelFactor + effDef);
}

/** 1 − RES + RES reduction + RES ignore. Not clamped: negative RES legitimately exceeds 1. */
export const resMult = (res: number, resReduction: number, resIgnore: number) => 1 - res + resReduction + resIgnore;

/** 1 + DMG taken increase − DMG taken reduction. */
export const dmgTakenMult = (dmgTaken: number) => 1 + dmgTaken;

/** Stunned: enemy's stun multiplier (often 1.5) + bonus; otherwise 1. */
export const stunMult = (stunned: boolean, enemyStunMult: number, bonus: number) => (stunned ? enemyStunMult + bonus : 1);

/** AP × 0.01. */
export const anomalyProficiencyMult = (ap: number) => ap * 0.01;

/** 1 + (Level − 1)/59, truncated to 4 decimals per wiki. */
export const anomalyLevelMult = (level: number) => Math.trunc((1 + (level - 1) / 59) * 1e4) / 1e4;

/** Disorder MV = base + floor((10 − T) × stepsPerSec) × perStep, T = seconds since previous anomaly applied. */
export function disorderMultiplier(d: { base: number; perStep: number; stepsPerSec: number }, timePassed: number) {
  return d.base + Math.floor((10 - clamp(timePassed, 0, 10)) * d.stepsPerSec) * d.perStep;
}
