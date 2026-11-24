import { ReactNode, useId } from "react";
import { DatePicker } from "./DatePicker";
import { IconClose, IconInbox, IconMoon, IconSun } from "./icons";
import { Select } from "./Select";

export { DatePicker, Select };
export type { SelectOption } from "./Select";

export function PageHeader({
  title,
  subtitle,
  action,
}: {
  title: string;
  subtitle?: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 className="text-[26px] font-semibold tracking-[-0.02em] text-slate-900 dark:text-white">
          {title}
        </h1>
        {subtitle && <p className="mt-0.5 text-sm text-slate-500 dark:text-slate-400">{subtitle}</p>}
      </div>
      {action}
    </div>
  );
}

export function Card({
  children,
  className = "",
  title,
  action,
}: {
  children: ReactNode;
  className?: string;
  title?: string;
  action?: ReactNode;
}) {
  return (
    <div className={`glass rounded-3xl p-5 ${className}`}>
      {(title || action) && (
        <div className="mb-4 flex min-h-[28px] items-center justify-between gap-3">
          {title && (
            <h3 className="text-[13px] font-semibold tracking-tight text-slate-500 dark:text-slate-400">
              {title}
            </h3>
          )}
          {action}
        </div>
      )}
      {children}
    </div>
  );
}

const BUTTON_VARIANTS: Record<string, string> = {
  primary:
    "bg-accent-500 text-white shadow-[0_1px_2px_rgba(0,0,0,0.16),0_8px_18px_-10px_rgba(10,132,255,0.9)] hover:bg-accent-400 active:bg-accent-600",
  secondary:
    "glass text-slate-700 hover:bg-white/80 dark:text-slate-200 dark:hover:bg-white/[0.12]",
  ghost:
    "text-slate-500 hover:bg-black/[0.05] hover:text-slate-800 dark:text-slate-400 dark:hover:bg-white/[0.08] dark:hover:text-slate-100",
  danger:
    "bg-negative text-white shadow-[0_1px_2px_rgba(0,0,0,0.16),0_8px_18px_-10px_rgba(240,69,75,0.9)] hover:brightness-110",
};

export function Button({
  children,
  onClick,
  variant = "primary",
  type = "button",
  disabled,
  className = "",
  title,
}: {
  children: ReactNode;
  onClick?: () => void;
  variant?: "primary" | "secondary" | "danger" | "ghost";
  type?: "button" | "submit";
  disabled?: boolean;
  className?: string;
  title?: string;
}) {
  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled}
      title={title}
      className={`inline-flex items-center justify-center gap-1.5 rounded-full px-4 py-2 text-sm font-medium transition duration-200 ease-spring active:scale-[0.97] disabled:pointer-events-none disabled:opacity-40 ${BUTTON_VARIANTS[variant]} ${className}`}
    >
      {children}
    </button>
  );
}

export function IconButton({
  children,
  onClick,
  title,
  tone = "neutral",
}: {
  children: ReactNode;
  onClick?: () => void;
  title: string;
  tone?: "neutral" | "danger";
}) {
  const tones = {
    neutral:
      "text-slate-400 hover:bg-black/[0.06] hover:text-slate-700 dark:text-slate-500 dark:hover:bg-white/[0.1] dark:hover:text-slate-100",
    danger:
      "text-slate-400 hover:bg-negative/10 hover:text-negative dark:text-slate-500 dark:hover:bg-negative/15",
  };
  return (
    <button
      type="button"
      onClick={onClick}
      title={title}
      aria-label={title}
      className={`inline-flex h-8 w-8 items-center justify-center rounded-full transition duration-200 ease-spring active:scale-90 ${tones[tone]}`}
    >
      {children}
    </button>
  );
}

export function Segmented<T extends string>({
  value,
  options,
  onChange,
  className = "",
}: {
  value: T;
  options: { id: T; label: string }[];
  onChange: (value: T) => void;
  className?: string;
}) {
  return (
    <div className={`glass-sunken inline-flex rounded-full p-0.5 ${className}`}>
      {options.map((option) => (
        <button
          key={option.id}
          type="button"
          onClick={() => onChange(option.id)}
          className={`rounded-full px-3 py-1.5 text-[13px] font-medium transition duration-200 ease-spring ${
            value === option.id
              ? "glass-raised text-slate-900 dark:text-white"
              : "text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-100"
          }`}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

export function Modal({
  open,
  onClose,
  title,
  children,
  size = "md",
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  size?: "md" | "xl" | "full";
}) {
  const titleId = useId();
  if (!open) return null;
  const widths = {
    md: "max-w-lg",
    xl: "max-w-5xl",
    full: "max-w-6xl",
  };
  return (
    <div
      className="fixed inset-0 z-50 flex animate-fade-in items-center justify-center bg-slate-900/20 p-4 backdrop-blur-md dark:bg-black/50"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className={`glass max-h-[90vh] w-full ${widths[size]} animate-scale-in overflow-y-auto rounded-[26px] p-6`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-5 flex items-center justify-between gap-3">
          <h2 id={titleId} className="text-lg font-semibold tracking-tight text-slate-900 dark:text-white">
            {title}
          </h2>
          <IconButton title="Закрыть" onClick={onClose}>
            <IconClose className="h-[18px] w-[18px]" />
          </IconButton>
        </div>
        {children}
      </div>
    </div>
  );
}

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="mb-3.5 block">
      <span className="mb-1.5 block text-xs font-medium text-slate-500 dark:text-slate-400">
        {label}
      </span>
      {children}
    </div>
  );
}

export function Input(props: React.InputHTMLAttributes<HTMLInputElement>) {
  return <input {...props} className={`field w-full ${props.className ?? ""}`} />;
}

export function Textarea(props: React.TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea {...props} className={`field w-full ${props.className ?? ""}`} />;
}

export function Badge({ color, children }: { color?: string | null; children: ReactNode }) {
  const tint = color ?? "#0a84ff";
  return (
    <span
      className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[13px] font-medium"
      style={{ backgroundColor: `${tint}1f`, color: tint }}
    >
      <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: tint }} />
      {children}
    </span>
  );
}

export function Dot({ color }: { color?: string | null }) {
  return (
    <span
      className="h-2.5 w-2.5 shrink-0 rounded-full"
      style={{ backgroundColor: color ?? "#0a84ff" }}
    />
  );
}

export function EmptyState({ children }: { children: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-3 py-12 text-center">
      <IconInbox className="h-7 w-7 text-slate-300 dark:text-slate-600" />
      <p className="max-w-xs text-sm text-slate-400 dark:text-slate-500">{children}</p>
    </div>
  );
}

export function ProgressBar({ value, color }: { value: number; color: string }) {
  const pct = Math.min(100, Math.max(0, value));
  const over = value >= 100;
  return (
    <div className="glass-sunken h-2 w-full overflow-hidden rounded-full">
      <div
        className="h-full rounded-full transition-[width] duration-500 ease-spring"
        style={{
          width: `${pct}%`,
          backgroundColor: over ? "#f0454b" : color,
          boxShadow: `0 0 12px -2px ${over ? "#f0454b" : color}`,
        }}
      />
    </div>
  );
}

export function ThemeToggle({ theme, onToggle }: { theme: "light" | "dark"; onToggle: () => void }) {
  const dark = theme === "dark";
  return (
    <button
      onClick={onToggle}
      className="flex w-full items-center gap-3 rounded-2xl px-3 py-2.5 text-sm font-medium text-slate-500 transition duration-200 ease-spring hover:bg-black/[0.05] hover:text-slate-800 active:scale-[0.98] dark:text-slate-400 dark:hover:bg-white/[0.08] dark:hover:text-slate-100"
      title={dark ? "Включить светлую тему" : "Включить тёмную тему"}
    >
      {dark ? (
        <IconSun className="h-[18px] w-[18px] shrink-0" />
      ) : (
        <IconMoon className="h-[18px] w-[18px] shrink-0" />
      )}
      <span className="hidden lg:inline">{dark ? "Светлая тема" : "Тёмная тема"}</span>
    </button>
  );
}
