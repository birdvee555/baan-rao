"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition, type ReactNode } from "react";
import { addWellnessHabit, saveWeight, setWellnessHabit } from "@/lib/actions/wellness";
import { dayOffset, showDay, thaiToday, weekStart, type HabitCheck, type WeightEntry, type WellnessHabit } from "@/lib/wellness";
import Sheet from "./Sheet";

const card = "space-y-3 rounded-3xl border border-mint-100 bg-white p-4 shadow-sm";
const primary = "min-h-11 rounded-2xl bg-mint-700 px-4 font-semibold text-white disabled:opacity-50";
const field = "min-h-11 w-full rounded-xl border border-mint-200 bg-white px-3";

export function WellnessChart({ today, entries, label, unit }: {
  today: string; entries: { day: string; value: number }[]; label: string; unit: string;
}) {
  const start = dayOffset(today, -29);
  const points = entries.filter(({ day }) => day >= start && day <= today).reverse();
  if (!points.length) return <p className="text-sm text-ink-soft">ยังไม่มีข้อมูลในช่วง 30 วันนี้</p>;

  const min = Math.floor(Math.min(...points.map((point) => point.value)) - 0.5);
  const max = Math.ceil(Math.max(...points.map((point) => point.value)) + 0.5);
  const positions = points.map(({ day, value }) => ({
    day,
    value,
    x: 47 + (Date.parse(day) - Date.parse(start)) / 86400000 / 29 * 274,
    y: 140 - (value - min) / (max - min) * 120,
  }));

  return (
    <figure>
      <svg viewBox="0 0 336 158" className="w-full text-mint-700" role="img" aria-label={label}>
        {[max, (max + min) / 2, min].map((value, index) => (
          <g key={index}>
            <text x="38" y={24 + index * 60} textAnchor="end" fontSize="12" fill="#475569">{value}</text>
            <line x1="47" x2="321" y1={20 + index * 60} y2={20 + index * 60} stroke="#dce9e1" />
          </g>
        ))}
        <polyline points={positions.map(({ x, y }) => `${x},${y}`).join(" ")} fill="none" stroke="currentColor" strokeWidth="2" />
        {positions.map(({ day, value, x, y }) => (
          <circle key={day} cx={x} cy={y} r="3.5" fill="currentColor">
            <title>{`${showDay(day)} · ${value} ${unit}`}</title>
          </circle>
        ))}
      </svg>
      <figcaption className="flex justify-between text-xs text-ink-soft">
        <span>{showDay(start)}</span><span>{showDay(today)}</span>
      </figcaption>
    </figure>
  );
}

export default function Wellness({
  today, weights, history, hasOlder, viewingOlder, habits, checks, foodLog, waistLog,
}: {
  today: string;
  weights: WeightEntry[];
  history: WeightEntry[];
  hasOlder: boolean;
  viewingOlder: boolean;
  habits: WellnessHabit[];
  checks: HabitCheck[];
  foodLog: ReactNode;
  waistLog: ReactNode;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [editor, setEditor] = useState<WeightEntry | null | undefined>(undefined);
  const [addingHabit, setAddingHabit] = useState(false);
  const [error, setError] = useState("");
  const latest = weights[0];
  const todayWeight = latest?.day === today ? latest : null;
  const start = weekStart(today);
  const elapsed = (Date.parse(today) - Date.parse(start)) / 86400000 + 1;

  useEffect(() => {
    const refreshDay = () => {
      if (thaiToday() !== today) router.refresh();
    };
    const timer = window.setInterval(refreshDay, 15000);
    window.addEventListener("focus", refreshDay);
    document.addEventListener("visibilitychange", refreshDay);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", refreshDay);
      document.removeEventListener("visibilitychange", refreshDay);
    };
  }, [router, today]);

  function submit(action: () => Promise<{ ok: boolean; error?: string }>, onSuccess?: () => void) {
    setError("");
    startTransition(async () => {
      try {
        const result = await action();
        if (result.ok) onSuccess?.();
        else {
          setError(result.error ?? "บันทึกไม่สำเร็จ");
          if (thaiToday() !== today) router.refresh();
        }
      } catch {
        setError("ติดต่อระบบไม่ได้ กรุณาลองอีกครั้ง");
      }
    });
  }

  const showError = error && <p role="alert" className="text-sm font-medium text-rose-800">{error}</p>;

  return (
    <>
      <section className="space-y-3 rounded-3xl bg-mint-100 p-5">
        <p className="text-sm font-semibold text-mint-800">น้ำหนักล่าสุด</p>
        {latest ? <>
          <p className="text-4xl font-bold tabular-nums">{latest.kilograms} <span className="text-lg">กก.</span></p>
          <p className="text-sm text-ink-soft">ชั่งเมื่อ {showDay(latest.day)}</p>
        </> : <p className="font-semibold">ยังไม่มีข้อมูลน้ำหนัก</p>}
        <button className={primary + " w-full"} disabled={pending} onClick={() => { setError(""); setEditor(todayWeight); }}>
          {todayWeight ? "แก้ไขน้ำหนักวันนี้" : "บันทึกน้ำหนัก"}
        </button>
      </section>

      {foodLog}

      <section className={card}>
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-lg font-bold">พฤติกรรมวันนี้</h2>
          <button className="min-h-11 shrink-0 text-sm font-semibold text-mint-700" disabled={pending}
            onClick={() => { setError(""); setAddingHabit(true); }}>+ เพิ่มพฤติกรรม</button>
        </div>
        {!habits.length && <p className="text-sm text-ink-soft">เพิ่มสิ่งที่อยากทำให้สม่ำเสมอ เช่น เดินหลังอาหารเย็น</p>}
        {habits.map(({ id, title }) => (
          <label key={id} className="flex min-h-12 items-center gap-3 rounded-xl bg-cream px-3 py-2">
            <input className="h-5 w-5 shrink-0 accent-mint-700" type="checkbox" disabled={pending}
              checked={checks.some((check) => check.habit_id === id && check.day === today)}
              onChange={(event) => {
                const checked = event.currentTarget.checked;
                submit(() => setWellnessHabit(id, today, checked));
              }} />
            <span className="break-words [overflow-wrap:anywhere]">{title}</span>
          </label>
        ))}
        {editor === undefined && !addingHabit && showError}
      </section>

      <section className={card}>
        <h2 className="text-lg font-bold">แนวโน้มน้ำหนัก <span className="text-sm font-normal text-ink-soft">30 วัน · กก.</span></h2>
        <WellnessChart today={today} entries={weights.map(({ day, kilograms }) => ({ day, value: kilograms }))}
          label="กราฟน้ำหนักย้อนหลัง 30 วัน หน่วยกิโลกรัม" unit="กก." />
      </section>

      {waistLog}

      <section className={card}>
        <h2 className="text-lg font-bold">สัปดาห์นี้</h2>
        <p className="text-sm text-ink-soft">{showDay(start)} – {showDay(today)}</p>
        <p>ชั่งน้ำหนัก {weights.filter(({ day }) => day >= start).length} วัน</p>
        {habits.map(({ id, title }) => {
          const done = checks.filter((check) => check.habit_id === id).length;
          return <div key={id} className="border-t border-mint-100 pt-2 [overflow-wrap:anywhere]">
            <p>{title} · ทำแล้ว {done} วัน</p>
            {done < elapsed && <p className="text-sm text-ink-soft">ยังไม่ได้บันทึก {elapsed - done} วัน</p>}
          </div>;
        })}
      </section>

      <section className={card} id="weight-history">
        <h2 className="text-lg font-bold">ประวัติน้ำหนัก</h2>
        {viewingOlder && <Link href="/wellness#weight-history" className="inline-flex min-h-11 items-center text-mint-700">กลับไปรายการล่าสุด</Link>}
        {!history.length && <p className="text-sm text-ink-soft">ยังไม่มีรายการในช่วงนี้</p>}
        {history.map((entry) => (
          <div key={entry.day} className="flex items-center justify-between gap-2 border-t border-mint-100">
            <p><time dateTime={entry.day}>{showDay(entry.day)} {entry.day.slice(0, 4)}</time> · <strong>{entry.kilograms} กก.</strong></p>
            <button className="min-h-11 px-2 text-sm font-semibold text-mint-700" disabled={pending}
              aria-label={`แก้ไขน้ำหนักวันที่ ${entry.day}`}
              onClick={() => { setError(""); setEditor(entry); }}>แก้ไข</button>
          </div>
        ))}
        {hasOlder && <Link href={`/wellness?before=${history.at(-1)?.day}#weight-history`}
          className="inline-flex min-h-11 items-center font-semibold text-mint-700">ดูรายการเก่ากว่า</Link>}
      </section>

      {editor !== undefined && <Sheet title={editor ? "แก้ไขน้ำหนัก" : "บันทึกน้ำหนัก"} onClose={() => { if (!pending) { setEditor(undefined); setError(""); } }}>
        <form className="space-y-3" onSubmit={(event) => {
          event.preventDefault();
          const data = new FormData(event.currentTarget);
          submit(() => saveWeight(String(data.get("day")), Number(data.get("kilograms")), editor?.day), () => setEditor(undefined));
        }}>
          <label className="block space-y-1">น้ำหนัก (กก.)
            <input name="kilograms" className={field} type="number" inputMode="decimal" min="0.01" max="999" step="0.01"
              required defaultValue={editor?.kilograms} />
          </label>
          <label className="block space-y-1">วันที่ชั่ง
            <input name="day" className={field} type="date" min="1900-01-01" max={today} required defaultValue={editor?.day ?? today} />
          </label>
          {showError}
          <button className={primary + " w-full"} disabled={pending}>{pending ? "กำลังบันทึก…" : "บันทึก"}</button>
        </form>
      </Sheet>}

      {addingHabit && <Sheet title="เพิ่มพฤติกรรม" onClose={() => { if (!pending) { setAddingHabit(false); setError(""); } }}>
        <form className="space-y-3" onSubmit={(event) => {
          event.preventDefault();
          const data = new FormData(event.currentTarget);
          submit(() => addWellnessHabit(String(data.get("title"))), () => setAddingHabit(false));
        }}>
          <label className="block space-y-1">สิ่งที่อยากทำให้สม่ำเสมอ
            <input name="title" className={field} maxLength={60} placeholder="เช่น เดินหลังอาหารเย็น" required />
          </label>
          {showError}
          <button className={primary + " w-full"} disabled={pending}>{pending ? "กำลังบันทึก…" : "เพิ่มพฤติกรรม"}</button>
        </form>
      </Sheet>}
    </>
  );
}
