// Downloads raw HoYoWiki (official, Korean) entry pages into .cache/hoyowiki/ for the parser.
// Usage: node scripts/fetch-hoyowiki.mjs   (already-downloaded entries are skipped; --force refetches)
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";

const API = "https://sg-act-public-api-static.hoyolab.com/hoyowiki/zzz/wapi/entry_page";
// The wiki API answers only with these headers — the same ones wiki.hoyolab.com sends.
const HEADERS = {
  "x-rpc-language": "ko-kr",
  "x-rpc-wiki_app": "zzz",
  Origin: "https://wiki.hoyolab.com",
  Referer: "https://wiki.hoyolab.com/",
};
const root = path.resolve(import.meta.dirname, "..");
const out = path.join(root, ".cache", "hoyowiki");
const ids = JSON.parse(await readFile(path.join(import.meta.dirname, "hoyowiki-ids.json"), "utf8"));
const force = process.argv.includes("--force");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let ok = 0, skipped = 0;
const failed = [];
for (const kind of ["agents", "wEngines", "discs"]) {
  await mkdir(path.join(out, kind), { recursive: true });
  for (const id of ids[kind]) {
    const file = path.join(out, kind, `${id}.json`);
    if (!force && existsSync(file)) { skipped++; continue; }
    try {
      const r = await fetch(`${API}?entry_page_id=${id}`, { headers: HEADERS });
      const j = await r.json();
      if (j.retcode !== 0 || !j.data?.page) throw new Error(`retcode ${j.retcode} ${j.message}`);
      await writeFile(file, JSON.stringify(j.data.page));
      ok++;
      process.stdout.write(`\r${kind} ${id} (${ok} downloaded)   `);
    } catch (e) {
      failed.push(`${kind}/${id}: ${e.message}`);
    }
    await sleep(400); // be polite to the wiki
  }
}
console.log(`\ndownloaded ${ok}, skipped ${skipped}, failed ${failed.length}`);
if (failed.length) console.log(failed.join("\n"));
