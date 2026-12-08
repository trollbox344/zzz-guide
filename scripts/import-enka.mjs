// Imports every released agent / W-Engine / Drive Disc set from Enka.Network's parsed game data.
// Usage: node scripts/import-enka.mjs
// Re-runs only overwrite generated fields; hand-written fields (skills, builds, 4pc ...) are kept.
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";

const ENKA = "https://raw.githubusercontent.com/EnkaNetwork/API-docs/master/store/zzz";
const MERO = "https://git.mero.moe/dimbreath/ZenlessData/raw/branch/master/FileCfg";
const ROOT = path.resolve(import.meta.dirname, "..", "data");
const today = new Date().toISOString().slice(0, 10);

async function get(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${r.status} ${url}`);
  return r.json();
}

// Enka property id → [our stat key, divisor]. Percent stats are stored ×10000 in game data.
const BASE = { 11101: ["hp", 1], 12101: ["atk", 1], 13101: ["def", 1], 12201: ["impact", 1], 20101: ["critRate", 1e4], 21101: ["critDmg", 1e4], 23101: ["penRatio", 1e4], 30501: ["energyRegen", 100], 31201: ["anomalyProficiency", 1], 31401: ["anomalyMastery", 1], 11102: ["hpPct", 1e4], 12102: ["atkPct", 1e4] };
const BUFF = { 12101: ["atkFlat", 1], 13101: ["defFlat", 1], 11101: ["hpFlat", 1], 12102: ["atkPct", 1e4], 11102: ["hpPct", 1e4], 13102: ["defPct", 1e4], 20103: ["critRate", 1e4], 21103: ["critDmg", 1e4], 23103: ["penRatio", 1e4], 31203: ["anomalyProficiency", 1], 31402: ["anomalyMasteryPct", 1e4], 30502: ["energyRegenPct", 1e4], 12202: ["impactPct", 1e4] };
const ELEMENT_DMG = { 31503: "physical", 31603: "fire", 31703: "ice", 31803: "electric", 31903: "ether", 32303: "wind" };
const ELEMENT = { Physics: "physical", Fire: "fire", Ice: "ice", Elec: "electric", Ether: "ether", Wind: "wind", Lumen: "lumiflux" };
const VARIANT = { FireFrost: "frost", AuricEther: "auricInk", ZhenZhenAssault: "honedEdge" };
const RARITY = { 4: "S", 3: "A", 2: "B" };

const unknown = new Set();
function stats(props, table) {
  const out = {};
  for (const [id, v] of Object.entries(props ?? {})) {
    const m = table[id];
    if (!m) { unknown.add(id); continue; }
    out[m[0]] = v / m[1];
  }
  return out;
}
function buff(id, v) {
  if (ELEMENT_DMG[id]) return { stat: "elementDmgBonus", value: v / 1e4, element: ELEMENT_DMG[id], scope: "self", inCombatOnly: false, appliesTo: "all" };
  const m = BUFF[id];
  if (!m) throw new Error(`Unmapped buff property ${id}`);
  return { stat: m[0], value: v / m[1], scope: "self", inCombatOnly: false, appliesTo: "all" };
}
const slug = (s) => s.toLowerCase().replace(/['’]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

async function save(dir, id, generated) {
  const file = path.join(ROOT, dir, `${id}.json`);
  const old = existsSync(file) ? JSON.parse(await readFile(file, "utf8")) : {};
  await writeFile(file, JSON.stringify({ ...old, ...generated, meta: { ...old.meta, ...generated.meta } }, null, 2) + "\n");
}

const [avatars, weapons, equipments, locs, wl, ws] = await Promise.all([
  get(`${ENKA}/avatars.json`), get(`${ENKA}/weapons.json`), get(`${ENKA}/equipments.json`), get(`${ENKA}/locs.json`),
  get(`${MERO}/WeaponLevelTemplateTb.json`), get(`${MERO}/WeaponStarTemplateTb.json`),
]);
const ko = locs.ko, en = locs.en;
const meta = (extra = []) => ({ source: [`${ENKA}/`, ...extra], gameVersion: process.env.GAME_VERSION ?? "3.4", updatedAt: today, verified: false });
for (const d of ["agents", "w-engines", "discs"]) await mkdir(path.join(ROOT, d), { recursive: true });

// Slugs must be unique per folder.
function uniqueSlugs(entries, nameKey) {
  const seen = new Map();
  return entries.map(([gid, v]) => {
    let s = slug(en[v[nameKey]] ?? gid);
    if (seen.has(s)) s = `${s}-${gid}`;
    seen.set(s, true);
    return [gid, v, s];
  });
}

const agentSlug = {};
for (const [gid, a, id] of uniqueSlugs(Object.entries(avatars), "Name")) {
  agentSlug[gid] = id;
  const el = a.ElementTypes;
  const baseEl = el.find((e) => ELEMENT[e]);
  if (!baseEl) throw new Error(`Unknown element ${el} for ${gid}`);
  const variant = el.map((e) => VARIANT[e]).find(Boolean);
  const promotion = a.PromotionProps.map((p) => stats(p, BASE));
  const core = a.CoreEnhancementProps.map((p) => stats(p, BASE));
  const base = Object.fromEntries(Object.values(BASE).filter(([k]) => !k.endsWith("Pct")).map(([k]) => [k, 0]));
  await save("agents", id, {
    meta: meta(),
    id, gameId: Number(gid), nameKo: ko[a.Name], nameEn: en[a.Name], icon: a.CircleIcon,
    rarity: RARITY[a.Rarity], attribute: ELEMENT[baseEl], ...(variant && { attributeVariant: variant }),
    specialty: a.ProfessionType.toLowerCase(),
    stats: { base: { ...base, ...stats(a.BaseProps, BASE) }, growth: Object.fromEntries(Object.entries(stats(a.GrowthProps, BASE)).map(([k, v]) => [k, v / 1e4])), promotion, core },
  });
  // Defaults for fields Enka doesn't provide; kept if already filled by hand.
  const file = path.join(ROOT, "agents", `${id}.json`);
  const cur = JSON.parse(await readFile(file, "utf8"));
  await writeFile(file, JSON.stringify({ skills: [], coreSkill: { levels: [] }, mindscapes: [], tags: [], synergyAgents: [], ...cur }, null, 2) + "\n");
}

const sigFor = Object.fromEntries(Object.entries(avatars).filter(([, a]) => a.WeaponId).map(([gid, a]) => [a.WeaponId, agentSlug[gid]]));
for (const [gid, w, id] of uniqueSlugs(Object.entries(weapons), "ItemName")) {
  const mainStat = { 12101: "atk", 13101: "def" }[w.MainStat.PropertyId];
  if (!mainStat) throw new Error(`W-Engine ${gid} has unknown main stat ${w.MainStat.PropertyId}`);
  const sub = buff(w.SecondaryStat.PropertyId, w.SecondaryStat.PropertyValue);
  const file = path.join(ROOT, "w-engines", `${id}.json`);
  const keep = existsSync(file) ? JSON.parse(await readFile(file, "utf8")) : { passive: [] };
  await save("w-engines", id, {
    passive: keep.passive ?? [],
    meta: meta([`${MERO}/WeaponLevelTemplateTb.json`, `${MERO}/WeaponStarTemplateTb.json`]),
    id, gameId: Number(gid), nameKo: ko[w.ItemName], nameEn: en[w.ItemName], icon: w.ImagePath,
    rarity: RARITY[w.Rarity], specialty: w.ProfessionType.toLowerCase(),
    mainStat: { stat: mainStat, value: w.MainStat.PropertyValue },
    subStat: { stat: sub.stat, value: sub.value },
    ...(sigFor[gid] && { signatureFor: sigFor[gid] }),
  });
}

for (const [gid, s, id] of uniqueSlugs(Object.entries(equipments.Suits), "Name")) {
  await save("discs", id, {
    meta: meta(),
    id, gameId: Number(gid), nameKo: ko[s.Name], nameEn: en[s.Name], icon: s.Icon,
    twoPiece: Object.entries(s.SetBonusProps).map(([pid, v]) => buff(pid, v)),
  });
}

// W-Engine level/modification templates. Field names are obfuscated and change every game version, so the
// fields are found by their values: the ones reproducing Enka's worked example (Steel Cushion, S rank,
// Lv60 / modification 5: base ATK 46 → 684, CRIT Rate 960 → 2400). Anything else aborts instead of writing zeros.
const lvRows = Object.values(wl)[0];
const stRows = Object.values(ws)[0];
const keysWhere = (rows, test) => Object.keys(rows[0]).filter((k) => test(rows.map((r) => r[k])));
const sameSet = (vals, want) => { const s = new Set(vals); return s.size === want.length && want.every((v) => s.has(v)); };
const range = (n) => Array.from({ length: n + 1 }, (_, i) => i);
const [rarityL] = keysWhere(lvRows, (v) => sameSet(v, [2, 3, 4]));
const [levelK] = keysWhere(lvRows, (v) => sameSet(v, range(60)));
const [rarityS] = keysWhere(stRows, (v) => sameSet(v, [2, 3, 4]));
const [breakK] = keysWhere(stRows, (v) => sameSet(v, range(5)));
if (!rarityL || !levelK || !rarityS || !breakK) throw new Error("W-Engine template layout changed: rarity/level/modification fields not found");
const lv60 = lvRows.find((x) => x[rarityL] === 4 && x[levelK] === 60);
const st5 = stRows.find((x) => x[rarityS] === 4 && x[breakK] === 5);
const fits = [];
for (const a of Object.keys(lv60)) for (const b of Object.keys(st5)) {
  if ([rarityL, levelK].includes(a) || [rarityS, breakK].includes(b)) continue;
  if (Math.floor(46 * (1 + lv60[a] / 1e4 + st5[b] / 1e4)) === 684) fits.push([a, b]);
}
const subK = Object.keys(st5).filter((k) => 960 * (1 + st5[k] / 1e4) === 2400);
if (fits.length !== 1 || subK.length !== 1) throw new Error(`W-Engine template fields ambiguous: main ${JSON.stringify(fits)}, sub ${subK}`);
const [[rateK, starMainK]] = fits;
const weaponLevel = {}, weaponStar = {};
for (const r of [2, 3, 4]) {
  const R = RARITY[r];
  weaponLevel[R] = Array.from({ length: 61 }, (_, lv) => lvRows.find((x) => x[rarityL] === r && x[levelK] === lv)?.[rateK] ?? 0);
  weaponStar[R] = Array.from({ length: 6 }, (_, b) => {
    const x = stRows.find((y) => y[rarityS] === r && y[breakK] === b);
    return { main: x?.[starMainK] ?? 0, sub: x?.[subK[0]] ?? 0 };
  });
}
const mechFile = path.join(ROOT, "mechanics.json");
const mech = JSON.parse(await readFile(mechFile, "utf8"));
await writeFile(mechFile, JSON.stringify({ ...mech, weaponLevel, weaponStar }, null, 2) + "\n");

console.log(`agents ${Object.keys(avatars).length}, w-engines ${Object.keys(weapons).length}, discs ${Object.keys(equipments.Suits).length}`);
if (unknown.size) console.log(`skipped unmapped stat ids: ${[...unknown].join(", ")}`);
