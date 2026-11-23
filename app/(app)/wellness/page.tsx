import Link from "next/link";
import Wellness from "@/components/Wellness";
import { FoodLog, WaistLog } from "@/components/WellnessLogs";
import { requireMember } from "@/lib/auth";
import { db } from "@/lib/db";
import { normalizeSlots } from "@/lib/meal-engine";
import { getMealData } from "@/lib/meals-queries";
import { isWellnessDay, thaiToday, weekStart } from "@/lib/wellness";

export default async function WellnessPage({
  searchParams,
}: {
  searchParams: Promise<{ before?: string; foodDay?: string }>;
}) {
  const { family } = await requireMember();
  const today = thaiToday();
  const { before, foodDay } = await searchParams;
  const logDay = foodDay && isWellnessDay(foodDay, today) ? foodDay : today;
  const viewingOlder = before !== undefined && isWellnessDay(before, today);
  const client = db();
  const weights = () => client.from("wellness_weights").select("day,kilograms").eq("family_id", family.id);
  const history = weights().order("day", { ascending: false }).limit(31);
  if (viewingOlder) history.lt("day", before);

  const [recent, past, habits, checks, food, waist, mealData] = await Promise.all([
    weights().order("day", { ascending: false }).limit(30),
    history,
    client.from("wellness_habits").select("id,title").eq("family_id", family.id).order("created_at"),
    client.from("wellness_habit_checks").select("habit_id,day").eq("family_id", family.id)
      .gte("day", weekStart(today)).lte("day", today),
    client.from("wellness_food").select("meal,food").eq("family_id", family.id).eq("day", logDay),
    client.from("wellness_waist").select("day,centimeters").eq("family_id", family.id).order("day", { ascending: false }).limit(30),
    getMealData(family.id),
  ]);
  const { plan, dishes } = mealData;
  const dishNames = new Map(dishes.map(({ id, name }) => [id, name]));
  const plannedDishes = normalizeSlots({ ...plan, dishes }, plan.slots).flatMap((row, dayIndex) =>
    row.flatMap(({ id }, mealIndex) => {
      const name = id ? dishNames.get(id) : undefined;
      return name ? [{ day: dayIndex + 1, meal: plan.meals[mealIndex], name }] : [];
    }),
  );

  return (
    <div className="space-y-4">
      <header>
        <Link href="/" className="inline-flex min-h-10 items-center text-sm font-semibold text-mint-700">← บ้านเรา</Link>
        <h1 className="text-3xl font-bold">ดูแลตัวเอง</h1>
      </header>
      {recent.error || past.error || habits.error || checks.error ? (
        <p role="alert" className="rounded-2xl bg-white p-4">โหลดข้อมูลไม่ได้ กรุณาลองเปิดหน้านี้อีกครั้ง</p>
      ) : (
        <Wellness today={today} weights={recent.data} history={past.data.slice(0, 30)} hasOlder={past.data.length > 30}
          viewingOlder={viewingOlder} habits={habits.data} checks={checks.data}
          foodLog={<FoodLog key={logDay} today={today} day={logDay} entries={food.data} plannedDishes={plannedDishes} />}
          waistLog={<WaistLog today={today} entries={waist.data} />} />
      )}
    </div>
  );
}
