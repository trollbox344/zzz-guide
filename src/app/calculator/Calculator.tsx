"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import GameImage from "@/components/GameImage";
import { Build, SLOT_MAINS, damageRows, effectiveSkillLevel, effects, stats, subStatValue, type CalcData } from "@/lib/calc/build";
import type { StatSheet } from "@/lib/calc/stats";
import { BUFF_STATS, type Agent, type Buff, type BuffStat, type Mechanics, type RecommendedBuild, type WEngine } from "@/lib/schema";
import { ANOMALY_LABEL, ATTRIBUTE_COLOR, ATTRIBUTE_LABEL, PCT_STATS, SKILL_TYPE_LABEL, SPECIALTY_LABEL, STAT_LABEL, fmtStat } from "@/lib/labels";
import Compare from "./Compare";
import { buildUrl, readSavedBuild, readSavedList, saveBuild, useBuild } from "./store";

type Passive = { description: string; effects: Buff[] };
type Props = {
  agents: { id: string; nameKo: string; specialty: string; gameId: number; icon?: string; attribute: string }[];
  agent: Pick<Agent, "id" | "nameKo" | "icon" | "attribute" | "specialty" | "rarity" | "stats" | "skills"> & {
    verified: boolean;
    coreSkill: { levels: { effects: Buff[] }[] };
    mindscapes: { rank: number; name: string; effects: Buff[] }[];
  };
  wEngines: (Pick<WEngine, "id" | "nameKo" | "icon" | "rarity" | "specialty" | "mainStat" | "subStat" | "signatureFor"> & { passive: Passive[] })[];
  discs: { id: string; nameKo: string; icon?: string; twoPiece: Buff[]; fourPiece: Passive }[];
  mechanics: Mechanics;
  rec?: Pick<RecommendedBuild, "discSets" | "mainStats" | "subStatPriority" | "teams">;
};

const CORE_LABELS = ["없음", "A", "B", "C", "D", "E", "F"];
const SKILL_ORDER = ["basic", "dodge", "assist", "special", "exSpecial", "chain", "ultimate", "anomaly"];
const RARITY_ORDER: Record<string, number> = { S: 0, A: 1, B: 2 };
const fmt = (n: number) => Math.round(n).toLocaleString("ko-KR");

export default function Calculator({ agents, agent, wEngines, discs, mechanics, rec }: Props) {
  const router = useRouter();
  const { b, loaded, patch, replace, setSaved } = useBuild();
  const [selected, setSelected] = useState<string>("");
  const signature = wEngines.find((w) => w.signatureFor === agent.id)?.id ?? "";

  // Load the saved build for this agent (URL first, then localStorage) and the comparison slots.
  useEffect(() => {
    const saved = readSavedBuild();
    replace({ ...saved, agent: agent.id, wEngine: saved.agent === agent.id ? saved.wEngine : signature });
    setSaved(readSavedList());
  }, [agent.id, signature, replace, setSaved]);

  useEffect(() => {
    if (loaded) saveBuild(b);
  }, [b, loaded]);

  const dataFor = useMemo(
    () => (x: Build): CalcData => ({ agent, wEngine: wEngines.find((w) => w.id === x.wEngine), discs, mechanics }),
    [agent, wEngines, discs, mechanics],
  );
  const data = useMemo(() => dataFor(b), [dataFor, b]);
  const rows = useMemo(() => damageRows(b, data), [b, data]);
  const panel = useMemo(() => stats(b, data, false), [b, data]);
  const combat = useMemo(() => stats(b, data, true), [b, data]);
  const row = rows.find((r) => r.key === selected) ?? rows.reduce((m, r) => (r.result.expected > (m?.result.expected ?? -1) ? r : m), rows[0]);
  const ranking = useMemo(() => (row ? subStatValue(b, data, row.hit) : []), [b, data, row]);
  const fx = useMemo(() => effects(b, data), [b, data]);

  function switchAgent(id: string) {
    const sig = wEngines.find((w) => w.signatureFor === id)?.id ?? "";
    router.push(buildUrl({ ...b, agent: id, wEngine: sig }));
    setSelected("");
  }

  // Only W-Engines of the agent's specialty (plus a saved off-specialty pick, so it isn't silently dropped).
  const engineOptions = wEngines
    .filter((x) => x.specialty === agent.specialty || x.id === b.wEngine)
    .sort((x, y) => +(y.id === signature) - +(x.id === signature) || RARITY_ORDER[x.rarity] - RARITY_ORDER[y.rarity] || x.nameKo.localeCompare(y.nameKo, "ko"));
  const w = wEngines.find((x) => x.id === b.wEngine);
  const set4 = discs.find((d) => d.id === b.set4);
  const set2 = discs.find((d) => d.id === b.set2);

  // Recommended discs / main stats go on top of the option lists (data: Prydwen guide, scripts/import-prydwen.mjs).
  const statName = (s: BuffStat) => (s === "elementDmgBonus" ? `${ATTRIBUTE_LABEL[agent.attribute]} 피해` : STAT_LABEL[s]);
  const discName = (id: string) => discs.find((d) => d.id === id)?.nameKo ?? id;
  const recMains = rec
    ? ([4, 5, 6] as const).map((n) => `${n}번 ${rec.mainStats[`slot${n}`].map(statName).join(" > ")}`).join(" · ")
    : "";
  const recSubs = rec ? `서브 ${rec.subStatPriority.map(statName).join(" > ")}` : "";
  const rec4 = rec?.discSets.map((d) => d.fourPc) ?? [];
  // 2pc picks follow the chosen 4pc; if it isn't a recommended one, those of the top 4pc are shown.
  const rec2Of = rec?.discSets.find((d) => d.fourPc === b.set4) ?? rec?.discSets[0];
  const rec2 = rec2Of?.twoPc ?? [];
  const discOptions = (key: "set4" | "set2") => {
    const top = key === "set4" ? rec4 : rec2;
    const firstMain = rec && ([4, 5, 6] as const).map((n) => rec.mainStats[`slot${n}`][0]).filter(Boolean).map(statName).join("/");
    return (
      <>
        <option value="">없음</option>
        {top.length > 0 && (
          <optgroup label="추천 (Prydwen 공략 기준)">
            <option disabled>추천 메인 · {recMains}</option>
            <option disabled>추천 {recSubs}</option>
            {top.map((id, i) => (
              <option key={id} value={id}>
                ★{i + 1} {discName(id)}
                {key === "set4" ? ` — 메인 ${firstMain}` : rec2Of ? ` — ${discName(rec2Of.fourPc)} 4세트와 조합` : ""}
              </option>
            ))}
          </optgroup>
        )}
        <optgroup label={top.length ? "그 외 디스크" : "전체 디스크"}>
          {discs.filter((d) => !top.includes(d.id)).map((d) => <option key={d.id} value={d.id}>{d.nameKo}</option>)}
        </optgroup>
      </>
    );
  };
  const mainOptions = (slot: 4 | 5 | 6) => {
    const top = (rec?.mainStats[`slot${slot}`] ?? []).filter((s) => (SLOT_MAINS[slot] as readonly BuffStat[]).includes(s));
    return (
      <>
        {top.length > 0 && (
          <optgroup label="추천">
            {top.map((s, i) => <option key={s} value={s}>★{i + 1} {statName(s)}</option>)}
          </optgroup>
        )}
        <optgroup label={top.length ? "그 외" : "전체"}>
          {SLOT_MAINS[slot].filter((s) => !top.includes(s)).map((s) => <option key={s} value={s}>{statName(s)}</option>)}
        </optgroup>
      </>
    );
  };
  const sorted = [...rows].sort((x, y) => SKILL_ORDER.indexOf(x.skillType) - SKILL_ORDER.indexOf(y.skillType));
  const statKeys: (keyof StatSheet & keyof typeof STAT_LABEL)[] = [
    "atk", "hp", "def", "impact", "critRate", "critDmg", "penRatio", "penFlat", "anomalyProficiency", "anomalyMastery",
    ...(agent.specialty === "rupture" ? (["sheerForce"] as const) : []),
  ];
  const hitLabel = (r: NonNullable<typeof row>) => `${r.skill} · ${r.skillType === "anomaly" ? ANOMALY_LABEL[r.label] : r.label}`;

  return (
    <div className="space-y-8">
      {/* Agent header */}
      <section className="relative overflow-hidden rounded-3xl border border-line bg-surface p-6 sm:p-8">
        <div aria-hidden className="pointer-events-none absolute -top-24 -right-24 size-72 rounded-full opacity-20 blur-3xl"
          style={{ background: ATTRIBUTE_COLOR[agent.attribute] }} />
        <div className="relative flex flex-col gap-6 lg:flex-row lg:items-center">
          <div className="flex items-center gap-5">
            <GameImage path={agent.icon} alt={agent.nameKo} label={agent.nameKo} size={88} round color={ATTRIBUTE_COLOR[agent.attribute]} />
            <div className="space-y-2">
              <h1 className="text-2xl font-extrabold tracking-tight sm:text-3xl">{agent.nameKo}</h1>
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <Chip tone="accent">{agent.rarity}급</Chip>
                <Chip><span aria-hidden className="mr-1.5 inline-block size-2 rounded-full" style={{ background: ATTRIBUTE_COLOR[agent.attribute] }} />{ATTRIBUTE_LABEL[agent.attribute]}</Chip>
                <Chip>{SPECIALTY_LABEL[agent.specialty]}</Chip>
                {!agent.verified && <Chip tone="warn">데이터 미검증</Chip>}
              </div>
            </div>
          </div>
          <div className="grid flex-1 grid-cols-2 gap-4 sm:grid-cols-3 lg:max-w-3xl lg:grid-cols-6 lg:ml-auto">
            <Field label="에이전트 변경" className="col-span-2 sm:col-span-3 lg:col-span-2">
              <select value={agent.id} onChange={(e) => switchAgent(e.target.value)}>
                {agents.map((a) => <option key={a.id} value={a.id}>{a.nameKo} ({SPECIALTY_LABEL[a.specialty]})</option>)}
              </select>
            </Field>
            <Num label="레벨" value={b.level} min={1} max={60} onChange={(level) => patch({ level })} />
            <Field label="돌파">
              <select value={b.promotion} onChange={(e) => patch({ promotion: +e.target.value })}>
                {[0, 1, 2, 3, 4, 5].map((p) => <option key={p} value={p}>{p}단계</option>)}
              </select>
            </Field>
            <Field label="코어 스킬">
              <select value={b.core} onChange={(e) => patch({ core: +e.target.value })}>
                {CORE_LABELS.map((c, i) => <option key={c} value={i}>{c}</option>)}
              </select>
            </Field>
            <Num label="스킬 레벨" value={b.skillLevel} min={1} max={16} onChange={(skillLevel) => patch({ skillLevel })} />
            <Field label="영화" className="lg:col-start-3">
              <select value={b.mindscape} onChange={(e) => patch({ mindscape: +e.target.value })}>
                {[0, 1, 2, 3, 4, 5, 6].map((m) => <option key={m} value={m}>{m}돌</option>)}
              </select>
            </Field>
            {b.mindscape >= 3 && (
              <p className="col-span-2 self-end pb-2 text-xs text-muted sm:col-span-3">
                영화 {b.mindscape >= 5 ? 5 : 3}: 스킬 레벨 +{b.mindscape >= 5 ? 4 : 2} → Lv.{effectiveSkillLevel(b)}
              </p>
            )}
          </div>
        </div>
      </section>

      <div className="grid gap-8 lg:grid-cols-[400px_1fr]">
        <div className="space-y-6">
          <Card title="W-엔진" hint={`${SPECIALTY_LABEL[agent.specialty]} 특성 ${engineOptions.length}개`}>
            <div className="flex items-center gap-4">
              <GameImage path={w?.icon} alt={w?.nameKo ?? "W-엔진 없음"} label={w?.nameKo ?? "－"} size={64} />
              <Field label="W-엔진" className="flex-1">
                <select value={b.wEngine} onChange={(e) => patch({ wEngine: e.target.value })}>
                  <option value="">없음</option>
                  {engineOptions.map((x) => (
                    <option key={x.id} value={x.id}>{x.id === signature ? "★ " : ""}{x.rarity} {x.nameKo}</option>
                  ))}
                </select>
              </Field>
            </div>
            <div className="grid grid-cols-3 gap-3">
              <Num label="레벨" value={b.wLevel} min={0} max={60} onChange={(wLevel) => patch({ wLevel })} />
              <Num label="돌파" value={b.wMod} min={0} max={5} onChange={(wMod) => patch({ wMod })} />
              <Num label="정제" value={b.wOverclock} min={1} max={5} onChange={(wOverclock) => patch({ wOverclock })} />
            </div>
            {w && <Note>{w.passive[b.wOverclock - 1]?.description}</Note>}
          </Card>

          <Card title="드라이브 디스크" hint="S급 +15 기준">
            {([["4세트", "set4", set4], ["2세트", "set2", set2]] as const).map(([label, key, cur]) => (
              <div key={key} className="flex items-center gap-4">
                <GameImage path={cur?.icon} alt={cur?.nameKo ?? `${label} 없음`} label={cur?.nameKo ?? "－"} size={48} />
                <Field label={label} className="flex-1">
                  <select value={b[key]} onChange={(e) => patch({ [key]: e.target.value } as Partial<Build>)}>
                    {discOptions(key)}
                  </select>
                </Field>
              </div>
            ))}
            {set4?.fourPiece.description && <Note>4세트 · {set4.fourPiece.description}</Note>}
            <div className="grid grid-cols-3 gap-3">
              {([4, 5, 6] as const).map((slot) => {
                const key = `main${slot}` as "main4" | "main5" | "main6";
                return (
                  <Field key={slot} label={`${slot}번 메인`}>
                    <select value={b[key]} onChange={(e) => patch({ [key]: e.target.value } as Partial<Build>)}>
                      {mainOptions(slot)}
                    </select>
                  </Field>
                );
              })}
            </div>
            <div className="space-y-3 border-t border-line pt-5">
              <div className="flex items-center justify-between text-sm">
                <span className="font-medium">서브 옵션 횟수</span>
                <button type="button" className="rounded-full bg-raised px-3 py-1 text-xs text-muted transition hover:text-ink"
                  onClick={() => patch({ subs: { critRate: 8, critDmg: 8, atkPct: 4 } })}>
                  예시 값 채우기
                </button>
              </div>
              <div className="grid grid-cols-2 gap-3">
                {(Object.keys(mechanics.disc.subRoll) as BuffStat[]).map((s) => (
                  <Num key={s} label={`${STAT_LABEL[s]} (+${fmtStat(s, mechanics.disc.subRoll[s] ?? 0)}/회)`} value={b.subs[s] ?? 0} min={0} max={60}
                    onChange={(n) => patch({ subs: { ...b.subs, [s]: n } })} />
                ))}
              </div>
            </div>
          </Card>

          <Card title="적용 효과" hint="W-엔진·4세트·코어·영화">
            <p className="text-xs leading-relaxed text-muted">
              <Chip tone="warn">자동 추출</Chip> 효과 문장에서 기계적으로 뽑은 수치입니다. 조건을 읽고 실제 상황에 맞게 켜고 끄세요.
            </p>
            {fx.length === 0 && <p className="text-sm text-subtle">계산에 쓰이는 효과가 없습니다.</p>}
            <ul className="space-y-3">
              {fx.map((e) => (
                <li key={e.id} className={`rounded-xl bg-raised p-4 text-sm transition ${e.on ? "" : "opacity-50"}`}>
                  <div className="flex flex-wrap items-center gap-3">
                    <label className="flex items-center gap-2.5">
                      <input type="checkbox" checked={e.on} onChange={(ev) => patch({ toggles: { ...b.toggles, [e.id]: ev.target.checked } })} />
                      <span className="text-xs text-muted">{e.source}</span>
                      <span className="font-semibold">
                        {STAT_LABEL[e.buff.stat]}
                        {e.buff.element ? `(${ATTRIBUTE_LABEL[e.buff.element]})` : ""} +{fmtStat(e.buff.stat, e.buff.value)}
                        {e.buff.appliesTo !== "all" ? ` · ${e.buff.appliesTo.map((t) => SKILL_TYPE_LABEL[t]).join("/")}` : ""}
                      </span>
                    </label>
                    {e.buff.stacks && (
                      <label className="ml-auto flex items-center gap-2 text-xs text-muted">
                        중첩
                        <input type="number" className="w-16" min={0} max={e.buff.stacks.max} value={e.stacks}
                          onChange={(ev) => Number.isFinite(ev.target.valueAsNumber) && patch({ stacks: { ...b.stacks, [e.id]: Math.max(0, Math.min(e.buff.stacks!.max, ev.target.valueAsNumber)) } })} />
                        / {e.buff.stacks.max}
                      </label>
                    )}
                  </div>
                  {e.buff.condition && <p className="mt-2 text-xs leading-relaxed text-subtle">{e.buff.condition}</p>}
                </li>
              ))}
            </ul>
          </Card>

          <Card title="추가 버프" hint="파티원·조건부 효과 직접 입력">
            {b.extra.map((e, i) => (
              <div key={i} className="flex items-end gap-3">
                <Field label="스탯" className="flex-1">
                  <select value={e.stat} onChange={(ev) => patch({ extra: b.extra.map((x, j) => (j === i ? { ...x, stat: ev.target.value as BuffStat } : x)) })}>
                    {BUFF_STATS.map((s) => <option key={s} value={s}>{STAT_LABEL[s]}</option>)}
                  </select>
                </Field>
                <Num label={PCT_STATS.has(e.stat) ? "값(%)" : "값"} value={PCT_STATS.has(e.stat) ? +(e.value * 100).toFixed(2) : e.value} step={0.1}
                  onChange={(v) => patch({ extra: b.extra.map((x, j) => (j === i ? { ...x, value: PCT_STATS.has(x.stat) ? v / 100 : v } : x)) })} />
                <label className="flex h-[38px] items-center gap-1.5 text-xs text-muted">
                  <input type="checkbox" checked={e.inCombatOnly} onChange={(ev) => patch({ extra: b.extra.map((x, j) => (j === i ? { ...x, inCombatOnly: ev.target.checked } : x)) })} />
                  전투 중
                </label>
                <button type="button" aria-label="버프 삭제" className="grid h-[38px] place-items-center px-1 text-subtle hover:text-ink"
                  onClick={() => patch({ extra: b.extra.filter((_, j) => j !== i) })}>✕</button>
              </div>
            ))}
            <button type="button" className="w-full rounded-xl border border-dashed border-line py-2.5 text-sm text-muted transition hover:border-accent/60 hover:text-accent"
              onClick={() => patch({ extra: [...b.extra, { stat: "dmgBonus", value: 0.1, inCombatOnly: true }] })}>
              + 버프 추가
            </button>
          </Card>

          <Card title="적">
            <div className="grid grid-cols-2 gap-3">
              <Num label="레벨" value={b.enemy.level} min={1} max={100} onChange={(level) => patch({ enemy: { ...b.enemy, level } })} />
              <Num label="방어력" value={b.enemy.def} min={0} onChange={(def) => patch({ enemy: { ...b.enemy, def } })} />
              <Num label={`${ATTRIBUTE_LABEL[agent.attribute]} 저항(%)`} value={+(b.enemy.res * 100).toFixed(1)} min={-200} max={200} step={5} onChange={(r) => patch({ enemy: { ...b.enemy, res: r / 100 } })} />
              <Num label="그로기 배율(%)" value={+(b.enemy.stunMultiplier * 100).toFixed(0)} min={100} max={500} step={5} onChange={(s) => patch({ enemy: { ...b.enemy, stunMultiplier: s / 100 } })} />
            </div>
            <label className="flex items-center gap-2.5 text-sm">
              <input type="checkbox" checked={b.enemy.stunned} onChange={(e) => patch({ enemy: { ...b.enemy, stunned: e.target.checked } })} />
              그로기 상태
            </label>
            <Note>기본 방어력 794는 Lv60 예시값입니다. 실제 적 방어력은 적마다 다릅니다.</Note>
          </Card>
        </div>

        <div className="min-w-0 space-y-6">
          {row && (
            <section className="flex flex-wrap items-end justify-between gap-4 rounded-2xl border border-accent/30 bg-gradient-to-br from-accent/10 to-transparent p-6">
              <div>
                <p className="text-xs text-muted">가장 높은 / 선택한 타격 기댓값</p>
                <p className="mt-1 text-sm font-medium">{hitLabel(row)}</p>
              </div>
              <p className="text-3xl font-extrabold tracking-tight text-accent tabular-nums sm:text-4xl">{fmt(row.result.expected)}</p>
            </section>
          )}

          <Card title="스탯" hint="상세창 / 전투 중">
            <dl className="grid grid-cols-1 gap-x-8 sm:grid-cols-2">
              {statKeys.map((k) => (
                <div key={k} className="flex items-baseline justify-between border-b border-line/60 py-2.5 text-sm">
                  <dt className="text-muted">{STAT_LABEL[k]}</dt>
                  <dd className="tabular-nums">
                    {fmtStat(k, panel[k])}
                    {combat[k] !== panel[k] && <span className="ml-2 text-accent">→ {fmtStat(k, combat[k])}</span>}
                  </dd>
                </div>
              ))}
            </dl>
          </Card>

          <Card title="스킬별 데미지" hint={`스킬 Lv.${effectiveSkillLevel(b)} · 행을 누르면 계산 내역이 바뀝니다`}>
            <div className="-mx-2 overflow-x-auto">
              <table className="w-full min-w-[560px] text-sm">
                <thead className="text-left text-xs text-subtle">
                  <tr>
                    <th className="px-2 pb-3 font-medium">스킬</th><th className="px-2 pb-3 font-medium">타격</th>
                    <th className="px-2 pb-3 text-right font-medium">배율</th><th className="px-2 pb-3 text-right font-medium">비치명</th>
                    <th className="px-2 pb-3 text-right font-medium">치명</th><th className="px-2 pb-3 text-right font-medium">기댓값</th>
                  </tr>
                </thead>
                <tbody>
                  {sorted.map((r) => (
                    <tr key={r.key} onClick={() => setSelected(r.key)} aria-selected={r === row}
                      className={`cursor-pointer border-t border-line/60 transition hover:bg-raised ${r === row ? "bg-raised" : ""}`}>
                      <td className={`px-2 py-2.5 ${r === row ? "border-l-2 border-accent" : "border-l-2 border-transparent"}`}>
                        <button type="button" className="text-left" onClick={() => setSelected(r.key)}>
                          <span className="block text-xs text-subtle">{SKILL_TYPE_LABEL[r.skillType]}</span>{r.skill}
                        </button>
                      </td>
                      <td className="px-2 text-muted">{r.skillType === "anomaly" ? ANOMALY_LABEL[r.label] : r.label}</td>
                      <td className="px-2 text-right text-muted tabular-nums">{+r.mv.toFixed(1)}%</td>
                      <td className="px-2 text-right tabular-nums">{fmt(r.result.nonCrit)}</td>
                      <td className="px-2 text-right tabular-nums">{fmt(r.result.crit)}</td>
                      <td className="px-2 text-right font-semibold text-accent tabular-nums">{fmt(r.result.expected)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Note>
              {agent.skills.length === 0 && "이 에이전트의 스킬 배율이 아직 위키에 없습니다(출시 예정 또는 미반영). 속성 이상 데미지만 표시합니다.\n"}
              {agent.specialty === "armorer" && "단조 특성은 방어력 기준 예리 피해로 계산합니다. 예리 피해의 치명타는 실제로 열상 피해 보너스를 쓰지만 여기서는 치명타 피해로 계산합니다.\n"}
              모든 타격을 에이전트 속성·공격력({agent.specialty === "rupture" ? "명파는 관입력" : "기준"})으로 계산합니다. 혼합 속성 타격이나 HP·방어력 계수 스킬은 실제와 다를 수 있습니다.
            </Note>
          </Card>

          {row && (
            <div className="grid gap-6 md:grid-cols-2">
              <Card title="계산 내역" hint={hitLabel(row)}>
                <dl className="text-sm">
                  {row.result.terms.map((t) => (
                    <div key={t.name} className="flex justify-between border-b border-line/60 py-2">
                      <dt className="text-muted">{t.name}</dt>
                      <dd className="tabular-nums">{t.value >= 100 ? fmt(t.value) : t.value.toFixed(4)}</dd>
                    </div>
                  ))}
                  <div className="flex justify-between pt-3 font-semibold">
                    <dt>기댓값</dt><dd className="text-accent tabular-nums">{fmt(row.result.expected)}</dd>
                  </div>
                </dl>
              </Card>
              <Card title="서브 옵션 가성비" hint="1회 강화당 기댓값 증가">
                <ul className="space-y-2.5 text-sm">
                  {ranking.map((x) => {
                    const max = Math.max(ranking[0]?.gain ?? 0, 1e-9);
                    return (
                      <li key={x.stat} className="grid grid-cols-[96px_1fr_64px] items-center gap-3">
                        <span className="text-muted">{STAT_LABEL[x.stat]}</span>
                        <span className="h-2 rounded-full bg-raised">
                          <span className="block h-2 rounded-full bg-accent-2" style={{ width: `${Math.max(0, (x.gain / max) * 100)}%` }} />
                        </span>
                        <span className="text-right tabular-nums">+{(x.gain * 100).toFixed(2)}%</span>
                      </li>
                    );
                  })}
                </ul>
              </Card>
            </div>
          )}

          {row && <Compare b={b} dataFor={dataFor} rowKey={row.key} rowLabel={hitLabel(row)} />}

          <button type="button" className="rounded-full bg-accent px-5 py-2.5 text-sm font-semibold text-accent-ink transition hover:brightness-110"
            onClick={() => navigator.clipboard?.writeText(window.location.href)}>
            이 빌드 링크 복사
          </button>
        </div>
      </div>

      <Card title="추천 파티" hint="Prydwen 공략 추천 팀 · 엔드 콘텐츠 사용률 상위 조합">
        {rec?.teams.length ? (
          <ul className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {rec.teams.map((t, i) => (
              <li key={i} className="space-y-3 rounded-xl bg-raised p-4">
                <p className="text-xs text-muted">{t.note}</p>
                <div className="flex flex-wrap gap-4">
                  {t.members.map((id, slot) => {
                    const m = agents.find((x) => x.id === id);
                    const alts = (t.alternatives?.[slot] ?? []).map((a) => agents.find((x) => x.id === a)?.nameKo ?? a);
                    return (
                      <div key={slot} className="flex w-24 flex-col items-center gap-1.5 text-center">
                        <Link href={`/calculator/${id}`} className="flex flex-col items-center gap-1.5 hover:text-accent">
                          <GameImage path={m?.icon} alt={m?.nameKo ?? id} label={m?.nameKo ?? id} size={56} round color={m ? ATTRIBUTE_COLOR[m.attribute] : undefined} />
                          <span className={`text-sm ${id === agent.id ? "font-bold text-accent" : ""}`}>{m?.nameKo ?? id}</span>
                        </Link>
                        {alts.length > 0 && <span className="text-[11px] leading-snug text-subtle">대체: {alts.join(", ")}</span>}
                      </div>
                    );
                  })}
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-subtle">이 에이전트의 추천 파티 정보가 아직 없습니다.</p>
        )}
      </Card>
    </div>
  );
}

function Card({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return (
    <section className="space-y-5 rounded-2xl border border-line bg-surface p-6">
      <header className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <h2 className="flex items-center gap-2 text-base font-bold">
          <span aria-hidden className="h-4 w-1 rounded-full bg-accent" />
          {title}
        </h2>
        {hint && <span className="text-xs text-subtle">{hint}</span>}
      </header>
      {children}
    </section>
  );
}

function Field({ label, className = "", children }: { label: string; className?: string; children: ReactNode }) {
  return (
    <label className={`flex min-w-0 flex-col gap-1.5 text-xs text-muted ${className}`}>
      {label}
      <span className="text-sm text-ink [&>*]:w-full">{children}</span>
    </label>
  );
}

function Num({ label, value, onChange, min, max, step = 1 }: { label: string; value: number; onChange: (v: number) => void; min?: number; max?: number; step?: number }) {
  return (
    <Field label={label}>
      <input type="number" inputMode="decimal" value={value} min={min} max={max} step={step}
        onChange={(e) => {
          const v = e.target.valueAsNumber;
          if (Number.isFinite(v)) onChange(Math.min(max ?? Infinity, Math.max(min ?? -Infinity, v)));
        }} />
    </Field>
  );
}

function Chip({ children, tone }: { children: ReactNode; tone?: "accent" | "warn" }) {
  const cls = tone === "accent" ? "bg-accent/15 text-accent" : tone === "warn" ? "bg-accent-2/15 text-[#ff7ac8]" : "bg-raised text-muted";
  return <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ${cls}`}>{children}</span>;
}

function Note({ children }: { children: ReactNode }) {
  return <p className="rounded-xl bg-raised/60 p-3 text-xs leading-relaxed whitespace-pre-line text-muted">{children}</p>;
}
