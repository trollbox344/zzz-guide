// Parses .cache/fandom/ (from scripts/fetch-fandom.mjs) into data/*.json:
// agent skills (Lv1-16 DMG/Daze multipliers), core passive, mindscapes, W-Engine passives, disc 4pc text.
// Hand-written `effects` (calculator buffs) are kept across re-runs.
// Usage: node scripts/import-fandom.mjs
import { readFile, readdir, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";
import { parse } from "node-html-parser";

const root = path.resolve(import.meta.dirname, "..");
const cache = path.join(root, ".cache", "fandom");
const WIKI = "https://zenless-zone-zero.fandom.com/wiki/";
const warnings = [];

/** Visible text with <br> as newlines and whitespace collapsed per line. */
export function text(el) {
  const c = parse(el.innerHTML.replace(/<br\s*\/?>/gi, "\n"));
  return c.textContent.split("\n").map((l) => l.replace(/\s+/g, " ").trim()).filter(Boolean).join("\n");
}
const rows = (table) => (table.querySelector("tbody") ?? table).childNodes.filter((n) => n.tagName === "TR");
const cells = (tr) => tr.childNodes.filter((n) => n.tagName === "TD" || n.tagName === "TH");
const slug = (s) => s.toLowerCase().replace(/['’]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

/** "1,034.3" → 1034.3, "43.4×5" → 217, "40+30.2" → 70.2; NaN when not a plain formula. */
export function cellValue(s) {
  const clean = s.replace(/,/g, "").replace(/%/g, "").replace(/\s/g, "");
  if (!/^[\d.+×x*]+$/.test(clean)) return NaN;
  return clean.split("+").reduce((sum, term) => sum + term.split(/[×x*]/).reduce((p, f) => p * Number(f), 1), 0);
}

const TYPE = { "Basic Attack": "basic", Dodge: "dodge", Assist: "assist", "Special Attack": "special", "Chain Attack": "chain" };
function skillType(primary, secondary, name) {
  if (/^EX Special Attack:/i.test(name) || (primary === "Special Attack" && /EX Special/i.test(secondary))) return "exSpecial";
  if (/^Ultimate:/i.test(name) || (primary === "Chain Attack" && /Ultimate/i.test(secondary))) return "ultimate";
  return TYPE[primary];
}

/** Rows of a Fandom scaling table: [{label, values[]}] — section header rows (colspan) skipped. */
function scalingRows(table) {
  if (!table) return [];
  const [head, ...rest] = rows(table);
  const n = cells(head).length - 1;
  return rest
    .map((tr) => cells(tr))
    .filter((cs) => cs.length === n + 1)
    .map((cs) => ({ label: text(cs[0]), values: cs.slice(1).map((c) => text(c)) }));
}

const MULT = /\s*\b(?:Sheer\s+)?(DMG|Daze)\s+Multipliers?\b\s*(?:\(%\))?/i;
function multipliersByLevel(table, agent, skillName) {
  const byBase = new Map();
  for (const r of scalingRows(table)) {
    const m = r.label.match(MULT);
    if (!m) continue;
    const base = r.label.replace(MULT, " ").replace(/\s+/g, " ").trim() || "Hit";
    const nums = r.values.map(cellValue);
    if (nums.some(Number.isNaN)) { warnings.push(`${agent.id} / ${skillName}: unparsed row "${r.label}" (${r.values[0]})`); continue; }
    const e = byBase.get(base) ?? {};
    e[m[1].toLowerCase()] = nums;
    byBase.set(base, e);
  }
  const levels = [];
  const count = Math.max(0, ...[...byBase.values()].map((e) => e.dmg?.length ?? 0));
  for (let i = 0; i < Math.min(count, 16); i++) {
    const multipliers = [...byBase].filter(([, e]) => e.dmg).map(([label, e]) => ({
      label,
      dmgPct: e.dmg[i],
      ...(e.daze && { dazePct: e.daze[i] }),
      // shortcut: every hit uses the agent's attribute and ATK (Sheer Force for Rupture); per-hit element/scaling
      // (e.g. Miyabi's Physical first hits, HP/DEF-scaling skills) needs hand edits.
      // Armorer skills deal Sharp DMG whose multipliers are based on DEF (Claret / Sunbringer core passive text).
      // shortcut: Sharp DMG crits use the Laceration DMG bonus instead of CRIT DMG; not modelled yet.
      scaling: agent.specialty === "rupture" ? "sheer" : agent.specialty === "armorer" ? "def" : "atk",
      element: agent.attribute,
    }));
    levels.push({ level: i + 1, multipliers });
  }
  return levels;
}

function description(td) {
  const c = parse(td.outerHTML);
  c.querySelectorAll(".zzw-collapsible, .mw-collapsible").forEach((n) => n.remove());
  return text(c.firstChild);
}

const CORE_LEVELS = ["0", "A", "B", "C", "D", "E", "F"];
/** html between the heading with `id` and the next given heading id (or the end). */
function section(html, id, ...nextIds) {
  const start = html.indexOf(`id="${id}"`);
  if (start < 0) return "";
  const ends = nextIds.map((n) => html.indexOf(`id="${n}"`, start)).filter((i) => i > 0);
  return html.slice(start, ends.length ? Math.min(...ends) : undefined);
}

function ranks(html, old = []) {
  const byRank = new Map(); // some pages render the same block twice (e.g. a "effect hidden" view): keep the first with text
  for (const e of parse(html).querySelectorAll(".msp-entry")) {
    const rank = Number(text(e.querySelector(".msp-entry-number")));
    const description = e.querySelector(".msp-entry-eff") ? text(e.querySelector(".msp-entry-eff")) : "";
    if (byRank.get(rank)?.description || !description && byRank.has(rank)) continue;
    byRank.set(rank, { rank, name: text(e.querySelector(".msp-entry-header")), description, effects: old.find((m) => m.rank === rank)?.effects ?? [] });
  }
  return [...byRank.values()];
}

function parseAgent(agent, html) {
  // Pages of reworked agents add a "Potential Vision" section with its own ranks and skill tables after the cinema.
  const doc = parse(section(html, "Skills", "Mindscape_Cinema"));
  const skills = [];
  let core = null, additional = null;
  // Each skill-table holds several skills as (name/type row, description row) pairs after the header.
  const pairs = doc.querySelectorAll("table.skill-table").flatMap((table) => {
    const rs = rows(table).slice(1);
    return rs.flatMap((r, i) => (cells(r).length === 3 && rs[i + 1] && cells(rs[i + 1]).length === 1 ? [[r, rs[i + 1]]] : []));
  });
  for (const [info, body] of pairs) {
    const [name, primary, secondary] = cells(info).map(text);
    const td = cells(body)[0];
    const scaling = td.querySelector(".mw-collapsible-content table");
    if (primary === "Core Skill") {
      if (/Additional Ability/i.test(secondary)) additional = { name, description: description(td) };
      else core = { name, template: description(td), rows: scalingRows(scaling) };
      continue;
    }
    const type = skillType(primary, secondary, name);
    if (!type) { warnings.push(`${agent.id}: unknown skill type "${primary}" / "${secondary}" (${name})`); continue; }
    skills.push({ id: slug(name), type, name, description: description(td), levels: multipliersByLevel(scaling, agent, name) });
  }

  const old = agent.coreSkill ?? {};
  const coreSkill = { levels: [] };
  if (core) {
    coreSkill.name = core.name;
    const n = core.rows[0]?.values.length ?? 7; // no scaling table → same text at every core level
    // Placeholders X, Y, Z... in the text map to the scaling rows in order.
    coreSkill.levels = CORE_LEVELS.slice(0, n).map((level, i) => ({
      level,
      description: core.rows.reduce((d, r, k) => d.replace(new RegExp(`\\b${"XYZWV"[k]}\\b`, "g"), r.values[i]), core.template),
      effects: old.levels?.find((l) => l.level === level)?.effects ?? [],
    }));
  } else warnings.push(`${agent.id}: no core passive found`);
  if (additional) coreSkill.additionalAbility = additional;

  const mindscapes = ranks(section(html, "Mindscape_Cinema", "Potential_Vision", "Availability"), agent.mindscapes);
  if (mindscapes.length !== 6) warnings.push(`${agent.id}: ${mindscapes.length} mindscapes`);
  if (!skills.length) warnings.push(`${agent.id}: no skills found`);
  const pvHtml = section(html, "Potential_Vision", "Availability", "Other_Languages");
  const potentialVision = ranks(pvHtml, agent.potentialVision);
  // shortcut: Potential Vision's enhanced skill tables are not imported; add when the calculator supports Potential.
  if (pvHtml.includes("skill-table")) warnings.push(`${agent.id}: Potential Vision skill tables skipped`);
  return { skills, coreSkill, mindscapes, ...(potentialVision.length && { potentialVision }) };
}

function parseWEngine(w, html) {
  const doc = parse(html);
  if (doc.querySelector("aside [data-source=eff_var2_u1]")) warnings.push(`${w.id}: has a second effect block (not imported)`);
  const passive = [];
  for (let o = 1; o <= 5; o++) {
    const el = doc.querySelector(`aside td[data-source=eff_var1_u${o}], aside .pi-data-value[data-source=eff_var1_u${o}]`);
    if (!el) continue;
    const lines = text(el).split("\n");
    passive.push({ overclock: o, description: lines.slice(1).join("\n") || lines[0], effects: w.passive?.find((p) => p.overclock === o)?.effects ?? [] });
  }
  if (!passive.length) warnings.push(`${w.id}: no passive found`);
  return { passive };
}

function parseDisc(d, html) {
  const el = parse(html).querySelector("aside [data-source=4pcBonus] .pi-data-value");
  if (!el) { warnings.push(`${d.id}: no 4pc text`); return {}; }
  const desc = text(el).replace(/^4-Piece Bonus\n?/, "");
  return { fourPiece: { ...d.fourPiece, description: desc, effects: d.fourPiece?.effects ?? [] } };
}

const JOBS = { agents: parseAgent, "w-engines": parseWEngine, discs: parseDisc };
let n = 0;
for (const [dir, fn] of Object.entries(JOBS)) {
  for (const f of await readdir(path.join(root, "data", dir))) {
    const dataFile = path.join(root, "data", dir, f);
    const cacheFile = path.join(cache, dir, f);
    if (!existsSync(cacheFile)) { warnings.push(`${dir}/${f}: not downloaded`); continue; }
    const item = JSON.parse(await readFile(dataFile, "utf8"));
    const page = JSON.parse(await readFile(cacheFile, "utf8"));
    const src = `${WIKI}${encodeURIComponent(page.title.replace(/ /g, "_"))}?oldid=${page.revid}`;
    const meta = { ...item.meta, source: [...item.meta.source.filter((s) => !s.startsWith(WIKI)), src] };
    await writeFile(dataFile, JSON.stringify({ ...item, ...fn(item, page.html), meta }, null, 2) + "\n");
    n++;
  }
}
console.log(`updated ${n} files`);
if (warnings.length) console.log(`warnings (${warnings.length}):\n${warnings.join("\n")}`);
