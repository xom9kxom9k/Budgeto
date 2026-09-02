import { createContext, ReactNode, useCallback, useContext, useEffect, useState } from "react";
import { api } from "./api";
import type { Account, Category } from "./types";

interface AppDataState {
  accounts: Account[];
  categories: Category[];
  loading: boolean;
  refreshAccounts: () => Promise<void>;
  refreshCategories: () => Promise<void>;
  refreshAll: () => Promise<void>;
}

const AppDataContext = createContext<AppDataState | null>(null);

export function AppDataProvider({ children }: { children: ReactNode }) {
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [loading, setLoading] = useState(true);

  const refreshAccounts = useCallback(async () => {
    setAccounts(await api.accounts.list());
  }, []);

  const refreshCategories = useCallback(async () => {
    setCategories(await api.categories.list());
  }, []);

  const refreshAll = useCallback(async () => {
    await Promise.all([refreshAccounts(), refreshCategories()]);
  }, [refreshAccounts, refreshCategories]);

  useEffect(() => {
    refreshAll().finally(() => setLoading(false));
  }, [refreshAll]);

  return (
    <AppDataContext.Provider
      value={{ accounts, categories, loading, refreshAccounts, refreshCategories, refreshAll }}
    >
      {children}
    </AppDataContext.Provider>
  );
}

export function useAppData(): AppDataState {
  const ctx = useContext(AppDataContext);
  if (!ctx) throw new Error("useAppData должен использоваться внутри AppDataProvider");
  return ctx;
}
