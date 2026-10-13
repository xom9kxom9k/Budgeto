import { useState } from "react";
import { api } from "../api";
import { IconArchive, IconPencil, IconPlus, IconRestore, IconTrash } from "../components/icons";
import {
  Button,
  Card,
  Dot,
  EmptyState,
  Field,
  IconButton,
  Input,
  Modal,
  PageHeader,
  Select,
} from "../components/ui";
import { formatMoney } from "../format";
import { useAppData } from "../store";
import type { Account, AccountType } from "../types";

const TYPE_LABELS: Record<AccountType, string> = {
  cash: "Наличные",
  card: "Карта",
  deposit: "Вклад",
  investment: "Инвестиции",
  other: "Другое",
};

interface FormState {
  id?: number;
  name: string;
  type: AccountType;
  currency: string;
  initial_balance: string;
  color: string;
}

function emptyForm(): FormState {
  return { name: "", type: "cash", currency: "RUB", initial_balance: "0", color: "#6366f1" };
}

export default function AccountsPage() {
  const { accounts, refreshAccounts, loading } = useAppData();
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState<FormState>(emptyForm());
  const [error, setError] = useState<string | null>(null);

  function openCreate() {
    setForm(emptyForm());
    setError(null);
    setModalOpen(true);
  }

  function openEdit(a: Account) {
    setForm({
      id: a.id,
      name: a.name,
      type: a.type,
      currency: a.currency,
      initial_balance: String(a.initial_balance),
      color: a.color ?? "#6366f1",
    });
    setError(null);
    setModalOpen(true);
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const currency = form.currency.trim().toUpperCase();
    if (!/^[A-Z]{3}$/.test(currency)) {
      setError("Укажите код валюты из трёх латинских букв, например RUB");
      return;
    }
    const payload = {
      name: form.name,
      type: form.type,
      currency,
      initial_balance: parseFloat(form.initial_balance || "0"),
      color: form.color,
    };
    try {
      if (form.id) {
        await api.accounts.update(form.id, payload);
      } else {
        await api.accounts.create(payload);
      }
      setModalOpen(false);
      refreshAccounts();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  async function toggleArchive(a: Account) {
    await api.accounts.update(a.id, { archived: !a.archived });
    refreshAccounts();
  }

  async function remove(a: Account) {
    if (!confirm(`Удалить счёт «${a.name}»?`)) return;
    try {
      await api.accounts.remove(a.id);
      refreshAccounts();
    } catch (err) {
      alert((err as Error).message);
    }
  }

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        title="Счета"
        subtitle="Кошельки, карты, вклады и остальные счета"
        action={
          <Button onClick={openCreate}>
            <IconPlus className="h-4 w-4" />
            Новый счёт
          </Button>
        }
      />

      {!loading && accounts.length === 0 ? (
        <EmptyState>Счетов пока нет — создайте первый, чтобы начать учёт</EmptyState>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {accounts.map((a) => (
            <Card key={a.id} className={a.archived ? "opacity-55" : ""}>
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <Dot color={a.color} />
                    <span className="truncate font-medium text-slate-900 dark:text-white">{a.name}</span>
                  </div>
                  <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    {TYPE_LABELS[a.type]} · {a.currency}
                    {a.archived ? " · архивирован" : ""}
                  </div>
                </div>
                <div className="flex shrink-0 gap-0.5">
                  <IconButton title="Изменить" onClick={() => openEdit(a)}>
                    <IconPencil className="h-[17px] w-[17px]" />
                  </IconButton>
                  <IconButton
                    title={a.archived ? "Вернуть из архива" : "В архив"}
                    onClick={() => toggleArchive(a)}
                  >
                    {a.archived ? (
                      <IconRestore className="h-[17px] w-[17px]" />
                    ) : (
                      <IconArchive className="h-[17px] w-[17px]" />
                    )}
                  </IconButton>
                  <IconButton title="Удалить" tone="danger" onClick={() => remove(a)}>
                    <IconTrash className="h-[17px] w-[17px]" />
                  </IconButton>
                </div>
              </div>
              <div
                className={`mt-5 text-[26px] font-semibold tracking-[-0.02em] tabular-nums ${
                  a.balance < 0 ? "text-negative" : "text-slate-900 dark:text-white"
                }`}
              >
                {formatMoney(a.balance, a.currency)}
              </div>
            </Card>
          ))}
        </div>
      )}

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title={form.id ? "Изменить счёт" : "Новый счёт"}>
        <form onSubmit={submit}>
          <Field label="Название">
            <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required />
          </Field>
          <Field label="Тип">
            <Select
              value={form.type}
              onChange={(type) => setForm({ ...form, type: type as AccountType })}
              options={Object.entries(TYPE_LABELS).map(([value, label]) => ({ value, label }))}
            />
          </Field>
          <Field label="Валюта">
            <Input value={form.currency} onChange={(e) => setForm({ ...form, currency: e.target.value.toUpperCase() })} minLength={3} maxLength={3} pattern="[A-Z]{3}" required />
          </Field>
          <Field label="Начальный баланс">
            <Input
              type="number"
              step="0.01"
              value={form.initial_balance}
              onChange={(e) => setForm({ ...form, initial_balance: e.target.value })}
            />
          </Field>
          <Field label="Цвет">
            <Input type="color" value={form.color} onChange={(e) => setForm({ ...form, color: e.target.value })} className="h-10 w-16 p-1" />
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
