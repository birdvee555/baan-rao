import { cache } from "react";
import { db } from "./db";
import { SNACK_MEAL, type MealDish, type MealRule } from "./meal-engine";

export type MealPlanRow = { start_date?: string | null; days: number; meals: string[]; slots: unknown };

export const getMealData = cache(async (familyId: string) => {
  const empty = { dishes: [] as MealDish[], rules: [] as MealRule[], plan: { days: 7, meals: ["เช้า", "กลางวัน", SNACK_MEAL, "เย็น"], slots: [] } as MealPlanRow };
  try {
    const [d, r, p] = await Promise.all([
      db().from("meal_dishes").select("id,name,grp,meals,homemade").eq("family_id", familyId).order("created_at"),
      db().from("meal_rules").select("id,kind,grp,n").eq("family_id", familyId).order("created_at"),
      db().from("meal_plans").select("days,meals,slots,start_date").eq("family_id", familyId).maybeSingle(),
    ]);
    const plan = (p.data as MealPlanRow | null) ?? empty.plan;
    // Insert the new slot by name so an existing dinner keeps its menu and lock.
    if (!plan.meals.includes(SNACK_MEAL) && plan.meals.length < 6) {
      const dinner = plan.meals.indexOf("เย็น");
      const index = dinner < 0 ? plan.meals.length : dinner;
      plan.meals = [...plan.meals.slice(0, index), SNACK_MEAL, ...plan.meals.slice(index)];
      if (Array.isArray(plan.slots)) {
        plan.slots = plan.slots.map((row: unknown) => Array.isArray(row)
          ? [...row.slice(0, index), { id: null, lock: false }, ...row.slice(index)]
          : []);
      }
    }
    return {
      dishes: (d.data ?? []) as MealDish[],
      rules: (r.data ?? []) as MealRule[],
      plan,
    };
  } catch {
    return empty;
  }
});
