import { z } from "zod";

// Add new values here when a game update introduces them; everything else picks them up.
export const ATTRIBUTES = ["physical", "fire", "ice", "electric", "ether", "wind", "lumiflux"] as const;
export const SPECIALTIES = ["attack", "stun", "anomaly", "support", "defense", "rupture", "armorer"] as const;
export const SKILL_TYPES = ["basic", "dodge", "assist", "special", "exSpecial", "chain", "ultimate"] as const;
export const BUFF_STATS = [
  "atkPct", "atkFlat", "hpPct", "hpFlat", "defPct", "defFlat",
  "critRate", "critDmg", "dmgBonus", "elementDmgBonus",
  "penRatio", "penFlat", "defReduction", "resReduction", "resIgnore", "dmgTaken",
  "stunDmgMultiplier", "anomalyProficiency", "anomalyMastery", "anomalyMasteryPct", "anomalyDmgBonus", "disorderDmgBonus",
  "impactPct", "impactFlat", "energyRegen", "energyRegenPct", "sheerForce", "sheerDmgBonus",
] as const;

export const Attribute = z.enum(ATTRIBUTES);
export const Specialty = z.enum(SPECIALTIES);
export const SkillType = z.enum(SKILL_TYPES);
export const BuffStat = z.enum(BUFF_STATS);

/** Provenance every data file must carry. `verified: false` shows the "미검증" badge. */
export const Meta = z.object({
  source: z.array(z.string().url()).min(1),
  gameVersion: z.string(),
  updatedAt: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  verified: z.boolean().default(false),
});

export const Buff = z.object({
  stat: BuffStat,
  value: z.number(),
  condition: z.string().optional(),
  stacks: z.object({ max: z.number().int().positive(), default: z.number().int().nonnegative() }).optional(),
  appliesTo: z.union([z.array(SkillType), z.literal("all")]).default("all"),
  element: Attribute.optional(),
  scope: z.enum(["self", "team", "enemy"]),
  inCombatOnly: z.boolean(),
  auto: z.boolean().optional(), // machine-extracted from effect text (scripts/extract-buffs.mjs), not hand-checked
});

export const Multiplier = z.object({
  label: z.string(),
  dmgPct: z.number(), // percent as shown in game (26.9 = 26.9%); multi-hit cells are totalled
  dazePct: z.number().optional(),
  scaling: z.enum(["atk", "hp", "def", "sheer", "anomalyProficiency"]),
  element: Attribute,
});

export const Skill = z.object({
  id: z.string(),
  type: SkillType,
  name: z.string(), // English (Fandom); nameKo filled in by hand / a later Korean source
  nameKo: z.string().optional(),
  description: z.string(),
  levels: z.array(z.object({ level: z.number().int().min(1).max(16), multipliers: z.array(Multiplier) })),
});

export const STAT_KEYS = ["hp", "atk", "def", "impact", "critRate", "critDmg", "anomalyMastery", "anomalyProficiency", "penRatio", "energyRegen"] as const;
const StatBlock = z.object(Object.fromEntries(STAT_KEYS.map((k) => [k, z.number()])) as Record<(typeof STAT_KEYS)[number], z.ZodNumber>);
const PartialStats = StatBlock.partial();

/**
 * Game growth tables (Enka formula): stat = base + growth×(level−1) + promotion[p] + core[c], each floored.
 * Percent stats are fractions (5% → 0.05).
 */
const StatGrowth = z.object({
  base: StatBlock,
  growth: PartialStats,
  promotion: z.array(PartialStats).length(6),
  // A few agents' core steps grant %HP / %ATK (e.g. Zhao, Sunna); applied as static buffs.
  core: z.array(PartialStats.extend({ hpPct: z.number().optional(), atkPct: z.number().optional() })).length(7),
});

export const Agent = z.object({
  meta: Meta,
  id: z.string().regex(/^[a-z0-9-]+$/),
  gameId: z.number().int(),
  nameKo: z.string(), nameEn: z.string(),
  icon: z.string().optional(), // image path, resolved with imageUrl() so the host is configurable
  rarity: z.enum(["S", "A"]),
  attribute: Attribute,
  attributeVariant: z.string().optional(), // e.g. Frost (서리), Auric Ink, Honed Edge
  specialty: Specialty,
  attackType: z.enum(["slash", "strike", "pierce"]).optional(),
  faction: z.string().optional(),
  releaseVersion: z.string().optional(),
  stats: StatGrowth,
  skills: z.array(Skill),
  coreSkill: z.object({
    name: z.string().optional(),
    levels: z.array(z.object({ level: z.enum(["0", "A", "B", "C", "D", "E", "F"]), description: z.string(), effects: z.array(Buff) })),
    additionalAbility: z.object({ name: z.string(), description: z.string() }).optional(),
  }),
  mindscapes: z.array(z.object({
    rank: z.number().int().min(1).max(6), name: z.string(), nameKo: z.string().optional(), description: z.string(), effects: z.array(Buff),
  })),
  // Reworked older agents only: extra 6-rank upgrade track shown on Fandom as "Potential Vision".
  potentialVision: z.array(z.object({
    rank: z.number().int().min(1).max(6), name: z.string(), description: z.string(), effects: z.array(Buff),
  })).optional(),
  tags: z.array(z.string()),
  synergyAgents: z.array(z.string()),
});

/** Lv1 values; level/modification scaling comes from mechanics.weaponLevel / weaponStar. */
export const WEngine = z.object({
  meta: Meta,
  id: z.string(), gameId: z.number().int(), nameKo: z.string(), nameEn: z.string(), icon: z.string().optional(),
  rarity: z.enum(["S", "A", "B"]),
  specialty: Specialty,
  mainStat: z.object({ stat: z.enum(["atk", "def"]), value: z.number() }), // Armorer W-Engines use base DEF
  subStat: z.object({ stat: BuffStat, value: z.number(), element: Attribute.optional() }),
  passive: z.array(z.object({ overclock: z.number().int().min(1).max(5), description: z.string(), effects: z.array(Buff) })),
  signatureFor: z.string().optional(),
});

export const DiscSet = z.object({
  meta: Meta,
  id: z.string(), gameId: z.number().int(), nameKo: z.string(), nameEn: z.string(), icon: z.string().optional(),
  twoPiece: z.array(Buff),
  // effects: [] means the text is imported but not yet translated into calculator buffs.
  fourPiece: z.object({ description: z.string(), effects: z.array(Buff), conditional: z.boolean().optional() }).optional(),
});

export const Material = z.object({
  id: z.string(), nameKo: z.string(),
  rarity: z.enum(["S", "A", "B"]),
  category: z.enum(["agentPromotion", "skill", "coreSkill", "weeklyBoss", "credit", "exp", "wEngine"]),
  sources: z.array(z.string()),
});

const Cost = z.array(z.object({ step: z.string(), items: z.array(z.object({ materialId: z.string(), qty: z.number().int() })) }));
export const AgentCostTable = z.object({ meta: Meta, agentId: z.string(), level: Cost, skills: Cost, core: Cost });

export const RecommendedBuild = z.object({
  meta: Meta,
  agentId: z.string(), role: z.string(), rank: z.number().int().positive(),
  wEngines: z.array(z.object({ id: z.string(), rank: z.number().int(), note: z.string() })),
  // twoPc: 2pc sets that pair with this 4pc, best first.
  discSets: z.array(z.object({ fourPc: z.string(), twoPc: z.array(z.string()), rank: z.number().int(), note: z.string() })),
  mainStats: z.object({ slot4: z.array(BuffStat), slot5: z.array(BuffStat), slot6: z.array(BuffStat) }),
  subStatPriority: z.array(BuffStat),
  statTargets: z.partialRecord(BuffStat, z.number()).optional(),
  // members: one agent per slot; alternatives[i]: other agents that can take slot i.
  teams: z.array(z.object({ members: z.array(z.string()), alternatives: z.array(z.array(z.string())).optional(), note: z.string() })),
});

/** Game-wide constants (level factor, anomaly multipliers) — see data/mechanics.json. */
export const Mechanics = z.object({
  meta: Meta,
  levelFactor: z.array(z.number()).length(60),
  anomalies: z.record(z.string(), z.object({
    element: Attribute, multiplier: z.number(), procs: z.number().int(), disorder: z.object({ base: z.number(), perStep: z.number(), stepsPerSec: z.number() }),
  })),
  sheer: z.object({ atkToSheer: z.number() }),
  // Keyed by W-Engine rarity "S"|"A"|"B". weaponLevel[r][level] = main-stat rate (×1/10000), level 0..60.
  weaponLevel: z.record(z.string(), z.array(z.number()).length(61)),
  // weaponStar[r][modification 0..5] = { main, sub } rates (×1/10000).
  weaponStar: z.record(z.string(), z.array(z.object({ main: z.number(), sub: z.number() })).length(6)),
  // S-rank Drive Disc values: main stat at Lv15, sub-stat value per roll (Fandom "Drive Disc" page).
  disc: z.object({ mainMax: z.partialRecord(BuffStat, z.number()), subRoll: z.partialRecord(BuffStat, z.number()) }),
});

export type Attribute = z.infer<typeof Attribute>;
export type SkillType = z.infer<typeof SkillType>;
export type BuffStat = z.infer<typeof BuffStat>;
export type Buff = z.infer<typeof Buff>;
export type Agent = z.infer<typeof Agent>;
export type WEngine = z.infer<typeof WEngine>;
export type DiscSet = z.infer<typeof DiscSet>;
export type RecommendedBuild = z.infer<typeof RecommendedBuild>;
export type Mechanics = z.infer<typeof Mechanics>;
