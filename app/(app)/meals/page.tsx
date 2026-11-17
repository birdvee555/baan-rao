import MealPlanner from "@/components/MealPlanner";
import { requireMember } from "@/lib/auth";
import { getMealData } from "@/lib/meals-queries";

export const dynamic = "force-dynamic";

export default async function MealsPage() {
  const { family } = await requireMember();
  const { dishes, rules, plan } = await getMealData(family.id);
  return <MealPlanner initialDishes={dishes} initialRules={rules} initialPlan={plan} />;
}
