import Link from "next/link";
import GameImage from "@/components/GameImage";
import { loadAgents } from "@/lib/data";
import { ATTRIBUTE_COLOR, ATTRIBUTE_LABEL, SPECIALTY_LABEL } from "@/lib/labels";

export default function Home() {
  const agents = [...loadAgents()].sort((a, b) => b.gameId - a.gameId);
  return (
    <div className="space-y-8">
      <div className="space-y-2">
        <h1 className="text-2xl font-extrabold tracking-tight sm:text-3xl">에이전트</h1>
        <p className="text-muted">에이전트를 고르면 스탯·스킬 배율을 바탕으로 딜을 계산합니다. 최신 에이전트가 앞에 있습니다.</p>
      </div>
      <ul className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
        {agents.map((a) => (
          <li key={a.id}>
            <Link href={`/calculator?agent=${a.id}`}
              className="group flex items-center gap-3 rounded-2xl border border-line bg-surface p-4 transition hover:-translate-y-0.5 hover:border-accent/60 hover:bg-raised">
              <GameImage path={a.icon} alt={a.nameKo} label={a.nameKo} size={52} round color={ATTRIBUTE_COLOR[a.attribute]} />
              <span className="min-w-0">
                <span className="block truncate font-semibold group-hover:text-accent">{a.nameKo}</span>
                <span className="mt-0.5 flex items-center gap-1.5 text-xs text-muted">
                  <span className={a.rarity === "S" ? "font-bold text-accent" : "font-bold text-[#b48cff]"}>{a.rarity}</span>
                  <span aria-hidden className="size-1.5 rounded-full" style={{ background: ATTRIBUTE_COLOR[a.attribute] }} />
                  {ATTRIBUTE_LABEL[a.attribute]} · {SPECIALTY_LABEL[a.specialty]}
                </span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
