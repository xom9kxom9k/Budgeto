import { useEffect, useMemo, useState } from "react";
import { api } from "../api";
import { IconPause, IconPlay, IconPlus, IconTrash } from "../components/icons";
import { Button, DatePicker, EmptyState, Field, IconButton, Input, Modal, PageHeader, Select } from "../components/ui";
import { formatDate, formatMoney, todayIso } from "../format";
import { useAppData } from "../store";
import type { Frequency, RecurringRule, TransactionType } from "../types";

const TYPE_LABELS: Record<TransactionType, string> = {
  income: "Доход",
  expense: "Расход",
  transfer: "Перевод",
};

const TYPE_PILLS: Record<TransactionType, string> = {
  income: "bg-positive/10 text-positive",
  expense: "bg-negative/10 text-negative",
  transfer: "bg-accent-500/10 text-accent-600 dark:text-accent-400",
};

const FREQ_LABELS: Record<Frequency, string> = {
  daily: "Каждый день",
  weekly: "Каждую неделю",
  monthly: "Каждый месяц",
  yearly: "Каждый год",
};

interface FormState {
  type: TransactionType;
  amount: string;
  account_id: string;
  to_account_id: string;
  category_id: string;
  note: string;
  frequency: Frequency;
  interval: string;
  monthly_day: string;
  start_date: string;
  end_date: string;
}

function emptyForm(): FormState {
  return {
    type: "expense",
    amount: "",
    account_id: "",
    to_account_id: "",
    category_id: "",
    note: "",
    frequency: "monthly",
    interval: "1",
    monthly_day: "",
    start_date: todayIso(),
    end_date: "",
  };
}

export default function RecurringPage() {
  const { accounts, categories } = useAppData();
  const rubleAccounts = accounts.filter((account) => account.currency === "RUB");
  const currencyByAccount = new Map(accounts.map((account) => [account.id, account.currency]));
  const [rules, setRules] = useState<RecurringRule[]>([]);
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState<FormState>(emptyForm());
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const load = () => {
    setLoading(true);
    api.recurring.list().then(setRules).finally(() => setLoading(false));
  };

  useEffect(load, []);

  const categoriesForType = useMemo(() => {
    if (form.type === "transfer") return [];
    const kind = form.type === "income" ? "income" : "expense";
    return categories.filter((c) => c.kind === kind && !c.archived);
  }, [categories, form.type]);

  function openCreate() {
    setForm(emptyForm());
    setError(null);
    setModalOpen(true);
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const payload = {
      type: form.type,
      amount: parseFloat(form.amount),
      account_id: Number(form.account_id),
      to_account_id: form.type === "transfer" ? Number(form.to_account_id) : null,
      category_id: form.category_id ? Number(form.category_id) : null,
      note: form.note || null,
      frequency: form.frequency,
      interval: Number(form.interval) || 1,
      monthly_day: form.frequency === "monthly" && form.monthly_day ? Number(form.monthly_day) : null,
      start_date: form.start_date,
      end_date: form.end_date || null,
    };
    try {
      await api.recurring.create(payload);
      setModalOpen(false);
      load();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  async function toggleActive(rule: RecurringRule) {
    await api.recurring.update(rule.id, { active: !rule.active });
    load();
  }

  async function remove(rule: RecurringRule) {
    if (!confirm("Удалить регулярную операцию?")) return;
    await api.recurring.remove(rule.id);
    load();
  }

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        title="Регулярные операции"
        subtitle="Зарплата, подписки и другие повторяющиеся платежи — появятся в операциях автоматически"
        action={
          <Button onClick={openCreate}>
            <IconPlus className="h-4 w-4" />
            Новое правило
          </Button>
        }
      />

      <div className="glass overflow-hidden rounded-3xl">
        <table className="w-full text-sm">
          <thead>
            <tr className="hairline border-b text-left text-[11px] uppercase tracking-wide text-slate-400 dark:text-slate-500">
              <th className="px-5 py-3 font-medium">Тип</th>
              <th className="px-5 py-3 font-medium">Счёт</th>
              <th className="px-5 py-3 font-medium">Категория</th>
              <th className="px-5 py-3 font-medium">Периодичность</th>
              <th className="px-5 py-3 font-medium">Следующий раз</th>
              <th className="px-5 py-3 text-right font-medium">Сумма</th>
              <th className="px-5 py-3"></th>
            </tr>
          </thead>
          <tbody>
            {rules.map((r) => (
              <tr
                key={r.id}
                className={`hairline border-b transition last:border-0 hover:bg-white/50 dark:hover:bg-white/[0.04] ${
                  !r.active ? "opacity-45" : ""
                }`}
              >
                <td className="px-5 py-3">
                  <span
                    className={`inline-flex rounded-full px-2.5 py-1 text-[12px] font-medium ${TYPE_PILLS[r.type]}`}
                  >
                    {TYPE_LABELS[r.type]}
                  </span>
                </td>
                <td className="px-5 py-3 text-slate-700 dark:text-slate-300">{r.account_name}</td>
                <td className="px-5 py-3 text-slate-700 dark:text-slate-300">{r.category_name ?? "—"}</td>
                <td className="px-5 py-3 text-slate-500 dark:text-slate-400">
                  {FREQ_LABELS[r.frequency]}
                  {r.frequency === "monthly" && (
                    <span className="block text-xs">
                      {r.monthly_day == null ? "Последний день месяца" : `${r.monthly_day}-е число`}
                    </span>
                  )}
                </td>
                <td className="whitespace-nowrap px-5 py-3 tabular-nums text-slate-500 dark:text-slate-400">
                  {r.active ? formatDate(r.next_run_date) : "остановлено"}
                </td>
                <td className="whitespace-nowrap px-5 py-3 text-right font-medium tabular-nums text-slate-900 dark:text-white">
                  {formatMoney(r.amount, currencyByAccount.get(r.account_id))}
                </td>
                <td className="px-3 py-2 text-right">
                  <div className="flex justify-end gap-0.5">
                    <IconButton
                      title={r.active ? "Приостановить" : "Возобновить"}
                      onClick={() => toggleActive(r)}
                    >
                      {r.active ? (
                        <IconPause className="h-[17px] w-[17px]" />
                      ) : (
                        <IconPlay className="h-[17px] w-[17px]" />
                      )}
                    </IconButton>
                    <IconButton title="Удалить" tone="danger" onClick={() => remove(r)}>
                      <IconTrash className="h-[17px] w-[17px]" />
                    </IconButton>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!loading && rules.length === 0 && <EmptyState>Регулярных операций пока нет</EmptyState>}
      </div>

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="Новое регулярное правило">
        <form onSubmit={submit}>
          <Field label="Тип">
            <Select
              value={form.type}
              onChange={(type) => setForm({ ...form, type: type as TransactionType, category_id: "" })}
              options={[
                { value: "expense", label: "Расход" },
                { value: "income", label: "Доход" },
                { value: "transfer", label: "Перевод между счетами" },
              ]}
            />
          </Field>
          <Field label="Сумма">
            <Input type="number" step="0.01" min="1" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} required />
          </Field>
          <Field label={form.type === "transfer" ? "Счёт списания" : "Счёт"}>
            <Select
              value={form.account_id}
              onChange={(account_id) => setForm({ ...form, account_id })}
              placeholder="Выберите счёт"
              options={rubleAccounts.map((a) => ({ value: String(a.id), label: a.name }))}
            />
          </Field>
          {form.type === "transfer" && (
            <Field label="Счёт пополнения">
              <Select
                value={form.to_account_id}
                onChange={(to_account_id) => setForm({ ...form, to_account_id })}
                placeholder="Выберите счёт"
                options={rubleAccounts
                  .filter((a) => String(a.id) !== form.account_id)
                  .map((a) => ({ value: String(a.id), label: a.name }))}
              />
            </Field>
          )}
          {form.type !== "transfer" && (
            <Field label="Категория">
              <Select
                value={form.category_id}
                onChange={(category_id) => setForm({ ...form, category_id })}
                placeholder="Без категории"
                options={[
                  { value: "", label: "Без категории" },
                  ...categoriesForType.map((c) => ({ value: String(c.id), label: c.name })),
                ]}
              />
            </Field>
          )}
          <div className="grid grid-cols-2 gap-3">
            <Field label="Периодичность">
              <Select
                value={form.frequency}
                onChange={(frequency) => setForm({ ...form, frequency: frequency as Frequency })}
                options={Object.entries(FREQ_LABELS).map(([value, label]) => ({ value, label }))}
              />
            </Field>
            <Field label="Интервал">
              <Input type="number" min="1" value={form.interval} onChange={(e) => setForm({ ...form, interval: e.target.value })} />
            </Field>
          </div>
          {form.frequency === "monthly" && (
            <Field label="День месяца">
              <Input
                type="number"
                min="1"
                max="31"
                placeholder="Последний день месяца"
                value={form.monthly_day}
                onChange={(e) => setForm({ ...form, monthly_day: e.target.value })}
              />
            </Field>
          )}
          <div className="grid grid-cols-2 gap-3">
            <Field label="Дата начала">
              <DatePicker
                value={form.start_date}
                onChange={(start_date) => setForm({ ...form, start_date })}
              />
            </Field>
            <Field label="Дата окончания">
              <DatePicker
                value={form.end_date}
                onChange={(end_date) => setForm({ ...form, end_date })}
                allowClear
                placeholder="Без окончания"
              />
            </Field>
          </div>
          <Field label="Заметка">
            <Input value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} placeholder="Необязательно" />
          </Field>
          {error && <p className="mb-3 text-sm text-negative">{error}</p>}
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" onClick={() => setModalOpen(false)}>
              Отмена
            </Button>
            <Button type="submit">Сохранить</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
