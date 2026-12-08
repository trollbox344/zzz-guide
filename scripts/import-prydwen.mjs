// Imports per-agent Drive Disc recommendations (4pc order, matching 2pc sets, main stats, substat priority)
// from Prydwen character guides into data/builds/<agent>.json. Only set names and stat priorities are kept,
// not Prydwen's write-ups. Teams = most-used line-ups (Shiyu Defense / Deadly Assault). Hand-edited wEngines survive re-runs.
// Usage: node scripts/import-prydwen.mjs
import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { parse } from "node-html-parser";

const run = promisify(execFile);

const BASE = "https://www.prydwen.gg/zenless/characters/";
const UA = "zzz-guide-data-import/0.1 (personal fan project)";
const root = path.resolve(import.meta.dirname, "..", "data");
const SLUG = {
  anby: "anby-demara", "soldier-0-anby": "anby-demara-soldier-0", billy: "billy-kid", "starlight-billy": "billy-starlight",
  grace: "grace-howard", jane: "jane-doe", nicole: "nicole-demara", "orphie-magus": "orphie-and-magus", yuzuha: "ukinami-yuzuha",
};
const OUR_ID = Object.fromEntries(Object.entries(SLUG).map(([ours, theirs]) => [theirs, ours]));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const norm = (s) => s.toLowerCase().replace(/&amp;/g, "&").replace(/[^a-z0-9]/g, "");
const text = (el) => el.textContent.replace(/\s+/g, " ").trim();

const discs = await Promise.all((await readdir(path.join(root, "discs"))).map(async (f) => JSON.parse(await readFile(path.join(root, "discs", f), "utf8"))));
const discId = new Map(discs.map((d) => [norm(d.nameEn), d.id]));

// Prydwen stat wording → our BuffStat. Main and sub use different defaults for bare "ATK"/"PEN".
const STAT = [
  [/crit ?dmg/i, "critDmg"], [/crit ?rate/i, "critRate"], [/pen ?ratio/i, "penRatio"],
  [/flat atk/i, "atkFlat"], [/flat hp/i, "hpFlat"], [/flat def/i, "defFlat"], [/flat pen/i, "penFlat"],
  [/anomaly prof|^ap$/i, "anomalyProficiency"], [/anomaly mastery/i, "anomalyMasteryPct"],
  [/impact/i, "impactPct"], [/energy regen|^er%?$/i, "energyRegenPct"],
  [/(physical|fire|ice|electric|ether|wind|lumiflux) dmg/i, "elementDmgBonus"],
  [/atk ?%/i, "atkPct"], [/hp ?%/i, "hpPct"], [/def ?%/i, "defPct"],
];
const SUB_FLAT = { atk: "atkFlat", hp: "hpFlat", def: "defFlat", pen: "penFlat" };
const unknown = new Set();
function stats(s, main) {
  const out = [];
  for (const raw of s.replace(/\([^)]*\)/g, "").split(/>=|>|=|,|\/|\bor\b/i).map((x) => x.trim()).filter(Boolean)) {
    const hit = STAT.find(([re]) => re.test(raw));
    const flat = !main && SUB_FLAT[raw.toLowerCase().replace(/%$/, "")];
    const stat = hit?.[1] ?? flat ?? (main ? { atk: "atkPct", hp: "hpPct", def: "defPct" }[raw.toLowerCase()] : undefined);
    if (stat && !out.includes(stat)) out.push(stat);
    else if (!stat) unknown.add(raw);
  }
  return out;
}

function parseBuild(html) {
  const doc = parse(html);
  const discSets = [];
  for (const btn of doc.querySelectorAll("button")) {
    const m = text(btn).match(/^(.*?)\s*\(\s*4\s*-PC\)$/);
    if (!m) continue;
    const fourPc = discId.get(norm(m[1]));
    if (!fourPc || discSets.some((d) => d.fourPc === fourPc)) continue;
    // The 2pc list sits in the description block that follows the set's header row.
    let block = btn.parentNode;
    while (block && !block.nextElementSibling?.querySelector("ul")) block = block.parentNode;
    const twoPc = (block?.nextElementSibling?.querySelector("ul")?.querySelectorAll("li p") ?? [])
      .map((p) => discId.get(norm(text(p)))).filter(Boolean);
    discSets.push({ fourPc, twoPc: [...new Set(twoPc)], rank: discSets.length + 1, note: "" });
  }
  const slot = (n) => {
    const s = doc.querySelectorAll("strong").find((x) => text(x) === `Disk ${n}`);
    return s ? stats(text(s.parentNode.nextElementSibling ?? s.parentNode.parentNode), true) : [];
  };
  const sub = doc.querySelectorAll("p").map(text).find((t) => t.startsWith("Substats:"));

  const slugOf = (a) => OUR_ID[a.getAttribute("href").split("/").pop()] ?? a.getAttribute("href").split("/").pop();
  // Guide-picked teams: each column is a slot, first agent preferred, the rest are alternatives.
  const teams = doc.querySelectorAll(".team-showcase .team-row").map((row, i) => {
    const slots = row.querySelectorAll(".column").map((c) => c.querySelectorAll("a").map(slugOf)).filter((s) => s.length);
    return { members: slots.map((s) => s[0]), alternatives: slots.map((s) => s.slice(1)), note: `공략 추천 팀 #${i + 1}` };
  }).filter((t) => t.members.length);

  // Most-used teams per endgame mode (usage stats), top 3 each; identical line-ups are merged.
  for (const box of doc.querySelectorAll(".team-container-moc")) {
    // The sentence right before each list says which mode it is ("...current phase of Shiyu Defense.").
    const intro = text(box.previousElementSibling ?? box);
    const mode = /Shiyu/i.test(intro) ? "시유 방어전" : /Deadly Assault/i.test(intro) ? "위험 강습" : null;
    if (!mode) continue;
    for (const row of (box?.querySelectorAll(".team-row") ?? []).slice(0, 3)) {
      const members = row.querySelectorAll(".characters a").map(slugOf);
      const usage = text(row.querySelector(".usage") ?? row).replace(/^App\. rate:\s*/, "");
      const score = text(row.querySelector(".rounds") ?? row).replace(/^Avg\. score:\s*/, "");
      const note = `${mode} 사용률 ${usage} · 평균 점수 ${score}`;
      const same = teams.find((t) => !t.alternatives && t.members.join() === members.join());
      if (same) same.note += ` / ${note}`;
      else if (members.length) teams.push({ members, note });
    }
  }
  return {
    teams,
    discSets,
    mainStats: { slot4: slot(4), slot5: slot(5), slot6: slot(6) },
    subStatPriority: sub ? stats(sub.replace(/^Substats:/, ""), false) : [],
  };
}

await mkdir(path.join(root, "builds"), { recursive: true });
const today = new Date().toISOString().slice(0, 10);
const problems = [];
for (const f of await readdir(path.join(root, "agents"))) {
  const id = f.replace(/\.json$/, "");
  const url = BASE + (SLUG[id] ?? id);
  // robots.txt allows /zenless/characters/ for all agents; Node's fetch gets a 403 there while curl (same UA) is served.
  let html;
  try {
    html = (await run("curl", ["-sS", "--fail", "-m", "30", "-A", UA, url], { maxBuffer: 16 << 20 })).stdout;
  } catch (e) { problems.push(`${id}: ${e.message.split("\n")[0]}`); continue; }
  const b = parseBuild(html);
  if (!b.discSets.length) problems.push(`${id}: no disc sets found`);
  const file = path.join(root, "builds", `${id}.json`);
  const old = existsSync(file) ? JSON.parse(await readFile(file, "utf8")) : { role: "", rank: 1, wEngines: [], teams: [] };
  await writeFile(file, JSON.stringify({
    ...old,
    meta: { source: [url], gameVersion: process.env.GAME_VERSION ?? "3.4", updatedAt: today, verified: false },
    agentId: id,
    ...b,
  }, null, 2) + "\n");
  process.stdout.write(`\r${id}                    `);
  await sleep(1000); // be polite
}
console.log("\ndone");
if (problems.length) console.log(problems.join("\n"));
if (unknown.size) console.log(`unmapped stat words: ${[...unknown].join(" | ")}`);
