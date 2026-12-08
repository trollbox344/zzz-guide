// Turns a calculator "build" (what the user picked) into stats and per-hit damage.
import { z } from "zod";
import { BuffStat, type Agent, type Buff, type DiscSet, type Mechanics, type WEngine } from "../schema";
import { calcHit, type CalcInput, type DamageResult, type Hit } from "./damage";
import { agentBaseStats, computeStats, wEngineStats, type ActiveBuff, type StatSheet } from "./stats";

export const SLOT_MAINS = {
  4: ["critRate", "critDmg", "atkPct", "hpPct", "defPct", "anomalyProficiency"],
  5: ["atkPct", "elementDmgBonus", "penRatio", "hpPct", "defPct"],
  6: ["atkPct", "anomalyMasteryPct", "impactPct", "energyRegenPct", "hpPct", "defPct"],
} as const satisfies Record<number, BuffStat[]>;

const int = (lo: number, hi: number, d: number) => z.number().int().min(lo).max(hi).catch(d);

/** Everything the user chose. Parsed from URL / localStorage, so every field falls back to a default. */
export const Build = z.object({
  agent: z.string().catch(""),
  level: int(1, 60, 60),
  promotion: int(0, 5, 5),
  core: int(0, 6, 6),
  skillLevel: int(1, 16, 12),
  mindscape: int(0, 6, 0),
  toggles: z.record(z.string(), z.boolean()).catch({}), // effect id → on/off (unset = default)
  stacks: z.record(z.string(), z.number().int().min(0).max(99)).catch({}), // effect id → active stacks
  wEngine: z.string().catch(""),
  wLevel: int(0, 60, 60),
  wMod: int(0, 5, 5),
  wOverclock: int(1, 5, 1), // 정제 단계: only selects which passive text is shown (passives aren't buffs yet)
  set4: z.string().catch(""),
  set2: z.string().catch(""),
  main4: z.enum(SLOT_MAINS[4]).catch("critRate"),
  main5: z.enum(SLOT_MAINS[5]).catch("atkPct"),
  main6: z.enum(SLOT_MAINS[6]).catch("atkPct"),
  subs: z.partialRecord(BuffStat, z.number().int().min(0).max(60)).catch({}), // number of sub-stat rolls
  extra: z.array(z.object({ stat: BuffStat, value: z.number(), inCombatOnly: z.boolean() })).max(30).catch([]),
  enemy: z.object({
    level: int(1, 100, 60),
    def: z.number().min(0).catch(794),
    res: z.number().min(-2).max(2).catch(0),
    stunned: z.boolean().catch(false),
    stunMultiplier: z.number().min(1).max(5).catch(1.5),
  }).catch({ level: 60, def: 794, res: 0, stunned: false, stunMultiplier: 1.5 }),
});
export type Build = z.infer<typeof Build>;

export type CalcData = {
  agent: Pick<Agent, "id" | "attribute" | "specialty" | "stats" | "skills"> & {
    coreSkill: { levels: { effects: Buff[] }[] };
    mindscapes: { rank: number; effects: Buff[] }[];
  };
  wEngine?: Pick<WEngine, "rarity" | "mainStat" | "subStat"> & { passive: { effects: Buff[] }[] };
  discs: (Pick<DiscSet, "id" | "twoPiece"> & { fourPiece?: { effects: Buff[] } })[];
  mechanics: Mechanics;
};

const buff = (stat: BuffStat, value: number, inCombatOnly = false): Buff => ({ stat, value, inCombatOnly, scope: "self", appliesTo: "all" });

export type Effect = { id: string; source: string; buff: Buff; on: boolean; stacks?: number };

const SPECIALTY_WORD: Record<string, string> = { attack: "Attack", stun: "Stun", anomaly: "Anomaly", support: "Support", defense: "Defense", rupture: "Rupture", armorer: "Armorer" };
const ATTRIBUTE_WORD: Record<string, string> = { physical: "Physical", fire: "Fire", ice: "Ice", electric: "Electric", ether: "Ether", wind: "Wind", lumiflux: "Lumiflux" };

/** Off by default when the text gates on another specialty / attribute ("When the equipper is a Support character"). */
function gatedOut(text: string, d: CalcData) {
  const role = text.match(/equipper is an? (\w+) (?:character|attribute)/i)?.[1];
  if (!role) return false;
  return role !== SPECIALTY_WORD[d.agent.specialty] && role !== ATTRIBUTE_WORD[d.agent.attribute];
}

/** Conditional effects from W-Engine passive, 4pc set, core passive and mindscapes, with the user's toggles applied. */
export function effects(b: Build, d: CalcData): Effect[] {
  const groups: [string, string, Buff[] | undefined][] = [
    ["w", "W-엔진", d.wEngine?.passive[b.wOverclock - 1]?.effects],
    ["d4", "4세트", d.discs.find((x) => x.id === b.set4)?.fourPiece?.effects],
    ["core", "코어 패시브", d.agent.coreSkill.levels[b.core]?.effects],
    ...d.agent.mindscapes.filter((m) => m.rank <= b.mindscape).map((m): [string, string, Buff[]] => [`m${m.rank}`, `영화 ${m.rank}`, m.effects]),
  ];
  return groups.flatMap(([prefix, source, list]) =>
    (list ?? []).map((x, i) => {
      const id = `${prefix}:${i}`;
      return {
        id, source, buff: x,
        // Core / mindscape text is usually tied to one specific move, so those start off; gear effects start on.
        on: b.toggles[id] ?? ((prefix === "w" || prefix === "d4") && !gatedOut(x.condition ?? "", d)),
        ...(x.stacks && { stacks: Math.min(b.stacks[id] ?? x.stacks.default, x.stacks.max) }),
      };
    }),
  );
}

/** Mindscape 3 and 5 each raise skill levels by 2 (Fandom / Enka docs). */
export const effectiveSkillLevel = (b: Build) => Math.min(16, b.skillLevel + (b.mindscape >= 5 ? 4 : b.mindscape >= 3 ? 2 : 0));

/** All static + manual buffs for the build, and the base-stat inputs. */
export function buildInput(b: Build, d: CalcData): CalcInput {
  const { base, coreBuffs } = agentBaseStats(d.agent.stats, b.level, b.promotion, b.core);
  const buffs: ActiveBuff[] = [...coreBuffs];
  let wEngineAtk = 0;
  if (d.wEngine) {
    const w = wEngineStats(d.wEngine as WEngine, b.wLevel, b.wMod, d.mechanics);
    if (w.main.stat === "atk") wEngineAtk = w.main.value;
    else base.def += w.main.value; // Armorer W-Engines add base DEF
    buffs.push(buff(w.sub.stat, w.sub.value));
  }
  const { mainMax, subRoll } = d.mechanics.disc;
  for (const stat of ["hpFlat", "atkFlat", "defFlat", b.main4, b.main5, b.main6] as BuffStat[]) {
    // Slot 5 attribute DMG disc is always the agent's own attribute.
    buffs.push({ ...buff(stat, mainMax[stat] ?? 0), ...(stat === "elementDmgBonus" && { element: d.agent.attribute }) });
  }
  for (const [stat, n] of Object.entries(b.subs) as [BuffStat, number][]) if (n) buffs.push(buff(stat, (subRoll[stat] ?? 0) * n));
  const sets = [b.set4, b.set2].filter(Boolean);
  for (const s of sets) buffs.push(...(d.discs.find((x) => x.id === s)?.twoPiece ?? []));
  for (const e of b.extra) buffs.push(buff(e.stat, e.value, e.inCombatOnly));
  for (const e of effects(b, d)) if (e.on) buffs.push({ ...e.buff, ...(e.stacks !== undefined && { stacksActive: e.stacks }) });
  return {
    level: b.level,
    base,
    wEngineAtk,
    buffs,
    enemy: { level: b.enemy.level, def: b.enemy.def, res: { [d.agent.attribute]: b.enemy.res }, stunned: b.enemy.stunned, stunMultiplier: b.enemy.stunMultiplier },
    mechanics: d.mechanics,
  };
}

export type Row = { key: string; skill: string; skillType: string; label: string; mv: number; hit: Hit; result: DamageResult };

const ANOMALY_BY_ATTRIBUTE: Record<string, string> = { physical: "assault", fire: "burn", ice: "shatter", electric: "shock", ether: "corruption" };

/** One row per skill multiplier at the build's skill level (+ the agent's attribute anomaly for Anomaly agents). */
export function damageRows(b: Build, d: CalcData, input = buildInput(b, d)): Row[] {
  const rows: Row[] = [];
  const type = d.agent.specialty === "rupture" ? "sheer" : "standard";
  for (const s of d.agent.skills) {
    const lv = s.levels[Math.min(effectiveSkillLevel(b), s.levels.length) - 1];
    for (const m of lv?.multipliers ?? []) {
      const hit: Hit = { type, element: m.element, skillType: s.type, mv: m.dmgPct / 100, scaling: m.scaling === "anomalyProficiency" ? "atk" : m.scaling };
      rows.push({ key: `${s.id}:${m.label}`, skill: s.name, skillType: s.type, label: m.label, mv: m.dmgPct, hit, result: calcHit(hit, input) });
    }
  }
  const anomaly = ANOMALY_BY_ATTRIBUTE[d.agent.attribute];
  if (anomaly && d.mechanics.anomalies[anomaly]) {
    const hit: Hit = { type: "anomaly", element: d.agent.attribute, anomaly };
    rows.push({ key: `anomaly:${anomaly}`, skill: "속성 이상", skillType: "anomaly", label: anomaly, mv: d.mechanics.anomalies[anomaly].multiplier * 100, hit, result: calcHit(hit, input) });
  }
  return rows;
}

export function stats(b: Build, d: CalcData, inCombat: boolean): StatSheet {
  const i = buildInput(b, d);
  return computeStats(i.base, i.wEngineAtk, i.buffs, { inCombat, element: d.agent.attribute }, d.mechanics.sheer.atkToSheer);
}

/** Expected-damage gain of one extra sub-stat roll on `hit`, best first. */
export function subStatValue(b: Build, d: CalcData, hit: Hit) {
  const before = calcHit(hit, buildInput(b, d)).expected;
  return (Object.keys(d.mechanics.disc.subRoll) as BuffStat[])
    .map((stat) => {
      const after = calcHit(hit, buildInput({ ...b, subs: { ...b.subs, [stat]: (b.subs[stat] ?? 0) + 1 } }, d)).expected;
      return { stat, gain: before ? after / before - 1 : 0 };
    })
    .sort((x, y) => y.gain - x.gain);
}
