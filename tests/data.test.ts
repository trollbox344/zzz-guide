import { describe, expect, it } from "vitest";
import { loadAgents, loadBuilds, loadDiscs, loadMechanics, loadWEngineKo, loadWEngines } from "../src/lib/data";
import { agentBaseStats, wEngineStats } from "../src/lib/calc/stats";

// shortcut: agents whose wiki page / guide is still "upcoming" (no skills or builds yet); remove once the import fills them.
const PENDING = new Set(["kafka"]);

describe("data files", () => {
  const agents = loadAgents(), engines = loadWEngines(), discs = loadDiscs(), m = loadMechanics();

  it("all files pass Zod and ids are unique", () => {
    expect(agents.length).toBeGreaterThanOrEqual(62);
    expect(engines.length).toBeGreaterThanOrEqual(103);
    expect(discs.length).toBeGreaterThanOrEqual(30);
    for (const list of [agents, engines, discs]) expect(new Set(list.map((x) => x.id)).size).toBe(list.length);
  });

  it("Fandom import: every agent has skills with Lv1-16 multipliers and 6 mindscapes", () => {
    for (const a of agents.filter((x) => !PENDING.has(x.id))) {
      expect(a.skills.some((s) => s.levels.length === 16 && s.levels[0].multipliers.length), a.id).toBe(true);
      expect(a.mindscapes, a.id).toHaveLength(6);
    }
    for (const w of engines) expect(w.passive, w.id).toHaveLength(5);
    for (const d of discs) expect(d.fourPiece?.description, d.id).toBeTruthy();
  });

  // Values from https://zenless-zone-zero.fandom.com/wiki/Hoshimi_Miyabi skill table (read 2026-11-29).
  it("Miyabi Basic Attack: Kazahana 1st hit is 26.9% at Lv1 and 64.4% at Lv16", () => {
    const s = agents.find((x) => x.id === "miyabi")!.skills.find((x) => x.name === "Basic Attack: Kazahana")!;
    expect(s.levels[0].multipliers[0]).toMatchObject({ label: "1st-Hit", dmgPct: 26.9, dazePct: 13.5 });
    expect(s.levels[15].multipliers[0].dmgPct).toBe(64.4);
  });

  // Korean may add counters like "1회", so only require that no English number is lost or changed.
  it("Korean W-Engine text: every level exists and keeps every English number", () => {
    const ko = loadWEngineKo();
    const nums = (s: string): string[] => s.replace(/(\d),(\d)(?!\d)/g, "$1.$2").match(/\d+(?:\.\d+)?/g) ?? [];
    for (const w of engines) {
      expect(ko[w.id], w.id).toHaveLength(w.passive.length);
      w.passive.forEach((p, i) => {
        const left = nums(ko[w.id][i] ?? "");
        const lost = nums(p.description).filter((n) => {
          const at = left.indexOf(n);
          if (at < 0) return true;
          left.splice(at, 1);
          return false;
        });
        expect(lost, `${w.id} OC${i + 1}`).toEqual([]);
      });
    }
  });

  it("recommended builds: one per agent, pointing at existing disc sets and agents", () => {
    const builds = loadBuilds(), discIds = new Set(discs.map((d) => d.id)), agentIds = new Set(agents.map((a) => a.id));
    expect(new Set(builds.map((b) => b.agentId))).toEqual(agentIds);
    for (const b of builds) {
      for (const d of b.discSets) for (const id of [d.fourPc, ...d.twoPc]) expect(discIds, `${b.agentId} ${id}`).toContain(id);
      for (const t of b.teams) for (const id of [...t.members, ...(t.alternatives ?? []).flat()]) expect(agentIds, `${b.agentId} team ${id}`).toContain(id);
      if (PENDING.has(b.agentId)) continue;
      expect(b.discSets.length, b.agentId).toBeGreaterThan(0);
      expect(b.teams.length, b.agentId).toBeGreaterThan(0);
      expect(b.mainStats.slot4.length * b.mainStats.slot5.length * b.mainStats.slot6.length, b.agentId).toBeGreaterThan(0);
    }
  });

  it("signature W-Engines point at existing agents", () => {
    const ids = new Set(agents.map((a) => a.id));
    for (const w of engines) if (w.signatureFor) expect(ids, w.id).toContain(w.signatureFor);
  });

  it("Steel Cushion Lv60 / modification 5 matches Enka's worked example (684 ATK, 24% CRIT Rate)", () => {
    const w = engines.find((x) => x.gameId === 14102)!;
    const s = wEngineStats(w, 60, 5, m);
    expect(s.main.value).toBe(684);
    expect(s.sub.value).toBeCloseTo(0.24);
  });

  // Expected values from https://zenless-zone-zero.fandom.com/wiki/Hoshimi_Miyabi promotion table (read 2026-11-28).
  it.each([
    [40, 3, [5152, 562, 407]],
    [40, 4, [5576, 607, 441]],
    [60, 5, [7673, 805, 606]],
  ])("Miyabi Lv%i promotion %i matches the wiki", (lv, p, [hp, atk, def]) => {
    const a = agents.find((x) => x.id === "miyabi")!;
    const s = agentBaseStats(a.stats, lv, p, 0).base;
    expect([s.hp, s.atk, s.def]).toEqual([hp, atk, def]);
  });
});
