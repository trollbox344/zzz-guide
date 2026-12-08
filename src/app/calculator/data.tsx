import { loadAgents, loadBuilds, loadDiscs, loadMechanics, loadWEngineKo, loadWEngines } from "@/lib/data";
import Calculator from "./Calculator";

export const DEFAULT_AGENT = "miyabi";

/** Server-side props for one agent's calculator page (built statically per agent). */
export function CalculatorData({ id }: { id: string }) {
  const agents = loadAgents();
  const a = agents.find((x) => x.id === id) ?? agents.find((x) => x.id === DEFAULT_AGENT) ?? agents[0];

  // Only what the client needs: one agent's skills, not all 62 (≈5 MB).
  const agent = {
    id: a.id, nameKo: a.nameKo, icon: a.icon, attribute: a.attribute, specialty: a.specialty, rarity: a.rarity, stats: a.stats, verified: a.meta.verified,
    skills: a.skills.map((s) => ({ ...s, description: "" })),
    coreSkill: { levels: a.coreSkill.levels.map((l) => ({ effects: l.effects })) },
    mindscapes: a.mindscapes.map((m) => ({ rank: m.rank, name: m.name, effects: m.effects })),
  };
  const agentList = agents
    .map((x) => ({ id: x.id, nameKo: x.nameKo, specialty: x.specialty, gameId: x.gameId, icon: x.icon, attribute: x.attribute }))
    .sort((x, y) => x.nameKo.localeCompare(y.nameKo, "ko"));
  const ko = loadWEngineKo();
  const wEngines = loadWEngines().map((w) => ({
    id: w.id, nameKo: w.nameKo, icon: w.icon, rarity: w.rarity, specialty: w.specialty, mainStat: w.mainStat, subStat: w.subStat,
    signatureFor: w.signatureFor,
    passive: w.passive.map((p, i) => ({ description: ko[w.id]?.[i] ?? p.description, effects: p.effects })),
  }));
  const discs = loadDiscs().map((d) => ({
    id: d.id, nameKo: d.nameKo, icon: d.icon, twoPiece: d.twoPiece,
    fourPiece: { description: d.fourPiece?.description ?? "", effects: d.fourPiece?.effects ?? [] },
  }));

  const b = loadBuilds().find((x) => x.agentId === a.id);
  const rec = b && { discSets: b.discSets, mainStats: b.mainStats, subStatPriority: b.subStatPriority, teams: b.teams };

  return <Calculator agents={agentList} agent={agent} wEngines={wEngines} discs={discs} mechanics={loadMechanics()} rec={rec} />;
}
