import { z } from "zod";
import { create } from "zustand";
import { Build } from "@/lib/calc/build";

const KEY = "zzz-calc-build";
const SAVED_KEY = "zzz-calc-saved";
export const MAX_SAVED = 3;
const Saved = z.array(z.object({ name: z.string().max(20), b: Build })).max(MAX_SAVED).catch([]);
export type SavedBuild = z.infer<typeof Saved>[number];

// `loaded` stays false until the saved build is read, so the defaults never overwrite it.
type Store = {
  b: Build;
  loaded: boolean;
  saved: SavedBuild[];
  patch: (p: Partial<Build>) => void;
  replace: (b: Build) => void;
  setSaved: (s: SavedBuild[]) => void;
};

export const useBuild = create<Store>()((set) => ({
  b: Build.parse({}),
  loaded: false,
  saved: [],
  patch: (p) => set((s) => ({ b: { ...s.b, ...p } })),
  replace: (b) => set({ b, loaded: true }),
  setSaved: (saved) => {
    try {
      localStorage.setItem(SAVED_KEY, JSON.stringify(saved));
    } catch {
      // storage full or disabled: comparison still works for this session
    }
    set({ saved });
  },
}));

export function readSavedList(): SavedBuild[] {
  try {
    return Saved.parse(JSON.parse(localStorage.getItem(SAVED_KEY) ?? "[]"));
  } catch {
    return [];
  }
}

/** Path for router.push (Next adds basePath itself). */
export const buildUrl = (b: Build) => `/calculator/${encodeURIComponent(b.agent)}/?b=${encodeURIComponent(JSON.stringify(b))}`;
// The raw History API doesn't know about basePath (e.g. "/zzz-guide" on GitHub Pages).
const BASE = process.env.NEXT_PUBLIC_BASE_PATH ?? "";

/** URL `b` wins over localStorage; anything unparsable falls back to defaults. */
export function readSavedBuild(): Build {
  let raw: unknown = {};
  try {
    const q = new URLSearchParams(window.location.search).get("b");
    raw = q ? JSON.parse(q) : JSON.parse(localStorage.getItem(KEY) ?? "{}");
  } catch {
    // bad JSON or storage blocked: use defaults
  }
  return Build.parse(raw ?? {});
}

export function saveBuild(b: Build) {
  window.history.replaceState(null, "", BASE + buildUrl(b));
  try {
    localStorage.setItem(KEY, JSON.stringify(b));
  } catch {
    // storage full or disabled: the URL still holds the build
  }
}
