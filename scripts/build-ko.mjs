// Builds data/i18n/w-engines.ko.json (id → Korean passive text for overclock 1..5) from
// hand-translated overclock-1 text (data/i18n/w-engines.ko.src.json).
// Levels 2-5 differ from level 1 only in numbers, so each number is swapped by its position in the English text.
// Usage: node scripts/build-ko.mjs
import { readFile, readdir, writeFile } from "node:fs/promises";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..", "data");
const src = JSON.parse(await readFile(path.join(root, "i18n", "w-engines.ko.src.json"), "utf8"));
const NUM = /\d+(?:\.\d+)?/g;
// Fandom occasionally writes a decimal comma ("17,5%"); thousands separators ("1,000") keep 3 digits.
const fixComma = (s) => s.replace(/(\d),(\d)(?!\d)/g, "$1.$2");

// A number is keyed by value + unit, so "10%" (scales per level) and "10s" (fixed) are told apart.
// "?" = value not yet known on the wiki; it is carried into the Korean text as "?".
function enTokens(s) {
  return [...fixComma(s).matchAll(/(\d+(?:\.\d+)?|\?)(%|\/s|s\b| ?seconds?\b)?/g)].map((m) => {
    const u = m[2] ?? "";
    return `${m[1]}|${u === "%" ? "%" : u === "/s" ? "/s" : u ? "s" : ""}`;
  });
}
function koUnit(ko, start, end) {
  if (ko[end] === "%") return "%";
  if (ko.slice(Math.max(0, start - 3), start) === "초당 ") return "/s";
  if (ko[end] === "초") return "s";
  return "";
}

export function swapNumbers(ko, en1, enK) {
  const a = enTokens(en1), b = enTokens(enK);
  if (a.length !== b.length) return { error: `number count ${a.length} vs ${b.length}` };
  // key → targets in order of appearance, so "CRIT Rate 20% … Fire DMG 20%" can scale differently.
  const map = new Map();
  for (let i = 0; i < a.length; i++) map.set(a[i], [...(map.get(a[i]) ?? []), b[i].split("|")[0]]);
  const seen = new Map();
  const text = ko.replace(NUM, (n, start) => {
    const key = `${n}|${koUnit(ko, start, start + n.length)}`;
    const targets = map.get(key);
    if (!targets) return n;
    const k = seen.get(key) ?? 0;
    seen.set(key, k + 1);
    return targets[Math.min(k, targets.length - 1)];
  });
  for (const [key, targets] of map) {
    const changes = targets.some((t) => !key.startsWith(t + "|"));
    if (!changes) continue;
    const count = seen.get(key) ?? 0;
    if (count === 0) return { error: `translation lacks ${key}` };
    // Korean must use a scaling value as often as English does, or the order-based pairing is unreliable.
    if (new Set(targets).size > 1 && count !== targets.length) return { error: `"${key}" appears ${targets.length}× in English, ${count}× in Korean` };
  }
  return { text };
}

const out = {}, problems = [];
for (const f of await readdir(path.join(root, "w-engines"))) {
  const w = JSON.parse(await readFile(path.join(root, "w-engines", f), "utf8"));
  const ko = src[w.id];
  if (!ko) { problems.push(`${w.id}: no translation`); continue; }
  const en1 = w.passive[0].description;
  out[w.id] = w.passive.map((p, i) => {
    if (i === 0) return ko;
    const r = swapNumbers(ko, en1, p.description);
    if (r.error) problems.push(`${w.id} OC${i + 1}: ${r.error}`);
    return r.text ?? null; // null → UI shows the English text for that level
  });
}
await writeFile(path.join(root, "i18n", "w-engines.ko.json"), JSON.stringify(out, null, 2) + "\n");
console.log(`translated ${Object.keys(out).length} W-Engines`);
if (problems.length) console.log(problems.join("\n"));
