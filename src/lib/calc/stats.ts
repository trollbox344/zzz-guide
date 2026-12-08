import { STAT_KEYS, type Agent, type Attribute, type Buff, type BuffStat, type Mechanics, type SkillType, type WEngine } from "../schema";

const INT_STATS = new Set(["hp", "atk", "def", "impact", "anomalyMastery", "anomalyProficiency"]);

/**
 * Agent base stats at level / promotion (0..5) / core step (0..6), Enka formula:
 * base + growth×(level−1) + promotion + core, integer stats floored.
 * Source: https://github.com/EnkaNetwork/API-docs/blob/master/docs/zzz/api.md#formulas
 */
export function agentBaseStats(stats: Agent["stats"], level: number, promotion: number, core: number) {
  const out = {} as BaseStats;
  const p = stats.promotion[promotion], c = stats.core[core];
  for (const k of STAT_KEYS) {
    const v = stats.base[k] + (stats.growth[k] ?? 0) * (level - 1) + (p[k] ?? 0) + (c[k] ?? 0);
    out[k] = INT_STATS.has(k) ? Math.floor(v) : v;
  }
  const coreBuffs: Buff[] = (["hpPct", "atkPct"] as const)
    .filter((k) => c[k])
    .map((k) => ({ stat: k, value: c[k]!, scope: "self", inCombatOnly: false, appliesTo: "all" }));
  return { base: out, coreBuffs };
}

/** W-Engine main/sub stat at level (0..60) and modification (0..5). Source: same Enka formulas section. */
export function wEngineStats(w: WEngine, level: number, modification: number, m: Mechanics) {
  const lv = m.weaponLevel[w.rarity][level], st = m.weaponStar[w.rarity][modification];
  return {
    main: { stat: w.mainStat.stat, value: Math.floor(w.mainStat.value * (1 + lv / 1e4 + st.main / 1e4)) },
    sub: { stat: w.subStat.stat, value: w.subStat.value * (1 + st.sub / 1e4) },
  };
}

export type BaseStats = {
  hp: number; atk: number; def: number; impact: number;
  critRate: number; critDmg: number; anomalyMastery: number; anomalyProficiency: number;
  penRatio: number; energyRegen: number;
};

/** A buff the user switched on, with the stack count currently chosen in the UI. */
export type ActiveBuff = Buff & { stacksActive?: number };

export type BuffFilter = { inCombat: boolean; skillType?: SkillType; element?: Attribute };

export type Totals = Record<BuffStat, number>;

const applies = (b: ActiveBuff, f: BuffFilter) =>
  (f.inCombat || !b.inCombatOnly) &&
  (b.appliesTo === "all" || (f.skillType !== undefined && b.appliesTo.includes(f.skillType))) &&
  (!b.element || b.element === f.element);

/** Sum buff values per stat; stacking buffs multiply by active (or default) stacks. */
export function sumBuffs(buffs: ActiveBuff[], f: BuffFilter): Totals {
  const t = {} as Totals;
  for (const b of buffs) {
    if (!applies(b, f)) continue;
    const n = b.stacks ? (b.stacksActive ?? b.stacks.default) : 1;
    t[b.stat] = (t[b.stat] ?? 0) + b.value * n;
  }
  return new Proxy(t, { get: (o, k) => (o as Record<string | symbol, number>)[k] ?? 0 });
}

export type StatSheet = BaseStats & { penFlat: number; sheerForce: number };

/**
 * Panel stats = (agent base + W-Engine base) × (1 + Σ%) + Σflat, using non-combat buffs.
 * Combat stats = panel × (1 + combat Σ%) + combat Σflat, following arkkus' "Final ATK%" layer.
 * shortcut: assumes every in-combat %ATK is a "final" multiplier on panel ATK; verify per buff in step 3.
 */
export function computeStats(base: BaseStats, wEngineAtk: number, buffs: ActiveBuff[], f: BuffFilter, atkToSheer = 0.3): StatSheet {
  const s = sumBuffs(buffs, { ...f, inCombat: false });
  const c = f.inCombat ? sumBuffs(buffs.filter((b) => b.inCombatOnly), f) : sumBuffs([], f);
  const layer = (b: number, pct: BuffStat, flat: BuffStat | null) => {
    const panel = b * (1 + s[pct]) + (flat ? s[flat] : 0);
    return panel * (1 + c[pct]) + (flat ? c[flat] : 0);
  };
  const atk = layer(base.atk + wEngineAtk, "atkPct", "atkFlat");
  const all = (k: BuffStat) => s[k] + c[k];
  return {
    hp: layer(base.hp, "hpPct", "hpFlat"),
    atk,
    def: layer(base.def, "defPct", "defFlat"),
    impact: layer(base.impact, "impactPct", "impactFlat"),
    critRate: base.critRate + all("critRate"),
    critDmg: base.critDmg + all("critDmg"),
    anomalyMastery: layer(base.anomalyMastery, "anomalyMasteryPct", "anomalyMastery"),
    anomalyProficiency: base.anomalyProficiency + all("anomalyProficiency"),
    penRatio: base.penRatio + all("penRatio"),
    penFlat: all("penFlat"),
    energyRegen: base.energyRegen + all("energyRegen"),
    // Flat Sheer Force includes agent-specific conversions (e.g. HP→Sheer core passives), supplied as buffs.
    sheerForce: atk * atkToSheer + all("sheerForce"),
  };
}
