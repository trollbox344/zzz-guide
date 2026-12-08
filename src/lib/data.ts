// Build-time data loader. Every JSON is Zod-validated; one bad file fails the build with its path.
// Adding an agent = dropping one file into data/agents/.
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { z } from "zod";
import { Agent, DiscSet, Mechanics, RecommendedBuild, WEngine } from "./schema";

const DATA = path.join(process.cwd(), "data");

function loadDir<T extends z.ZodType>(dir: string, schema: T): z.infer<T>[] {
  const full = path.join(DATA, dir);
  let files: string[];
  try {
    files = readdirSync(full).filter((f) => f.endsWith(".json"));
  } catch {
    return []; // folder not created yet (e.g. no builds written)
  }
  return files.map((f) => {
    const r = schema.safeParse(JSON.parse(readFileSync(path.join(full, f), "utf8")));
    if (!r.success) throw new Error(`Invalid data/${dir}/${f}:\n${r.error.message}`);
    return r.data;
  });
}

const memo = new Map<string, unknown>();
/** Parse once per server process in production; re-read in dev so re-imported data shows up without a restart. */
function cached<T>(key: string, fn: () => T): () => T {
  if (process.env.NODE_ENV === "development") return fn;
  return () => (memo.has(key) ? memo.get(key) : memo.set(key, fn()).get(key)) as T;
}

export const loadAgents = cached("agents", () => loadDir("agents", Agent));
export const loadWEngines = cached("w-engines", () => loadDir("w-engines", WEngine));
export const loadDiscs = cached("discs", () => loadDir("discs", DiscSet));
export const loadBuilds = cached("builds", () => loadDir("builds", RecommendedBuild));
/** id → Korean W-Engine passive text per overclock level (null = no translation, show English). */
export const loadWEngineKo = cached("w-engines-ko", () =>
  z.record(z.string(), z.array(z.string().nullable())).parse(JSON.parse(readFileSync(path.join(DATA, "i18n", "w-engines.ko.json"), "utf8"))),
);
export const loadMechanics =cached("mechanics", () => Mechanics.parse(JSON.parse(readFileSync(path.join(DATA, "mechanics.json"), "utf8"))));
