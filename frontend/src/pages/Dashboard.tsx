import { useEffect, useMemo, useState } from "react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { api } from "../api";
import PeriodPicker from "../components/PeriodPicker";
import { IconTarget, IconTrendDown, IconTrendUp, IconWallet } from "../components/icons";
import { Card, EmptyState, PageHeader, ProgressBar, Segmented } from "../components/ui";
import { formatDate, formatMoney, formatMonthLong, formatPoint, resolveGranularity, todayIso } from "../format";
import { useTheme } from "../theme";
import type {
  BudgetProgressItem,
  CapitalScope,
  CategoryBreakdownItem,
  IncomeExpensePoint,
  NetWorthPoint,
  Period,
  Summary,
  TransactionType,
} from "../types";

const CHART_THEME = {
  light: {
    grid: "rgba(15,23,42,0.07)",
    axis: "#94a3b8",
    label: "#0f172a",
    legend: "#64748b",
    tooltipBg: "rgba(255,255,255,0.82)",
    tooltipBorder: "rgba(255,255,255,0.9)",
    accent: "#0071e3",
    income: "#34c759",
    expense: "#ff3b30",
  },
  dark: {
    grid: "rgba(255,255,255,0.07)",
    axis: "#64748b",
    label: "#f8fafc",
    legend: "#94a3b8",
    tooltipBg: "rgba(28,28,32,0.82)",
    tooltipBorder: "rgba(255,255,255,0.12)",
    accent: "#0a84ff",
    income: "#30d158",
    expense: "#ff453a",
  },
};

export default function Dashboard() {
  const [allTime, setAllTime] = useState<Period | null>(null);
  const [periodError, setPeriodError] = useState(false);

  useEffect(() => {
    let active = true;
    api.analytics.firstTransactionDate()
      .then((firstDate) => {
        if (!active) return;
        const today = todayIso();
        const from = firstDate ?? today;
        setAllTime({ from, to: from > today ? from : today });
      })
      .catch(() => {
        if (active) setPeriodError(true);
      });
    return () => {
      active = false;
    };
  }, []);

  if (!allTime) {
    return (
      <div className="flex flex-col gap-5">
        <PageHeader title="Дашборд" />
        {periodError ? (
          <EmptyState>Не удалось загрузить период операций</EmptyState>
        ) : (
          <p role="status" className="text-sm text-slate-500 dark:text-slate-400">
            Загружается период операций…
          </p>
        )}
      </div>
    );
  }

  return <DashboardContent allTime={allTime} />;
}

function DashboardContent({ allTime }: { allTime: Period }) {
  const { theme } = useTheme();
  const chart = CHART_THEME[theme];
  const tooltipStyle = {
    background: chart.tooltipBg,
    border: `1px solid ${chart.tooltipBorder}`,
    borderRadius: 14,
    backdropFilter: "blur(16px)",
    boxShadow: "0 16px 40px -24px rgba(15,23,42,0.5)",
  };

  const [period, setPeriod] = useState(allTime);
  const [breakdownKind, setBreakdownKind] = useState<TransactionType>("expense");
  const [capitalScope, setCapitalScope] = useState<CapitalScope>("all");
  const [summary, setSummary] = useState<Summary | null>(null);
  const [netWorth, setNetWorth] = useState<NetWorthPoint[]>([]);
  const [incomeExpense, setIncomeExpense] = useState<IncomeExpensePoint[]>([]);
  const [breakdown, setBreakdown] = useState<CategoryBreakdownItem[]>([]);
  const [budgetProgress, setBudgetProgress] = useState<BudgetProgressItem[]>([]);

  const validPeriod = period.from <= period.to;
  const granularity = resolveGranularity(period);
  const budgetMonth = period.to.slice(0, 7);

  useEffect(() => {
    if (!validPeriod) return;
    api.analytics.summary(period).then(setSummary);
    api.analytics.incomeExpense(period).then(setIncomeExpense);
    api.analytics.budgetProgress(budgetMonth).then(setBudgetProgress);
  }, [period, validPeriod, budgetMonth]);

  useEffect(() => {
    if (!validPeriod) return;
    api.analytics.netWorthHistory(period, capitalScope).then(setNetWorth);
  }, [period, validPeriod, capitalScope]);

  useEffect(() => {
    if (!validPeriod) return;
    api.analytics.categoryBreakdown(period, breakdownKind).then(setBreakdown);
  }, [period, validPeriod, breakdownKind]);

  const chartNetWorth = useMemo(
    () => netWorth.map((p) => ({ ...p, label: formatPoint(p.date, granularity) })),
    [netWorth, granularity]
  );
  const chartIncomeExpense = useMemo(
    () => incomeExpense.map((p) => ({ ...p, label: formatPoint(p.date, granularity) })),
    [incomeExpense, granularity]
  );

  const change = summary?.net_worth_change ?? 0;
  const saved = (summary?.income ?? 0) - (summary?.expense ?? 0);

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        title="Дашборд"
        subtitle={`${formatDate(period.from)} — ${formatDate(period.to)}`}
      />

      <PeriodPicker value={period} allTime={allTime} onChange={setPeriod} />

      {!validPeriod ? (
        <EmptyState>Укажите корректный период: начало не может быть позже окончания</EmptyState>
      ) : (
        <>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <SummaryCard
              label="Капитал"
              value={formatMoney(summary?.net_worth ?? 0)}
              icon={<IconWallet className="h-[18px] w-[18px]" />}
              hint={
                <span className={change >= 0 ? "text-positive" : "text-negative"}>
                  {change >= 0 ? "+" : "−"}
                  {formatMoney(Math.abs(change))} за период
                </span>
              }
            />
            <SummaryCard
              label="Доходы за период"
              value={formatMoney(summary?.income ?? 0)}
              accent="text-positive"
              icon={<IconTrendUp className="h-[18px] w-[18px]" />}
            />
            <SummaryCard
              label="Расходы за период"
              value={formatMoney(summary?.expense ?? 0)}
              accent="text-negative"
              icon={<IconTrendDown className="h-[18px] w-[18px]" />}
            />
            <SummaryCard
              label="Норма сбережений"
              value={`${summary?.savings_rate ?? 0}%`}
              icon={<IconTarget className="h-[18px] w-[18px]" />}
              hint={
                <span className="text-slate-400 dark:text-slate-500">
                  Сохранено {formatMoney(saved)}
                </span>
              }
            />
          </div>

          <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
            <Card
              title="Динамика капитала"
              className="xl:col-span-2"
              action={
                <Segmented
                  value={capitalScope}
                  onChange={setCapitalScope}
                  options={[
                    { id: "none", label: "Без долгов" },
                    { id: "receivables", label: "Мне должны" },
                    { id: "payables", label: "Мои займы" },
                    { id: "all", label: "Всё" },
                  ]}
                />
              }
            >
              <div className="h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={chartNetWorth} margin={{ top: 4, right: 8, left: 0, bottom: 0 }}>
                    <defs>
                      <linearGradient id="netWorthGradient" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor={chart.accent} stopOpacity={0.35} />
                        <stop offset="100%" stopColor={chart.accent} stopOpacity={0} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid stroke={chart.grid} vertical={false} />
                    <XAxis
                      dataKey="label"
                      stroke={chart.axis}
                      fontSize={11}
                      tickLine={false}
                      axisLine={false}
                      minTickGap={20}
                    />
                    <YAxis
                      stroke={chart.axis}
                      fontSize={11}
                      tickLine={false}
                      axisLine={false}
                      tickFormatter={(v) => `${(v / 1000).toFixed(0)}k`}
                      width={44}
                      domain={["auto", "auto"]}
                    />
                    <Tooltip
                      contentStyle={tooltipStyle}
                      labelStyle={{ color: chart.label, fontWeight: 600 }}
                      cursor={{ stroke: chart.axis, strokeDasharray: "4 4" }}
                      formatter={(v: number) => formatMoney(v)}
                    />
                    <Area
                      type="monotone"
                      dataKey="net_worth"
                      name="Капитал"
                      stroke={chart.accent}
                      fill="url(#netWorthGradient)"
                      strokeWidth={2.2}
                      dot={false}
                      isAnimationActive={false}
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </Card>

            <Card
              title={breakdownKind === "expense" ? "Расходы по категориям" : "Доходы по категориям"}
              action={
                <Segmented
                  value={breakdownKind}
                  onChange={setBreakdownKind}
                  options={[
                    { id: "expense" as TransactionType, label: "Расходы" },
                    { id: "income" as TransactionType, label: "Доходы" },
                  ]}
                />
              }
            >
              {breakdown.length === 0 ? (
                <EmptyState>За выбранный период операций нет</EmptyState>
              ) : (
                <>
                  <div className="h-52">
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie
                          data={breakdown}
                          dataKey="amount"
                          nameKey="category_name"
                          innerRadius={52}
                          outerRadius={82}
                          paddingAngle={2.5}
                          cornerRadius={6}
                          stroke="none"
                          isAnimationActive={false}
                        >
                          {breakdown.map((entry, i) => (
                            <Cell key={i} fill={entry.color} />
                          ))}
                        </Pie>
                        <Tooltip
                          contentStyle={tooltipStyle}
                          labelStyle={{ color: chart.label, fontWeight: 600 }}
                          formatter={(v: number) => formatMoney(v)}
                        />
                      </PieChart>
                    </ResponsiveContainer>
                  </div>
                  <CategoryLegend items={breakdown} />
                </>
              )}
            </Card>
          </div>

          <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
            <Card
              title={granularity === "day" ? "Доходы и расходы по дням" : "Доходы и расходы по месяцам"}
              className="xl:col-span-2"
            >
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={chartIncomeExpense} margin={{ top: 4, right: 8, left: 0, bottom: 0 }}>
                    <CartesianGrid stroke={chart.grid} vertical={false} />
                    <XAxis
                      dataKey="label"
                      stroke={chart.axis}
                      fontSize={11}
                      tickLine={false}
                      axisLine={false}
                      minTickGap={14}
                    />
                    <YAxis
                      stroke={chart.axis}
                      fontSize={11}
                      tickLine={false}
                      axisLine={false}
                      tickFormatter={(v) => `${(v / 1000).toFixed(0)}k`}
                      width={44}
                    />
                    <Tooltip
                      contentStyle={tooltipStyle}
                      labelStyle={{ color: chart.label, fontWeight: 600 }}
                      cursor={{ fill: chart.grid }}
                      formatter={(v: number) => formatMoney(v)}
                    />
                    <Legend
                      wrapperStyle={{ fontSize: 12, color: chart.legend, paddingTop: 8 }}
                      iconType="circle"
                      iconSize={8}
                    />
                    <Bar
                      dataKey="income"
                      name="Доход"
                      fill={chart.income}
                      radius={[6, 6, 2, 2]}
                      maxBarSize={28}
                      isAnimationActive={false}
                    />
                    <Bar
                      dataKey="expense"
                      name="Расход"
                      fill={chart.expense}
                      radius={[6, 6, 2, 2]}
                      maxBarSize={28}
                      isAnimationActive={false}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </Card>

            <Card title={`Бюджеты: ${formatMonthLong(budgetMonth)}`}>
              {budgetProgress.length === 0 ? (
                <EmptyState>Бюджеты пока не заданы</EmptyState>
              ) : (
                <div className="flex flex-col gap-4">
                  {budgetProgress.map((b) => (
                    <div key={b.category_id}>
                      <div className="mb-1.5 flex items-center justify-between text-[13px]">
                        <span className="text-slate-700 dark:text-slate-200">{b.category_name}</span>
                        <span className="tabular-nums text-slate-500 dark:text-slate-400">
                          {formatMoney(b.spent)} / {formatMoney(b.limit)}
                        </span>
                      </div>
                      <ProgressBar value={(b.spent / b.limit) * 100} color={b.color} />
                    </div>
                  ))}
                </div>
              )}
            </Card>
          </div>

          <Card title="Долги и займы">
            <div className="grid grid-cols-1 divide-y divide-black/[0.06] dark:divide-white/[0.07] sm:grid-cols-2 sm:divide-x sm:divide-y-0">
              <DebtSummary
                label="Мне должны"
                value={formatMoney(summary?.receivables ?? 0)}
                hint="Активы по долгам"
                tone="text-positive"
                icon={<IconTrendUp className="h-[18px] w-[18px]" />}
              />
              <DebtSummary
                label="Займы и кредиты"
                value={formatMoney(summary?.payables ?? 0)}
                hint="Обязательства"
                tone="text-negative"
                icon={<IconTrendDown className="h-[18px] w-[18px]" />}
              />
            </div>
          </Card>
        </>
      )}
    </div>
  );
}

function DebtSummary({
  label,
  value,
  hint,
  tone,
  icon,
}: {
  label: string;
  value: string;
  hint: string;
  tone: string;
  icon: React.ReactNode;
}) {
  return (
    <div className="flex items-center justify-between gap-4 py-2 sm:px-5 first:pt-0 last:pb-0 sm:first:pl-0 sm:last:pr-0 sm:first:pt-2 sm:last:pb-2">
      <div>
        <div className="text-[13px] font-medium text-slate-500 dark:text-slate-400">{label}</div>
        <div className={`mt-1 text-xl font-semibold tracking-[-0.02em] tabular-nums ${tone}`}>{value}</div>
        <div className="mt-0.5 text-xs text-slate-400 dark:text-slate-500">{hint}</div>
      </div>
      <span className={tone}>{icon}</span>
    </div>
  );
}

function CategoryLegend({ items }: { items: CategoryBreakdownItem[] }) {
  const total = items.reduce((sum, item) => sum + item.amount, 0);
  return (
    <div className="mt-3 flex flex-col gap-2">
      {items.slice(0, 6).map((item) => (
        <div key={item.category_id ?? "none"} className="flex items-center justify-between text-[13px]">
          <span className="flex items-center gap-2 text-slate-600 dark:text-slate-300">
            <span className="h-2 w-2 rounded-full" style={{ backgroundColor: item.color }} />
            {item.category_name}
          </span>
          <span className="tabular-nums text-slate-500 dark:text-slate-400">
            {formatMoney(item.amount)}
            <span className="ml-2 text-slate-400 dark:text-slate-500">
              {total ? Math.round((item.amount / total) * 100) : 0}%
            </span>
          </span>
        </div>
      ))}
    </div>
  );
}

function SummaryCard({
  label,
  value,
  icon,
  accent = "text-slate-900 dark:text-white",
  hint,
}: {
  label: string;
  value: string;
  icon: React.ReactNode;
  accent?: string;
  hint?: React.ReactNode;
}) {
  return (
    <Card>
      <div className="flex items-start justify-between gap-3">
        <div className="text-[13px] font-medium text-slate-500 dark:text-slate-400">{label}</div>
        <span className="text-slate-400 dark:text-slate-500">{icon}</span>
      </div>
      <div className={`mt-2 text-[26px] font-semibold tracking-[-0.02em] tabular-nums ${accent}`}>
        {value}
      </div>
      {hint && <div className="mt-1 text-xs tabular-nums">{hint}</div>}
    </Card>
  );
}
