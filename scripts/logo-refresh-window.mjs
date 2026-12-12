// Which yearly logo refresh is due today, in Eastern time (automation audit 2026-12-06, item 2). Prints "<kind> <year>", or nothing.
//   Bowl: from the Friday two days before Selection Sunday (the day before the first Saturday of December) through December 13.
//   NFL: July 31 through August 10.
// The workflow wakes every day of those windows; it runs only when this year's refresh has not left its tag yet.
import { pathToFileURL } from "node:url";

/** @param {Date} now */
export function logoRefreshDue(now = new Date()) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", year: "numeric", month: "numeric", day: "numeric" }).formatToParts(now).map((part) => [part.type, Number(part.value)]));
  const { year, month, day } = parts;
  const weekdayOfDec1 = new Date(Date.UTC(year, 11, 1)).getUTCDay();
  const firstSaturday = 1 + ((6 - weekdayOfDec1 + 7) % 7);
  // The Friday before is firstSaturday - 1: December, or November 30 when the first Saturday is December 1.
  const bowlStart = firstSaturday === 1 ? { month: 11, day: 30 } : { month: 12, day: firstSaturday - 1 };
  const onOrAfter = (/** @type {{ month: number, day: number }} */ start) => month > start.month || (month === start.month && day >= start.day);
  if (onOrAfter(bowlStart) && (month === 11 || (month === 12 && day <= 13))) return { kind: "bowl", year };
  if ((month === 7 && day >= 31) || (month === 8 && day <= 10)) return { kind: "nfl", year };
  return null;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const due = logoRefreshDue();
  console.log(due ? `${due.kind} ${due.year}` : "");
}
