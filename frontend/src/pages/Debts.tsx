import { useEffect, useMemo, useState } from "react";
import { api } from "../api";
import { IconDebt, IconPlus, IconTrash } from "../components/icons";
import {
  Button,
  Card,
  DatePicker,
  EmptyState,
  Field,
  IconButton,
  Input,
  Modal,
  PageHeader,
  ProgressBar,
  Segmented,
  Select,
} from "../components/ui";
import { formatDate, formatMoney, todayIso } from "../format";
import { useAppData } from "../store";
import type { CounterpartyType, Debt, DebtKind } from "../types";

const KIND_LABELS: Record<DebtKind, string> = {
  receivable: "Мне должны",
  payable: "Я должен",
};

const PARTY_LABELS: Record<CounterpartyType, string> = {
  person: "Человек",
  organization: "Организация",
};

type DebtForm = {
  kind: DebtKind;
  counterparty_type: CounterpartyType;
  counterparty_name: string;
  original_amount: string;
  started_on: string;
  due_date: string;
  note: string;
  account_id: string;
  record_on_account: boolean;
};

function emptyDebtForm(): DebtForm {
  return {
    kind: "receivable",
    counterparty_type: "person",
    counterparty_name: "",
    original_amount: "",
    started_on: todayIso(),
    due_date: "",
    note: "",
    account_id: "",
    record_on_account: false,
  };
}

export default function DebtsPage() {
  const { accounts } = useAppData();
  const [debts, setDebts] = useState<Debt[]>([]);
  const [kind, setKind] = useState<DebtKind>("receivable");
  const [createOpen, setCreateOpen] = useState(false);
  const [paymentDebt, setPaymentDebt] = useState<Debt | null>(null);
  const [form, setForm] = useState<DebtForm>(emptyDebtForm);
  const [error, setError] = useState<string | null>(null);

  const load = () => api.debts.list().then(setDebts);
  useEffect(() => {
    load();
  }, []);

  const visible = useMemo(() => debts.filter((debt) => debt.kind === kind), [debts, kind]);
  const total = visible.reduce((sum, debt) => sum + debt.remaining_amount, 0);

  function openCreate() {
    setForm({ ...emptyDebtForm(), kind });
    setError(null);
    setCreateOpen(true);
  }

  async function create(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      await api.debts.create({
        ...form,
        original_amount: Number(form.original_amount),
        due_date: form.due_date || null,
        note: form.note || null,
        account_id: form.account_id ? Number(form.account_id) : null,
      });
      setCreateOpen(false);
      load();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  async function remove(debt: Debt) {
    if (!confirm(`Удалить запись «${debt.counterparty_name}»?`)) return;
    try {
      await api.debts.remove(debt.id);
      load();
    } catch (err) {
      alert((err as Error).message);
    }
  }

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        title="Долги и займы"
        subtitle="Учитывайте, кто должен вам, и ваши обязательства перед людьми или организациями"
        action={
          <Button onClick={openCreate}>
            <IconPlus className="h-4 w-4" />
            Добавить
          </Button>
        }
      />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <Segmented
          value={kind}
          onChange={setKind}
          options={[
            { id: "receivable", label: "Мне должны" },
            { id: "payable", label: "Я должен / кредиты" },
          ]}
        />
        <div className={kind === "receivable" ? "text-positive" : "text-negative"}>
          <span className="text-sm text-slate-500 dark:text-slate-400">Остаток </span>
          <span className="text-xl font-semibold tabular-nums">{formatMoney(total)}</span>
        </div>
      </div>

      {visible.length === 0 ? (
        <EmptyState>
          {kind === "receivable"
            ? "Пока нет записей о долгах вам"
            : "Пока нет займов и обязательств"}
        </EmptyState>
      ) : (
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
          {visible.map((debt) => (
            <DebtCard key={debt.id} debt={debt} onPayment={setPaymentDebt} onRemove={remove} />
          ))}
        </div>
      )}

      <Modal open={createOpen} onClose={() => setCreateOpen(false)} title="Новый долг / займ">
        <form onSubmit={create}>
          <Field label="Направление">
            <Segmented
              value={form.kind}
              onChange={(kind) => setForm({ ...form, kind })}
              options={[
                { id: "receivable", label: "Мне должны" },
                { id: "payable", label: "Я должен" },
              ]}
            />
          </Field>
          <Field label="Кому / кому должен">
            <Input
              value={form.counterparty_name}
              onChange={(e) => setForm({ ...form, counterparty_name: e.target.value })}
              placeholder="Например, Алексей или Банк"
              required
            />
          </Field>
          <Field label="Тип контрагента">
            <Select
              value={form.counterparty_type}
              onChange={(counterparty_type) =>
                setForm({ ...form, counterparty_type: counterparty_type as CounterpartyType })
              }
              options={[
                { value: "person", label: "Человек" },
                { value: "organization", label: "Организация" },
              ]}
            />
          </Field>
          <Field label="Сумма">
            <Input
              type="number"
              min="0.01"
              step="0.01"
              value={form.original_amount}
              onChange={(e) => setForm({ ...form, original_amount: e.target.value })}
              required
            />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Дата начала">
              <DatePicker value={form.started_on} onChange={(started_on) => setForm({ ...form, started_on })} />
            </Field>
            <Field label="Срок возврата">
              <DatePicker
                value={form.due_date}
                min={form.started_on}
                onChange={(due_date) => setForm({ ...form, due_date })}
                allowClear
                placeholder="Не указан"
              />
            </Field>
          </div>
          <Field label="Заметка">
            <Input value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} placeholder="Необязательно" />
          </Field>
          <label className="mb-4 flex cursor-pointer items-start gap-3 rounded-2xl bg-black/[0.03] p-3 text-sm dark:bg-white/[0.05]">
            <input
              type="checkbox"
              className="mt-0.5 accent-accent-500"
              checked={form.record_on_account}
              onChange={(e) => setForm({ ...form, record_on_account: e.target.checked })}
            />
            <span className="text-slate-600 dark:text-slate-300">
              Учесть выдачу / получение денег на счёте
              <span className="mt-0.5 block text-xs text-slate-400">
                Создаст обычную операцию и не изменит итоговый капитал.
              </span>
            </span>
          </label>
          {form.record_on_account && (
            <Field label={form.kind === "receivable" ? "Счёт выдачи" : "Счёт поступления"}>
              <Select
                value={form.account_id}
                onChange={(account_id) => setForm({ ...form, account_id })}
                placeholder="Выберите счёт"
                options={accounts.filter((a) => !a.archived).map((a) => ({ value: String(a.id), label: a.name }))}
              />
            </Field>
          )}
          {error && <p className="mb-3 text-sm text-negative">{error}</p>}
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" onClick={() => setCreateOpen(false)}>Отмена</Button>
            <Button type="submit">Сохранить</Button>
          </div>
        </form>
      </Modal>

      <PaymentModal debt={paymentDebt} accounts={accounts} onClose={() => setPaymentDebt(null)} onSaved={load} />
    </div>
  );
}

function DebtCard({
  debt,
  onPayment,
  onRemove,
}: {
  debt: Debt;
  onPayment: (debt: Debt) => void;
  onRemove: (debt: Debt) => void;
}) {
  const progress = debt.original_amount ? (debt.paid_amount / debt.original_amount) * 100 : 0;
  const tone = debt.kind === "receivable" ? "text-positive" : "text-negative";
  return (
    <Card>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <IconDebt className={`h-5 w-5 ${tone}`} />
            <span className="truncate font-medium text-slate-900 dark:text-white">{debt.counterparty_name}</span>
          </div>
          <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {PARTY_LABELS[debt.counterparty_type]} · {KIND_LABELS[debt.kind]}
            {debt.due_date ? ` · до ${formatDate(debt.due_date)}` : ""}
          </div>
        </div>
        <IconButton title="Удалить" tone="danger" onClick={() => onRemove(debt)}>
          <IconTrash className="h-[17px] w-[17px]" />
        </IconButton>
      </div>
      <div className={`mt-5 text-[26px] font-semibold tracking-[-0.02em] tabular-nums ${tone}`}>
        {formatMoney(debt.remaining_amount)}
      </div>
      <div className="mt-1 text-xs text-slate-400">
        из {formatMoney(debt.original_amount)} · погашено {formatMoney(debt.paid_amount)}
      </div>
      <div className="mt-4">
        <ProgressBar value={progress} color={debt.kind === "receivable" ? "#30d158" : "#ff453a"} />
      </div>
      {debt.note && <p className="mt-3 text-sm text-slate-500 dark:text-slate-400">{debt.note}</p>}
      <div className="mt-4 flex justify-end">
        {debt.is_closed ? (
          <span className="rounded-full bg-positive/10 px-3 py-1.5 text-sm font-medium text-positive">Погашен</span>
        ) : (
          <Button variant="secondary" onClick={() => onPayment(debt)}>Записать платёж</Button>
        )}
      </div>
    </Card>
  );
}

function PaymentModal({
  debt,
  accounts,
  onClose,
  onSaved,
}: {
  debt: Debt | null;
  accounts: { id: number; name: string; archived: boolean }[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const [date, setDate] = useState(todayIso());
  const [amount, setAmount] = useState("");
  const [accountId, setAccountId] = useState("");
  const [recordOnAccount, setRecordOnAccount] = useState(true);
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!debt) return;
    setDate(todayIso());
    setAmount(String(debt.remaining_amount));
    setAccountId("");
    setRecordOnAccount(true);
    setNote("");
    setError(null);
  }, [debt]);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!debt) return;
    setError(null);
    try {
      await api.debts.addPayment(debt.id, {
        date,
        amount: Number(amount),
        account_id: accountId ? Number(accountId) : null,
        record_on_account: recordOnAccount,
        note: note || null,
      });
      onClose();
      onSaved();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  return (
    <Modal open={!!debt} onClose={onClose} title={debt?.kind === "receivable" ? "Возврат долга" : "Погашение займа"}>
      <form onSubmit={save}>
        <p className="mb-4 text-sm text-slate-500 dark:text-slate-400">
          Остаток по записи «{debt?.counterparty_name}»: <span className="font-medium text-slate-800 dark:text-slate-200">{formatMoney(debt?.remaining_amount ?? 0)}</span>
        </p>
        <Field label="Дата">
          <DatePicker value={date} onChange={setDate} />
        </Field>
        <Field label="Сумма">
          <Input type="number" min="0.01" max={debt?.remaining_amount} step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} required />
        </Field>
        <Field label="Заметка">
          <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Необязательно" />
        </Field>
        <label className="mb-4 flex cursor-pointer items-start gap-3 rounded-2xl bg-black/[0.03] p-3 text-sm dark:bg-white/[0.05]">
          <input type="checkbox" className="mt-0.5 accent-accent-500" checked={recordOnAccount} onChange={(e) => setRecordOnAccount(e.target.checked)} />
          <span className="text-slate-600 dark:text-slate-300">Учесть движение денег на счёте</span>
        </label>
        {recordOnAccount && (
          <Field label={debt?.kind === "receivable" ? "Счёт поступления" : "Счёт списания"}>
            <Select value={accountId} onChange={setAccountId} placeholder="Выберите счёт" options={accounts.filter((a) => !a.archived).map((a) => ({ value: String(a.id), label: a.name }))} />
          </Field>
        )}
        {error && <p className="mb-3 text-sm text-negative">{error}</p>}
        <div className="flex justify-end gap-2 pt-2">
          <Button variant="secondary" onClick={onClose}>Отмена</Button>
          <Button type="submit">Сохранить платёж</Button>
        </div>
      </form>
    </Modal>
  );
}
