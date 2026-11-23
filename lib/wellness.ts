const dayFormatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Bangkok",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});
const displayFormatter = new Intl.DateTimeFormat("th-TH", {
  timeZone: "UTC",
  day: "numeric",
  month: "short",
});

export function thaiToday() {
  return dayFormatter.format(new Date());
}

export function dayOffset(day: string, offset: number) {
  const date = new Date(day + "T00:00:00Z");
  date.setUTCDate(date.getUTCDate() + offset);
  return date.toISOString().slice(0, 10);
}

export function isWellnessDay(day: string, today: string) {
  if (typeof day !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(day) || day < "1900-01-01" || day > today) return false;
  const date = new Date(day + "T00:00:00Z");
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === day;
}

export function weekStart(day: string) {
  const weekday = new Date(day + "T00:00:00Z").getUTCDay();
  return dayOffset(day, -((weekday + 6) % 7));
}

export function showDay(day: string) {
  return displayFormatter.format(new Date(day + "T00:00:00Z"));
}

export type WeightEntry = { day: string; kilograms: number };
export type WellnessHabit = { id: string; title: string };
export type HabitCheck = { habit_id: string; day: string };

export const foodMeals = [
  { id: "breakfast", title: "เช้า" },
  { id: "lunch", title: "กลางวัน" },
  { id: "dinner", title: "เย็น" },
  { id: "snack", title: "ของว่าง" },
] as const;

export type FoodMeal = (typeof foodMeals)[number]["id"];
export type FoodEntry = { meal: FoodMeal; food: string };
export type WaistEntry = { day: string; centimeters: number };
