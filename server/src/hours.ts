// Café hours, read from each Square location's business_hours.
const DAYS = ["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"];

export interface Period { day_of_week: string; start_local_time: string; end_local_time: string }

/** Local wall-clock parts for a moment in a time zone. */
export function localParts(at: Date, timeZone: string) {
  const f = new Intl.DateTimeFormat("en-US", { timeZone, weekday: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
  const p = Object.fromEntries(f.formatToParts(at).map((x) => [x.type, x.value]));
  return { day: (p.weekday as string).toUpperCase().slice(0, 3), minutes: Number(p.hour) * 60 + Number(p.minute) };
}

const toMin = (t: string) => { const [h, m] = t.split(":").map(Number); return h * 60 + m; };

export function isOpen(periods: Period[], at: Date, timeZone: string, bufferMin = 0): boolean {
  const { day, minutes } = localParts(at, timeZone);
  return periods.some((p) => p.day_of_week === day && minutes >= toMin(p.start_local_time) && minutes + bufferMin <= toMin(p.end_local_time));
}

function fmt(t: string) {
  const [h, m] = t.split(":").map(Number);
  const ap = h >= 12 ? "pm" : "am";
  const h12 = h % 12 || 12;
  return m ? `${h12}:${String(m).padStart(2, "0")} ${ap}` : `${h12} ${ap}`;
}

/** e.g. "Open today 6:30 am – 3 pm" or "Closed today". */
export function todayLabel(periods: Period[], at: Date, timeZone: string): string {
  const { day } = localParts(at, timeZone);
  const p = periods.find((x) => x.day_of_week === day);
  return p ? `Open today ${fmt(p.start_local_time)} – ${fmt(p.end_local_time)}` : "Closed today";
}

export { DAYS };
