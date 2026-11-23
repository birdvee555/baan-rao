"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { saveWellnessFood, saveWellnessWaist } from "@/lib/actions/wellness";
import { dayOffset, foodMeals, showDay, type FoodEntry, type FoodMeal, type WaistEntry } from "@/lib/wellness";
import Sheet from "./Sheet";
import { WellnessChart } from "./Wellness";

const card = "space-y-3 rounded-3xl border border-mint-100 bg-white p-4 shadow-sm";
const field = "min-h-11 w-full rounded-xl border border-mint-200 bg-white px-3";
const actionButton = "min-h-11 rounded-2xl bg-mint-700 px-4 font-semibold text-white disabled:opacity-50";
const editButton = "min-h-11 shrink-0 px-2 text-sm font-semibold text-mint-700 disabled:opacity-50";

function useSave() {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState("");
  function save(action: () => Promise<{ ok: true } | { ok: false; error: string }>, close: () => void) {
    setError("");
    startTransition(async () => {
      try {
        const result = await action();
        if (result.ok) close();
        else setError(result.error);
      } catch {
        setError("ติดต่อระบบไม่ได้ กรุณาลองอีกครั้ง");
      }
    });
  }
  return { pending, error, clearError: () => setError(""), save };
}

export function FoodLog({ today, day, entries, plannedDishes }: {
  today: string;
  day: string;
  entries: FoodEntry[] | null;
  plannedDishes: { day: number; meal: string; name: string }[];
}) {
  const router = useRouter();
  const [editor, setEditor] = useState<FoodMeal | null>(null);
  const [draft, setDraft] = useState("");
  const { pending, error, clearError, save } = useSave();
  const close = () => setEditor(null);

  return (
    <section className={card} id="food-log">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-bold">{day === today ? "อาหารวันนี้" : "บันทึกอาหาร"}</h2>
        <label className="flex items-center gap-2 text-sm">
          <span className="sr-only">วันที่กินอาหาร</span>
          <input type="date" className={field} value={day} min="1900-01-01" max={today} disabled={pending}
            onChange={(event) => {
              const nextDay = event.currentTarget.value;
              if (!nextDay) return;
              const query = new URLSearchParams(window.location.search);
              if (nextDay === today) query.delete("foodDay");
              else query.set("foodDay", nextDay);
              router.replace(`/wellness${query.size ? `?${query}` : ""}#food-log`, { scroll: false });
            }} />
        </label>
      </div>
      {entries === null ? <p role="alert" className="text-sm text-ink-soft">โหลดบันทึกอาหารไม่ได้</p> :
        foodMeals.map(({ id, title }) => {
          const entry = entries.find(({ meal }) => meal === id);
          return <div key={id} className="flex items-center justify-between gap-3 border-t border-mint-100">
            <div className="min-w-0 py-2">
              <p className="font-semibold">{title}</p>
              <p className="text-sm text-ink-soft [overflow-wrap:anywhere]">{entry?.food ?? "ยังไม่ได้บันทึก"}</p>
            </div>
            <button className={editButton} disabled={pending} aria-label={`${entry ? "แก้ไข" : "บันทึก"}อาหารมื้อ${title}`}
              onClick={() => { clearError(); setDraft(entry?.food ?? ""); setEditor(id); }}>
              {entry ? "แก้ไข" : "+ บันทึก"}
            </button>
          </div>;
        })}
      {editor && <Sheet title={`บันทึกอาหาร · ${foodMeals.find(({ id }) => id === editor)?.title}`}
        onClose={() => { if (!pending) close(); }}>
        <form className="space-y-3" onSubmit={(event) => {
          event.preventDefault();
          save(() => saveWellnessFood(day, editor, draft), close);
        }}>
          {plannedDishes.length > 0 && <label className="block space-y-1">
            <span>เลือกจากแผนจัดเมนูอาหาร</span>
            <select className={field} value="" disabled={pending} onChange={(event) => {
              const dish = plannedDishes[Number(event.currentTarget.value)];
              if (dish) setDraft(dish.name);
            }}>
              <option value="" disabled>เลือกวันและมื้อในแผน</option>
              {plannedDishes.map((dish, index) => (
                <option key={index} value={index}>วันที่ {dish.day} · {dish.meal} · {dish.name}</option>
              ))}
            </select>
          </label>}
          <label className="block space-y-1">
            <span>อาหารที่กินจริง</span>
            <input className={field} required maxLength={240} value={draft} disabled={pending}
              onChange={(event) => setDraft(event.currentTarget.value)} placeholder="เช่น ข้าวกะเพรา, ไข่ดาว" />
          </label>
          {error && <p role="alert" className="text-sm text-rose-800">{error}</p>}
          <button className={actionButton + " w-full"} disabled={pending}>
            {pending ? "กำลังบันทึก…" : "ยืนยันว่ากินแล้ว"}
          </button>
        </form>
      </Sheet>}
    </section>
  );
}

export function WaistLog({ today, entries }: { today: string; entries: WaistEntry[] | null }) {
  const [editor, setEditor] = useState<WaistEntry | null | undefined>(undefined);
  const { pending, error, clearError, save } = useSave();
  const close = () => setEditor(undefined);
  const latest = entries?.[0];
  if (!entries) return <section className={card}><h2 className="text-lg font-bold">รอบเอว</h2>
    <p role="alert" className="text-sm text-ink-soft">โหลดข้อมูลรอบเอวไม่ได้</p></section>;
  const todayEntry = latest?.day === today ? latest : null;

  return (
    <section className={card}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-bold">รอบเอว</h2>
        <button className={editButton} disabled={pending} onClick={() => { clearError(); setEditor(todayEntry); }}>
          {todayEntry ? "แก้ไขรอบเอววันนี้" : "+ บันทึกรอบเอว"}
        </button>
      </div>
      {latest && <p><strong className="text-xl">{latest.centimeters} ซม.</strong> <span className="text-sm text-ink-soft">วัดเมื่อ {showDay(latest.day)}</span></p>}
      <p className="text-sm text-ink-soft">แนวโน้มย้อนหลัง 30 วัน · ซม.</p>
      <WellnessChart today={today} entries={entries.map(({ day, centimeters }) => ({ day, value: centimeters }))}
        label="กราฟรอบเอวย้อนหลัง 30 วัน หน่วยเซนติเมตร" unit="ซม." />
      {entries.length > 0 && <details>
        <summary className="cursor-pointer py-3 text-sm font-semibold text-mint-700">ประวัติรอบเอว 30 รายการล่าสุด</summary>
        {entries.map((entry) => <div key={entry.day} className="flex items-center justify-between gap-2 border-t border-mint-100">
          <p><time dateTime={entry.day}>{showDay(entry.day)} {entry.day.slice(0, 4)}</time> · <strong>{entry.centimeters} ซม.</strong></p>
          <button className={editButton} disabled={pending} aria-label={`แก้ไขรอบเอววันที่ ${entry.day}`}
            onClick={() => { clearError(); setEditor(entry); }}>แก้ไข</button>
        </div>)}
      </details>}
      {editor !== undefined && <Sheet title={editor ? "แก้ไขรอบเอว" : "บันทึกรอบเอว"}
        onClose={() => { if (!pending) close(); }}>
        <form className="space-y-3" onSubmit={(event) => {
          event.preventDefault();
          const data = new FormData(event.currentTarget);
          save(() => saveWellnessWaist(String(data.get("day")), Number(data.get("centimeters")), editor?.day), close);
        }}>
          <label className="block space-y-1">รอบเอว (ซม.)
            <input name="centimeters" className={field} type="number" inputMode="decimal" min="0.01" max="999" step="0.01"
              required defaultValue={editor?.centimeters} />
          </label>
          <label className="block space-y-1">วันที่วัด
            <input name="day" className={field} type="date" min="1900-01-01" max={today}
              required defaultValue={editor?.day ?? today} />
          </label>
          {error && <p role="alert" className="text-sm text-rose-800">{error}</p>}
          <button className={actionButton + " w-full"} disabled={pending}>{pending ? "กำลังบันทึก…" : "บันทึก"}</button>
        </form>
      </Sheet>}
    </section>
  );
}
