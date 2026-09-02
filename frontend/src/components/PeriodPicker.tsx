import { DatePicker } from "./ui";
import { shiftMonthEnd, shiftMonthStart, toIso, todayIso } from "../format";
import type { Period } from "../types";

interface Preset {
  id: string;
  label: string;
  build: () => Period;
}

const PRESETS: Preset[] = [
  {
    id: "all-time",
    label: "Весь период",
    build: () => ({ from: "1900-01-01", to: todayIso() }),
  },
  {
    id: "current-month",
    label: "Этот месяц",
    build: () => ({ from: toIso(shiftMonthStart(new Date())), to: todayIso() }),
  },
  {
    id: "prev-month",
    label: "Прошлый месяц",
    build: () => ({
      from: toIso(shiftMonthStart(new Date(), -1)),
      to: toIso(shiftMonthEnd(new Date(), -1)),
    }),
  },
  {
    id: "3-months",
    label: "3 месяца",
    build: () => ({ from: toIso(shiftMonthStart(new Date(), -2)), to: todayIso() }),
  },
  {
    id: "6-months",
    label: "6 месяцев",
    build: () => ({ from: toIso(shiftMonthStart(new Date(), -5)), to: todayIso() }),
  },
  {
    id: "12-months",
    label: "12 месяцев",
    build: () => ({ from: toIso(shiftMonthStart(new Date(), -11)), to: todayIso() }),
  },
  {
    id: "year-to-date",
    label: "С начала года",
    build: () => ({ from: `${new Date().getFullYear()}-01-01`, to: todayIso() }),
  },
];

export function defaultPeriod(): Period {
  return PRESETS[0].build();
}

function matchPreset(period: Period): string | null {
  const preset = PRESETS.find((p) => {
    const candidate = p.build();
    return candidate.from === period.from && candidate.to === period.to;
  });
  return preset?.id ?? null;
}

export default function PeriodPicker({
  value,
  onChange,
}: {
  value: Period;
  onChange: (period: Period) => void;
}) {
  const activePreset = matchPreset(value);
  const invalid = value.from > value.to;

  return (
    <div className="glass flex flex-col gap-3 rounded-3xl p-2.5 xl:flex-row xl:items-center xl:justify-between">
      <div className="glass-sunken inline-flex flex-wrap gap-0.5 rounded-full p-0.5">
        {PRESETS.map((preset) => (
          <button
            key={preset.id}
            onClick={() => onChange(preset.build())}
            className={`rounded-full px-3.5 py-1.5 text-[13px] font-medium transition duration-200 ease-spring ${
              activePreset === preset.id
                ? "glass-raised text-slate-900 dark:text-white"
                : "text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-100"
            }`}
          >
            {preset.label}
          </button>
        ))}
      </div>

      <div className="flex items-center gap-2 pr-0.5">
        <DatePicker
          value={value.from}
          max={value.to}
          onChange={(from) => onChange({ ...value, from })}
          className="w-[148px] rounded-full"
          fullWidth={false}
        />
        <span className="text-slate-400 dark:text-slate-600">—</span>
        <DatePicker
          value={value.to}
          min={value.from}
          onChange={(to) => onChange({ ...value, to })}
          className="w-[148px] rounded-full"
          fullWidth={false}
        />
        {invalid && <span className="text-xs text-negative">Начало позже конца</span>}
      </div>
    </div>
  );
}
