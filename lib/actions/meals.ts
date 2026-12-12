"use server";

import { validMealDate } from "../meal-dates";
import { revalidatePath } from "next/cache";
import { requireMember } from "../auth";
import { db } from "../db";
import { pingFamily } from "../realtime";
import { normalizeSlots, type MealDish, type MealRule, type MealRuleKind, type MealSlot } from "../meal-engine";

type Fail = { ok: false; error: string };

async function changed(key: string) {
  revalidatePath("/meals");
  await pingFamily(key);
}

const SEED: Array<[string, string, string[]]> = [
  ["ก๋วยเตี๋ยวหมู", "ก๋วยเตี๋ยว", []], ["ก๋วยเตี๋ยวเรือ", "ก๋วยเตี๋ยว", []], ["ราดหน้า", "ก๋วยเตี๋ยว", []], ["ผัดซีอิ๊ว", "ก๋วยเตี๋ยว", []],
  ["ข้าวมันไก่", "ข้าวจานเดียว", []], ["ข้าวกะเพราหมูสับ", "ข้าวจานเดียว", []], ["ข้าวผัดหมู", "ข้าวจานเดียว", []],
  ["ต้มจืดเต้าหู้หมูสับ", "แกง/ต้ม", []], ["แกงจืดวุ้นเส้น", "แกง/ต้ม", []],
  ["ผัดผักรวม+ไข่เจียว", "กับข้าว", []], ["ปลาทอด+น้ำพริก", "กับข้าว", []], ["ไก่ทอด+ส้มตำ", "กับข้าว", []],
  ["โจ๊กหมู", "เช้า", ["เช้า"]], ["ไข่กระทะ+ขนมปัง", "เช้า", ["เช้า"]], ["ข้าวต้มปลา", "เช้า", ["เช้า"]],
];

/** ใส่เมนูตัวอย่างตอนยังไม่มีเมนูเลย */
export async function seedMealDishes(): Promise<{ ok: true; dishes: MealDish[] } | Fail> {
  const { family } = await requireMember();
  const { count } = await db().from("meal_dishes").select("id", { count: "exact", head: true }).eq("family_id", family.id);
  if ((count ?? 0) > 0) return { ok: false, error: "มีเมนูอยู่แล้ว" };
  const { data, error } = await db()
    .from("meal_dishes")
    .insert(SEED.map(([name, grp, meals]) => ({ family_id: family.id, name, grp, meals })))
    .select("id,name,grp,meals,homemade");
  if (error || !data) return { ok: false, error: "ใส่เมนูตัวอย่างไม่สำเร็จ" };
  await changed(family.realtime_key);
  return { ok: true, dishes: data as MealDish[] };
}

export async function saveMealDish(input: { id?: string; name: string; grp?: string | null; meals?: string[]; homemade?: boolean }): Promise<{ ok: true; dish: MealDish } | Fail> {
  const { family } = await requireMember();
  const name = String(input.name ?? "").trim().slice(0, 100);
  if (!name) return { ok: false, error: "กรุณาใส่ชื่อเมนู" };
  const row = {
    name,
    homemade: input.homemade === true,
    grp: input.grp ? String(input.grp).trim().slice(0, 50) || null : null,
    meals: (input.meals ?? []).map((m) => String(m).slice(0, 30)).slice(0, 10),
  };
  const q = input.id
    ? db().from("meal_dishes").update(row).eq("id", input.id).eq("family_id", family.id)
    : db().from("meal_dishes").insert({ ...row, family_id: family.id });
  const { data, error } = await q.select("id,name,grp,meals,homemade").single();
  if (error || !data) return { ok: false, error: "บันทึกเมนูไม่สำเร็จ" };
  await changed(family.realtime_key);
  return { ok: true, dish: data as MealDish };
}

export async function deleteMealDish(id: string): Promise<{ ok: true } | Fail> {
  const { family } = await requireMember();
  const { error } = await db().from("meal_dishes").delete().eq("id", id).eq("family_id", family.id);
  if (error) return { ok: false, error: "ลบเมนูไม่สำเร็จ" };
  await changed(family.realtime_key);
  return { ok: true };
}

export async function saveMealRule(input: { kind: MealRuleKind; grp?: string | null; n: number }): Promise<{ ok: true; rule: MealRule } | Fail> {
  const { family } = await requireMember();
  if (!["repeat", "gap", "max", "perday"].includes(input.kind)) return { ok: false, error: "ประเภทเงื่อนไขไม่ถูกต้อง" };
  const n = Math.max(1, Math.min(60, Math.floor(Number(input.n) || 1)));
  const grp = input.kind === "repeat" ? null : String(input.grp ?? "").trim().slice(0, 50);
  if (input.kind !== "repeat" && !grp) return { ok: false, error: "กรุณาเลือกหมวด" };
  const { data, error } = await db()
    .from("meal_rules")
    .insert({ family_id: family.id, kind: input.kind, grp, n })
    .select("id,kind,grp,n")
    .single();
  if (error || !data) return { ok: false, error: "บันทึกเงื่อนไขไม่สำเร็จ" };
  await changed(family.realtime_key);
  return { ok: true, rule: data as MealRule };
}

export async function deleteMealRule(id: string): Promise<{ ok: true } | Fail> {
  const { family } = await requireMember();
  const { error } = await db().from("meal_rules").delete().eq("id", id).eq("family_id", family.id);
  if (error) return { ok: false, error: "ลบเงื่อนไขไม่สำเร็จ" };
  await changed(family.realtime_key);
  return { ok: true };
}

export async function saveMealPlan(input: { start_date: string; days: number; meals: string[]; slots: MealSlot[][] }): Promise<{ ok: true } | Fail> {
  const { family } = await requireMember();
  if (!validMealDate(input.start_date)) return { ok: false, error: "กรุณาเลือกวันที่เริ่มต้นให้ถูกต้อง" };
  const days = Math.max(1, Math.min(31, Math.floor(Number(input.days) || 7)));
  const meals = (input.meals ?? []).map((m) => String(m).trim().slice(0, 30)).filter(Boolean).slice(0, 6);
  if (!meals.length) return { ok: false, error: "ต้องมีอย่างน้อย 1 มื้อ" };
  const { data: dishes, error: dishesError } = await db().from("meal_dishes")
    .select("id,name,grp,meals,homemade").eq("family_id", family.id);
  if (dishesError) return { ok: false, error: "ตรวจสอบเมนูไม่สำเร็จ กรุณาลองใหม่" };
  const slots = normalizeSlots({ days, meals, dishes: (dishes ?? []) as MealDish[] }, input.slots);
  const { error } = await db()
    .from("meal_plans")
    .upsert({ family_id: family.id, start_date: input.start_date, days, meals, slots, updated_at: new Date().toISOString() });
  if (error) return { ok: false, error: "บันทึกแผนไม่สำเร็จ" };
  await changed(family.realtime_key);
  return { ok: true };
}
