import type { Metadata } from "next";
import { loadAgents } from "@/lib/data";
import { CalculatorData } from "../data";

// One static page per agent (static export for GitHub Pages: only these paths exist).
export const generateStaticParams = () => loadAgents().map((a) => ({ agent: a.id }));

export async function generateMetadata({ params }: PageProps<"/calculator/[agent]">): Promise<Metadata> {
  const { agent } = await params;
  return { title: `${loadAgents().find((a) => a.id === agent)?.nameKo ?? "딜"} 계산기` };
}

export default async function AgentCalculatorPage({ params }: PageProps<"/calculator/[agent]">) {
  const { agent } = await params;
  return <CalculatorData id={agent} />;
}
