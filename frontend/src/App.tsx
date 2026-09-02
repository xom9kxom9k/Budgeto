import { Route, Routes } from "react-router-dom";
import Layout from "./components/Layout";
import { AppDataProvider } from "./store";
import Dashboard from "./pages/Dashboard";
import TransactionsPage from "./pages/Transactions";
import AccountsPage from "./pages/Accounts";
import CategoriesPage from "./pages/Categories";
import BudgetsPage from "./pages/Budgets";
import RecurringPage from "./pages/Recurring";
import DebtsPage from "./pages/Debts";

export default function App() {
  return (
    <AppDataProvider>
      <Routes>
        <Route element={<Layout />}>
          <Route index element={<Dashboard />} />
          <Route path="transactions" element={<TransactionsPage />} />
          <Route path="accounts" element={<AccountsPage />} />
          <Route path="categories" element={<CategoriesPage />} />
          <Route path="budgets" element={<BudgetsPage />} />
          <Route path="recurring" element={<RecurringPage />} />
          <Route path="debts" element={<DebtsPage />} />
        </Route>
      </Routes>
    </AppDataProvider>
  );
}
