import { useEffect, useMemo, useState } from "react";
import type { FormEvent } from "react";
import type { User } from "@supabase/supabase-js";
import { supabase } from "./supabase";
import "./App.css";

type Expense = {
  id: string;
  user_id: string;
  description: string;
  amount: number;
  category: string;
  expense_date: string;
  created_at: string;
};

const categories = [
  "Food",
  "Transportation",
  "Shopping",
  "Housing",
  "Entertainment",
  "Health",
  "Education",
  "Bills",
  "Travel",
  "Other",
];

const sortOptions = [
  { value: "newest", label: "Newest first" },
  { value: "oldest", label: "Oldest first" },
  { value: "highest", label: "Highest amount" },
  { value: "lowest", label: "Lowest amount" },
];

function getToday() {
  const today = new Date();
  const year = today.getFullYear();
  const month = String(today.getMonth() + 1).padStart(2, "0");
  const day = String(today.getDate()).padStart(2, "0");

  return `${year}-${month}-${day}`;
}

function money(amount: number) {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
  }).format(amount);
}

// "2026-12" -> "December 2026"
function monthLabel(key: string) {
  const [year, month] = key.split("-").map(Number);
  return new Date(year, month - 1, 1).toLocaleDateString("en-US", {
    month: "long",
    year: "numeric",
  });
}

// "2026-12-08" -> "Dec 8, 2026" (parsed manually to avoid timezone shifts)
function formatDate(value: string) {
  const [year, month, day] = value.split("-").map(Number);
  if (!year || !month || !day) return value;
  return new Date(year, month - 1, day).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

function csvCell(value: string | number) {
  return `"${String(value).replace(/"/g, '""')}"`;
}

function readBudget(userId: string) {
  try {
    return localStorage.getItem(`budget:${userId}`) ?? "";
  } catch {
    return "";
  }
}

function writeBudget(userId: string, value: string) {
  try {
    if (value) localStorage.setItem(`budget:${userId}`, value);
    else localStorage.removeItem(`budget:${userId}`);
  } catch {
    // Storage unavailable: the budget just won't be remembered
  }
}

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [isSignup, setIsSignup] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");

  const [description, setDescription] = useState("");
  const [amount, setAmount] = useState("");
  const [category, setCategory] = useState("Food");
  const [expenseDate, setExpenseDate] = useState(getToday());
  const [editingId, setEditingId] = useState<string | null>(null);

  const [filter, setFilter] = useState("All");
  const [monthFilter, setMonthFilter] = useState("All");
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState("newest");

  const [budget, setBudget] = useState("");
  const [budgetInput, setBudgetInput] = useState("");

  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  // Check authentication when the application loads
  useEffect(() => {
    let active = true;

    async function initialize() {
      const { data, error } = await supabase.auth.getSession();

      if (active) {
        if (error) setError(error.message);
        setUser(data.session?.user ?? null);
        setLoading(false);
      }
    }

    void initialize();

    const { data: listener } =
      supabase.auth.onAuthStateChange((_event, session) => {
        setUser(session?.user ?? null);
      });

    return () => {
      active = false;
      listener.subscription.unsubscribe();
    };
  }, []);

  // Load expenses whenever the authenticated user changes
  useEffect(() => {
    if (!user) {
      setExpenses([]);
      return;
    }

    let active = true;

    async function loadExpenses() {
      setLoading(true);
      setError("");

      const { data, error } = await supabase
        .from("expenses")
        .select("*")
        .order("expense_date", { ascending: false })
        .order("created_at", { ascending: false });

      if (!active) return;

      if (error) {
        setError(error.message);
      } else {
        setExpenses((data ?? []) as Expense[]);
      }

      setLoading(false);
    }

    void loadExpenses();

    return () => {
      active = false;
    };
  }, [user]);

  // Load the saved monthly budget for this user
  const userId = user?.id;
  useEffect(() => {
    if (!userId) {
      setBudget("");
      setBudgetInput("");
      return;
    }
    const saved = readBudget(userId);
    setBudget(saved);
    setBudgetInput(saved);
  }, [userId]);

  // Messages disappear on their own after a few seconds
  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(""), 4000);
    return () => window.clearTimeout(timer);
  }, [notice]);

  // Sign up or log in
  async function handleAuth(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    setError("");
    setNotice("");

    if (isSignup) {
      const { data, error } = await supabase.auth.signUp({
        email,
        password,
        options: {
          emailRedirectTo: window.location.origin +
            import.meta.env.BASE_URL,
        },
      });

      if (error) {
        setError(error.message);
      } else if (!data.session) {
        setNotice(
          "Account created! Please check your email to verify your account."
        );
      }
    } else {
      const { error } = await supabase.auth.signInWithPassword({
        email,
        password,
      });

      if (error) {
        setError(error.message);
      }
    }
  }

  // Log out
  async function handleLogout() {
    const { error } = await supabase.auth.signOut();

    if (error) {
      setError(error.message);
    } else {
      setExpenses([]);
      setFilter("All");
      setMonthFilter("All");
      setSearch("");
      setSort("newest");
      resetForm();
    }
  }

  function resetForm() {
    setEditingId(null);
    setDescription("");
    setAmount("");
    setCategory("Food");
    setExpenseDate(getToday());
  }

  // Fill the form with an existing expense so it can be edited
  function startEdit(expense: Expense) {
    setEditingId(expense.id);
    setDescription(expense.description);
    setAmount(String(expense.amount));
    setCategory(
      categories.includes(expense.category) ? expense.category : "Other"
    );
    setExpenseDate(expense.expense_date);
    setError("");
    setNotice("");
    document
      .getElementById("expense-form")
      ?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  // Add a new expense, or save changes to the one being edited
  async function handleSaveExpense(
    event: FormEvent<HTMLFormElement>
  ) {
    event.preventDefault();

    if (!user || saving) return;

    const parsedAmount = Number(amount);

    if (!description.trim()) {
      setError("Please enter a description.");
      return;
    }

    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      setError("Please enter a valid amount.");
      return;
    }

    setSaving(true);
    setError("");
    setNotice("");

    const values = {
      description: description.trim(),
      amount: parsedAmount,
      category,
      expense_date: expenseDate,
    };

    if (editingId) {
      const { data, error } = await supabase
        .from("expenses")
        .update(values)
        .eq("id", editingId)
        .select()
        .single();

      if (error) {
        setError(
          "Could not update this expense. " +
            "If this keeps happening, your Supabase table may need an update policy. " +
            `(${error.message})`
        );
      } else {
        setExpenses((previous) =>
          previous.map((expense) =>
            expense.id === editingId ? (data as Expense) : expense
          )
        );
        resetForm();
        setNotice("Expense updated.");
      }
    } else {
      const { data, error } = await supabase
        .from("expenses")
        .insert({ user_id: user.id, ...values })
        .select()
        .single();

      if (error) {
        setError(error.message);
      } else {
        setExpenses((previous) => [data as Expense, ...previous]);
        resetForm();
        setNotice("Expense added successfully!");
      }
    }

    setSaving(false);
  }

  // Delete an expense
  async function handleDelete(id: string) {
    const confirmed = window.confirm(
      "Are you sure you want to delete this expense?"
    );

    if (!confirmed) return;

    setError("");
    setNotice("");

    const { error } = await supabase
      .from("expenses")
      .delete()
      .eq("id", id);

    if (error) {
      setError(error.message);
    } else {
      setExpenses((previous) =>
        previous.filter((expense) => expense.id !== id)
      );
      if (editingId === id) resetForm();
    }
  }

  // Save the monthly budget (kept in this browser only)
  function handleSaveBudget(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!user) return;

    const trimmed = budgetInput.trim();

    if (trimmed === "") {
      writeBudget(user.id, "");
      setBudget("");
      setNotice("Budget cleared.");
      return;
    }

    const parsed = Number(trimmed);
    if (!Number.isFinite(parsed) || parsed <= 0) {
      setError("Please enter a budget greater than zero.");
      return;
    }

    setError("");
    writeBudget(user.id, String(parsed));
    setBudget(String(parsed));
    setNotice("Monthly budget saved.");
  }

  // Download the expenses currently shown as a CSV file
  function handleExport() {
    const rows = [
      ["Date", "Description", "Category", "Amount"],
      ...visibleExpenses.map((expense) => [
        expense.expense_date,
        expense.description,
        expense.category,
        Number(expense.amount).toFixed(2),
      ]),
    ];

    const csv = rows.map((row) => row.map(csvCell).join(",")).join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `expenses-${getToday()}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  }

  // Calculate dashboard totals
  const totalExpenses = useMemo(
    () => expenses.reduce(
      (sum, expense) => sum + Number(expense.amount),
      0
    ),
    [expenses]
  );

  const currentMonth = getToday().slice(0, 7);

  const monthlyExpenses = useMemo(
    () => expenses
      .filter((expense) =>
        expense.expense_date.startsWith(currentMonth)
      )
      .reduce(
        (sum, expense) => sum + Number(expense.amount),
        0
      ),
    [expenses, currentMonth]
  );

  // Months that have expenses (plus the current one), newest first
  const monthOptions = useMemo(() => {
    const months = new Set<string>([currentMonth]);
    expenses.forEach((expense) =>
      months.add(expense.expense_date.slice(0, 7))
    );
    return Array.from(months).sort().reverse();
  }, [expenses, currentMonth]);

  // Expenses within the chosen month (used by the breakdown chart)
  const periodExpenses = useMemo(
    () => monthFilter === "All"
      ? expenses
      : expenses.filter((expense) =>
          expense.expense_date.startsWith(monthFilter)
        ),
    [expenses, monthFilter]
  );

  const categoryBreakdown = useMemo(() => {
    const totals = new Map<string, number>();
    periodExpenses.forEach((expense) => {
      totals.set(
        expense.category,
        (totals.get(expense.category) ?? 0) + Number(expense.amount)
      );
    });
    return Array.from(totals.entries())
      .map(([name, total]) => ({ name, total }))
      .sort((a, b) => b.total - a.total);
  }, [periodExpenses]);

  const periodTotal = categoryBreakdown.reduce(
    (sum, item) => sum + item.total,
    0
  );

  const topCategory = categoryBreakdown[0]?.name ?? "—";

  // Expenses after month, category and search filters, then sorted
  const visibleExpenses = useMemo(() => {
    const term = search.trim().toLowerCase();

    const list = periodExpenses.filter(
      (expense) =>
        (filter === "All" || expense.category === filter) &&
        (term === "" ||
          expense.description.toLowerCase().includes(term))
    );

    return [...list].sort((a, b) => {
      switch (sort) {
        case "oldest":
          return (
            a.expense_date.localeCompare(b.expense_date) ||
            a.created_at.localeCompare(b.created_at)
          );
        case "highest":
          return Number(b.amount) - Number(a.amount);
        case "lowest":
          return Number(a.amount) - Number(b.amount);
        default:
          return (
            b.expense_date.localeCompare(a.expense_date) ||
            b.created_at.localeCompare(a.created_at)
          );
      }
    });
  }, [periodExpenses, filter, search, sort]);

  const visibleTotal = visibleExpenses.reduce(
    (sum, expense) => sum + Number(expense.amount),
    0
  );

  const budgetAmount = Number(budget) || 0;
  const budgetPercent = budgetAmount > 0
    ? Math.min(100, (monthlyExpenses / budgetAmount) * 100)
    : 0;
  const overBudget = budgetAmount > 0 && monthlyExpenses > budgetAmount;

  const hasActiveFilters =
    filter !== "All" || monthFilter !== "All" || search.trim() !== "";

  if (loading && !user) {
    return <main className="container">Loading...</main>;
  }

  // Login and signup screen
  if (!user) {
    return (
      <main className="auth-container">
        <div className="auth-card">
          <h1>Expense Tracker</h1>
          <p>Manage your expenses in one place.</p>

          <h2>{isSignup ? "Create Account" : "Welcome Back"}</h2>

          <form onSubmit={handleAuth}>
            <label htmlFor="auth-email">Email</label>
            <input
              id="auth-email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="Enter your email"
              required
            />

            <label htmlFor="auth-password">Password</label>
            <input
              id="auth-password"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Enter your password"
              minLength={6}
              required
            />

            <button type="submit">
              {isSignup ? "Sign Up" : "Log In"}
            </button>
          </form>

          <p>
            {isSignup
              ? "Already have an account?"
              : "Don't have an account?"}
            {" "}
            <button
              type="button"
              className="link-button"
              onClick={() => {
                setIsSignup(!isSignup);
                setError("");
                setNotice("");
              }}
            >
              {isSignup ? "Log In" : "Create Account"}
            </button>
          </p>

          {error && <p className="error">{error}</p>}
          {notice && <p className="success">{notice}</p>}
        </div>
      </main>
    );
  }

  // Main expense tracker dashboard
  return (
    <main className="container">
      <header className="topbar">
        <div>
          <h1>Expense Tracker</h1>
          <p>Welcome, {user.email}</p>
        </div>

        <button className="logout-button" onClick={handleLogout}>
          Log Out
        </button>
      </header>

      {error && <p className="error banner">{error}</p>}
      {notice && <p className="success banner">{notice}</p>}

      <section className="summary">
        <div className="summary-card">
          <p>Total Expenses</p>
          <h2>{money(totalExpenses)}</h2>
        </div>

        <div className="summary-card">
          <p>This Month</p>
          <h2>{money(monthlyExpenses)}</h2>
        </div>

        <div className="summary-card">
          <p>Number of Expenses</p>
          <h2>{expenses.length}</h2>
        </div>

        <div className="summary-card">
          <p>Top Category</p>
          <h2>{topCategory}</h2>
        </div>
      </section>

      <section className="panel">
        <div className="panel-heading">
          <h2>Monthly Budget</h2>
          <span className="muted">{monthLabel(currentMonth)}</span>
        </div>

        {budgetAmount > 0 && (
          <div className="budget-status">
            <div
              className="progress"
              role="progressbar"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={Math.round(budgetPercent)}
              aria-label="Budget used this month"
            >
              <div
                className={`progress-fill${overBudget ? " over" : ""}`}
                style={{ width: `${budgetPercent}%` }}
              />
            </div>
            <p className={overBudget ? "error" : "muted"}>
              {overBudget
                ? `${money(monthlyExpenses - budgetAmount)} over your ${money(budgetAmount)} budget`
                : `${money(monthlyExpenses)} of ${money(budgetAmount)} spent · ${money(budgetAmount - monthlyExpenses)} left`}
            </p>
          </div>
        )}

        <form className="inline-form" onSubmit={handleSaveBudget}>
          <input
            type="number"
            value={budgetInput}
            onChange={(e) => setBudgetInput(e.target.value)}
            placeholder="Set a monthly budget, e.g. 1500"
            min="0.01"
            step="0.01"
            aria-label="Monthly budget"
          />
          <button type="submit">Save budget</button>
        </form>
      </section>

      <section className="panel" id="expense-form">
        <div className="panel-heading">
          <h2>{editingId ? "Edit Expense" : "Add an Expense"}</h2>
          {editingId && (
            <button
              type="button"
              className="ghost-button"
              onClick={resetForm}
            >
              Cancel edit
            </button>
          )}
        </div>

        <form onSubmit={handleSaveExpense}>
          <label htmlFor="expense-description">Description</label>
          <input
            id="expense-description"
            type="text"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="e.g. Grocery shopping"
            maxLength={200}
            required
          />

          <div className="form-row">
            <div>
              <label htmlFor="expense-amount">Amount ($)</label>
              <input
                id="expense-amount"
                type="number"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="0.00"
                min="0.01"
                step="0.01"
                required
              />
            </div>

            <div>
              <label htmlFor="expense-category">Category</label>
              <select
                id="expense-category"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
              >
                {categories.map((item) => (
                  <option key={item} value={item}>
                    {item}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="expense-date">Expense Date</label>
              <input
                id="expense-date"
                type="date"
                value={expenseDate}
                onChange={(e) => setExpenseDate(e.target.value)}
                max={getToday()}
                required
              />
            </div>
          </div>

          <button type="submit" disabled={saving}>
            {saving
              ? "Saving..."
              : editingId
                ? "Save Changes"
                : "Add Expense"}
          </button>
        </form>
      </section>

      <section className="panel">
        <div className="panel-heading">
          <h2>Spending by Category</h2>
          <span className="muted">
            {monthFilter === "All" ? "All time" : monthLabel(monthFilter)}
          </span>
        </div>

        {categoryBreakdown.length === 0 ? (
          <p className="muted">Nothing to show yet.</p>
        ) : (
          <ul className="breakdown">
            {categoryBreakdown.map((item) => {
              const percent = periodTotal > 0
                ? (item.total / periodTotal) * 100
                : 0;
              return (
                <li key={item.name}>
                  <div className="breakdown-label">
                    <span>{item.name}</span>
                    <span>
                      {money(item.total)}
                      <span className="muted">
                        {" "}· {percent.toFixed(0)}%
                      </span>
                    </span>
                  </div>
                  <div className="bar">
                    <div
                      className="bar-fill"
                      style={{ width: `${percent}%` }}
                    />
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section className="panel">
        <div className="panel-heading">
          <h2>Expense History</h2>
          <button
            type="button"
            className="ghost-button"
            onClick={handleExport}
            disabled={visibleExpenses.length === 0}
          >
            Export CSV
          </button>
        </div>

        <div className="toolbar">
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search descriptions"
            aria-label="Search descriptions"
          />

          <select
            value={monthFilter}
            onChange={(e) => setMonthFilter(e.target.value)}
            aria-label="Filter by month"
          >
            <option value="All">All Months</option>
            {monthOptions.map((month) => (
              <option key={month} value={month}>
                {monthLabel(month)}
              </option>
            ))}
          </select>

          <select
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            aria-label="Filter by category"
          >
            <option value="All">All Categories</option>
            {categories.map((item) => (
              <option key={item} value={item}>
                {item}
              </option>
            ))}
          </select>

          <select
            value={sort}
            onChange={(e) => setSort(e.target.value)}
            aria-label="Sort expenses"
          >
            {sortOptions.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </div>

        {!loading && visibleExpenses.length > 0 && (
          <p className="muted result-count">
            Showing {visibleExpenses.length} of {expenses.length} ·{" "}
            {money(visibleTotal)}
            {hasActiveFilters && (
              <>
                {" "}
                <button
                  type="button"
                  className="link-button"
                  onClick={() => {
                    setFilter("All");
                    setMonthFilter("All");
                    setSearch("");
                  }}
                >
                  Clear filters
                </button>
              </>
            )}
          </p>
        )}

        {loading ? (
          <p>Loading expenses...</p>
        ) : visibleExpenses.length === 0 ? (
          <p className="muted">
            {expenses.length === 0
              ? "No expenses found. Add your first expense!"
              : "No expenses match your filters."}
          </p>
        ) : (
          <div className="expense-list">
            {visibleExpenses.map((expense) => (
              <article
                className={`expense-item${
                  expense.id === editingId ? " editing" : ""
                }`}
                key={expense.id}
              >
                <div>
                  <strong>{expense.description}</strong>
                  <p>
                    <span className="tag">{expense.category}</span>
                    {formatDate(expense.expense_date)}
                  </p>
                </div>

                <div className="expense-actions">
                  <strong>{money(Number(expense.amount))}</strong>
                  <button
                    className="edit-button"
                    onClick={() => startEdit(expense)}
                    aria-label={`Edit ${expense.description}`}
                  >
                    Edit
                  </button>
                  <button
                    className="delete-button"
                    onClick={() => handleDelete(expense.id)}
                    aria-label={`Delete ${expense.description}`}
                  >
                    Delete
                  </button>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>
    </main>
  );
}