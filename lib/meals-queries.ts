import { cache } from "react";
import { db } from "./db";
import type { MealDish, MealRule } from "./meal-engine";

export type MealPlanRow = { days: number; meals: string[]; slots: unknown };

export const getMealData = cache(async (familyId: string) => {
  const empty = { dishes: [] as MealDish[], rules: [] as MealRule[], plan: { days: 7, meals: ["เช้า", "กลางวัน", "เย็น"], slots: [] } as MealPlanRow };
  try {
    const [d, r, p] = await Promise.all([
      db().from("meal_dishes").select("id,name,grp,meals").eq("family_id", familyId).order("created_at"),
      db().from("meal_rules").select("id,kind,grp,n").eq("family_id", familyId).order("created_at"),
      db().from("meal_plans").select("days,meals,slots").eq("family_id", familyId).maybeSingle(),
    ]);
    return {
      dishes: (d.data ?? []) as MealDish[],
      rules: (r.data ?? []) as MealRule[],
      plan: (p.data as MealPlanRow | null) ?? empty.plan,
    };
  } catch {
    return empty;
  }
});
