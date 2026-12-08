import { describe, expect, it } from "vitest";
import { extractBuffs } from "../src/lib/extract-buffs";

const pick = (t: string) => extractBuffs(t).map(({ stat, value, stacks, element, inCombatOnly, appliesTo }) => ({ stat, value, stacks, element, inCombatOnly, appliesTo }));

describe("extractBuffs", () => {
  it("static element + conditional generic DMG (Steel Cushion)", () => {
    expect(pick("Increases Physical DMG by 20%. The equipper's DMG increases by 25% when attacking the enemy from behind.")).toEqual([
      { stat: "elementDmgBonus", value: 0.2, element: "physical", inCombatOnly: false, appliesTo: "all", stacks: undefined },
      { stat: "dmgBonus", value: 0.25, inCombatOnly: true, appliesTo: "all", stacks: undefined, element: undefined },
    ]);
  });

  it("stacks carried from the trigger sentence (Cauldron of Clarity)", () => {
    const b = pick("When the equipper activates an EX Special Attack, they gain 1 stack of a buff. Each stack increases the equipper's DMG by 4%, up to 3 stacks, and lasting 20s. At 3 stacks, the equipper's CRIT Rate increases by 6.5%.");
    expect(b[0]).toMatchObject({ stat: "dmgBonus", value: 0.04, stacks: { max: 3, default: 3 }, inCombatOnly: true });
    expect(b[1]).toMatchObject({ stat: "critRate", value: 0.065, inCombatOnly: true });
  });

  it("CRIT DMG plus stacking element DMG (Hailstorm Shrine)", () => {
    const b = pick("CRIT DMG increases by 50%. When using an EX Special Attack or when any squad member applies an Attribute Anomaly to an enemy, the equipper's Ice DMG increases by 20%, stacking up to 2 times and lasting 15s.");
    expect(b[0]).toMatchObject({ stat: "critDmg", value: 0.5, inCombatOnly: false });
    expect(b[1]).toMatchObject({ stat: "elementDmgBonus", element: "ice", value: 0.2, stacks: { max: 2, default: 2 }, inCombatOnly: true });
  });

  it("skill-specific DMG and RES ignore", () => {
    expect(pick("Increases Basic Attack DMG by 20%.")[0]).toMatchObject({ stat: "dmgBonus", value: 0.2, appliesTo: ["basic"] });
    expect(pick("The equipper's DMG ignores 20% of the target's Physical RES.")[0]).toMatchObject({ stat: "resIgnore", value: 0.2, element: "physical" });
  });

  // Real 4pc texts that broke the first version (Fandom, 2026-11-29).
  it("trigger skills are not buff targets (King of the Summit, Swing Jazz)", () => {
    expect(pick("When the equipper is a Stun character and uses an EX Special Attack or Chain Attack, increases CRIT DMG of all squad members by 15%.")[0]).toMatchObject({ stat: "critDmg", appliesTo: "all" });
    expect(pick("Launching a Chain Attack or Ultimate increases all squad members' DMG by 15% for 12s.")[0]).toMatchObject({ stat: "dmgBonus", appliesTo: "all" });
  });

  it("two DMG types in one phrase (Chaos Jazz, Notes From the Chained)", () => {
    expect(pick("Fire DMG and Electric DMG increases by 15%.").map((b) => b.element)).toEqual(["fire", "electric"]);
    expect(pick("When the equipper triggers a Freeze effect, their All-Attribute Anomaly DMG and Disorder DMG increase by 16% for 30s.").map((b) => b.stat)).toEqual(["anomalyDmgBonus", "disorderDmgBonus"]);
  });

  it("tiered values, later stack sentences, 'further increases', 'DMG of X'", () => {
    expect(pick("When the equipper's initial DEF is at least 1,000/1,800, CRIT Rate increases by 8/16%.")[0]).toMatchObject({ stat: "critRate", value: 0.08 });
    expect(pick("For each stack, the equipper's ATK increases by 4%, and CRIT Rate increases by 4%. The effect can stack up to 3 times and lasts for 15s.").map((b) => b.stacks?.max)).toEqual([3, 3]);
    expect(pick("The equipper's CRIT DMG increases by 20%. When any character in the squad triggers Corruption's additional DMG, this effect further increases by 5.5% for 8s, stacking up to 6 times.")[1]).toMatchObject({ stat: "critDmg", value: 0.055, stacks: { max: 6 } });
    expect(pick("Increase the DMG of Basic Attack and Dash Attack by 20%.")[0]).toMatchObject({ stat: "dmgBonus", appliesTo: ["basic", "dodge"] });
    expect(pick("When the equipper is a Support character and uses an EX Special Attack or Ultimate, the DMG dealt by all squad members increases by 18% for 25s.")[0]).toMatchObject({ stat: "dmgBonus", value: 0.18, appliesTo: "all" });
  });

  it("'X DMG from <skills>' targets those skills (Drill Rig, The Restrained)", () => {
    expect(pick("When launching an EX Special Attack or Chain Attack, Electric DMG from Basic Attacks and Dash Attacks increases by 50% for 10s.")[0])
      .toMatchObject({ stat: "elementDmgBonus", element: "electric", value: 0.5, appliesTo: ["basic", "dodge"] });
    expect(pick("When an attack hits an enemy, DMG and Daze from Basic Attacks increase by 6% for 8s, stacking up to 5 times.")[0])
      .toMatchObject({ stat: "dmgBonus", value: 0.06, appliesTo: ["basic"], stacks: { max: 5 } });
  });

  it("skips extra-hit text and mindscape skill levels", () => {
    expect(pick("deal 600% of the equipper's DEF as additional DMG.")).toEqual([]);
    expect(pick("Basic Attack, Dodge, Assist, Special Attack, and Chain Attack Lv. +2")).toEqual([]);
  });
});
