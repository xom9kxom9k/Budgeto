import { useEffect, useState } from "react";
import { api } from "../api";
import { IconPlus, IconTrash } from "../components/icons";
import {
  Button,
  Card,
  EmptyState,
  Field,
  IconButton,
  Input,
  Modal,
  PageHeader,
  Segmented,
} from "../components/ui";
import { formatDate, formatMoney, todayIso } from "../format";
import type { Debt, DebtKind } from "../types";

const DIRECTIONS: { id: DebtKind; label: string }[] = [
  { id: "receivable", label: "Мне должны" },
  { id: "payable", label: "Я должен" },
];

export default function DebtsPage() {
  const [debts, setDebts] = useState<Debt[] | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [kind, setKind] = useState<DebtKind>("receivable");
  const [modal, setModal] = useState<"new" | Debt | null>(null);

  useEffect(() => {
    let active = true;
    api.debts.list().then((items) => {
      if (active) setDebts(items);
    }).catch(() => {
      if (active) setLoadError(true);
    });
    return () => {
      active = false;
    };
  }, []);

  const visible = debts?.filter((debt) => debt.kind === kind) ?? [];

  async function remove(debt: Debt) {
    if (!confirm(`Удалить запись «${debt.counterparty_name}»?`)) return;
    try {
      await api.debts.remove(debt.id);
      setDebts((current) => current?.filter((item) => item.id !== debt.id) ?? []);
    } catch (err) {
      alert((err as Error).message);
    }
  }

  function saveDebt(debt: Debt) {
    setDebts((current) => {
      const items = current ?? [];
      return modal === "new" ? [debt, ...items] : items.map((item) => item.id === debt.id ? debt : item);
    });
    setKind(debt.kind);
    setModal(null);
  }

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        title="Долги и займы"
        action={
          <Button onClick={() => setModal("new")} disabled={!debts}>
            <IconPlus className="h-4 w-4" />
            Добавить
          </Button>
        }
      />

      <div>
        <Segmented value={kind} onChange={setKind} options={DIRECTIONS} />
      </div>

      {loadError ? (
        <EmptyState>Не удалось загрузить записи. Обновите страницу.</EmptyState>
      ) : !debts ? (
        <p role="status" className="text-sm text-slate-500 dark:text-slate-400">
          Загружаются записи…
        </p>
      ) : visible.length === 0 ? (
        <EmptyState>В этом списке пока нет записей</EmptyState>
      ) : (
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
          {visible.map((debt) => (
            <DebtCard key={debt.id} debt={debt} onPayment={setModal} onRemove={remove} />
          ))}
        </div>
      )}

      {modal && (
        <DebtModal
          initialKind={kind}
          debt={modal === "new" ? undefined : modal}
          onClose={() => setModal(null)}
          onSaved={saveDebt}
        />
      )}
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
  return (
    <Card>
      <div className="flex items-start justify-between gap-3">
        <h2 className="min-w-0 break-words font-medium text-slate-900 dark:text-white">
          {debt.counterparty_name}
        </h2>
        <IconButton title={`Удалить запись «${debt.counterparty_name}»`} tone="danger" onClick={() => onRemove(debt)}>
          <IconTrash className="h-[17px] w-[17px]" />
        </IconButton>
      </div>
      {debt.due_date && (
        <p className="text-xs text-slate-500 dark:text-slate-400">До {formatDate(debt.due_date)}</p>
      )}
      {debt.note && <p className="mt-1 break-words text-sm text-slate-500 dark:text-slate-400">{debt.note}</p>}
      <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
        <span className="text-xl font-semibold tabular-nums text-slate-900 dark:text-white">
          {debt.is_closed ? "Погашен" : formatMoney(debt.remaining_amount)}
        </span>
        {!debt.is_closed && (
          <Button variant="secondary" onClick={() => onPayment(debt)}>Записать погашение</Button>
        )}
      </div>
    </Card>
  );
}

function DebtModal({
  initialKind,
  debt,
  onClose,
  onSaved,
}: {
  initialKind: DebtKind;
  debt?: Debt;
  onClose: () => void;
  onSaved: (debt: Debt) => void;
}) {
  const [kind, setKind] = useState(initialKind);
  const [name, setName] = useState("");
  const [amount, setAmount] = useState(debt ? String(debt.remaining_amount) : "");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const nameLabel = kind === "receivable" ? "Кто должен" : "Кому должен";
  const amountLabel = debt ? "Сумма погашения" : "Сумма";

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (saving) return;
    setError(null);
    setSaving(true);
    try {
      const updated = debt
        ? await api.debts.addPayment(debt.id, { date: todayIso(), amount: Number(amount) })
        : await api.debts.create({ kind, counterparty_name: name.trim(), original_amount: Number(amount) });
      onSaved(updated);
    } catch (err) {
      setError((err as Error).message);
      setSaving(false);
    }
  }

  return (
    <Modal open onClose={() => { if (!saving) onClose(); }} title={debt ? "Погашение долга" : "Новая запись"}>
      <form onSubmit={save}>
        {debt ? (
          <p className="mb-4 break-words text-sm text-slate-500 dark:text-slate-400">
            {debt.counterparty_name} · остаток {formatMoney(debt.remaining_amount)}
          </p>
        ) : (
          <>
            <div className="mb-4">
              <Segmented value={kind} onChange={setKind} options={DIRECTIONS} />
            </div>
            <Field label={nameLabel}>
              <Input aria-label={nameLabel} value={name} onChange={(e) => setName(e.target.value)} maxLength={160} required />
            </Field>
          </>
        )}
        <Field label={amountLabel}>
          <Input aria-label={amountLabel} type="number" min="0.01" max={debt?.remaining_amount} step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} required />
        </Field>
        {error && <p role="alert" className="mb-3 text-sm text-negative">{error}</p>}
        <div className="flex justify-end gap-2 pt-2">
          <Button variant="secondary" disabled={saving} onClick={onClose}>Отмена</Button>
          <Button type="submit" disabled={saving}>Сохранить</Button>
        </div>
      </form>
    </Modal>
  );
}
