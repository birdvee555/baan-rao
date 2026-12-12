"use client";

import Link from "next/link";
import { useMemo, useState, useTransition } from "react";
import { bangkokToday, validMealDate, addMealDays, mealDayOffset } from "@/lib/meal-dates";
import Sheet from "@/components/Sheet";
import {
  conflict, generate, normalizeSlots, ruleText, SNACK_MEAL, canUseMeal, needsBreakfastPair, canPairBreakfast,
  type MealDish, type MealRule, type MealRuleKind, type MealState,
} from "@/lib/meal-engine";
import {
  deleteMealDish, deleteMealRule, saveMealDish, saveMealPlan, saveMealRule, seedMealDishes,
} from "@/lib/actions/meals";

type Props = {
  initialDishes: MealDish[];
  initialRules: MealRule[];
  initialPlan: { start_date?: string | null; days: number; meals: string[]; slots: unknown };
};

const KINDS: Array<{ k: MealRuleKind; label: string; unit: string; needGrp: boolean }> = [
  { k: "gap", label: "หมวดห้ามติดกัน / ต้องเว้นกี่วัน", unit: "เว้นอย่างน้อย (วัน) — 1 = ห้ามติดกัน", needGrp: true },
  { k: "repeat", label: "เมนูเดิมห้ามซ้ำภายในกี่วัน", unit: "จำนวนวัน", needGrp: false },
  { k: "max", label: "หมวดไม่เกินกี่ครั้งต่อแผน", unit: "จำนวนครั้ง", needGrp: true },
  { k: "perday", label: "หมวดไม่เกินกี่ครั้งต่อวัน", unit: "จำนวนครั้ง", needGrp: true },
];

const inputCls = "w-full min-w-0 rounded-2xl border border-mint-200 bg-white px-3 py-2.5 text-base text-ink outline-none focus:border-mint-500";
const btnCls = "min-h-11 rounded-2xl bg-mint-700 px-4 py-2.5 text-sm font-bold text-white active:scale-95 disabled:opacity-50";
const btnSec = "min-h-11 rounded-2xl bg-mint-100 px-4 py-2.5 text-sm font-bold text-mint-700 active:scale-95";


function mealColor(meal: string) {
  switch (meal) {
    case "เช้า": return "border-amber-300 bg-amber-100 text-amber-900";
    case "กลางวัน": return "border-sky-300 bg-sky-100 text-sky-900";
    case "เย็น": return "border-violet-300 bg-violet-100 text-violet-900";
    case SNACK_MEAL: return "border-rose-300 bg-rose-100 text-rose-900";
    default: return "border-mint-200 bg-mint-100 text-mint-700";
  }
}

function mealButton(meal: string, selected: boolean) {
  return `min-h-11 max-w-full rounded-2xl border px-3 py-2 text-sm font-bold break-words ${mealColor(meal)} ${selected ? "ring-2 ring-ink ring-offset-2" : "border-dashed"}`;
}

function dayLabel(start: string, d: number) {
  return new Date(addMealDays(start, d) + "T00:00:00Z").toLocaleDateString("th-TH", { timeZone: "UTC", weekday: "long", day: "numeric", month: "short", year: "numeric" });
}

export default function MealPlanner({ initialDishes, initialRules, initialPlan }: Props) {
  const [dishes, setDishes] = useState(initialDishes);
  const [rules, setRules] = useState(initialRules);
  const [startDate, setStartDate] = useState(initialPlan.start_date || bangkokToday());
  const [days, setDays] = useState(initialPlan.days);
  const [meals, setMeals] = useState(initialPlan.meals);
  const [slots, setSlots] = useState(() => normalizeSlots({ days: initialPlan.days, meals: initialPlan.meals, dishes: initialDishes }, initialPlan.slots));
  const [tab, setTab] = useState<"plan" | "dishes" | "rules">("plan");
  const [msg, setMsg] = useState("");
  const [dishMeal, setDishMeal] = useState("");
  const [dishGroup, setDishGroup] = useState("");
  const [pick, setPick] = useState<{ d: number; m: number; extra?: boolean } | null>(null);
  const [editing, setEditing] = useState<MealDish | "new" | null>(null);
  const [busy, start] = useTransition();
  const [draftStart, setDraftStart] = useState(startDate);
  const [draftEnd, setDraftEnd] = useState(addMealDays(startDate, initialPlan.days - 1));
  const [draftMeals, setDraftMeals] = useState(initialPlan.meals.join(", "));

  const groups = useMemo(() => [...new Set(["ขนม/ของว่าง", ...dishes.map((d) => d.grp).filter((g): g is string => !!g)])], [dishes]);
  const mealOptions = [...new Set([...meals, ...dishes.flatMap((dish) => dish.meals)])];
  const dishGroups = [...new Set(dishes.map((dish) => dish.grp || "ไม่มีหมวด"))];
  const visibleDishes = dishes.filter((dish) =>
    (!dishMeal || canUseMeal(dish, dishMeal)) &&
    (!dishGroup || (dish.grp || "ไม่มีหมวด") === dishGroup));
  const state: MealState = { days, meals, slots, dishes, rules };
  const dishOf = (id: string | null) => (id ? dishes.find((d) => d.id === id) : undefined);

  function persist(nd = days, nm = meals, ns = slots, date = startDate) {
    setMsg("");
    start(async () => {
      const r = await saveMealPlan({ start_date: date, days: nd, meals: nm, slots: ns });
      if (!r.ok) setMsg(r.error);
    });
  }

  function reshape(nd: number, nm: string[], date: string) {
    const offset = mealDayOffset(startDate, date);
    const remapped = Array.from({ length: nd }, (_, day) => nm.map((meal) => slots[day + offset]?.[meals.indexOf(meal)] ?? { id: null, lock: false }));
    const ns = normalizeSlots({ days: nd, meals: nm, dishes }, remapped);
    setStartDate(date); setDays(nd); setMeals(nm); setSlots(ns); setPick(null); persist(nd, nm, ns, date);
  }

  function run(clearLocks: boolean) {
    if (draftStart !== startDate || draftEnd !== addMealDays(startDate, days - 1)) { setMsg("กรุณาบันทึกช่วงวันที่ก่อนสุ่มเมนู"); return; }
    const missingMeal = meals.find((meal, m) => slots.some((day) => !day[m].manual) && !dishes.some((dish) => canUseMeal(dish, meal)));
    if (missingMeal) { setMsg(`ยังไม่มีเมนูสำหรับมื้อ ${missingMeal} กรุณาเพิ่มเมนูหรือเลือกช่วงเวลาให้เมนูก่อน`); return; }
    const res = generate(state, clearLocks);
    if (!res) { setMsg("จัดไม่ลงตัว ลองลดเงื่อนไข หรือเพิ่มเมนูครับ"); return; }
    setMsg(""); setSlots(res); persist(days, meals, res);
  }

  function setSlot(d: number, m: number, id: string | null, lock: boolean, extra = false) {
    if (id && !dishes.some((dish) => dish.id === id && canUseMeal(dish, meals[m]))) return;
    const ns = slots.map((row) => row.map((s) => ({ ...s })));
    if (extra) {
      const dish = dishOf(id);
      if (!canPairBreakfast(dishOf(ns[d][m].id), dish)) return;
      ns[d][m] = { ...ns[d][m], extraId: id, lock: true };
    } else {
      const previous = ns[d][m];
      ns[d][m] = { id, lock: id ? lock : false, manual: previous.manual, extraId: previous.id === id ? previous.extraId : null };
    }
    const normalized = normalizeSlots({ days, meals, dishes }, ns);
    setSlots(normalized); setPick(null); persist(days, meals, normalized);
  }

  return (
    <div className="space-y-4 pt-2">
      <Link href="/" className="inline-flex min-h-11 items-center gap-2 rounded-2xl border border-mint-200/80 bg-white px-4 py-2.5 text-sm font-bold text-ink active:scale-95">
        <span className="text-base font-black text-mint-700">←</span><span>หน้าหลัก</span>
      </Link>
      <div>
        <h1 className="text-2xl font-black text-ink">🍚 จัดเมนูอาหาร</h1>
        <p className="mt-0.5 text-xs font-medium text-ink-soft">สุ่มจัดแต่ละมื้อตามเงื่อนไขที่ตั้งไว้</p>
      </div>

      <div className="flex rounded-2xl bg-mint-100/70 p-1">
        {([["plan", "📅 แผน"], ["dishes", "🍜 เมนู"], ["rules", "⚙️ เงื่อนไข"]] as const).map(([k, l]) => (
          <button key={k} type="button" onClick={() => { setTab(k); setMsg(""); }}
            className={`min-h-11 min-w-0 flex-1 rounded-xl py-2 text-sm font-bold ${tab === k ? "bg-white text-mint-700 shadow-sm" : "text-ink-soft"}`}>{l}</button>
        ))}
      </div>

      {msg ? <p role="alert" className="rounded-2xl bg-rose-soft px-3 py-2 text-sm font-medium text-rose-ink">{msg}</p> : null}

      {tab === "plan" && (
        <>
          <form className="grid gap-3 rounded-3xl border border-mint-100 bg-white p-3 sm:grid-cols-2"
            onSubmit={(e) => {
              e.preventDefault();
              const nextMeals = [...new Set(draftMeals.split(",").map((m) => m.trim().slice(0, 30)).filter(Boolean))].slice(0, 6);
              if (!nextMeals.length) { setMsg("กรุณาระบุอย่างน้อย 1 มื้อ"); return; }
              setDraftMeals(nextMeals.join(", "));
              if (!validMealDate(draftStart) || !validMealDate(draftEnd)) { setMsg("กรุณาเลือกวันที่ให้ถูกต้อง"); return; }
              const count = mealDayOffset(draftStart, draftEnd) + 1;
              if (count < 1 || count > 31) { setMsg("เลือกช่วงวันที่ได้ 1–31 วัน โดยวันสิ้นสุดต้องไม่ก่อนวันเริ่มต้น"); return; }
              reshape(count, nextMeals, draftStart);
            }}>
            <label className="min-w-0 text-xs text-ink-soft">วันที่เริ่มต้น
              <input className={inputCls} type="date" required disabled={busy} value={draftStart} onChange={(e) => setDraftStart(e.target.value)} />
            </label>
            <label className="min-w-0 text-xs text-ink-soft">วันที่สิ้นสุด
              <input className={inputCls} type="date" required disabled={busy} min={draftStart} max={validMealDate(draftStart) ? addMealDays(draftStart, 30) : undefined} value={draftEnd} onChange={(e) => setDraftEnd(e.target.value)} />
            </label>
            <p className="text-xs text-ink-soft sm:col-span-2">เลือกได้สูงสุด 31 วัน รวมวันเริ่มต้นและวันสิ้นสุด เมนูเดิมในวันที่ตรงกันจะยังอยู่</p>
            <label className="min-w-0 text-xs text-ink-soft">ชื่อมื้อ (คั่นด้วยเครื่องหมายจุลภาค)
              <input className={inputCls} required value={draftMeals} onChange={(e) => setDraftMeals(e.target.value)} />
            </label>
            <button type="submit" disabled={busy} className={btnCls + " sm:col-span-2"}>บันทึกการตั้งค่าแผน</button>
          </form>
          {dishes.length === 0 ? (
            <div className="rounded-3xl border border-mint-200 bg-white p-4 text-center">
              <p className="text-sm text-ink-soft">ยังไม่มีเมนู</p>
              <button type="button" disabled={busy} className={`${btnCls} mt-3`} onClick={() => start(async () => {
                const r = await seedMealDishes();
                if (r.ok) setDishes(r.dishes); else setMsg(r.error);
              })}>ใส่เมนูตัวอย่าง</button>
            </div>
          ) : (
            <div className="flex gap-2">
              <button type="button" disabled={busy} className={`${btnCls} flex-1`} onClick={() => run(false)}>🎲 สุ่มจัดเมนู</button>
              <button type="button" disabled={busy} className={`${btnSec} flex-1`} onClick={() => { if (confirm("สุ่มมื้อที่เปิดสุ่มใหม่ รวมช่องที่ล็อกไว้?")) run(true); }}>สุ่มใหม่หมด</button>
            </div>
          )}

          <div className="space-y-2 rounded-2xl border border-mint-200 bg-white p-3">
            {meals.includes("เย็น") && (
              <label className="flex min-h-11 items-center gap-3 text-sm font-bold text-ink">
                <input type="checkbox" className="h-5 w-5 accent-mint-700" disabled={busy}
                  checked={slots.some((day) => day[meals.indexOf("เย็น")].manual === false)}
                  onChange={(e) => {
                    const ns = slots.map((day) => day.map((slot, m) => meals[m] === "เย็น" ? { ...slot, manual: !e.target.checked } : slot));
                    setSlots(ns); persist(days, meals, ns);
                  }} />
                สุ่มมื้อเย็นด้วย
              </label>
            )}
            <button type="button" className={btnSec} disabled={busy} onClick={() => {
              if (!confirm("ล้างเมนูในมื้อที่เปิดสุ่ม โดยเก็บช่องที่ล็อกและมื้อที่เลือกเองไว้?")) return;
              const ns = slots.map((day) => day.map((slot) => slot.manual || slot.lock ? slot : { ...slot, id: null, extraId: null }));
              setSlots(ns); persist(days, meals, ns);
            }}>ล้างเมนูที่สุ่ม</button>
          </div>


          {meals.includes(SNACK_MEAL) && !dishes.some((dish) => dish.meals.includes(SNACK_MEAL) || ["ขนม", "ของว่าง", "ขนม/ของว่าง"].includes(dish.grp ?? "")) && (
            <div className="rounded-2xl bg-air-100 p-3 text-sm text-ink">
              <p>เพิ่มเมนูขนมหรือของว่างสำหรับเวลา 15.00 ก่อนสุ่มจัดเมนู โดยเลือกหมวด “ขนม/ของว่าง” และมื้อ “ของว่าง 15.00”</p>
              <button type="button" className={btnSec + " mt-2"} onClick={() => setEditing("new")}>เพิ่มของว่าง</button>
            </div>
          )}

          <p className="text-xs text-ink-soft">สุ่มเช้า กลางวัน และของว่าง มื้อเย็นเลือกเองได้ ช่องที่ล็อกจะคงไว้ มื้อเช้ากับข้าวจัดให้ 2 อย่าง ต้มจืดได้ไม่เกิน 1 อย่าง</p>
          {slots.map((day, d) => (
            <section key={d} className="overflow-hidden rounded-3xl border border-mint-200/70 bg-white shadow-sm">
              <div className="flex items-center gap-3 border-b border-mint-100 bg-mint-50/80 px-4 py-3.5">
                <span aria-hidden="true" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-white text-xl shadow-sm">📅</span>
                <div className="min-w-0 flex-1">
                  <p className="text-[11px] font-bold tracking-wide text-mint-700">แผนอาหาร · วันที่ {d + 1}</p>
                  <h2 className="mt-0.5 text-sm font-bold leading-6 text-ink">{dayLabel(startDate, d)}</h2>
                </div>
              </div>
              <div className="grid gap-2.5 p-3">
                {day.map((s, m) => {
                  const x = dishOf(s.id);
                  const partner = dishOf(s.extraId ?? null);
                  const meal = meals[m];
                  const icon = meal === "เช้า" ? "☀️" : meal === "กลางวัน" ? "🍽️" : meal === SNACK_MEAL ? "🍪" : meal === "เย็น" ? "🌙" : "🥣";
                  return (
                    <button key={m} type="button" disabled={busy} onClick={() => setPick({ d, m })}
                      className="group min-h-24 w-full rounded-2xl border border-mint-100 bg-white p-3.5 text-left transition hover:border-mint-300 hover:bg-mint-50/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-mint-500 focus-visible:ring-offset-2 disabled:opacity-60">
                      <span className="mb-3 flex items-center justify-between gap-2">
                        <span className={`inline-flex items-center gap-2 rounded-xl border px-3 py-1.5 text-xs font-bold ${mealColor(meal)}`}>
                          <span aria-hidden="true">{icon}</span>
                          <span>{meal === SNACK_MEAL ? "ของว่าง · 15.00" : meal}</span>
                        </span>
                        <span className="flex shrink-0 items-center gap-1.5 text-[11px] font-medium text-ink-soft">
                          {s.lock ? <span aria-label="ล็อกเมนูแล้ว">🔒</span> : null}
                          <span>{x ? "เปลี่ยนเมนู" : "เลือกเมนู"}</span><span aria-hidden="true">›</span>
                        </span>
                      </span>
                      {x ? (
                        <span className="block space-y-2.5">
                          {[x, ...(partner ? [partner] : [])].map((dish) => (
                            <span key={dish.id} className="block min-w-0">
                              <span className="block break-words text-base font-bold leading-7 text-ink [overflow-wrap:anywhere]">{dish.name}</span>
                              <span className="mt-1 flex flex-wrap items-center gap-2">
                                {dish.grp ? <span className="text-xs font-normal text-ink-soft">{dish.grp}</span> : null}
                                {dish.homemade ? <span className="rounded-full bg-mint-100 px-2 py-0.5 text-[11px] font-bold text-mint-700">✓ ทำเอง</span> : null}
                              </span>
                            </span>
                          ))}
                          {!partner && needsBreakfastPair(x, meal) ? <span className="block rounded-lg bg-amber-50 px-2.5 py-1.5 text-xs font-medium text-amber-800">+ เลือกกับข้าวอีก 1 อย่าง</span> : null}
                        </span>
                      ) : (
                        <span className="flex items-center gap-2 rounded-xl border border-dashed border-mint-200 bg-mint-50/40 px-3 py-2.5 text-sm font-normal text-ink-soft">
                          <span aria-hidden="true" className="text-lg text-mint-700">+</span> ยังไม่ได้เลือกเมนู
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </section>
          ))}


        </>
      )}

      {tab === "dishes" && (
        <>
          <button type="button" className={btnCls} onClick={() => setEditing("new")}>＋ เพิ่มเมนู</button>
          <div className="flex flex-wrap gap-2" aria-label="กรองเมนูตามมื้อ">
            {["", ...mealOptions].map((meal) => (
              <button key={meal} type="button" aria-pressed={dishMeal === meal}
                onClick={() => setDishMeal(meal)}
                className={mealButton(meal, dishMeal === meal)}>
                {meal === SNACK_MEAL ? "ของว่าง" : meal || "ทั้งหมด"}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-2" aria-label="กรองตามหมวดอาหาร">
            <span className="text-xs font-semibold text-ink-soft">หมวดอาหาร</span>
            {["", ...dishGroups].map((group) => (
              <button key={group} type="button" aria-pressed={dishGroup === group}
                onClick={() => setDishGroup(group)}
                className={"min-h-11 rounded-2xl border px-3 py-2 text-sm font-bold " + (dishGroup === group ? "border-mint-700 bg-mint-700 text-white" : "border-mint-200 bg-white text-ink")}>
                {group || "ทุกหมวด"}
              </button>
            ))}
          </div>
          <div className="rounded-3xl border border-mint-100 bg-white px-3">
            {visibleDishes.map((x) => (
              <button key={x.id} type="button" onClick={() => setEditing(x)} className="flex min-h-16 w-full items-center justify-between border-t border-mint-100 py-3 text-left first:border-t-0">
                <span>
                  <span className="font-semibold text-ink">{x.name}</span>
                  {x.homemade ? <span className="ml-2 rounded-full bg-amber-100 px-2 py-0.5 text-xs font-bold text-amber-900">✓ ทำเอง</span> : null}
                  <span className="mt-0.5 flex flex-wrap gap-1">
                    <span className="rounded-full bg-mint-100 px-2 py-0.5 text-xs font-bold text-mint-700">{x.grp || "ไม่มีหมวด"}</span>
                    {(x.meals.length ? x.meals : meals.filter((m) => m !== SNACK_MEAL || ["ขนม", "ของว่าง", "ขนม/ของว่าง"].includes(x.grp ?? ""))).map((m) => <span key={m} className={`rounded-full border px-2.5 py-1 text-xs font-bold ${mealColor(m)}`}>{m === SNACK_MEAL ? "ของว่าง" : m}</span>)}
                  </span>
                </span>
                <span className="text-ink-soft">›</span>
              </button>
            ))}
            {visibleDishes.length === 0 ? <p className="py-4 text-center text-sm text-ink-soft">ไม่พบเมนูในช่วงเวลาและหมวดที่เลือก</p> : null}
          </div>
        </>
      )}

      {tab === "rules" && (
        <RulesTab rules={rules} groups={groups}
          onAdd={(r) => setRules((p) => [...p, r])}
          onDelete={(id) => setRules((p) => p.filter((x) => x.id !== id))}
          onError={setMsg} />
      )}

      {pick && (
        <Sheet title={`${dayLabel(startDate, pick.d)} · ${meals[pick.m]}`} onClose={() => setPick(null)}>
          {needsBreakfastPair(dishOf(slots[pick.d][pick.m].id), meals[pick.m]) && (
            <div className="mb-3 flex flex-wrap gap-2">
              <button type="button" aria-pressed={!pick.extra} className={btnSec} onClick={() => setPick({ ...pick, extra: false })}>กับข้าวอย่างที่ 1</button>
              <button type="button" aria-pressed={!!pick.extra} className={btnSec} onClick={() => setPick({ ...pick, extra: true })}>กับข้าวอย่างที่ 2</button>
            </div>
          )}
          <div className="mb-2 flex flex-wrap gap-2">
            {slots[pick.d][pick.m].id ? (
              <button type="button" className={btnSec} onClick={() => setSlot(pick.d, pick.m, slots[pick.d][pick.m].id, !slots[pick.d][pick.m].lock)}>
                {slots[pick.d][pick.m].lock ? "🔓 ปลดล็อก" : "🔒 ล็อกช่องนี้"}
              </button>
            ) : null}
            <button type="button" className={btnSec} onClick={() => setSlot(pick.d, pick.m, null, false)}>ล้างช่อง</button>
          </div>
          <div className="rounded-3xl bg-white px-3">
            {dishes
              .filter((dish) => canUseMeal(dish, meals[pick.m]) && (!pick.extra || canPairBreakfast(dishOf(slots[pick.d][pick.m].id), dish)))
              .map((x) => ({ x, bad: conflict(state, x.id, pick.d, pick.m, pick.extra) }))
              .sort((a, b) => Number(!!a.bad) - Number(!!b.bad))
              .map(({ x, bad }) => (
                <button key={x.id} type="button" onClick={() => setSlot(pick.d, pick.m, x.id, true, pick.extra)}
                  className={`flex min-h-16 w-full items-center justify-between gap-2 border-t border-mint-100 py-3 text-left first:border-t-0 ${bad ? "opacity-50" : ""}`}>
                  <span className="min-w-0 flex-1 break-words font-semibold text-ink">{x.name} <small className="font-normal text-ink-soft">{x.grp}</small></span>
                  <small className="max-w-[45%] break-words text-right text-ink-soft">{bad || "✓"}</small>
                </button>
              ))}
          </div>
          <p className="mt-2 text-xs text-ink-soft">เมนูที่ขัดเงื่อนไขแสดงจางๆ แต่ยังเลือกฝืนได้ (เลือกเองจะล็อกช่องนั้นให้)</p>
        </Sheet>
      )}

      {editing && (
        <DishSheet
          dish={editing === "new" ? null : editing}
          meals={mealOptions} groups={groups}
          onClose={() => setEditing(null)}
          onSaved={(dish) => {
            const nextDishes = dishes.some((x) => x.id === dish.id)
              ? dishes.map((x) => x.id === dish.id ? dish : x) : [...dishes, dish];
            setDishes(nextDishes);
            const nextSlots = normalizeSlots({ days, meals, dishes: nextDishes }, slots);
            setSlots(nextSlots);
            persist(days, meals, nextSlots);
            setEditing(null);
          }}
          onDeleted={(id) => {
            const nd = dishes.filter((x) => x.id !== id);
            setDishes(nd);
            const ns = normalizeSlots({ days, meals, dishes: nd }, slots);
            setSlots(ns); persist(days, meals, ns);
            setEditing(null);
          }}
          onError={setMsg}
        />
      )}
    </div>
  );
}

function DishSheet({ dish, meals, groups, onClose, onSaved, onDeleted, onError }: {
  dish: MealDish | null; meals: string[]; groups: string[];
  onClose: () => void; onSaved: (d: MealDish) => void; onDeleted: (id: string) => void; onError: (m: string) => void;
}) {
  const [name, setName] = useState(dish?.name ?? "");
  const [grp, setGrp] = useState(dish?.grp ?? "");
  const [only, setOnly] = useState<string[]>(dish?.meals ?? []);
  const [homemade, setHomemade] = useState(dish?.homemade ?? false);
  const [busy, start] = useTransition();
  const toggle = (m: string) => setOnly((p) => (p.includes(m) ? p.filter((x) => x !== m) : [...p, m]));

  return (
    <Sheet title={dish ? "แก้ไขเมนู" : "เพิ่มเมนู"} onClose={onClose}>
      <label className="text-xs text-ink-soft">ชื่อเมนู
        <input className={`${inputCls} mt-1`} value={name} onChange={(e) => setName(e.target.value)} autoFocus />
      </label>
      <label className="mt-3 block text-xs text-ink-soft">หมวด (เช่น ก๋วยเตี๋ยว, ข้าวจานเดียว)
        <input className={`${inputCls} mt-1`} list="meal-groups" value={grp} onChange={(e) => setGrp(e.target.value)} />
        <datalist id="meal-groups">{groups.map((g) => <option key={g} value={g} />)}</datalist>
      </label>
      <p className="mt-3 text-xs text-ink-soft">มื้ออาหาร / ของว่าง (เลือกได้หลายหมวด ไม่เลือก = ทุกมื้อหลัก)</p>
      <div className="mt-1 flex flex-wrap gap-2">
        {meals.map((m) => (
          <button key={m} type="button" aria-pressed={only.includes(m)} onClick={() => toggle(m)}
            className={mealButton(m, only.includes(m))}>{m === SNACK_MEAL ? "ของว่าง" : m}</button>
        ))}
      </div>
      <label className="mt-4 flex min-h-11 cursor-pointer items-center gap-3 rounded-2xl border border-mint-200 bg-mint-50 px-3 py-2 text-sm font-bold text-ink">
        <input type="checkbox" checked={homemade} disabled={busy} onChange={(e) => setHomemade(e.target.checked)} className="h-5 w-5 accent-mint-700" />
        ทำเอง
      </label>
      <div className="mt-4 flex gap-2">
        <button type="button" disabled={busy || !name.trim()} className={`${btnCls} flex-1`} onClick={() => start(async () => {
          const r = await saveMealDish({ id: dish?.id, name, grp, meals: only, homemade });
          if (r.ok) onSaved(r.dish); else onError(r.error);
        })}>บันทึก</button>
        {dish ? (
          <button type="button" disabled={busy} className="min-h-11 rounded-2xl bg-rose-soft px-4 py-2.5 text-sm font-bold text-rose-ink" onClick={() => {
            if (!confirm("ลบเมนูนี้?")) return;
            start(async () => { const r = await deleteMealDish(dish.id); if (r.ok) onDeleted(dish.id); else onError(r.error); });
          }}>ลบ</button>
        ) : null}
      </div>
    </Sheet>
  );
}

function RulesTab({ rules, groups, onAdd, onDelete, onError }: {
  rules: MealRule[]; groups: string[];
  onAdd: (r: MealRule) => void; onDelete: (id: string) => void; onError: (m: string) => void;
}) {
  const [kind, setKind] = useState<MealRuleKind>("gap");
  const [grp, setGrp] = useState("");
  const [n, setN] = useState(1);
  const [busy, start] = useTransition();
  const cfg = KINDS.find((x) => x.k === kind)!;
  const g = grp || groups[0] || "";

  return (
    <>
      <div className="rounded-3xl border border-mint-100 bg-white px-3">
        {rules.length === 0 ? <p className="py-4 text-center text-sm text-ink-soft">ยังไม่มีเงื่อนไข</p> : null}
        {rules.map((r) => (
          <div key={r.id} className="flex items-center justify-between border-t border-mint-100 py-3 first:border-t-0">
            <span className="min-w-0 break-words text-sm text-ink">{ruleText(r)}</span>
            <button type="button" disabled={busy} className="min-h-11 min-w-11 shrink-0 px-2 text-sm font-bold text-rose-ink" onClick={() => start(async () => {
              const res = await deleteMealRule(r.id); if (res.ok) onDelete(r.id); else onError(res.error);
            })}>ลบ</button>
          </div>
        ))}
      </div>

      <div className="space-y-3 rounded-3xl border border-mint-100 bg-white p-3">
        <div className="font-bold text-ink">เพิ่มเงื่อนไข</div>
        <label className="block text-xs text-ink-soft">ประเภท
          <select className={`${inputCls} mt-1`} value={kind} onChange={(e) => setKind(e.target.value as MealRuleKind)}>
            {KINDS.map((x) => <option key={x.k} value={x.k}>{x.label}</option>)}
          </select>
        </label>
        {cfg.needGrp ? (
          <label className="block text-xs text-ink-soft">หมวด
            <select className={`${inputCls} mt-1`} value={g} onChange={(e) => setGrp(e.target.value)}>
              {groups.map((x) => <option key={x}>{x}</option>)}
            </select>
          </label>
        ) : null}
        <label className="block text-xs text-ink-soft">{cfg.unit}
          <input className={`${inputCls} mt-1`} type="number" min={1} value={n} onChange={(e) => setN(Math.max(1, Number(e.target.value) || 1))} />
        </label>
        <button type="button" disabled={busy || (cfg.needGrp && !g)} className={btnCls} onClick={() => start(async () => {
          const r = await saveMealRule({ kind, grp: cfg.needGrp ? g : null, n });
          if (r.ok) onAdd(r.rule); else onError(r.error);
        })}>＋ เพิ่ม</button>
      </div>
    </>
  );
}
