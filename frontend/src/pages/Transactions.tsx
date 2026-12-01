import { useEffect, useMemo, useState } from "react";
import { api } from "../api";
import ImportTransactionsModal from "../components/ImportTransactionsModal";
import { IconArrowRight, IconPencil, IconPlus, IconTrash, IconUpload } from "../components/icons";
import { Button, DatePicker, EmptyState, Field, IconButton, Input, Modal, PageHeader, Select } from "../components/ui";
import { formatDate, formatMoney, todayIso } from "../format";
import { useAppData } from "../store";
import type { Transaction, TransactionType } from "../types";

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

const AMOUNT_TONES: Record<TransactionType, string> = {
  income: "text-positive",
  expense: "text-slate-900 dark:text-white",
  transfer: "text-slate-500 dark:text-slate-400",
};

const AMOUNT_SIGNS: Record<TransactionType, string> = {
  income: "+",
  expense: "−",
  transfer: "",
};

const PAGE_SIZE = 200;
const DELETE_ALL_CONFIRMATION = "УДАЛИТЬ ВСЕ ОПЕРАЦИИ";

interface FormState {
  id?: number;
  date: string;
  type: TransactionType;
  amount: string;
  account_id: string;
  to_account_id: string;
  category_id: string;
  note: string;
}

function emptyForm(): FormState {
  return {
    date: todayIso(),
    type: "expense",
    amount: "",
    account_id: "",
    to_account_id: "",
    category_id: "",
    note: "",
  };
}

export default function TransactionsPage() {
  const { accounts, categories, refreshAccounts, refreshAll } = useAppData();
  const rubleAccounts = accounts.filter((account) => account.currency === "RUB");
  const currencyByAccount = new Map(accounts.map((account) => [account.id, account.currency]));
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [deleteAllOpen, setDeleteAllOpen] = useState(false);
  const [deleteConfirmation, setDeleteConfirmation] = useState("");
  const [deletingAll, setDeletingAll] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [form, setForm] = useState<FormState>(emptyForm());
  const [error, setError] = useState<string | null>(null);

  const [filterAccount, setFilterAccount] = useState("");
  const [filterCategory, setFilterCategory] = useState("");
  const [filterType, setFilterType] = useState("");

  const load = () => {
    setLoading(true);
    setHasMore(false);
    api.transactions
      .list({
        account_id: filterAccount || undefined,
        category_id: filterCategory || undefined,
        type: filterType || undefined,
        limit: PAGE_SIZE,
        offset: 0,
      })
      .then((items) => {
        setTransactions(items);
        setHasMore(items.length === PAGE_SIZE);
      })
      .finally(() => setLoading(false));
  };

  useEffect(load, [filterAccount, filterCategory, filterType]);

  function reloadAfterChange() {
    load();
    refreshAccounts().catch((err: Error) => alert(err.message));
  }

  const loadMore = async () => {
    setLoadingMore(true);
    try {
      const items = await api.transactions.list({
        account_id: filterAccount || undefined,
        category_id: filterCategory || undefined,
        type: filterType || undefined,
        limit: PAGE_SIZE,
        offset: transactions.length,
      });
      setTransactions((current) => [...current, ...items]);
      setHasMore(items.length === PAGE_SIZE);
    } finally {
      setLoadingMore(false);
    }
  };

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

  function openEdit(tx: Transaction) {
    setForm({
      id: tx.id,
      date: tx.date,
      type: tx.type,
      amount: String(tx.amount),
      account_id: String(tx.account_id),
      to_account_id: tx.to_account_id ? String(tx.to_account_id) : "",
      category_id: tx.category_id ? String(tx.category_id) : "",
      note: tx.note ?? "",
    });
    setError(null);
    setModalOpen(true);
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const payload = {
      date: form.date,
      type: form.type,
      amount: parseFloat(form.amount),
      account_id: Number(form.account_id),
      to_account_id: form.type === "transfer" ? Number(form.to_account_id) : null,
      category_id: form.category_id ? Number(form.category_id) : null,
      note: form.note || null,
    };
    try {
      if (form.id) {
        await api.transactions.update(form.id, payload);
      } else {
        await api.transactions.create(payload);
      }
      setModalOpen(false);
      reloadAfterChange();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  async function remove(id: number) {
    if (!confirm("Удалить операцию?")) return;
    await api.transactions.remove(id);
    reloadAfterChange();
  }

  function openDeleteAll() {
    setDeleteConfirmation("");
    setDeleteError(null);
    setDeleteAllOpen(true);
  }

  function closeDeleteAll() {
    if (!deletingAll) setDeleteAllOpen(false);
  }

  async function removeAll(event: React.FormEvent) {
    event.preventDefault();
    if (deletingAll || deleteConfirmation !== DELETE_ALL_CONFIRMATION) return;
    setDeletingAll(true);
    setDeleteError(null);
    try {
      await api.transactions.removeAll(deleteConfirmation);
      setTransactions([]);
      setDeleteAllOpen(false);
      reloadAfterChange();
    } catch (err) {
      setDeleteError((err as Error).message);
    } finally {
      setDeletingAll(false);
    }
  }

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        title="Операции"
        subtitle="Доходы, расходы и переводы между счетами"
        action={
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" onClick={() => setImportOpen(true)}>
              <IconUpload className="h-4 w-4" />
              Из Excel
            </Button>
            <Button onClick={openCreate}>
              <IconPlus className="h-4 w-4" />
              Новая операция
            </Button>
          </div>
        }
      />

      <div className="flex flex-wrap gap-2">
        <Select
          value={filterAccount}
          onChange={setFilterAccount}
          className="w-48 rounded-full"
          fullWidth={false}
          placeholder="Все счета"
          options={[
            { value: "", label: "Все счета" },
            ...accounts.map((a) => ({ value: String(a.id), label: a.name })),
          ]}
        />
        <Select
          value={filterCategory}
          onChange={setFilterCategory}
          className="w-48 rounded-full"
          fullWidth={false}
          placeholder="Все категории"
          options={[
            { value: "", label: "Все категории" },
            ...categories.map((c) => ({ value: String(c.id), label: c.name })),
          ]}
        />
        <Select
          value={filterType}
          onChange={setFilterType}
          className="w-40 rounded-full"
          fullWidth={false}
          placeholder="Все типы"
          options={[
            { value: "", label: "Все типы" },
            { value: "income", label: "Доход" },
            { value: "expense", label: "Расход" },
            { value: "transfer", label: "Перевод" },
          ]}
        />
        <Button
          variant="ghost"
          className="text-negative dark:text-negative"
          onClick={openDeleteAll}
          disabled={loading || loadingMore}
        >
          <IconTrash className="h-4 w-4" />
          Удалить все операции
        </Button>
      </div>

      <div className="glass overflow-hidden rounded-3xl">
        <table className="w-full text-sm">
          <thead>
            <tr className="hairline border-b text-left text-[11px] uppercase tracking-wide text-slate-400 dark:text-slate-500">
              <th className="px-5 py-3 font-medium">Дата</th>
              <th className="px-5 py-3 font-medium">Тип</th>
              <th className="px-5 py-3 font-medium">Счёт</th>
              <th className="px-5 py-3 font-medium">Категория</th>
              <th className="px-5 py-3 font-medium">Заметка</th>
              <th className="px-5 py-3 text-right font-medium">Сумма</th>
              <th className="px-5 py-3"></th>
            </tr>
          </thead>
          <tbody>
            {transactions.map((tx) => (
              <tr
                key={tx.id}
                className="hairline border-b transition last:border-0 hover:bg-white/50 dark:hover:bg-white/[0.04]"
              >
                <td className="whitespace-nowrap px-5 py-3 tabular-nums text-slate-500 dark:text-slate-400">
                  {formatDate(tx.date)}
                </td>
                <td className="px-5 py-3">
                  <span
                    className={`inline-flex rounded-full px-2.5 py-1 text-[12px] font-medium ${TYPE_PILLS[tx.type]}`}
                  >
                    {TYPE_LABELS[tx.type]}
                  </span>
                </td>
                <td className="px-5 py-3 text-slate-700 dark:text-slate-300">
                  <span className="inline-flex items-center gap-1.5">
                    {tx.account_name}
                    {tx.to_account_name && (
                      <>
                        <IconArrowRight className="h-3.5 w-3.5 text-slate-400" />
                        {tx.to_account_name}
                      </>
                    )}
                  </span>
                </td>
                <td className="px-5 py-3 text-slate-700 dark:text-slate-300">{tx.category_name ?? "—"}</td>
                <td className="max-w-[220px] truncate px-5 py-3 text-slate-400 dark:text-slate-500">
                  {tx.note ?? ""}
                </td>
                <td
                  className={`whitespace-nowrap px-5 py-3 text-right font-medium tabular-nums ${AMOUNT_TONES[tx.type]}`}
                >
                  {AMOUNT_SIGNS[tx.type]}
                  {formatMoney(tx.amount, currencyByAccount.get(tx.account_id))}
                </td>
                <td className="px-3 py-2 text-right">
                  <div className="flex justify-end gap-0.5">
                    <IconButton title="Изменить" onClick={() => openEdit(tx)}>
                      <IconPencil className="h-[17px] w-[17px]" />
                    </IconButton>
                    <IconButton title="Удалить" tone="danger" onClick={() => remove(tx.id)}>
                      <IconTrash className="h-[17px] w-[17px]" />
                    </IconButton>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!loading && transactions.length === 0 && <EmptyState>Операций пока нет</EmptyState>}
      </div>
      {!loading && transactions.length > 0 && (
        <div className="flex items-center justify-between gap-3 px-1">
          <span className="text-sm text-slate-400 dark:text-slate-500">
            Показано операций: {transactions.length}
          </span>
          {hasMore && (
            <Button variant="secondary" onClick={loadMore} disabled={loadingMore}>
              {loadingMore ? "Загружаю…" : "Показать ещё"}
            </Button>
          )}
        </div>
      )}

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title={form.id ? "Редактировать операцию" : "Новая операция"}>
        <form onSubmit={submit}>
          <Field label="Тип">
            <Select
              value={form.type}
              onChange={(value) =>
                setForm({ ...form, type: value as TransactionType, category_id: "" })
              }
              options={[
                { value: "expense", label: "Расход" },
                { value: "income", label: "Доход" },
                { value: "transfer", label: "Перевод между счетами" },
              ]}
            />
          </Field>
          <Field label="Дата">
            <DatePicker value={form.date} onChange={(date) => setForm({ ...form, date })} />
          </Field>
          <Field label="Сумма">
            <Input
              type="number"
              step="0.01"
              min="1"
              value={form.amount}
              onChange={(e) => setForm({ ...form, amount: e.target.value })}
              required
            />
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

      <Modal open={deleteAllOpen} onClose={closeDeleteAll} title="Удалить все операции">
        <form
          className="flex flex-col gap-4"
          onSubmit={removeAll}
          onKeyDown={(event) => {
            if (event.key === "Escape") closeDeleteAll();
          }}
        >
          <p className="text-sm text-slate-600 dark:text-slate-300">
            Вся история доходов, расходов и переводов будет удалена независимо от выбранных
            фильтров. Балансы счетов пересчитаются. Отменить удаление нельзя.
          </p>
          <label className="flex flex-col gap-2 text-sm text-slate-700 dark:text-slate-200">
            <span>Введите <strong>{DELETE_ALL_CONFIRMATION}</strong></span>
            <Input
              autoFocus
              autoComplete="off"
              spellCheck={false}
              value={deleteConfirmation}
              onChange={(event) => setDeleteConfirmation(event.target.value)}
              disabled={deletingAll}
            />
          </label>
          {deleteError && <p role="alert" className="text-sm text-negative">{deleteError}</p>}
          <div className="flex flex-wrap justify-end gap-2">
            <Button variant="secondary" onClick={closeDeleteAll} disabled={deletingAll}>
              Отмена
            </Button>
            <Button variant="danger" type="submit"
              disabled={deletingAll || deleteConfirmation !== DELETE_ALL_CONFIRMATION}>
              {deletingAll ? "Удаляю…" : "Удалить все операции"}
            </Button>
          </div>
        </form>
      </Modal>

      <ImportTransactionsModal
        open={importOpen}
        onClose={() => setImportOpen(false)}
        onImported={() => {
          load();
          refreshAll().catch((err: Error) => alert(err.message));
        }}
        accounts={rubleAccounts.filter((a) => !a.archived)}
        categories={categories}
      />
    </div>
  );
}
