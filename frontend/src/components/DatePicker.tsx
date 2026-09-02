import { useMemo, useRef, useState } from "react";
import { formatDate, parseIso, toIso, todayIso } from "../format";
import { IconCalendar, IconChevronLeft, IconChevronRight } from "./icons";
import { Popover, usePopoverState } from "./Popover";

const WEEKDAYS = ["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс"];

interface DatePickerProps {
  value: string;
  onChange: (value: string) => void;
  min?: string;
  max?: string;
  disabled?: boolean;
  placeholder?: string;
  className?: string;
  allowClear?: boolean;
  fullWidth?: boolean;
}

function startOfMonth(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), 1);
}

function addMonths(date: Date, months: number): Date {
  return new Date(date.getFullYear(), date.getMonth() + months, 1);
}

function sameDay(a: Date, b: Date): boolean {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
}

function buildGrid(month: Date): (Date | null)[] {
  const first = startOfMonth(month);
  // JS: 0=Sun … 6=Sat → shift to Mon-first
  const mondayOffset = (first.getDay() + 6) % 7;
  const daysInMonth = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
  const cells: (Date | null)[] = [];
  for (let i = 0; i < mondayOffset; i++) cells.push(null);
  for (let day = 1; day <= daysInMonth; day++) {
    cells.push(new Date(month.getFullYear(), month.getMonth(), day));
  }
  while (cells.length % 7 !== 0) cells.push(null);
  return cells;
}

function isOutOfRange(date: Date, min?: string, max?: string): boolean {
  const iso = toIso(date);
  if (min && iso < min) return true;
  if (max && iso > max) return true;
  return false;
}

export function DatePicker({
  value,
  onChange,
  min,
  max,
  disabled,
  placeholder = "Выберите дату",
  className = "",
  allowClear = false,
  fullWidth = true,
}: DatePickerProps) {
  const triggerRef = useRef<HTMLButtonElement>(null);
  const { open, toggle, close } = usePopoverState();
  const selected = value ? parseIso(value) : null;
  const [viewMonth, setViewMonth] = useState(() => startOfMonth(selected ?? new Date()));

  const grid = useMemo(() => buildGrid(viewMonth), [viewMonth]);
  const today = parseIso(todayIso());
  const title = viewMonth.toLocaleDateString("ru-RU", { month: "long", year: "numeric" });

  function openPicker() {
    if (disabled) return;
    setViewMonth(startOfMonth(selected ?? new Date()));
    toggle();
  }

  function pick(date: Date) {
    if (isOutOfRange(date, min, max)) return;
    onChange(toIso(date));
    close();
  }

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        disabled={disabled}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={openPicker}
        className={`field flex items-center justify-between gap-2 text-left ${
          fullWidth ? "w-full" : ""
        } ${open ? "border-accent-500/60 ring-4 ring-accent-500/15" : ""} ${className}`}
      >
        <span
          className={`min-w-0 truncate tabular-nums ${
            value ? "text-slate-900 dark:text-slate-100" : "text-slate-400 dark:text-slate-500"
          }`}
        >
          {value ? formatDate(value) : placeholder}
        </span>
        <IconCalendar className="h-4 w-4 shrink-0 text-slate-400" />
      </button>

      <Popover open={open} onClose={close} anchorRef={triggerRef} minWidth={300} align="start">
        <div className="w-[300px] p-2" role="dialog" aria-label="Календарь">
          <div className="mb-3 flex items-center justify-between gap-2">
            <button
              type="button"
              className="inline-flex h-8 w-8 items-center justify-center rounded-full text-slate-500 transition hover:bg-black/[0.06] dark:hover:bg-white/[0.08]"
              onClick={() => setViewMonth((m) => addMonths(m, -1))}
              aria-label="Предыдущий месяц"
            >
              <IconChevronLeft className="h-4 w-4" />
            </button>
            <div className="text-sm font-semibold capitalize tracking-tight text-slate-900 dark:text-white">
              {title}
            </div>
            <button
              type="button"
              className="inline-flex h-8 w-8 items-center justify-center rounded-full text-slate-500 transition hover:bg-black/[0.06] dark:hover:bg-white/[0.08]"
              onClick={() => setViewMonth((m) => addMonths(m, 1))}
              aria-label="Следующий месяц"
            >
              <IconChevronRight className="h-4 w-4" />
            </button>
          </div>

          <div className="mb-1 grid grid-cols-7 gap-1">
            {WEEKDAYS.map((day) => (
              <div
                key={day}
                className="py-1 text-center text-[11px] font-medium uppercase tracking-wide text-slate-400 dark:text-slate-500"
              >
                {day}
              </div>
            ))}
          </div>

          <div className="grid grid-cols-7 gap-1">
            {grid.map((date, idx) => {
              if (!date) return <div key={`empty-${idx}`} className="h-9" />;
              const iso = toIso(date);
              const isSelected = selected ? sameDay(date, selected) : false;
              const isToday = sameDay(date, today);
              const out = isOutOfRange(date, min, max);
              return (
                <button
                  key={iso}
                  type="button"
                  disabled={out}
                  onClick={() => pick(date)}
                  className={`relative flex h-9 items-center justify-center rounded-full text-sm tabular-nums transition duration-150 ${
                    isSelected
                      ? "bg-accent-500 font-semibold text-white shadow-[0_6px_16px_-8px_rgba(10,132,255,0.9)]"
                      : out
                      ? "cursor-not-allowed text-slate-300 dark:text-slate-700"
                      : isToday
                      ? "font-semibold text-accent-600 ring-1 ring-inset ring-accent-500/40 dark:text-accent-400"
                      : "text-slate-700 hover:bg-black/[0.06] dark:text-slate-200 dark:hover:bg-white/[0.08]"
                  }`}
                >
                  {date.getDate()}
                </button>
              );
            })}
          </div>

          <div className="mt-3 flex items-center justify-between gap-2 border-t border-black/[0.06] pt-2 dark:border-white/[0.07]">
            <button
              type="button"
              className="rounded-full px-3 py-1.5 text-[13px] font-medium text-accent-600 transition hover:bg-accent-500/10 dark:text-accent-400"
              onClick={() => {
                const todayValue = todayIso();
                if (!isOutOfRange(parseIso(todayValue), min, max)) {
                  onChange(todayValue);
                  close();
                }
              }}
            >
              Сегодня
            </button>
            {allowClear && value && (
              <button
                type="button"
                className="rounded-full px-3 py-1.5 text-[13px] font-medium text-slate-500 transition hover:bg-black/[0.05] dark:hover:bg-white/[0.08]"
                onClick={() => {
                  onChange("");
                  close();
                }}
              >
                Очистить
              </button>
            )}
          </div>
        </div>
      </Popover>
    </>
  );
}
