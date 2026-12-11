export const SNACK_MEAL = "ของว่าง 15.00";

/** ตัวจัดเมนู (ฟังก์ชันล้วน ไม่แตะ DB) — เช็กเงื่อนไขและสุ่มจัดแผน */

export type MealDish = { id: string; name: string; grp: string | null; meals: string[] };
export type MealRuleKind = "repeat" | "gap" | "max" | "perday";
export type MealRule = { id: string; kind: MealRuleKind; grp: string | null; n: number };
export type MealSlot = { id: string | null; lock: boolean };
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
export function normalizeSlots(s: Pick<MealState, "days" | "meals" | "dishes">, raw: unknown): MealSlot[][] {
  const ids = new Set(s.dishes.map((d) => d.id));
  const src = Array.isArray(raw) ? (raw as MealSlot[][]) : [];
  return Array.from({ length: s.days }, (_, d) =>
    Array.from({ length: s.meals.length }, (_, m) => {
      const o = src[d]?.[m];
      return o && o.id && ids.has(o.id) ? { id: o.id, lock: !!o.lock } : { id: null, lock: false };
    }),
  );
}

/** คืนเหตุผลถ้าวางเมนู id ลงช่อง (d, m) แล้วขัดเงื่อนไข ไม่ขัดคืน "" */
export function conflict(s: MealState, id: string, d: number, m: number): string {
  const dish = s.dishes.find((x) => x.id === id);
  if (!dish) return "ไม่พบเมนู";
  if (dish.meals.length && !dish.meals.includes(s.meals[m])) return "ไม่ตรงมื้อ";
  if (s.meals[m] === SNACK_MEAL && !dish.meals.includes(SNACK_MEAL) &&
      !["ขนม", "ของว่าง", "ขนม/ของว่าง"].includes(dish.grp ?? "")) {
    return "เลือกขนมหรือของว่างสำหรับมื้อนี้";
  }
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
  const slots = s.slots.map((day) => day.map((x) => (clearLocks ? { id: null, lock: false } : x.lock ? { ...x } : { id: null, lock: false })));
  const st: MealState = { ...s, slots };
  const todo: Array<[number, number]> = [];
  slots.forEach((day, d) => day.forEach((x, m) => { if (!x.lock) todo.push([d, m]); }));
  const use: Record<string, number> = {};
  slots.forEach((day) => day.forEach((x) => { if (x.id) use[x.id] = (use[x.id] ?? 0) + 1; }));

  let steps = 0;
  const bt = (i: number): boolean => {
    if (i === todo.length) return true;
    const [d, m] = todo[i];
    const cands = shuffle(s.dishes.map((x) => x.id)).sort((a, b) => (use[a] ?? 0) - (use[b] ?? 0));
    for (const id of cands) {
      if (conflict(st, id, d, m)) continue;
      slots[d][m].id = id;
      use[id] = (use[id] ?? 0) + 1;
      if (bt(i + 1)) return true;
      slots[d][m].id = null;
      use[id]--;
      if (++steps > 30000) return false;
    }
    return false;
  };
  return bt(0) ? slots : null;
}
