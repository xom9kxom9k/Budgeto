export type AccountType = "cash" | "card" | "deposit" | "investment" | "other";
export type CategoryKind = "income" | "expense";
export type TransactionType = "income" | "expense" | "transfer";
export type Frequency = "daily" | "weekly" | "monthly" | "yearly";
export type DebtKind = "receivable" | "payable";
export type CounterpartyType = "person" | "organization";
export type CapitalScope = "none" | "receivables" | "payables" | "all";

export interface Account {
  id: number;
  name: string;
  type: AccountType;
  currency: string;
  initial_balance: number;
  color: string | null;
  archived: boolean;
  balance: number;
}

export interface Category {
  id: number;
  name: string;
  kind: CategoryKind;
  color: string | null;
  icon: string | null;
  archived: boolean;
  monthly_limit: number | null;
}

export interface Transaction {
  id: number;
  date: string;
  type: TransactionType;
  amount: number;
  account_id: number;
  to_account_id: number | null;
  category_id: number | null;
  note: string | null;
  recurring_rule_id: number | null;
  account_name: string | null;
  to_account_name: string | null;
  category_name: string | null;
}

export interface RecurringRule {
  id: number;
  type: TransactionType;
  amount: number;
  account_id: number;
  to_account_id: number | null;
  category_id: number | null;
  note: string | null;
  frequency: Frequency;
  interval: number;
  start_date: string;
  end_date: string | null;
  next_run_date: string;
  active: boolean;
  account_name: string | null;
  category_name: string | null;
}

export type Granularity = "day" | "month";

export interface Period {
  from: string;
  to: string;
}

export interface Summary {
  date_from: string;
  date_to: string;
  granularity: Granularity;
  capital_scope: CapitalScope;
  cash_net_worth: number;
  receivables: number;
  payables: number;
  net_worth: number;
  net_worth_change: number;
  income: number;
  expense: number;
  savings_rate: number;
}

export interface Debt {
  id: number;
  kind: DebtKind;
  counterparty_type: CounterpartyType;
  counterparty_name: string;
  original_amount: number;
  started_on: string;
  due_date: string | null;
  note: string | null;
  paid_amount: number;
  remaining_amount: number;
  is_closed: boolean;
}

export interface DebtPayment {
  id: number;
  debt_id: number;
  date: string;
  amount: number;
  account_id: number | null;
  account_name: string | null;
  note: string | null;
}

export interface NetWorthPoint {
  date: string;
  net_worth: number;
}

export interface IncomeExpensePoint {
  date: string;
  income: number;
  expense: number;
}

export interface CategoryBreakdownItem {
  category_id: number | null;
  category_name: string;
  color: string;
  amount: number;
}

export interface BudgetProgressItem {
  category_id: number;
  category_name: string;
  color: string;
  limit: number;
  spent: number;
}

export interface ImportPreviewRow {
  row: number;
  date: string | null;
  type: TransactionType | null;
  amount: number | null;
  account_id: number | null;
  account_name: string | null;
  to_account_id: number | null;
  to_account_name: string | null;
  category_id: number | null;
  category_name: string | null;
  source_category_name: string | null;
  note: string | null;
  valid: boolean;
  errors: string[];
  warnings: string[];
}

export interface ImportPreview {
  total: number;
  valid: number;
  invalid: number;
  rows: ImportPreviewRow[];
}

export interface ImportConfirmItem {
  date: string;
  type: TransactionType;
  amount: number;
  account_id: number;
  to_account_id?: number | null;
  category_id?: number | null;
  new_category_name?: string | null;
  note?: string | null;
}
