// Best-effort English effect text → calculator buffs (W-Engine passives, 4pc sets, core, mindscapes).
// Every result is marked `auto: true` and shown in the UI with its source sentence and an on/off toggle,
// because free text can't be parsed perfectly. Plain module (no imports) so scripts can run it with Node directly.

type Stat = string;
export type AutoBuff = {
  stat: Stat;
  value: number;
  condition: string;
  stacks?: { max: number; default: number };
  appliesTo: string[] | "all";
  element?: string;
  scope: "self" | "team" | "enemy";
  inCombatOnly: boolean;
  auto: true;
};

const ELEMENTS: Record<string, string> = {
  physical: "physical", fire: "fire", ice: "ice", frost: "ice", electric: "electric", ether: "ether",
  wind: "wind", "auric ink": "ether", "honed edge": "physical", lumiflux: "lumiflux",
};
const SKILLS: [RegExp, string[]][] = [
  [/\bbasic attacks?\b/i, ["basic"]],
  [/\b(dash attacks?|dodge counters?)\b/i, ["dodge"]],
  [/\bex special attacks?\b/i, ["exSpecial"]],
  [/\b(?<!ex )special attacks?\b/i, ["special"]],
  [/\bchain attacks?\b/i, ["chain"]],
  [/\bultimates?\b/i, ["ultimate"]],
  [/\b(assist attacks?|assist follow-ups?|quick assists?)\b/i, ["assist"]],
];

// Order matters: first match wins for each "<subject> ... by N%" pair.
const RULES: { re: RegExp; stat: (m: RegExpMatchArray) => Stat | null; element?: (m: RegExpMatchArray) => string | undefined; pct?: boolean }[] = [
  { re: /ignores? (\d+(?:\.\d+)?)% of (?:the target's |the enemy's )?([a-z ]+?) ?RES/i, stat: () => "resIgnore", element: (m) => ELEMENTS[m[2].trim().toLowerCase()] },
  { re: /ignores? (\d+(?:\.\d+)?)% of (?:the target's |the enemy's )?DEF/i, stat: () => "defReduction" },
  { re: /PEN Ratio (?:increases |is increased )?by (\d+(?:\.\d+)?)%/i, stat: () => "penRatio" },
  { re: /CRIT Rate (?:against [\w ]{1,30}? )?(?:increases |is increased )?by (\d+(?:\.\d+)?)%/i, stat: () => "critRate" },
  { re: /\bDEF (?:increases |is increased )?by (?:an additional )?(\d+(?:\.\d+)?)%/i, stat: () => "defPct" },
  { re: /CRIT DMG (?:increases |is increased )?by (\d+(?:\.\d+)?)%/i, stat: () => "critDmg" },
  { re: /Sheer Force (?:increases |is increased )?by (\d+(?:\.\d+)?)(?!%)/i, stat: () => "sheerForce", pct: false },
  { re: /Sheer DMG (?:increases |is increased )?by (\d+(?:\.\d+)?)%/i, stat: () => "sheerDmgBonus" },
  { re: /Anomaly Proficiency (?:increases |is increased )?by (\d+(?:\.\d+)?)(?!%)/i, stat: () => "anomalyProficiency", pct: false },
  { re: /Anomaly Mastery (?:increases |is increased )?by (\d+(?:\.\d+)?)(?!%)\b/i, stat: () => "anomalyMastery", pct: false },
  { re: /Disorder DMG (?:[\w ]{0,30}? )?(?:increases |is increased )?by (\d+(?:\.\d+)?)%/i, stat: () => "disorderDmgBonus" },
  { re: /(?:Attribute )?Anomaly DMG (?:\w+ ){0,3}(?:increases |is increased )?by (\d+(?:\.\d+)?)%/i, stat: () => "anomalyDmgBonus" },
  { re: /Max HP (?:increases |is increased )?by (\d+(?:\.\d+)?)%|(\d+(?:\.\d+)?)% increased Max HP/i, stat: () => "hpPct" },
  { re: /(\d+(?:\.\d+)?)% increased DMG|DMG dealt to [\w ]{1,50}? increases by (\d+(?:\.\d+)?)%|DMG against [\w ]{1,40}? by (\d+(?:\.\d+)?)%/i, stat: () => "dmgBonus" },
  { re: /(?:takes?|taken) (\d+(?:\.\d+)?)% (?:more|increased) DMG|DMG taken (?:increases |is increased )?by (\d+(?:\.\d+)?)%/i, stat: () => "dmgTaken" },
  { re: /\b(Physical|Fire|Ice|Frost|Electric|Ether|Wind|Auric Ink|Honed Edge|Lumiflux) DMG(?: from [\w ,]{1,50}?)? (?:dealt )?(?:increases |is increased )?by (\d+(?:\.\d+)?)%/i, stat: () => "elementDmgBonus", element: (m) => ELEMENTS[m[1].toLowerCase()] },
  { re: /Increases (Physical|Fire|Ice|Frost|Electric|Ether|Wind) DMG by (\d+(?:\.\d+)?)%/i, stat: () => "elementDmgBonus", element: (m) => ELEMENTS[m[1].toLowerCase()] },
  { re: /increases? (CRIT Rate|CRIT DMG|ATK|PEN Ratio) of [\w ']{1,40}? by (\d+(?:\.\d+)?)%/i, stat: (m) => ({ "crit rate": "critRate", "crit dmg": "critDmg", atk: "atkPct", "pen ratio": "penRatio" })[m[1].toLowerCase()] ?? null },
  { re: /Increases? the DMG of [\w ,]+? by (\d+(?:\.\d+)?)%/i, stat: () => "dmgBonus" },
  { re: /DMG dealt by [\w ']{1,40}? increases by (\d+(?:\.\d+)?)%/i, stat: () => "dmgBonus" },
  // "grants an additional 10% CRIT Rate and 10% ATK" (value before the stat; not "100% of X's CRIT Rate")
  { re: /(?<!\bof |\bby )\b(\d+(?:\.\d+)?)% (CRIT Rate|CRIT DMG|ATK|PEN Ratio)\b(?! as)/i, stat: (m) => ({ "crit rate": "critRate", "crit dmg": "critDmg", atk: "atkPct", "pen ratio": "penRatio" })[m[2].toLowerCase()] ?? null },
  { re: /\bATK (?:increases |is increased )?by (\d+(?:\.\d+)?)%/i, stat: () => "atkPct" },
  { re: /Increases ATK by (\d+(?:\.\d+)?)%/i, stat: () => "atkPct" },
  { re: /\bATK (?:increases |is increased )?by (\d+(?:\.\d+)?)(?![\d.%])/i, stat: () => "atkFlat", pct: false },
  { re: /\bImpact (?:increases |is increased )?by (\d+(?:\.\d+)?)%/i, stat: () => "impactPct" },
  { re: /\bDMG (?:and Daze )?from [\w ,]{1,50}? increases? by (\d+(?:\.\d+)?)%/i, stat: () => "dmgBonus" },
  { re: /(?:deals?|dealing) (\d+(?:\.\d+)?)% (?:more|increased|additional) DMG(?! as)/i, stat: () => "dmgBonus" },
  { re: /\bDMG (?:dealt )?(?:increases |is increased |increase )?by (\d+(?:\.\d+)?)%/i, stat: () => "dmgBonus" },
  { re: /Increases (?:[\w -]+ )?DMG by (\d+(?:\.\d+)?)%/i, stat: () => "dmgBonus" },
];

const CONDITIONAL = /\b(when|whenever|upon|after|while|if|during|as long as|for \d+(?:\.\d+)?s|lasting|against|on hit|hitting|stack)/i;
const SKILL_NAMES = "(?:Basic Attacks?|Dash Attacks?|Dodge Counters?|EX Special Attacks?|Special Attacks?|Chain Attacks?|Ultimates?|Assist Attacks?|Assist Follow-Ups?|Quick Assists?)";
// A skill counts as the buff target only when it names the DMG ("Basic Attack DMG", "DMG of Basic Attack and Dash Attack").
const LIST = `${SKILL_NAMES}(?:(?:,| and| or)+ ${SKILL_NAMES})*`;
const TARGET = new RegExp(`${LIST} DMG|DMG (?:and Daze )?(?:of|from) ${LIST}`, "gi");

/** Normalise phrasings the rules don't cover into ones they do. */
function normalise(t: string) {
  return t
    .replace(/\n/g, " ")
    .replace(/(\d+(?:\.\d+)?)\/\d+(?:\.\d+)?%/g, "$1%") // "8/16%" → lower tier; the sentence keeps the condition
    .replace(/((?:[\w-]+ ){0,2}DMG) and ((?:[\w-]+ ){0,2}DMG) (?:increases?|are increased) by (\d+(?:\.\d+)?%)/gi, "$1 increases by $3 and $2 increases by $3");
}

/** Split text into sentences, keeping abbreviations like "Lv. +2" together. */
const sentences = (t: string) => normalise(t).split(/(?<=[.!?])\s+(?=[A-Z])/).map((s) => s.trim()).filter(Boolean);

export function extractBuffs(text: string): AutoBuff[] {
  const out: AutoBuff[] = [];
  let carryCondition = false; // "When X, ... Each stack ..." – later sentences inherit the condition
  let pendingStacks: AutoBuff[] = []; // "For each stack, ATK +4%." … "The effect can stack up to 3 times."
  for (const s of sentences(text)) {
    const before = out.length;
    // "this effect further increases by 5.5% … stacking up to 6 times" → extra stacks of the previous buff
    const further = s.match(/this (?:effect|bonus|buff) (?:further )?increases by (?:an additional )?(\d+(?:\.\d+)?)%/i);
    if (further && out.length) {
      const prev = out[out.length - 1];
      const max = Number(s.match(/up to (\d+) (?:times|stacks)/i)?.[1] ?? 1);
      out.push({ ...prev, value: Number(further[1]) / 100, condition: s, inCombatOnly: true, ...(max > 1 && { stacks: { max, default: max } }) });
      continue;
    }
    if (/\bas (?:additional )?DMG\b|% of (?:the equipper's |her |his |their )?(?:ATK|DEF|HP|Max HP) as/i.test(s)) continue; // extra hits, not buffs
    if (/\bLv\. ?\+\d/.test(s)) continue; // mindscape skill-level bonuses are handled by the calculator
    const conditional = CONDITIONAL.test(s) || carryCondition;
    carryCondition ||= /\b(when|whenever|upon|after)\b/i.test(s) && /stack/i.test(s);
    const stackM = s.match(/(?:stacking |stacks? )?up to (?:a maximum of )?(\d+) (?:times|stacks)|max(?:imum)? of (\d+) stacks/i);
    const perStack = /\beach (?:stack|point|1%)/i.test(s);
    const targets = [...s.matchAll(TARGET)].map((m) => m[0]).join(" ");
    const appliesTo = SKILLS.filter(([re]) => re.test(targets)).flatMap(([, t]) => t);
    const team = /\ball (?:squad members|agents|characters)'?/i.test(s);
    const enemyTarget = /all units' DMG against|DMG taken/i.test(s);
    const used: [number, number][] = [];
    const found: [number, AutoBuff][] = [];
    for (const rule of RULES) {
      const re = new RegExp(rule.re.source, "gi");
      for (const m of s.matchAll(re)) {
        const start = m.index ?? 0, end = start + m[0].length;
        if (used.some(([a, b]) => start < b && end > a)) continue; // a more specific rule already took this phrase
        const raw = m.slice(1).find((g) => g !== undefined && /^\d/.test(g));
        if (!raw) continue;
        const stat = rule.stat(m);
        if (!stat) continue;
        used.push([start, end]);
        const max = Number(stackM?.[1] ?? stackM?.[2]);
        const isPct = rule.pct !== false;
        found.push([start, {
          stat,
          value: isPct ? Number(raw) / 100 : Number(raw),
          condition: s,
          ...(max > 1 && (perStack || /stack/i.test(s)) && { stacks: { max, default: max } }),
          appliesTo: appliesTo.length && /dmgBonus|DmgBonus|^crit/.test(stat) ? [...new Set(appliesTo)] : "all",
          ...(rule.element?.(m) && { element: rule.element(m) }),
          scope: stat === "dmgTaken" || enemyTarget ? "enemy" : team ? "team" : "self",
          inCombatOnly: conditional,
          auto: true,
        }]);
      }
    }
    out.push(...found.sort((x, y) => x[0] - y[0]).map(([, b]) => b)); // keep text order
    const added = out.slice(before);
    const maxHere = Number(stackM?.[1] ?? stackM?.[2]);
    if (!added.length && maxHere > 1) for (const b of pendingStacks) b.stacks = { max: maxHere, default: maxHere };
    pendingStacks = perStack ? added.filter((b) => !b.stacks) : [];
  }
  return out;
}
