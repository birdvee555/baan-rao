import Link from "next/link";
import Wellness from "@/components/Wellness";
import { requireMember } from "@/lib/auth";
import { db } from "@/lib/db";
import { isWellnessDay, thaiToday, weekStart } from "@/lib/wellness";

export default async function WellnessPage({
  searchParams,
}: {
  searchParams: Promise<{ before?: string }>;
}) {
  const { family } = await requireMember();
  const today = thaiToday();
  const { before } = await searchParams;
  const viewingOlder = before !== undefined && isWellnessDay(before, today);
  const client = db();
  const weights = () => client.from("wellness_weights").select("day,kilograms").eq("family_id", family.id);
  const history = weights().order("day", { ascending: false }).limit(31);
  if (viewingOlder) history.lt("day", before);

  const [recent, past, habits, checks] = await Promise.all([
    weights().order("day", { ascending: false }).limit(30),
    history,
    client.from("wellness_habits").select("id,title").eq("family_id", family.id).order("created_at"),
    client.from("wellness_habit_checks").select("habit_id,day").eq("family_id", family.id)
      .gte("day", weekStart(today)).lte("day", today),
  ]);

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
          viewingOlder={viewingOlder} habits={habits.data} checks={checks.data} />
      )}
    </div>
  );
}
