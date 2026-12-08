"use client";

import { Bar, BarChart, LabelList, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { damageRows, type Build, type CalcData } from "@/lib/calc/build";
import { MAX_SAVED, useBuild } from "./store";

const BAR = "#e0389f"; // validated: OKLCH L in dark band, ≥3:1 vs #0a0a0a (dataviz validate_palette)
const fmt = (n: number) => Math.round(n).toLocaleString("ko-KR");

type Props = { b: Build; dataFor: (b: Build) => CalcData; rowKey: string; rowLabel: string };

/** Save up to 3 builds and compare the selected hit's expected damage against the current build. */
export default function Compare({ b, dataFor, rowKey, rowLabel }: Props) {
  const { saved, setSaved, replace } = useBuild();
  const expectedOf = (x: Build) => damageRows(x, dataFor(x)).find((r) => r.key === rowKey)?.result.expected;

  const current = expectedOf(b) ?? 0;
  const rows = [
    { name: "현재", value: current },
    ...saved.filter((s) => s.b.agent === b.agent).map((s) => ({ name: s.name, value: expectedOf(s.b) ?? 0 })),
  ];
  const otherAgent = saved.filter((s) => s.b.agent !== b.agent);
  const nextName = ["A", "B", "C"].find((n) => !saved.some((s) => s.name === n)) ?? "";

  return (
    <section className="space-y-5 rounded-2xl border border-line bg-surface p-6">
      <header className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <h2 className="flex items-center gap-2 text-base font-bold"><span aria-hidden className="h-4 w-1 rounded-full bg-accent" />빌드 비교</h2>
        <span className="text-xs text-subtle">{rowLabel} 기댓값</span>
      </header>
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" disabled={saved.length >= MAX_SAVED}
          className="rounded-full border border-line px-4 py-1.5 text-sm transition hover:border-accent/60 disabled:opacity-40"
          onClick={() => setSaved([...saved, { name: nextName, b }])}>
          현재 빌드를 {nextName || "?"}로 저장
        </button>
        {saved.map((s) => (
          <span key={s.name} className="flex items-center gap-1 rounded-md bg-raised px-2 py-1 text-xs">
            <button type="button" className="underline disabled:no-underline disabled:opacity-50" disabled={s.b.agent !== b.agent}
              onClick={() => replace(s.b)} title="이 빌드 불러오기">빌드 {s.name}</button>
            <button type="button" aria-label={`빌드 ${s.name} 삭제`} className="text-muted hover:text-white"
              onClick={() => setSaved(saved.filter((x) => x.name !== s.name))}>✕</button>
          </span>
        ))}
      </div>
      {saved.length >= MAX_SAVED && <p className="text-xs text-subtle">최대 {MAX_SAVED}개까지 저장됩니다. 하나를 지운 뒤 저장하세요.</p>}

      {rows.length > 1 ? (
        <>
          <div style={{ height: rows.length * 40 + 16 }} aria-hidden>
            <ResponsiveContainer>
              <BarChart data={rows} layout="vertical" margin={{ top: 4, right: 72, bottom: 4, left: 4 }}>
                <XAxis type="number" hide />
                <YAxis type="category" dataKey="name" width={44} tickLine={false} axisLine={false} tick={{ fill: "#a3a3a3", fontSize: 12 }} />
                <Tooltip cursor={{ fill: "#ffffff10" }} formatter={(v) => [fmt(Number(v)), "기댓값"]}
                  contentStyle={{ background: "#17171b", border: "1px solid #333", borderRadius: 6 }} labelStyle={{ color: "#ececec" }} itemStyle={{ color: "#ececec" }} />
                <Bar dataKey="value" fill={BAR} barSize={20} radius={[0, 4, 4, 0]} isAnimationActive={false}>
                  <LabelList dataKey="value" position="right" formatter={(v) => fmt(Number(v))} fill="#d4d4d4" fontSize={12} />
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
          {/* Table view: same numbers for screen readers and exact reading. */}
          <table className="w-full text-sm">
            <thead className="text-left text-muted">
              <tr><th className="font-normal">빌드</th><th className="text-right font-normal">기댓값</th><th className="text-right font-normal">현재 대비</th></tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.name} className="border-t border-line/60">
                  <td>{r.name}</td>
                  <td className="text-right tabular-nums">{fmt(r.value)}</td>
                  <td className="text-right tabular-nums">{r.name === "현재" || !current ? "—" : `${r.value >= current ? "+" : ""}${((r.value / current - 1) * 100).toFixed(1)}%`}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      ) : (
        <p className="text-xs text-subtle">빌드를 저장한 뒤 장비를 바꾸면, 같은 타격의 기댓값을 막대로 비교합니다.</p>
      )}
      {otherAgent.length > 0 && (
        <p className="text-xs text-subtle">다른 에이전트 빌드({otherAgent.map((s) => s.name).join(", ")})는 비교에서 빠집니다.</p>
      )}
    </section>
  );
}
