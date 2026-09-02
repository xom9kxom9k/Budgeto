import { useState } from "react";
import { api } from "../api";
import { IconArchive, IconPencil, IconPlus, IconRestore, IconTrash } from "../components/icons";
import { Badge, Button, Card, EmptyState, Field, IconButton, Input, Modal, PageHeader } from "../components/ui";
import { useAppData } from "../store";
import type { Category, CategoryKind } from "../types";

interface FormState {
  id?: number;
  name: string;
  kind: CategoryKind;
  color: string;
}

function emptyForm(kind: CategoryKind): FormState {
  return { name: "", kind, color: kind === "income" ? "#22c55e" : "#f97316" };
}

function modalTitle(form: FormState): string {
  if (form.id) return "Изменить категорию";
  return form.kind === "income" ? "Новая категория доходов" : "Новая категория расходов";
}

export default function CategoriesPage() {
  const { categories, refreshCategories, loading } = useAppData();
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState<FormState>(emptyForm("expense"));
  const [error, setError] = useState<string | null>(null);

  const income = categories.filter((c) => c.kind === "income");
  const expense = categories.filter((c) => c.kind === "expense");

  function openCreate(kind: CategoryKind) {
    setForm(emptyForm(kind));
    setError(null);
    setModalOpen(true);
  }

  function openEdit(c: Category) {
    setForm({ id: c.id, name: c.name, kind: c.kind, color: c.color ?? "#6366f1" });
    setError(null);
    setModalOpen(true);
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      if (form.id) {
        await api.categories.update(form.id, { name: form.name, color: form.color });
      } else {
        await api.categories.create({ name: form.name, kind: form.kind, color: form.color });
      }
      setModalOpen(false);
      refreshCategories();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  async function toggleArchive(c: Category) {
    await api.categories.update(c.id, { archived: !c.archived });
    refreshCategories();
  }

  async function remove(c: Category) {
    if (!confirm(`Удалить категорию «${c.name}»?`)) return;
    try {
      await api.categories.remove(c.id);
      refreshCategories();
    } catch (err) {
      alert((err as Error).message);
    }
  }

  return (
    <div className="flex flex-col gap-5">
      <PageHeader title="Категории" subtitle="Группировка доходов и расходов для аналитики" />

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        <Card
          title="Доходы"
          action={
            <Button variant="secondary" onClick={() => openCreate("income")} className="px-3 py-1.5">
              <IconPlus className="h-4 w-4" />
              Добавить
            </Button>
          }
        >
          <CategoryList
            categories={income}
            loading={loading}
            onEdit={openEdit}
            onToggleArchive={toggleArchive}
            onRemove={remove}
          />
        </Card>
        <Card
          title="Расходы"
          action={
            <Button variant="secondary" onClick={() => openCreate("expense")} className="px-3 py-1.5">
              <IconPlus className="h-4 w-4" />
              Добавить
            </Button>
          }
        >
          <CategoryList
            categories={expense}
            loading={loading}
            onEdit={openEdit}
            onToggleArchive={toggleArchive}
            onRemove={remove}
          />
        </Card>
      </div>

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title={modalTitle(form)}>
        <form onSubmit={submit}>
          <Field label="Название">
            <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required autoFocus />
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

function CategoryList({
  categories,
  loading,
  onEdit,
  onToggleArchive,
  onRemove,
}: {
  categories: Category[];
  loading: boolean;
  onEdit: (c: Category) => void;
  onToggleArchive: (c: Category) => void;
  onRemove: (c: Category) => void;
}) {
  if (!loading && categories.length === 0) {
    return <EmptyState>Категорий пока нет</EmptyState>;
  }
  return (
    <div className="flex flex-col gap-1">
      {categories.map((c) => (
        <div
          key={c.id}
          className={`group flex items-center justify-between rounded-2xl px-2 py-1.5 transition hover:bg-black/[0.04] dark:hover:bg-white/[0.06] ${
            c.archived ? "opacity-50" : ""
          }`}
        >
          <Badge color={c.color}>{c.name}</Badge>
          <div className="flex gap-0.5 opacity-40 transition group-hover:opacity-100">
            <IconButton title="Изменить" onClick={() => onEdit(c)}>
              <IconPencil className="h-[17px] w-[17px]" />
            </IconButton>
            <IconButton
              title={c.archived ? "Вернуть из архива" : "В архив"}
              onClick={() => onToggleArchive(c)}
            >
              {c.archived ? (
                <IconRestore className="h-[17px] w-[17px]" />
              ) : (
                <IconArchive className="h-[17px] w-[17px]" />
              )}
            </IconButton>
            <IconButton title="Удалить" tone="danger" onClick={() => onRemove(c)}>
              <IconTrash className="h-[17px] w-[17px]" />
            </IconButton>
          </div>
        </div>
      ))}
    </div>
  );
}
