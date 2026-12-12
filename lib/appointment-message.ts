import { relDay, thaiTime } from "./format";
import type { TelegramMessageOptions } from "./telegram";

export function escapeTelegramHtml(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}
export function buildAppointmentReminder(a: {
  title: string; appointment_at: string; category?: string | null;
  location?: string | null; note?: string | null;
}, person: { name?: string | null; avatar?: string | null } | null | undefined, appUrl: string, now: Date) {
  const esc = escapeTelegramHtml;
  const date = new Intl.DateTimeFormat("th-TH", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Bangkok" }).format(new Date(a.appointment_at));
  const lines = ["📅 <b>บ้านเรา · แจ้งเตือนนัดหมาย</b>", "", `<b>${esc(a.title)}</b>`, `${esc(person?.avatar || "👤")} ${esc(person?.name || "คนในบ้าน")}`, "", `🗓 <b>${esc(relDay(a.appointment_at, now))}</b> · ${esc(date)}`, `🕘 เวลา <b>${esc(thaiTime(a.appointment_at))} น.</b>`];
  if (a.location) lines.push(`📍 ${esc(a.location)}`);
  if (a.category) lines.push(`🏷 หมวด: ${esc(a.category)}`);
  if (a.note) lines.push("", "📝 <b>บันทึกเพิ่มเติม</b>", esc(a.note));
  const options: TelegramMessageOptions = { parse_mode: "HTML" };
  try {
    const url = new URL(appUrl);
    if (url.protocol === "https:") {
      url.pathname = "/appointments"; url.search = ""; url.hash = "";
      options.reply_markup = { inline_keyboard: [[{ text: "📅 ดูนัดหมาย", url: url.toString() }]] };
    }
  } catch { /* Deliver without a button when APP_URL is unavailable. */ }
  return { text: lines.join("\n"), options };
}
