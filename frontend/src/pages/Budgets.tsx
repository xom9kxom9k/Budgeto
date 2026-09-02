import { useEffect, useState } from "react";
import { api } from "../api";
import { IconCheck } from "../components/icons";
import { Button, Card, Dot, EmptyState, Input, PageHeader, ProgressBar } from "../components/ui";
import { currentMonth, formatMonthLong, formatMoney } from "../format";
import { useAppData } from "../store";
import type { BudgetProgressItem } from "../types";

export default function BudgetsPage() {
  const { categories, refreshCategories, loading } = useAppData();
  const [progress, setProgress] = useState<BudgetProgressItem[]>([]);
  const [drafts, setDrafts] = useState<Record<number, string>>({});
  const month = currentMonth();

  const expenseCategories = categories.filter((c) => c.kind === "expense" && !c.archived);

  const loadProgress = () => api.analytics.budgetProgress(month).then(setProgress);

  useEffect(() => {
    loadProgress();
  }, [month]);

  useEffect(() => {
    const next: Record<number, string> = {};
    for (const c of expenseCategories) {
      next[c.id] = c.monthly_limit != null ? String(c.monthly_limit) : "";
    }
    setDrafts(next);
  }, [categories]);

  async function save(categoryId: number) {
    const raw = drafts[categoryId] ?? "";
    const value = raw === "" ? 0 : parseFloat(raw);
    await api.categories.setBudget(categoryId, value);
    await Promise.all([refreshCategories(), loadProgress()]);
  }

  const progressByCategory = new Map(progress.map((p) => [p.category_id, p]));

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        title="Бюджеты"
        subtitle={`Ежемесячные лимиты расходов по категориям · прогресс за ${formatMonthLong(month)}`}
      />

      {!loading && expenseCategories.length === 0 ? (
        <EmptyState>Сначала создайте категории расходов на странице «Категории»</EmptyState>
      ) : (
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
          {expenseCategories.map((c) => {
            const p = progressByCategory.get(c.id);
            const limit = c.monthly_limit ?? 0;
            const spent = p?.spent ?? 0;
            const pct = limit ? (spent / limit) * 100 : 0;
            return (
              <Card key={c.id}>
                <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <Dot color={c.color} />
                    <span className="font-medium text-slate-900 dark:text-white">{c.name}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <Input
                      type="number"
                      min="0"
                      step="100"
                      placeholder="Без лимита"
                      value={drafts[c.id] ?? ""}
                      onChange={(e) => setDrafts({ ...drafts, [c.id]: e.target.value })}
                      className="w-32 rounded-full text-right tabular-nums"
                    />
                    <Button variant="secondary" onClick={() => save(c.id)} title="Сохранить лимит">
                      <IconCheck className="h-4 w-4" />
                      Сохранить
                    </Button>
                  </div>
                </div>
                {limit > 0 ? (
                  <>
                    <ProgressBar value={pct} color={c.color ?? "#0a84ff"} />
                    <div className="mt-2 flex justify-between text-xs tabular-nums text-slate-500 dark:text-slate-400">
                      <span>
                        Потрачено{" "}
                        <span className="text-slate-800 dark:text-slate-200">{formatMoney(spent)}</span>
                      </span>
                      <span>Лимит {formatMoney(limit)}</span>
                    </div>
                  </>
                ) : (
                  <p className="text-xs text-slate-400 dark:text-slate-500">Лимит не задан</p>
                )}
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
