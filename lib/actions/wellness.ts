"use server";

import { revalidatePath } from "next/cache";
import { requireMember } from "../auth";
import { db } from "../db";
import { foodMeals, isWellnessDay, thaiToday, type FoodMeal } from "../wellness";

type Result = { ok: true } | { ok: false; error: string };

function saved(): Result {
  revalidatePath("/wellness");
  return { ok: true };
}

export async function saveWellnessFood(day: string, meal: FoodMeal, input: string): Promise<Result> {
  const { family } = await requireMember();
  const food = typeof input === "string" ? input.trim() : "";
  if (!isWellnessDay(day, thaiToday()) || !foodMeals.some(({ id }) => id === meal)) {
    return { ok: false, error: "วันที่หรือมื้ออาหารไม่ถูกต้อง" };
  }
  if (!food || food.length > 240) return { ok: false, error: "กรุณากรอกชื่ออาหารไม่เกิน 240 ตัวอักษร" };
  const { error } = await db().from("wellness_food").upsert({ family_id: family.id, day, meal, food }, {
    onConflict: "family_id,day,meal",
  });
  return error ? { ok: false, error: "บันทึกอาหารไม่สำเร็จ กรุณาลองอีกครั้ง" } : saved();
}

export async function saveWellnessWaist(day: string, centimeters: number, originalDay?: string): Promise<Result> {
  const { family } = await requireMember();
  const today = thaiToday();
  if (!isWellnessDay(day, today) || (originalDay !== undefined && !isWellnessDay(originalDay, today))) {
    return { ok: false, error: "กรุณาเลือกวันที่ที่ถูกต้อง" };
  }
  if (!Number.isFinite(centimeters) || centimeters < 0.01 || centimeters > 999) {
    return { ok: false, error: "กรุณากรอกรอบเอวที่ถูกต้อง" };
  }
  const table = db().from("wellness_waist");
  const { error } = originalDay
    ? await table.update({ day, centimeters }).eq("family_id", family.id).eq("day", originalDay).select("day").single()
    : await table.insert({ family_id: family.id, day, centimeters });
  if (error?.code === "23505") return { ok: false, error: "วันที่นี้มีรอบเอวแล้ว กรุณาแก้ไขจากประวัติ" };
  return error ? { ok: false, error: "บันทึกรอบเอวไม่สำเร็จ กรุณาลองอีกครั้ง" } : saved();
}

export async function saveWeight(day: string, kilograms: number, originalDay?: string): Promise<Result> {
  const { family } = await requireMember();
  const today = thaiToday();
  if (!isWellnessDay(day, today) || (originalDay !== undefined && !isWellnessDay(originalDay, today))) {
    return { ok: false, error: "กรุณาเลือกวันที่ที่ถูกต้อง" };
  }
  if (!Number.isFinite(kilograms) || kilograms < 0.01 || kilograms > 999) {
    return { ok: false, error: "กรุณากรอกน้ำหนักที่ถูกต้อง" };
  }

  const table = db().from("wellness_weights");
  const { error } = originalDay
    ? await table.update({ day, kilograms }).eq("family_id", family.id).eq("day", originalDay).select("day").single()
    : await table.insert({ family_id: family.id, day, kilograms });

  if (error?.code === "23505") return { ok: false, error: "วันที่นี้มีน้ำหนักแล้ว แก้ไขได้จากประวัติ" };
  if (error) return { ok: false, error: "บันทึกน้ำหนักไม่สำเร็จ กรุณาลองอีกครั้ง" };
  return saved();
}

export async function addWellnessHabit(input: string): Promise<Result> {
  const { family } = await requireMember();
  const title = typeof input === "string" ? input.trim() : "";
  if (!title || title.length > 60) return { ok: false, error: "กรุณากรอกชื่อพฤติกรรมไม่เกิน 60 ตัวอักษร" };
  const { error } = await db().from("wellness_habits").insert({ family_id: family.id, title });
  if (error?.code === "23505") return { ok: false, error: "มีพฤติกรรมนี้อยู่แล้ว" };
  if (error) return { ok: false, error: "เพิ่มพฤติกรรมไม่สำเร็จ กรุณาลองอีกครั้ง" };
  return saved();
}

export async function setWellnessHabit(id: string, day: string, checked: boolean): Promise<Result> {
  const { family } = await requireMember();
  if (day !== thaiToday()) return { ok: false, error: "เริ่มวันใหม่แล้ว กรุณาแตะอีกครั้ง" };
  if (typeof checked !== "boolean" || typeof id !== "string" || !/^[\da-f-]{36}$/i.test(id)) {
    return { ok: false, error: "ข้อมูลพฤติกรรมไม่ถูกต้อง" };
  }

  const table = db().from("wellness_habit_checks");
  const { error } = checked
    ? await table.upsert({ family_id: family.id, habit_id: id, day }, {
        onConflict: "family_id,habit_id,day",
        ignoreDuplicates: true,
      })
    : await table.delete().eq("family_id", family.id).eq("habit_id", id).eq("day", day);
  if (error) return { ok: false, error: "บันทึกพฤติกรรมไม่สำเร็จ กรุณาลองอีกครั้ง" };
  return saved();
}
