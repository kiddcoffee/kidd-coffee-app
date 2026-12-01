import type { Cafe } from "./api";

// Pickup times customers can schedule: every 15 minutes while the café is
// open, starting 15 minutes out, today and the next day the café is open.

const DAYS = ["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"];

function partsIn(tz: string, d: Date) {
  const f = new Intl.DateTimeFormat("en-US", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", weekday: "short", hourCycle: "h23" });
  const p = Object.fromEntries(f.formatToParts(d).map((x) => [x.type, x.value]));
  return { y: +p.year, m: +p.month, d: +p.day, h: +p.hour, min: +p.minute, wd: (p.weekday as string).toUpperCase().slice(0, 3) };
}

/** UTC Date for a wall-clock time in the café's time zone. */
function atLocal(tz: string, y: number, m: number, d: number, h: number, min: number) {
  const guess = new Date(Date.UTC(y, m - 1, d, h, min));
  const p = partsIn(tz, guess);
  const drift = (Date.UTC(p.y, p.m - 1, p.d, p.h, p.min) - guess.getTime());
  return new Date(guess.getTime() - drift);
}

export interface Slot { at: Date; label: string; dayLabel: string }

export function pickupSlots(cafe: Cafe, now = new Date()): Slot[] {
  const out: Slot[] = [];
  const earliest = now.getTime() + 15 * 60 * 1000;
  let daysWithSlots = 0;
  for (let offset = 0; offset < 8 && daysWithSlots < 2; offset++) {
    const day = new Date(now.getTime() + offset * 86400000);
    const p = partsIn(cafe.timezone, day);
    const period = cafe.hours.find((x) => x.day_of_week === p.wd);
    if (!period) continue;
    const [sh, sm] = period.start_local_time.split(":").map(Number);
    const [eh, em] = period.end_local_time.split(":").map(Number);
    const dayLabel = offset === 0 ? "Today" : offset === 1 ? "Tomorrow" : DAYS.indexOf(p.wd) >= 0 ? p.wd[0] + p.wd.slice(1).toLowerCase() : "";
    const before = out.length;
    for (let t = sh * 60 + sm + 15; t <= eh * 60 + em - 5; t += 15) {
      const at = atLocal(cafe.timezone, p.y, p.m, p.d, Math.floor(t / 60), t % 60);
      if (at.getTime() < earliest) continue;
      const label = at.toLocaleTimeString("en-US", { timeZone: cafe.timezone, hour: "numeric", minute: "2-digit" });
      out.push({ at, label, dayLabel });
    }
    if (out.length > before) daysWithSlots++;
  }
  return out;
}
