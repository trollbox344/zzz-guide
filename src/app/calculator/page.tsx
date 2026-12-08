import type { Metadata } from "next";
import { CalculatorData, DEFAULT_AGENT } from "./data";

export const metadata: Metadata = { title: "딜 계산기" };

export default function CalculatorPage() {
  return <CalculatorData id={DEFAULT_AGENT} />;
}
