import { dateFormat } from "./date-format.js";

/** "Sunday, December 6": the Eastern day, as the recap, reveal and Slate emails name it. */
export function easternDayLabel(value: Date) {
  return dateFormat("en-US", { timeZone: "America/New_York", weekday: "long", month: "long", day: "numeric" }).format(value);
}

/** "1:00 PM ET": a kickoff's Eastern time, as the Slate emails print it. */
export function easternTime(value: string) {
  return dateFormat("en-US", { timeZone: "America/New_York", hour: "numeric", minute: "2-digit" }).format(new Date(value)).replace(" AM", " AM ET").replace(" PM", " PM ET");
}
