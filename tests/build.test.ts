import { describe, expect, it } from "vitest";
import { loadAgents, loadDiscs, loadMechanics, loadWEngines } from "../src/lib/data";
import { Build, buildInput, damageRows, effectiveSkillLevel, effects, stats, subStatValue, type CalcData } from "../src/lib/calc/build";

const agents = loadAgents(), engines = loadWEngines(), discs = loadDiscs(), mechanics = loadMechanics();
const data = (agentId: string, wId?: string): CalcData => ({
  agent: agents.find((a) => a.id === agentId)!,
  wEngine: engines.find((w) => w.id === wId),
  discs,
  mechanics,
});

describe("build", () => {
  it("garbage input falls back to defaults (URL is untrusted)", () => {
    const b = Build.parse({ level: 999, main4: "nope", subs: "x", enemy: null });
    expect(b.level).toBe(60);
    expect(b.main4).toBe("critRate");
    expect(b.subs).toEqual({});
    expect(b.enemy.def).toBe(794);
  });

  it("adds W-Engine, disc mains and sub rolls to panel stats", () => {
    const b = Build.parse({ agent: "miyabi", core: 0, wEngine: "steel-cushion", subs: { critRate: 2 } });
    const d = data("miyabi", "steel-cushion");
    const s = stats(b, d, false);
    // 805 agent + 684 W-Engine base ATK, +316 flat ATK disc; slot 5 and 6 default to ATK% 30% each.
    expect(s.atk).toBeCloseTo((805 + 684) * 1.6 + 316);
    // 5% base + 24% W-Engine sub + 24% slot 4 + 2 × 2.4% rolls
    expect(s.critRate).toBeCloseTo(0.05 + 0.24 + 0.24 + 0.048);
  });

  it("every agent produces finite damage rows", () => {
    for (const a of agents) {
      const b = Build.parse({ agent: a.id });
      const rows = damageRows(b, data(a.id));
      expect(rows.length, a.id).toBeGreaterThan(0);
      for (const r of rows) expect(Number.isFinite(r.result.expected), `${a.id} ${r.key}`).toBe(true);
    }
  });

  it("effects: auto buffs apply, can be toggled, and role-gated sets start off", () => {
    const d = data("ellen", "steel-cushion");
    const base = Build.parse({ agent: "ellen", wEngine: "steel-cushion", set4: "moonlight-lullaby" });
    const list = effects(base, d);
    const w = list.find((e) => e.source === "W-엔진" && e.buff.stat === "dmgBonus")!;
    expect(w.on).toBe(true);
    // Moonlight Lullaby only works on Support agents; Ellen is Attack.
    expect(list.filter((e) => e.source === "4세트").every((e) => !e.on)).toBe(true);
    const hit = damageRows(base, d)[0];
    const off = damageRows({ ...base, toggles: { [w.id]: false } }, d)[0];
    expect(hit.result.expected / off.result.expected).toBeCloseTo((1 + 0.25) / 1, 2); // Ellen has no other generic DMG% here
  });

  it("mindscape 3 / 5 raise skill level by 2 / 4, capped at 16", () => {
    expect(effectiveSkillLevel(Build.parse({ skillLevel: 12, mindscape: 3 }))).toBe(14);
    expect(effectiveSkillLevel(Build.parse({ skillLevel: 14, mindscape: 6 }))).toBe(16);
  });

  it("sub-stat ranking: with 0% crit rate set, CRIT Rate beats flat DEF", () => {
    const b = Build.parse({ agent: "miyabi", main4: "atkPct" });
    const d = data("miyabi");
    const hit = damageRows(b, d)[0].hit;
    const rank = subStatValue(b, d, hit).map((x) => x.stat);
    expect(rank.indexOf("critRate")).toBeLessThan(rank.indexOf("defFlat"));
    expect(buildInput(b, d).buffs.length).toBeGreaterThan(0);
  });
});
