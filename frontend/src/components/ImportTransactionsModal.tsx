import { useMemo, useRef, useState } from "react";
import { api } from "../api";
import { IconDownload, IconTrash, IconUpload } from "./icons";
import { Button, DatePicker, EmptyState, IconButton, Input, Modal, Select } from "./ui";
import { formatMoney, todayIso } from "../format";
import type { Account, Category, ImportPreviewRow, TransactionType } from "../types";

const TYPE_OPTIONS: { value: TransactionType; label: string }[] = [
  { value: "expense", label: "Расход" },
  { value: "income", label: "Доход" },
  { value: "transfer", label: "Перевод" },
];

const TYPE_PILLS: Record<TransactionType, string> = {
  income: "bg-positive/10 text-positive",
  expense: "bg-negative/10 text-negative",
  transfer: "bg-accent-500/10 text-accent-600 dark:text-accent-400",
};

interface DraftRow extends ImportPreviewRow {
  key: string;
  categoryChoice?: "none" | "new";
}

function validateRow(row: DraftRow, accounts: Account[], categories: Category[]): string[] {
  const errors: string[] = [];
  if (!row.date) errors.push("Укажите дату");
  if (!row.type) errors.push("Укажите тип");
  if (row.amount == null || !Number.isFinite(row.amount) || row.amount < 1) errors.push("Минимальная сумма операции — 1 ₽");
  if (row.unsupported_currency) errors.push("Поддерживаются только рублёвые операции");
  if (!row.account_id) errors.push("Выберите счёт");
  else if (!accounts.some((a) => a.id === row.account_id)) errors.push("Счёт не найден");

  if (row.type === "transfer") {
    if (!row.to_account_id) errors.push("Выберите счёт назначения");
    else if (row.to_account_id === row.account_id) errors.push("Счета перевода должны различаться");
    else if (!accounts.some((a) => a.id === row.to_account_id)) errors.push("Счёт назначения не найден");
  } else if (row.category_id) {
    const cat = categories.find((c) => c.id === row.category_id);
    if (!cat) errors.push("Категория не найдена");
    else if (row.type && cat.kind !== row.type) errors.push("Категория не подходит для выбранного типа");
  } else if (row.source_category_name && !row.categoryChoice) {
    errors.push("Уточните категорию из файла");
  }
  return errors;
}

function toDraft(rows: ImportPreviewRow[]): DraftRow[] {
  return rows.map((row, index) => ({
    ...row,
    key: `${row.row}-${index}`,
    date: row.date ?? todayIso(),
  }));
}

export default function ImportTransactionsModal({
  open,
  onClose,
  onImported,
  accounts,
  categories,
}: {
  open: boolean;
  onClose: () => void;
  onImported: () => void;
  accounts: Account[];
  categories: Category[];
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [step, setStep] = useState<"upload" | "preview">("upload");
  const [rows, setRows] = useState<DraftRow[]>([]);
  const [fileName, setFileName] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);

  const validated = useMemo(() => {
    const checked = rows.map((row) => {
        const errors = validateRow(row, accounts, categories);
        return { ...row, errors, valid: errors.length === 0 };
      });
    return checked.sort((a, b) => Number(a.valid) - Number(b.valid));
  }, [rows, accounts, categories]);

  const validCount = validated.filter((r) => r.valid).length;
  const invalidCount = validated.length - validCount;

  function reset() {
    setStep("upload");
    setRows([]);
    setFileName(null);
    setError(null);
    setLoading(false);
    setSaving(false);
    setDragOver(false);
    if (inputRef.current) inputRef.current.value = "";
  }

  function handleClose() {
    reset();
    onClose();
  }

  async function parseFile(file: File) {
    setError(null);
    setLoading(true);
    try {
      const preview = await api.transactions.importPreview(file);
      if (preview.total === 0) {
        throw new Error("В файле нет строк с операциями");
      }
      setFileName(file.name);
      setRows(toDraft(preview.rows));
      setStep("preview");
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }

  function onFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (file) void parseFile(file);
  }

  function onDrop(e: React.DragEvent) {
    e.preventDefault();
    setDragOver(false);
    const file = e.dataTransfer.files?.[0];
    if (file) void parseFile(file);
  }

  function updateRow(key: string, patch: Partial<DraftRow>) {
    setRows((prev) =>
      prev.map((row) => {
        if (row.key !== key) return row;
        const next = { ...row, ...patch };
        if (patch.type && patch.type !== "transfer") {
          next.to_account_id = null;
          next.to_account_name = null;
        }
        if (patch.type === "transfer") {
          next.category_id = null;
          next.category_name = null;
        }
        if (patch.account_id != null) {
          next.account_name = accounts.find((a) => a.id === patch.account_id)?.name ?? null;
        }
        if (patch.to_account_id != null) {
          next.to_account_name = accounts.find((a) => a.id === patch.to_account_id)?.name ?? null;
        }
        return next;
      })
    );
  }

  function chooseCategory(row: DraftRow, value: string) {
    const categoryChoice = value === "new" || value === "none" ? value : undefined;
    const category_id = categoryChoice ? null : Number(value);
    setRows((current) =>
      current.map((candidate) => {
        const sameUnresolvedCategory =
          row.source_category_name &&
          !row.category_id &&
          !row.categoryChoice &&
          candidate.source_category_name === row.source_category_name &&
          candidate.type === row.type &&
          !candidate.category_id &&
          !candidate.categoryChoice;
        if (candidate.key !== row.key && !sameUnresolvedCategory) return candidate;
        return { ...candidate, category_id, categoryChoice };
      })
    );
  }

  function removeRow(key: string) {
    setRows((prev) => prev.filter((row) => row.key !== key));
  }

  async function confirmImport() {
    const ready = validated.filter((r) => r.valid);
    if (ready.length === 0) {
      setError("Нет корректных строк для импорта");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await api.transactions.importConfirm(
        ready.map((row) => ({
          date: row.date!,
          type: row.type!,
          amount: row.amount!,
          account_id: row.account_id!,
          to_account_id: row.type === "transfer" ? row.to_account_id : null,
          category_id: row.type === "transfer" ? null : row.category_id,
          new_category_name: row.type !== "transfer" && row.categoryChoice === "new"
            ? row.source_category_name
            : null,
          note: row.note,
        }))
      );
      handleClose();
      onImported();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={() => {
        if (!saving) handleClose();
      }}
      title="Импорт из Excel"
      size={step === "preview" ? "full" : "md"}
    >
      {step === "upload" ? (
        <div className="flex flex-col gap-4">
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Загрузите файл .xlsx — подойдут шаблон Budgeto и многостраничные выгрузки из
            приложения «Финансы». Операции появятся в том же виде, что и при ручном вводе. Перед
            сохранением можно поправить счета, категории и суммы.
          </p>

          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragOver(true);
            }}
            onDragLeave={() => setDragOver(false)}
            onDrop={onDrop}
            className={`glass-sunken flex flex-col items-center gap-3 rounded-3xl border-dashed px-6 py-10 text-center transition ${
              dragOver
                ? "border-accent-500 bg-accent-500/10"
                : "border-transparent hover:bg-white/70 dark:hover:bg-white/[0.08]"
            }`}
          >
            <IconUpload className="h-8 w-8 text-accent-500" />
            <div>
              <div className="text-sm font-medium text-slate-800 dark:text-slate-100">
                Перетащите файл сюда
              </div>
              <div className="mt-1 text-xs text-slate-400">или выберите на компьютере</div>
            </div>
            <Button variant="secondary" onClick={() => inputRef.current?.click()} disabled={loading}>
              {loading ? "Читаю файл…" : "Выбрать файл"}
            </Button>
            <input
              ref={inputRef}
              type="file"
              accept=".xlsx,.xlsm,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
              className="hidden"
              onChange={onFileChange}
            />
          </div>

          <a
            href={api.transactions.importTemplateUrl}
            className="inline-flex items-center gap-2 self-start text-sm font-medium text-accent-600 hover:text-accent-500 dark:text-accent-400"
          >
            <IconDownload className="h-4 w-4" />
            Скачать шаблон Excel
          </a>

          {error && <p className="text-sm text-negative">{error}</p>}
        </div>
      ) : (
        <div className="flex flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="text-sm text-slate-500 dark:text-slate-400">
              Файл <span className="font-medium text-slate-800 dark:text-slate-200">{fileName}</span>
              {" · "}
              {validated.length} строк
              {invalidCount > 0 && (
                <span className="text-negative"> · {invalidCount} с ошибками в начале списка</span>
              )}
              {validCount > 0 && (
                <span className="text-positive"> · {validCount} готовы</span>
              )}
            </div>
            <div className="flex gap-2">
              <Button
                variant="secondary"
                onClick={reset}
                disabled={saving}
              >
                Другой файл
              </Button>
              <Button onClick={confirmImport} disabled={saving || validCount === 0}>
                {saving ? "Сохраняю…" : `Импортировать ${validCount}`}
              </Button>
            </div>
          </div>

          {validated.length === 0 ? (
            <EmptyState>Все строки удалены — загрузите файл заново</EmptyState>
          ) : (
            <div className="glass-sunken overflow-hidden rounded-2xl">
              <div className="max-h-[55vh] overflow-auto">
                <table className="w-full min-w-[960px] text-sm">
                  <thead className="sticky top-0 z-10 bg-white/80 backdrop-blur-xl dark:bg-slate-900/80">
                    <tr className="hairline border-b text-left text-[11px] uppercase tracking-wide text-slate-400 dark:text-slate-500">
                      <th className="px-3 py-3 font-medium">Дата</th>
                      <th className="px-3 py-3 font-medium">Тип</th>
                      <th className="px-3 py-3 font-medium">Счёт</th>
                      <th className="px-3 py-3 font-medium">Категория / куда</th>
                      <th className="px-3 py-3 font-medium">Заметка</th>
                      <th className="px-3 py-3 text-right font-medium">Сумма</th>
                      <th className="px-3 py-3"></th>
                    </tr>
                  </thead>
                  <tbody>
                    {validated.map((row) => {
                      const catsForType =
                        row.type && row.type !== "transfer"
                          ? categories.filter((c) => c.kind === row.type && !c.archived)
                          : [];
                      return (
                        <tr
                          key={row.key}
                          className={`hairline border-b align-top last:border-0 ${
                            row.valid
                              ? "hover:bg-white/40 dark:hover:bg-white/[0.03]"
                              : "bg-negative/[0.04]"
                          }`}
                        >
                          <td className="px-3 py-2">
                            <DatePicker
                              value={row.date ?? ""}
                              onChange={(date) => updateRow(row.key, { date })}
                              className="min-w-[148px] rounded-xl"
                              fullWidth={false}
                            />
                          </td>
                          <td className="px-3 py-2">
                            <Select
                              value={row.type ?? ""}
                              onChange={(type) =>
                                updateRow(row.key, {
                                  type: (type || null) as TransactionType | null,
                                  category_id: null,
                                  categoryChoice: undefined,
                                })
                              }
                              className="min-w-[130px] rounded-xl"
                              fullWidth={false}
                              placeholder="Тип"
                              options={TYPE_OPTIONS.map((opt) => ({
                                value: opt.value,
                                label: opt.label,
                              }))}
                            />
                            {row.type && (
                              <div className="mt-1.5">
                                <span
                                  className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-medium ${TYPE_PILLS[row.type]}`}
                                >
                                  {TYPE_OPTIONS.find((o) => o.value === row.type)?.label}
                                </span>
                              </div>
                            )}
                          </td>
                          <td className="px-3 py-2">
                            <Select
                              value={row.account_id != null ? String(row.account_id) : ""}
                              onChange={(accountId) =>
                                updateRow(row.key, {
                                  account_id: accountId ? Number(accountId) : null,
                                })
                              }
                              className="min-w-[150px] rounded-xl"
                              fullWidth={false}
                              placeholder="Счёт"
                              options={[
                                { value: "", label: "Счёт" },
                                ...accounts.map((a) => ({ value: String(a.id), label: a.name })),
                              ]}
                            />
                          </td>
                          <td className="px-3 py-2">
                            {row.type === "transfer" ? (
                              <Select
                                value={row.to_account_id != null ? String(row.to_account_id) : ""}
                                onChange={(toAccountId) =>
                                  updateRow(row.key, {
                                    to_account_id: toAccountId ? Number(toAccountId) : null,
                                  })
                                }
                                className="min-w-[150px] rounded-xl"
                                fullWidth={false}
                                placeholder="Счёт назначения"
                                options={[
                                  { value: "", label: "Счёт назначения" },
                                  ...accounts
                                    .filter((a) => a.id !== row.account_id)
                                    .map((a) => ({ value: String(a.id), label: a.name })),
                                ]}
                              />
                            ) : (
                              <>
                                <Select
                                  value={row.category_id != null ? String(row.category_id) :
                                    row.categoryChoice ?? (row.source_category_name ? "" : "none")}
                                  onChange={(value) => chooseCategory(row, value)}
                                  className="min-w-[150px] rounded-xl"
                                  fullWidth={false}
                                  placeholder="Выберите категорию"
                                  options={[
                                    ...(row.type && !row.category_id && row.source_category_name &&
                                      Array.from(row.source_category_name).length <= 120
                                      ? [{ value: "new", label: `Создать «${row.source_category_name}»` }]
                                      : []),
                                    ...catsForType.map((c) => ({ value: String(c.id), label: c.name })),
                                    { value: "none", label: "Без категории" },
                                  ]}
                                />
                                {row.source_category_name && row.source_category_name !==
                                  catsForType.find((c) => c.id === row.category_id)?.name && (
                                  <div className="mt-1 max-w-[190px] break-words text-xs text-slate-500 dark:text-slate-400">
                                    В файле «{row.source_category_name}»
                                  </div>
                                )}
                              </>
                            )}
                          </td>
                          <td className="px-3 py-2">
                            <Input
                              value={row.note ?? ""}
                              onChange={(e) => updateRow(row.key, { note: e.target.value || null })}
                              placeholder="Необязательно"
                              className="min-w-[140px] rounded-xl"
                            />
                            {!row.valid && (
                              <div className="mt-1.5 space-y-0.5">
                                {row.errors.map((err) => (
                                  <div key={err} className="text-[11px] text-negative">
                                    {err}
                                  </div>
                                ))}
                              </div>
                            )}
                            {row.warnings.length > 0 && (
                              <div className="mt-1 space-y-0.5">
                                {row.warnings.map((w) => (
                                  <div key={w} className="text-[11px] text-caution">
                                    {w}
                                  </div>
                                ))}
                              </div>
                            )}
                          </td>
                          <td className="px-3 py-2 text-right">
                            <Input
                              type="number"
                              step="0.01"
                              min="1"
                              value={row.amount ?? ""}
                              onChange={(e) =>
                                updateRow(row.key, {
                                  amount: e.target.value === "" ? null : Number(e.target.value),
                                })
                              }
                              className="ml-auto w-[120px] rounded-xl text-right tabular-nums"
                            />
                            {row.amount != null && row.amount > 0 && (
                              <div className="mt-1 text-[11px] tabular-nums text-slate-400">
                                {formatMoney(row.amount)}
                              </div>
                            )}
                          </td>
                          <td className="px-2 py-2">
                            <IconButton title="Убрать строку" tone="danger" onClick={() => removeRow(row.key)}>
                              <IconTrash className="h-[17px] w-[17px]" />
                            </IconButton>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {error && <p className="text-sm text-negative">{error}</p>}

          <p className="text-xs text-slate-400 dark:text-slate-500">
            Импортируются только строки без ошибок. Выбор категории применяется к неразобранным
            строкам с тем же названием и типом операции.
          </p>
        </div>
      )}
    </Modal>
  );
}
