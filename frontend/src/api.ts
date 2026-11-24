import type {
  Account,
  BudgetProgressItem,
  Debt,
  DebtPayment,
  Category,
  CategoryBreakdownItem,
  ImportConfirmItem,
  ImportPreview,
  IncomeExpensePoint,
  NetWorthPoint,
  Period,
  RecurringRule,
  Summary,
  Transaction,
  TransactionType,
} from "./types";

const BASE = "/api";

function periodQuery(period: Period): string {
  return `date_from=${period.from}&date_to=${period.to}`;
}

async function request<T>(path: string, options?: RequestInit): Promise<T> {
  const res = await fetch(`${BASE}${path}`, {
    headers: { "Content-Type": "application/json" },
    ...options,
  });
  if (!res.ok) {
    let detail = res.statusText;
    try {
      const body = await res.json();
      detail = body.detail ?? detail;
    } catch {
      /* ignore */
    }
    throw new Error(detail);
  }
  if (res.status === 204) return undefined as T;
  return res.json() as Promise<T>;
}

export const api = {
  accounts: {
    list: () => request<Account[]>("/accounts"),
    create: (data: Partial<Account>) =>
      request<Account>("/accounts", { method: "POST", body: JSON.stringify(data) }),
    update: (id: number, data: Partial<Account>) =>
      request<Account>(`/accounts/${id}`, { method: "PATCH", body: JSON.stringify(data) }),
    remove: (id: number) => request<void>(`/accounts/${id}`, { method: "DELETE" }),
  },
  categories: {
    list: () => request<Category[]>("/categories"),
    create: (data: Partial<Category>) =>
      request<Category>("/categories", { method: "POST", body: JSON.stringify(data) }),
    update: (id: number, data: Partial<Category>) =>
      request<Category>(`/categories/${id}`, { method: "PATCH", body: JSON.stringify(data) }),
    remove: (id: number) => request<void>(`/categories/${id}`, { method: "DELETE" }),
    setBudget: (id: number, monthlyLimit: number) =>
      request<Category>(`/categories/${id}/budget?monthly_limit=${monthlyLimit}`, {
        method: "PUT",
      }),
  },
  transactions: {
    list: (params?: Record<string, string | number | undefined>) => {
      const qs = params
        ? "?" +
          Object.entries(params)
            .filter(([, v]) => v !== undefined && v !== "")
            .map(([k, v]) => `${k}=${encodeURIComponent(String(v))}`)
            .join("&")
        : "";
      return request<Transaction[]>(`/transactions${qs}`);
    },
    create: (data: Partial<Transaction>) =>
      request<Transaction>("/transactions", { method: "POST", body: JSON.stringify(data) }),
    update: (id: number, data: Partial<Transaction>) =>
      request<Transaction>(`/transactions/${id}`, { method: "PATCH", body: JSON.stringify(data) }),
    remove: (id: number) => request<void>(`/transactions/${id}`, { method: "DELETE" }),
    removeAll: (confirmation: string) =>
      request<void>("/transactions", { method: "DELETE", body: JSON.stringify({ confirmation }) }),
    importPreview: async (file: File) => {
      const body = new FormData();
      body.append("file", file);
      const res = await fetch(`${BASE}/transactions/import/preview`, { method: "POST", body });
      if (!res.ok) {
        let detail = res.statusText;
        try {
          const payload = await res.json();
          detail = payload.detail ?? detail;
        } catch {
          /* ignore */
        }
        throw new Error(detail);
      }
      return (await res.json()) as ImportPreview;
    },
    importConfirm: (items: ImportConfirmItem[]) =>
      request<{ created: number; transactions: Transaction[] }>("/transactions/import", {
        method: "POST",
        body: JSON.stringify({ items }),
      }),
    importTemplateUrl: `${BASE}/transactions/import/template`,
  },
  debts: {
    list: () => request<Debt[]>("/debts"),
    create: (data: {
      kind: Debt["kind"];
      counterparty_type: Debt["counterparty_type"];
      counterparty_name: string;
      original_amount: number;
      started_on: string;
      due_date?: string | null;
      note?: string | null;
      account_id?: number | null;
      record_on_account?: boolean;
    }) => request<Debt>("/debts", { method: "POST", body: JSON.stringify(data) }),
    remove: (id: number) => request<void>(`/debts/${id}`, { method: "DELETE" }),
    payments: (id: number) => request<DebtPayment[]>(`/debts/${id}/payments`),
    addPayment: (id: number, data: {
      date: string;
      amount: number;
      account_id?: number | null;
      record_on_account?: boolean;
      note?: string | null;
    }) => request<Debt>(`/debts/${id}/payments`, { method: "POST", body: JSON.stringify(data) }),
  },
  recurring: {
    list: () => request<RecurringRule[]>("/recurring"),
    create: (data: Partial<RecurringRule>) =>
      request<RecurringRule>("/recurring", { method: "POST", body: JSON.stringify(data) }),
    update: (id: number, data: Partial<RecurringRule>) =>
      request<RecurringRule>(`/recurring/${id}`, { method: "PATCH", body: JSON.stringify(data) }),
    remove: (id: number) => request<void>(`/recurring/${id}`, { method: "DELETE" }),
  },
  analytics: {
    firstTransactionDate: () => request<string | null>("/analytics/first-transaction-date"),
    summary: (period: Period, capitalScope: string = "all") =>
      request<Summary>(`/analytics/summary?${periodQuery(period)}&capital_scope=${capitalScope}`),
    netWorthHistory: (period: Period, capitalScope: string = "all") =>
      request<NetWorthPoint[]>(`/analytics/net-worth-history?${periodQuery(period)}&capital_scope=${capitalScope}`),
    incomeExpense: (period: Period) =>
      request<IncomeExpensePoint[]>(`/analytics/income-expense?${periodQuery(period)}`),
    categoryBreakdown: (period: Period, kind: TransactionType = "expense") =>
      request<CategoryBreakdownItem[]>(
        `/analytics/category-breakdown?${periodQuery(period)}&kind=${kind}`
      ),
    budgetProgress: (month: string) =>
      request<BudgetProgressItem[]>(`/analytics/budget-progress?month=${month}`),
  },
};
