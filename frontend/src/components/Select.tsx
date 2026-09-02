import { useEffect, useMemo, useRef } from "react";
import { IconCheck, IconChevronDown } from "./icons";
import { Popover, usePopoverState } from "./Popover";

export interface SelectOption {
  value: string;
  label: string;
  disabled?: boolean;
}

interface SelectProps {
  value: string;
  onChange: (value: string) => void;
  options: SelectOption[];
  placeholder?: string;
  disabled?: boolean;
  required?: boolean;
  className?: string;
  /** Растянуть на всю ширину контейнера */
  fullWidth?: boolean;
}

export function Select({
  value,
  onChange,
  options,
  placeholder = "Выберите…",
  disabled,
  className = "",
  fullWidth = true,
}: SelectProps) {
  const triggerRef = useRef<HTMLButtonElement>(null);
  const { open, toggle, close } = usePopoverState();

  const selected = useMemo(
    () => options.find((opt) => opt.value === value),
    [options, value]
  );

  useEffect(() => {
    if (!open) return;
    const selectedEl = document.querySelector<HTMLElement>(`[data-select-option="${CSS.escape(value)}"]`);
    selectedEl?.scrollIntoView({ block: "nearest" });
  }, [open, value]);

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={toggle}
        className={`field flex items-center justify-between gap-2 text-left ${
          fullWidth ? "w-full" : ""
        } ${open ? "border-accent-500/60 ring-4 ring-accent-500/15" : ""} ${className}`}
      >
        <span
          className={`min-w-0 truncate ${
            selected ? "text-slate-900 dark:text-slate-100" : "text-slate-400 dark:text-slate-500"
          }`}
        >
          {selected?.label ?? placeholder}
        </span>
        <IconChevronDown
          className={`h-4 w-4 shrink-0 text-slate-400 transition duration-200 ${
            open ? "rotate-180 text-accent-500" : ""
          }`}
        />
      </button>

      <Popover open={open} onClose={close} anchorRef={triggerRef} align="stretch">
        <div className="flex flex-col gap-0.5 py-0.5" role="listbox">
          {options.length === 0 ? (
            <div className="px-3 py-2.5 text-sm text-slate-400">Нет вариантов</div>
          ) : (
            options.map((opt) => {
              const active = opt.value === value;
              return (
                <button
                  key={opt.value === "" ? "__empty" : opt.value}
                  type="button"
                  role="option"
                  aria-selected={active}
                  data-select-option={opt.value}
                  disabled={opt.disabled}
                  onClick={() => {
                    if (opt.disabled) return;
                    onChange(opt.value);
                    close();
                  }}
                  className={`flex w-full items-center justify-between gap-3 rounded-xl px-3 py-2 text-left text-sm transition duration-150 ${
                    active
                      ? "bg-accent-500/12 font-medium text-accent-600 dark:text-accent-400"
                      : "text-slate-700 hover:bg-black/[0.05] dark:text-slate-200 dark:hover:bg-white/[0.08]"
                  } disabled:cursor-not-allowed disabled:opacity-40`}
                >
                  <span className="min-w-0 truncate">{opt.label}</span>
                  {active && <IconCheck className="h-4 w-4 shrink-0 text-accent-500" />}
                </button>
              );
            })
          )}
        </div>
      </Popover>
    </>
  );
}
