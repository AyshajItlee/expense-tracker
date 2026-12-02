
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

  const [filter, setFilter] = useState("All");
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
    }
  }

  // Add an expense
  async function handleAddExpense(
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

    const { data, error } = await supabase
      .from("expenses")
      .insert({
        user_id: user.id,
        description: description.trim(),
        amount: parsedAmount,
        category,
        expense_date: expenseDate,
      })
      .select()
      .single();

    if (error) {
      setError(error.message);
    } else {
      setExpenses((previous) => [
        data as Expense,
        ...previous,
      ]);

      setDescription("");
      setAmount("");
      setCategory("Food");
      setExpenseDate(getToday());

      setNotice("Expense added successfully!");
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
    }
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

  const filteredExpenses = useMemo(
    () => filter === "All"
      ? expenses
      : expenses.filter(
          (expense) => expense.category === filter
        ),
    [expenses, filter]
  );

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
            <label>Email</label>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="Enter your email"
              required
            />

            <label>Password</label>
            <input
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

      {error && <p className="error">{error}</p>}
      {notice && <p className="success">{notice}</p>}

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
      </section>

      <section className="panel">
        <h2>Add an Expense</h2>

        <form onSubmit={handleAddExpense}>
          <label>Description</label>
          <input
            type="text"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="e.g. Grocery shopping"
            maxLength={200}
            required
          />

          <label>Amount ($)</label>
          <input
            type="number"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            placeholder="0.00"
            min="0.01"
            step="0.01"
            required
          />

          <label>Category</label>
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value)}
          >
            {categories.map((item) => (
              <option key={item} value={item}>
                {item}
              </option>
            ))}
          </select>

          <label>Expense Date</label>
          <input
            type="date"
            value={expenseDate}
            onChange={(e) => setExpenseDate(e.target.value)}
            max={getToday()}
            required
          />

          <button type="submit" disabled={saving}>
            {saving ? "Saving..." : "Add Expense"}
          </button>
        </form>
      </section>

      <section className="panel">
        <div className="expense-heading">
          <h2>Expense History</h2>

          <select
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
          >
            <option value="All">All Categories</option>
            {categories.map((item) => (
              <option key={item} value={item}>
                {item}
              </option>
            ))}
          </select>
        </div>

        {loading ? (
          <p>Loading expenses...</p>
        ) : filteredExpenses.length === 0 ? (
          <p>No expenses found. Add your first expense!</p>
        ) : (
          <div className="expense-list">
            {filteredExpenses.map((expense) => (
              <article className="expense-item" key={expense.id}>
                <div>
                  <strong>{expense.description}</strong>
                  <p>
                    {expense.category} · {expense.expense_date}
                  </p>
                </div>

                <div className="expense-actions">
                  <strong>{money(Number(expense.amount))}</strong>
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
