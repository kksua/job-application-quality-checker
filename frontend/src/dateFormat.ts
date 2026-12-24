import { createContext } from "react";
import type { DateRange } from "./types/cv";

export const DATE_FORMATS = [
  { value: "short", label: "Mar 2022" },
  { value: "long", label: "March 2022" },
  { value: "numeric", label: "03/2022" },
  { value: "iso", label: "2022-03" },
] as const;
export type DateFormat = (typeof DATE_FORMATS)[number]["value"];
export const DateFormatContext = createContext<DateFormat>("long");
const months = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

export function monthValue(value: string | null): string {
  if (!value) return "";
  const iso = value.match(/^(\d{4})-(0[1-9]|1[0-2])$/);
  if (iso) return value;
  const numeric = value.match(/^(0?[1-9]|1[0-2])\/(\d{4})$/);
  if (numeric) return numeric[2] + "-" + numeric[1].padStart(2, "0");
  const named = value.trim().match(/^([a-z]+)\.?\s+(\d{4})$/i);
  if (named) {
    const index = months.findIndex(
      (month) =>
        month.toLowerCase() === named[1].toLowerCase() ||
        month.slice(0, 3).toLowerCase() === named[1].toLowerCase() ||
        (month === "September" && named[1].toLowerCase() === "sept"),
    );
    if (index >= 0) return named[2] + "-" + String(index + 1).padStart(2, "0");
  }
  return "";
}
export function displayDate(
  value: string | null,
  format: DateFormat = "long",
): string | null {
  const month = monthValue(value);
  if (!month) return value;
  const [year, num] = month.split("-");
  const name = months[Number(num) - 1];
  return format === "iso"
    ? month
    : format === "numeric"
      ? num + "/" + year
      : format === "short"
        ? name.slice(0, 3) + " " + year
        : name + " " + year;
}
export function displayRange(
  dates: DateRange,
  format: DateFormat = "long",
): string | null {
  if (dates.customText !== undefined) return dates.customText || null;
  return (
    [displayDate(dates.startDate, format), displayDate(dates.endDate, format)]
      .filter(Boolean)
      .join(" - ") || null
  );
}
