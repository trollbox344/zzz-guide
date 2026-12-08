import type { BuffStat } from "./schema";

export const STAT_LABEL: Record<BuffStat | "hp" | "atk" | "def" | "impact" | "sheer", string> = {
  hp: "HP", atk: "공격력", def: "방어력", impact: "충격력", sheer: "관입력",
  atkPct: "공격력%", atkFlat: "공격력", hpPct: "HP%", hpFlat: "HP", defPct: "방어력%", defFlat: "방어력",
  critRate: "치명타 확률", critDmg: "치명타 피해", dmgBonus: "피해 증가", elementDmgBonus: "속성 피해 증가",
  penRatio: "관통률", penFlat: "관통 수치", defReduction: "방어력 감소", resReduction: "저항 감소", resIgnore: "저항 무시",
  dmgTaken: "받는 피해 증가", stunDmgMultiplier: "그로기 피해 배율", anomalyProficiency: "이상 마스터리",
  anomalyMastery: "이상 장악력", anomalyMasteryPct: "이상 장악력%", anomalyDmgBonus: "속성 이상 피해", disorderDmgBonus: "혼란 피해",
  impactPct: "충격력%", impactFlat: "충격력", energyRegen: "에너지 자동 회복", energyRegenPct: "에너지 자동 회복%",
  sheerForce: "관입력", sheerDmgBonus: "관입 피해 증가",
};

/** Stats stored as fractions (0.24 → 24%). */
export const PCT_STATS = new Set<string>([
  "atkPct", "hpPct", "defPct", "critRate", "critDmg", "dmgBonus", "elementDmgBonus", "penRatio", "defReduction",
  "resReduction", "resIgnore", "dmgTaken", "stunDmgMultiplier", "anomalyMasteryPct", "anomalyDmgBonus",
  "disorderDmgBonus", "impactPct", "energyRegenPct", "sheerDmgBonus",
]);

export const fmtStat = (stat: string, v: number) =>
  PCT_STATS.has(stat) ? `${+(v * 100).toFixed(1)}%` : Math.round(v * 10) / 10 + "";

export const ATTRIBUTE_LABEL: Record<string, string> = {
  physical: "물리", fire: "불", ice: "얼음", electric: "전기", ether: "에테르", wind: "바람", lumiflux: "루멘",
};
export const ATTRIBUTE_COLOR: Record<string, string> = {
  physical: "#f0c94a", fire: "#ff6b3d", ice: "#6fd3ff", electric: "#4f8bff", ether: "#ff4fd8", wind: "#5be3a2", lumiflux: "#ffe9a8",
};
export const SPECIALTY_LABEL: Record<string, string> = {
  attack: "강공", stun: "격파", anomaly: "이상", support: "지원", defense: "방어", rupture: "명파", armorer: "단조",
};
export const SKILL_TYPE_LABEL: Record<string, string> = {
  basic: "일반 공격", dodge: "회피", assist: "지원 스킬", special: "특수 스킬", exSpecial: "강화 특수 스킬",
  chain: "연계 스킬", ultimate: "궁극기", anomaly: "속성 이상",
};
export const ANOMALY_LABEL: Record<string, string> = { assault: "강격", burn: "연소", shatter: "쇄빙", shock: "감전", corruption: "침식" };
