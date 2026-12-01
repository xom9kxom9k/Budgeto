import type { Granularity, Period } from "./types";

export function formatMoney(amount: number, currency = "RUB"): string {
  const code = (currency || "").trim().toUpperCase();
  if (!/^[A-Z]{3}$/.test(code)) {
    return `${new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 0 }).format(amount)} (проверьте валюту)`;
  }
  return new Intl.NumberFormat("ru-RU", {
    style: "currency",
    currency: code,
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  }).format(amount);
}

export function formatMonth(month: string): string {
  const [year, mon] = month.split("-").map(Number);
  return new Date(year, mon - 1, 1).toLocaleDateString("ru-RU", { month: "short", year: "2-digit" });
}

export function formatMonthLong(month: string): string {
  const [year, mon] = month.split("-").map(Number);
  return new Date(year, mon - 1, 1).toLocaleDateString("ru-RU", { month: "long", year: "numeric" });
}

export function formatDay(iso: string): string {
  return parseIso(iso).toLocaleDateString("ru-RU", { day: "numeric", month: "short" });
}

/** Подпись точки графика в зависимости от того, по дням или месяцам построен ряд. */
export function formatPoint(iso: string, granularity: Granularity): string {
  return granularity === "day" ? formatDay(iso) : formatMonth(iso.slice(0, 7));
}

export function formatDate(iso: string): string {
  return parseIso(iso).toLocaleDateString("ru-RU");
}

export function parseIso(iso: string): Date {
  const [year, month, day] = iso.split("-").map(Number);
  return new Date(year, month - 1, day);
}

export function toIso(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
}

export function currentMonth(): string {
  return todayIso().slice(0, 7);
}

export function todayIso(): string {
  return toIso(new Date());
}

/** Первое число месяца, сдвинутого на `months` относительно переданной даты. */
export function shiftMonthStart(date: Date, months = 0): Date {
  return new Date(date.getFullYear(), date.getMonth() + months, 1);
}

/** Последнее число месяца, сдвинутого на `months` относительно переданной даты. */
export function shiftMonthEnd(date: Date, months = 0): Date {
  return new Date(date.getFullYear(), date.getMonth() + months + 1, 0);
}

export function daysBetween(fromIso: string, toIso: string): number {
  const ms = parseIso(toIso).getTime() - parseIso(fromIso).getTime();
  return Math.round(ms / 86_400_000);
}

/** Та же граница, что и на бэкенде: короткие периоды разбиваются по дням. */
export function resolveGranularity(period: Period): Granularity {
  return daysBetween(period.from, period.to) <= 62 ? "day" : "month";
}
