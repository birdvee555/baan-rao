export const SNACK_MEAL = "ของว่าง 15.00";

/** ตัวจัดเมนู (ฟังก์ชันล้วน ไม่แตะ DB) — เช็กเงื่อนไขและสุ่มจัดแผน */

export type MealDish = { id: string; name: string; grp: string | null; meals: string[]; homemade?: boolean };
export type MealRuleKind = "repeat" | "gap" | "max" | "perday";
export type MealRule = { id: string; kind: MealRuleKind; grp: string | null; n: number };
export type MealSlot = { id: string | null; lock: boolean; extraId?: string | null; manual?: boolean };
export type MealState = {
  days: number;
  meals: string[];
  slots: MealSlot[][];
  dishes: MealDish[];
  rules: MealRule[];
};

export function ruleText(r: Pick<MealRule, "kind" | "grp" | "n">): string {
  switch (r.kind) {
    case "repeat": return `เมนูเดิมห้ามซ้ำภายใน ${r.n} วัน`;
    case "gap": return r.n === 1 ? `หมวด “${r.grp}” ห้ามติดกัน 2 วัน` : `หมวด “${r.grp}” ต้องเว้นอย่างน้อย ${r.n} วัน`;
    case "max": return `หมวด “${r.grp}” ไม่เกิน ${r.n} ครั้งต่อแผน`;
    case "perday": return `หมวด “${r.grp}” ไม่เกิน ${r.n} ครั้งต่อวัน`;
  }
}

/** ปรับรูปร่าง slots ให้ตรงกับจำนวนวัน/มื้อ และตัดเมนูที่ถูกลบแล้วออก */
export function canUseMeal(dish: MealDish, meal: string): boolean {
  if (dish.meals.length) return dish.meals.includes(meal);
  return meal !== SNACK_MEAL || ["ขนม", "ของว่าง", "ขนม/ของว่าง"].includes(dish.grp ?? "");
}

export function needsBreakfastPair(dish: MealDish | undefined, meal: string): boolean {
  return meal === "เช้า" && !!dish && ["กับข้าว", "ต้มจืด"].includes(dish.grp ?? "");
}

export function canPairBreakfast(first: MealDish | undefined, second: MealDish | undefined): boolean {
  return !!first && !!second && first.id !== second.id &&
    needsBreakfastPair(first, "เช้า") && needsBreakfastPair(second, "เช้า") &&
    canUseMeal(first, "เช้า") && canUseMeal(second, "เช้า") &&
    !(first.grp === "ต้มจืด" && second.grp === "ต้มจืด");
}

export function normalizeSlots(s: Pick<MealState, "days" | "meals" | "dishes">, raw: unknown): MealSlot[][] {
  const dishes = new Map(s.dishes.map((dish) => [dish.id, dish]));
  const src = Array.isArray(raw) ? (raw as MealSlot[][]) : [];
  return Array.from({ length: s.days }, (_, d) =>
    Array.from({ length: s.meals.length }, (_, m) => {
      const o = src[d]?.[m];
      const dish = o?.id ? dishes.get(o.id) : undefined;
      const manual = s.meals[m] === "เย็น" ? o?.manual !== false : !!o?.manual;
      if (!dish || !canUseMeal(dish, s.meals[m])) return { id: null, lock: false, manual };
      const extra = o?.extraId ? dishes.get(o.extraId) : undefined;
      const extraId = needsBreakfastPair(dish, s.meals[m]) && canPairBreakfast(dish, extra) ? extra!.id : null;
      return { id: dish.id, lock: !!o.lock, extraId, manual };
    }),
  );
}

/** คืนเหตุผลถ้าวางเมนู id ลงช่อง (d, m) แล้วขัดเงื่อนไข ไม่ขัดคืน "" */
export function conflict(s: MealState, id: string, d: number, m: number, extra = false): string {
  const expanded: MealState = {
    ...s, meals: s.meals.flatMap((meal) => [meal, meal]),
    slots: s.slots.map((day) => day.flatMap((slot) => [
      { id: slot.id, lock: slot.lock }, { id: slot.extraId ?? null, lock: slot.lock },
    ])),
  };
  return singleConflict(expanded, id, d, m * 2 + Number(extra));
}

function singleConflict(s: MealState, id: string, d: number, m: number): string {
  const dish = s.dishes.find((x) => x.id === id);
  if (!dish) return "ไม่พบเมนู";
  if (!canUseMeal(dish, s.meals[m])) return "ไม่ตรงมื้อ";
  const gid = (sid: string | null) => (sid ? s.dishes.find((x) => x.id === sid)?.grp ?? null : null);

  for (const r of s.rules) {
    if (r.kind === "repeat") {
      for (let d2 = 0; d2 < s.days; d2++)
        for (let m2 = 0; m2 < s.meals.length; m2++) {
          if (d2 === d && m2 === m) continue;
          if (s.slots[d2][m2].id === id && Math.abs(d - d2) < r.n) return "ซ้ำกับวันใกล้เคียง";
        }
      continue;
    }
    if (!r.grp || dish.grp !== r.grp) continue;

    if (r.kind === "gap") {
      for (let d2 = 0; d2 < s.days; d2++) {
        if (d2 === d || Math.abs(d - d2) > r.n) continue;
        if (s.slots[d2].some((x) => gid(x.id) === r.grp)) return `ติดกับหมวด ${r.grp}`;
      }
    } else if (r.kind === "max") {
      let c = 0;
      s.slots.forEach((day, d2) => day.forEach((x, m2) => { if (!(d2 === d && m2 === m) && gid(x.id) === r.grp) c++; }));
      if (c + 1 > r.n) return `หมวด ${r.grp} เกินโควตา`;
    } else if (r.kind === "perday") {
      let c = 0;
      s.slots[d].forEach((x, m2) => { if (m2 !== m && gid(x.id) === r.grp) c++; });
      if (c + 1 > r.n) return `หมวด ${r.grp} เกินต่อวัน`;
    }
  }
  return "";
}

function shuffle<T>(a: T[]): T[] {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** สุ่มจัดช่องที่ไม่ล็อก (clearLocks=true = ล้างล็อกด้วย) คืน null ถ้าจัดไม่ลงตัว */
export function generate(s: MealState, clearLocks = false): MealSlot[][] | null {
  const slots = normalizeSlots(s, s.slots).map((day) => day.map((slot) =>
    slot.manual || (!clearLocks && slot.lock) ? { ...slot } : { id: null, lock: false, extraId: null, manual: false }));
  const st: MealState = { ...s, slots };
  const todo: Array<[number, number]> = [];
  slots.forEach((day, d) => day.forEach((slot, m) => {
    if (slot.manual) return;
    if (!slot.lock || (needsBreakfastPair(s.dishes.find((dish) => dish.id === slot.id), s.meals[m]) && !slot.extraId)) {
      todo.push([d, m]);
    }
  }));
  let steps = 0;
  const bt = (i: number): boolean => {
    if (i === todo.length) return true;
    const [d, m] = todo[i];
    const original = { ...slots[d][m] };
    const candidates = original.lock ? s.dishes.filter((dish) => dish.id === original.id) : shuffle([...s.dishes]);
    for (const dish of candidates) {
      if (++steps > 30000) return false;
      slots[d][m] = { id: null, lock: original.lock, extraId: null, manual: original.manual };
      if (conflict(st, dish.id, d, m)) continue;
      slots[d][m].id = dish.id;
      if (needsBreakfastPair(dish, s.meals[m])) {
        for (const partner of shuffle([...s.dishes])) {
          if (++steps > 30000) return false;
          if (!canPairBreakfast(dish, partner) || conflict(st, partner.id, d, m, true)) continue;
          slots[d][m].extraId = partner.id;
          if (bt(i + 1)) return true;
          slots[d][m].extraId = null;
        }
      } else if (bt(i + 1)) return true;
    }
    slots[d][m] = original;
    return false;
  };
  return bt(0) ? slots : null;
}
