import { NavLink, Outlet, useLocation } from "react-router-dom";
import { useTheme } from "../theme";
import { IconArrows, IconChart, IconDebt, IconLogo, IconRepeat, IconTag, IconTarget, IconWallet } from "./icons";
import type { IconProps } from "./icons";
import { ThemeToggle } from "./ui";

const NAV_ITEMS: { to: string; label: string; Icon: (props: IconProps) => JSX.Element }[] = [
  { to: "/", label: "Дашборд", Icon: IconChart },
  { to: "/transactions", label: "Операции", Icon: IconArrows },
  { to: "/accounts", label: "Счета", Icon: IconWallet },
  { to: "/categories", label: "Категории", Icon: IconTag },
  { to: "/budgets", label: "Бюджеты", Icon: IconTarget },
  { to: "/recurring", label: "Регулярные", Icon: IconRepeat },
  { to: "/debts", label: "Долги и займы", Icon: IconDebt },
];

export default function Layout() {
  const { theme, toggleTheme } = useTheme();
  const { pathname } = useLocation();

  return (
    <div className="flex min-h-screen">
      <aside className="sticky top-0 h-screen w-[76px] shrink-0 p-3 lg:w-[244px]">
        <div className="glass flex h-full flex-col rounded-[26px] p-3">
          <div className="mb-7 flex items-center gap-2.5 px-2 pt-2">
            <IconLogo className="h-7 w-7 shrink-0 text-accent-500" />
            <div className="hidden lg:block">
              <div className="text-[15px] font-semibold tracking-tight text-slate-900 dark:text-white">
                Budgeto
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                финансы и капитал
              </div>
            </div>
          </div>

          <nav className="flex flex-col gap-0.5">
            {NAV_ITEMS.map(({ to, label, Icon }) => (
              <NavLink
                key={to}
                to={to}
                end={to === "/"}
                title={label}
                className={({ isActive }) =>
                  `flex items-center gap-3 rounded-2xl px-3 py-2.5 text-sm font-medium transition duration-200 ease-spring ${
                    isActive
                      ? "glass-raised text-accent-600 dark:text-white"
                      : "text-slate-500 hover:bg-black/[0.05] hover:text-slate-800 dark:text-slate-400 dark:hover:bg-white/[0.07] dark:hover:text-slate-100"
                  }`
                }
              >
                {({ isActive }) => (
                  <>
                    <Icon
                      className={`h-[18px] w-[18px] shrink-0 ${
                        isActive ? "text-accent-500 dark:text-accent-400" : ""
                      }`}
                    />
                    <span className="hidden lg:inline">{label}</span>
                  </>
                )}
              </NavLink>
            ))}
          </nav>

          <div className="mt-auto flex flex-col gap-1">
            <ThemeToggle theme={theme} onToggle={toggleTheme} />
            <div className="hidden px-3 pb-1 text-[11px] leading-relaxed text-slate-400 dark:text-slate-600 lg:block">
              Данные хранятся локально в SQLite
            </div>
          </div>
        </div>
      </aside>

      <main className="min-w-0 flex-1 px-4 py-6 md:px-6 lg:px-8">
        <div key={pathname} className="motion-safe:animate-page-in">
          <Outlet />
        </div>
      </main>
    </div>
  );
}
