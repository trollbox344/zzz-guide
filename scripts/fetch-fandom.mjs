// Downloads rendered Fandom wiki pages (skills, core, mindscapes, W-Engine / disc effects)
// into .cache/fandom/ for scripts/import-fandom.mjs. Uses the public MediaWiki API.
// Usage: node scripts/fetch-fandom.mjs [--force]
import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";

const API = "https://zenless-zone-zero.fandom.com/api.php";
const UA = "zzz-guide-data-import/0.1 (personal fan project)";
const root = path.resolve(import.meta.dirname, "..");
const cache = path.join(root, ".cache", "fandom");
const force = process.argv.includes("--force");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function api(params) {
  const r = await fetch(`${API}?${new URLSearchParams({ format: "json", ...params })}`, { headers: { "User-Agent": UA } });
  if (!r.ok) throw new Error(`${r.status} ${JSON.stringify(params)}`);
  return r.json();
}

// Enka short name → Fandom title, where word matching would be ambiguous or fail.
const AGENT_TITLE = {
  Anby: "Anby Demara", Billy: "Billy Kid", Lucy: "Luciana de Montefio", Rina: "Alexandrina Sebastiane",
  Nekomata: "Nekomiya Mana", "Starlight - Billy": "Starlight - Billy Kid", "Orphie & Magus": "Orphie Magnusson & Magus",
  Kafka: "Kafka", // not yet in Category:Playable Agents (3.4)
};

async function category(name) {
  const j = await api({ action: "query", list: "categorymembers", cmtitle: `Category:${name}`, cmlimit: "500" });
  return j.query.categorymembers.map((p) => p.title).filter((t) => !t.startsWith("Category:"));
}

function matchTitle(nameEn, titles, overrides = {}) {
  if (overrides[nameEn]) return overrides[nameEn];
  if (titles.includes(nameEn)) return nameEn;
  const paren = nameEn.replace(/^\[(.+?)\]/, "($1)"); // game "[Lunar] X" is "(Lunar) X" on Fandom
  if (titles.includes(paren)) return paren;
  const words = (s) => s.toLowerCase().split(/[\s\-&']+/).filter(Boolean);
  const hits = titles.filter((t) => words(nameEn).every((w) => words(t).includes(w)));
  return hits.length === 1 ? hits[0] : null;
}

async function loadLocal(dir) {
  const d = path.join(root, "data", dir);
  return Promise.all((await readdir(d)).map(async (f) => JSON.parse(await readFile(path.join(d, f), "utf8"))));
}

const jobs = [
  { dir: "agents", category: "Playable Agents", overrides: AGENT_TITLE },
  { dir: "w-engines", category: "W-Engines" },
  { dir: "discs", category: "Drive Discs" },
];

const missing = [];
let ok = 0;
for (const job of jobs) {
  const titles = await category(job.category);
  await mkdir(path.join(cache, job.dir), { recursive: true });
  for (const item of await loadLocal(job.dir)) {
    const title = matchTitle(item.nameEn, titles, job.overrides);
    if (!title) { missing.push(`${job.dir}/${item.id} (${item.nameEn})`); continue; }
    const file = path.join(cache, job.dir, `${item.id}.json`);
    if (!force && existsSync(file)) continue;
    const j = await api({ action: "parse", page: title, prop: "text|revid", redirects: "1" });
    if (j.error) { missing.push(`${job.dir}/${item.id}: ${j.error.info}`); continue; }
    await writeFile(file, JSON.stringify({ title: j.parse.title, revid: j.parse.revid, html: j.parse.text["*"] }));
    ok++;
    process.stdout.write(`\r${job.dir} ${ok}   `);
    await sleep(300); // be polite to the wiki
  }
}
console.log(`\ndownloaded ${ok}`);
if (missing.length) console.log(`unmatched:\n${missing.join("\n")}`);
