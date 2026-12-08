import { describe, expect, it } from "vitest";
import mechanicsJson from "../data/mechanics.json";
import { Mechanics, type Buff } from "../src/lib/schema";
import * as M from "../src/lib/calc/multipliers";
import { computeStats } from "../src/lib/calc/stats";
import { calcHit, type CalcInput } from "../src/lib/calc/damage";

const mechanics = Mechanics.parse(mechanicsJson);

describe("multipliers", () => {
  it("def: equal DEF and level factor halves damage", () => expect(M.defMult(794, 794, 0, 0, 0)).toBe(0.5));
  it("def: PEN ratio > 100% and flat PEN can't push effective DEF below 0", () => {
    expect(M.defMult(794, 1000, 0, 1.2, 0)).toBe(1);
    expect(M.defMult(794, 100, 0, 0, 200)).toBe(1);
  });
  it("def: DEF reduction then PEN ratio, multiplicative", () =>
    expect(M.defMult(794, 1000, 0.2, 0.25, 0)).toBeCloseTo(794 / (794 + 600), 10));
  it("crit: rate clamps at 100%", () => expect(M.critMult(1.5, 1)).toEqual({ nonCrit: 1, crit: 2, expected: 2 }));
  it("crit: negative rate clamps at 0", () => expect(M.critMult(-0.1, 1).expected).toBe(1));
  it("res: negative RES gives > 1", () => {
    expect(M.resMult(-0.2, 0, 0)).toBeCloseTo(1.2);
    expect(M.resMult(0.2, 0.1, 0.1)).toBeCloseTo(1);
  });
  it("stun", () => {
    expect(M.stunMult(true, 1.5, 0.3)).toBeCloseTo(1.8);
    expect(M.stunMult(false, 1.5, 0.3)).toBe(1);
  });
  it("anomaly level multiplier, truncated to 4 decimals", () => {
    expect(M.anomalyLevelMult(1)).toBe(1);
    expect(M.anomalyLevelMult(60)).toBe(2);
    expect(M.anomalyLevelMult(30)).toBe(1.4915);
  });
  it("disorder (burn) by time passed", () => {
    const burn = mechanics.anomalies.burn.disorder;
    expect(M.disorderMultiplier(burn, 0)).toBeCloseTo(14.5);
    expect(M.disorderMultiplier(burn, 3.2)).toBeCloseTo(11);
    expect(M.disorderMultiplier(burn, 12)).toBeCloseTo(4.5);
  });
});

const buff = (b: Partial<Buff> & Pick<Buff, "stat" | "value">): Buff => ({ scope: "self", inCombatOnly: false, appliesTo: "all", ...b });

describe("stats", () => {
  const base = { hp: 8000, atk: 800, def: 600, impact: 90, critRate: 0.05, critDmg: 0.5, anomalyMastery: 90, anomalyProficiency: 90, penRatio: 0, energyRegen: 1.2 };
  const buffs = [buff({ stat: "atkPct", value: 0.3 }), buff({ stat: "atkFlat", value: 300 }), buff({ stat: "atkPct", value: 0.1, inCombatOnly: true })];

  it("panel vs combat ATK are separate layers", () => {
    expect(computeStats(base, 600, buffs, { inCombat: false }).atk).toBeCloseTo(2120);
    expect(computeStats(base, 600, buffs, { inCombat: true }).atk).toBeCloseTo(2332);
  });
  it("element / skill-type / stack filters", () => {
    const bs = [
      buff({ stat: "critRate", value: 0.1, element: "ice" }),
      buff({ stat: "critRate", value: 0.2, appliesTo: ["exSpecial"] }),
      buff({ stat: "critRate", value: 0.04, stacks: { max: 3, default: 3 } }),
    ];
    expect(computeStats(base, 0, bs, { inCombat: true, element: "fire" }).critRate).toBeCloseTo(0.17);
    expect(computeStats(base, 0, bs, { inCombat: true, element: "ice", skillType: "exSpecial" }).critRate).toBeCloseTo(0.47);
  });
});

describe("calcHit", () => {
  const input = (buffs: Buff[] = []): CalcInput => ({
    level: 60,
    base: { hp: 10000, atk: 1000, def: 600, impact: 90, critRate: 0.5, critDmg: 1, anomalyMastery: 0, anomalyProficiency: 100, penRatio: 0, energyRegen: 1 },
    wEngineAtk: 0,
    buffs,
    enemy: { level: 60, def: 794, res: {}, stunned: false, stunMultiplier: 1.5 },
    mechanics,
  });

  it("standard: hand-computed", () => {
    const r = calcHit({ type: "standard", element: "ice", mv: 1, scaling: "atk" }, input());
    expect(r.nonCrit).toBeCloseTo(500);
    expect(r.crit).toBeCloseTo(1000);
    expect(r.expected).toBeCloseTo(750);
  });
  it("anomaly: Assault at Lv60, AP 100, no crit", () => {
    const r = calcHit({ type: "anomaly", element: "physical", anomaly: "assault" }, input());
    expect(r.expected).toBeCloseTo(7130);
    expect(r.crit).toBe(r.nonCrit);
  });
  it("sheer: ignores DEF, separate Sheer DMG multiplier", () => {
    const r = calcHit({ type: "sheer", element: "ether", mv: 2 }, input([buff({ stat: "sheerForce", value: 200 }), buff({ stat: "sheerDmgBonus", value: 0.1 })]));
    expect(r.nonCrit).toBeCloseTo(1100);
    expect(r.expected).toBeCloseTo(1650);
  });
  it("unknown damage type throws", () => expect(() => calcHit({ type: "nope", element: "fire" }, input())).toThrow());
});
