// Fills `effects` from effect text for W-Engine passives, 4pc sets, core passives, mindscapes and Potential Vision.
// Hand-written effects (any buff without `auto: true`) are never overwritten.
// Usage: node scripts/extract-buffs.mjs   (run after import-fandom)
import { readFile, readdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { extractBuffs } from "../src/lib/extract-buffs.ts";

const root = path.resolve(import.meta.dirname, "..", "data");
let filled = 0, empty = 0;

/** Replace auto effects on `holder` (an object with description + effects). */
function fill(holder) {
  if (!holder?.description) return;
  if (holder.effects?.some((b) => !b.auto)) return; // hand-edited: keep
  holder.effects = extractBuffs(holder.description);
  if (holder.effects.length) filled++;
  else empty++;
}

const each = async (dir, fn) => {
  for (const f of await readdir(path.join(root, dir))) {
    const file = path.join(root, dir, f);
    const item = JSON.parse(await readFile(file, "utf8"));
    fn(item);
    await writeFile(file, JSON.stringify(item, null, 2) + "\n");
  }
};

await each("w-engines", (w) => w.passive.forEach(fill));
await each("discs", (d) => fill(d.fourPiece));
await each("agents", (a) => {
  a.coreSkill.levels.forEach(fill);
  a.mindscapes.forEach(fill);
  a.potentialVision?.forEach(fill);
});
console.log(`texts with buffs: ${filled}, texts with none found: ${empty}`);
