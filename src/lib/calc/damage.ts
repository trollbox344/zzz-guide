import type { Attribute, Mechanics, SkillType } from "../schema";
import * as M from "./multipliers";
import { computeStats, sumBuffs, type ActiveBuff, type BaseStats, type StatSheet, type Totals } from "./stats";

export type Enemy = {
  level: number;
  def: number;
  res: Partial<Record<Attribute, number>>;
  stunned: boolean;
  stunMultiplier: number; // shown under the enemy's Daze bar; 1.5 is the common default
};

export type Hit = {
  type: string; // key into the strategy registry: "standard" | "anomaly" | "disorder" | "sheer" | ...
  element: Attribute;
  skillType?: SkillType;
  mv?: number; // skill multiplier as a fraction (250% → 2.5)
  scaling?: "atk" | "hp" | "def" | "sheer";
  anomaly?: string; // key in mechanics.anomalies (anomaly: the anomaly; disorder: the one being replaced)
  timePassed?: number; // disorder only
};

export type CalcInput = {
  level: number;
  base: BaseStats;
  wEngineAtk: number;
  buffs: ActiveBuff[];
  enemy: Enemy;
  mechanics: Mechanics;
};

export type Term = { name: string; value: number };
export type DamageResult = { nonCrit: number; crit: number; expected: number; terms: Term[] };

type Ctx = { hit: Hit; input: CalcInput; stats: StatSheet; t: Totals };
export type DamageCalculator = (ctx: Ctx) => DamageResult;

const registry = new Map<string, DamageCalculator>();
/** New damage mechanics register here instead of editing existing calculators. */
export const registerDamageType = (type: string, fn: DamageCalculator) => void registry.set(type, fn);

export function calcHit(hit: Hit, input: CalcInput): DamageResult {
  const fn = registry.get(hit.type);
  if (!fn) throw new Error(`Unknown damage type: ${hit.type}`);
  const f = { inCombat: true, skillType: hit.skillType, element: hit.element };
  const stats = computeStats(input.base, input.wEngineAtk, input.buffs, f, input.mechanics.sheer.atkToSheer);
  return fn({ hit, input, stats, t: sumBuffs(input.buffs, f) });
}

const levelFactor = (m: Mechanics, lvl: number) => m.levelFactor[M.clamp(lvl, 1, 60) - 1];

/** Terms shared by every damage type except the ones a mechanic explicitly skips. */
function targetTerms({ hit, input, stats, t }: Ctx, opts: { def: boolean }): Term[] {
  const e = input.enemy;
  const terms: Term[] = [];
  if (opts.def)
    terms.push({ name: "방어 계수", value: M.defMult(levelFactor(input.mechanics, input.level), e.def, t.defReduction, stats.penRatio, stats.penFlat) });
  terms.push(
    { name: "저항 계수", value: M.resMult(e.res[hit.element] ?? 0, t.resReduction, t.resIgnore) },
    { name: "받는 피해 계수", value: M.dmgTakenMult(t.dmgTaken) },
    { name: "그로기 계수", value: M.stunMult(e.stunned, e.stunMultiplier, t.stunDmgMultiplier) },
  );
  return terms;
}

const product = (terms: Term[]) => terms.reduce((p, x) => p * x.value, 1);

function withCrit(terms: Term[], critRate: number, critDmg: number): DamageResult {
  const c = M.critMult(critRate, critDmg);
  const p = product(terms);
  return { nonCrit: p, crit: p * c.crit, expected: p * c.expected, terms: [...terms, { name: "치명타 계수(기댓값)", value: c.expected }] };
}

const noCrit = (terms: Term[]): DamageResult => {
  const p = product(terms);
  return { nonCrit: p, crit: p, expected: p, terms };
};

function need<T>(v: T | undefined, what: string): T {
  if (v === undefined) throw new Error(`Hit is missing ${what}`);
  return v;
}

registerDamageType("standard", (ctx) => {
  const { hit, stats, t } = ctx;
  const s = need(hit.scaling, "scaling");
  const scaleStat = stats[s === "sheer" ? "sheerForce" : s];
  return withCrit(
    [
      { name: "기본 데미지", value: need(hit.mv, "mv") * scaleStat },
      { name: "피해 보너스 계수", value: M.dmgBonusMult(t.dmgBonus + t.elementDmgBonus) },
      ...targetTerms(ctx, { def: true }),
    ],
    stats.critRate,
    stats.critDmg,
  );
});

function anomalyTerms(ctx: Ctx, mv: number, extraBonus: number): Term[] {
  const { input, stats, t } = ctx;
  return [
    { name: "이상 기본 데미지", value: mv * stats.atk },
    { name: "이상 숙련 계수", value: M.anomalyProficiencyMult(stats.anomalyProficiency) },
    { name: "이상 레벨 계수", value: M.anomalyLevelMult(input.level) },
    { name: "피해 보너스 계수", value: M.dmgBonusMult(t.dmgBonus + t.elementDmgBonus + t.anomalyDmgBonus + extraBonus) },
    ...targetTerms(ctx, { def: true }),
  ];
}

const anomalyDef = (ctx: Ctx) => {
  const key = need(ctx.hit.anomaly, "anomaly");
  const a = ctx.input.mechanics.anomalies[key];
  if (!a) throw new Error(`Unknown anomaly: ${key}`);
  return a;
};

/** One proc of the anomaly (e.g. a single Burn tick). Anomalies cannot crit. */
registerDamageType("anomaly", (ctx) => noCrit(anomalyTerms(ctx, anomalyDef(ctx).multiplier, 0)));

registerDamageType("disorder", (ctx) =>
  noCrit(anomalyTerms(ctx, M.disorderMultiplier(anomalyDef(ctx).disorder, need(ctx.hit.timePassed, "timePassed")), ctx.t.disorderDmgBonus)),
);

/**
 * Sheer (Rupture): Sheer Force × MV, ignores DEF/PEN; Sheer DMG bonus is a separate multiplier.
 * Source: https://zenless-zone-zero.fandom.com/wiki/Sheer_Force; crit/stun terms per Talk:Damage (unverified).
 */
registerDamageType("sheer", (ctx) => {
  const { hit, stats, t } = ctx;
  return withCrit(
    [
      { name: "기본 데미지", value: need(hit.mv, "mv") * stats.sheerForce },
      { name: "피해 보너스 계수", value: M.dmgBonusMult(t.dmgBonus + t.elementDmgBonus) },
      { name: "관입 피해 계수", value: 1 + t.sheerDmgBonus },
      ...targetTerms(ctx, { def: false }),
    ],
    stats.critRate,
    stats.critDmg,
  );
});
