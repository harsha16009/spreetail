"use client";

import { useState, useEffect } from "react";
import { useUser } from "./context/UserContext";
import ImportReview from "./components/ImportReview";

interface Balance {
  userId: string;
  userName: string;
  totalPaid: number;
  totalOwed: number;
  netBalance: number;
}

interface Transfer {
  fromId: string;
  fromName: string;
  toId: string;
  toName: string;
  amount: number;
}

interface LedgerItem {
  id: string;
  date: string;
  description: string;
  type: "PAID_EXPENSE" | "OWED_SPLIT" | "PAYMENT_SENT" | "PAYMENT_RECV";
  amount: number;
  totalAmount?: number;
  payerName: string;
  payeeName?: string;
}

interface Expense {
  id: string;
  description: string;
  amount: number;
  currency: string;
  date: string;
  paidBy: { id: string; name: string };
  splits: Array<{
    id: string;
    userId: string;
    amountOwed: number;
    user: { id: string; name: string };
  }>;
}

interface Payment {
  id: string;
  amount: number;
  currency: string;
  date: string;
  payer: { id: string; name: string };
  payee: { id: string; name: string };
}

export default function Dashboard() {
  const { users, currentUser } = useUser();

  // Data states
  const [balances, setBalances] = useState<Balance[]>([]);
  const [transfers, setTransfers] = useState<Transfer[]>([]);
  const [ledgers, setLedgers] = useState<Record<string, LedgerItem[]>>({});
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [payments, setPayments] = useState<Payment[]>([]);

  // UI state
  const [loading, setLoading] = useState(true);
  const [activeLedgerUserId, setActiveLedgerUserId] = useState<string | null>(null);
  const [formTab, setFormTab] = useState<"expense" | "payment">("expense");
  
  // CSV Import state
  const [importFile, setImportFile] = useState<File | null>(null);
  const [importing, setImporting] = useState(false);
  const [previewData, setPreviewData] = useState<{
    filename: string;
    previewRows: any[];
    users: any[];
  } | null>(null);

  // Manual Form state
  const [expenseDesc, setExpenseDesc] = useState("");
  const [expenseAmount, setExpenseAmount] = useState("");
  const [expensePayerId, setExpensePayerId] = useState("");
  const [expenseDate, setExpenseDate] = useState("");
  const [expenseSplitType, setExpenseSplitType] = useState<"EQUAL" | "EXACT">("EQUAL");
  const [customSplits, setCustomSplits] = useState<Record<string, string>>({}); // userId -> amount

  const [paymentPayerId, setPaymentPayerId] = useState("");
  const [paymentPayeeId, setPaymentPayeeId] = useState("");
  const [paymentAmount, setPaymentAmount] = useState("");
  const [paymentDate, setPaymentDate] = useState("");

  const [formError, setFormError] = useState<string | null>(null);

  // Load dashboard data
  const loadData = async () => {
    try {
      setLoading(true);
      const balRes = await fetch("/api/balances");
      const balData = await balRes.json();
      setBalances(balData.balances || []);
      setTransfers(balData.transfers || []);
      setLedgers(balData.ledgers || {});

      const expRes = await fetch("/api/expenses");
      const expData = await expRes.json();
      setExpenses(expData.expenses || []);
      setPayments(expData.payments || []);
    } catch (error) {
      console.error("Error loading dashboard data:", error);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [users]);

  // Set default values for forms once users load
  useEffect(() => {
    if (users.length > 0) {
      setExpensePayerId(currentUser?.id || users[0].id);
      setPaymentPayerId(users[0].id);
      setPaymentPayeeId(users[1]?.id || users[0].id);
      setExpenseDate(new Date().toISOString().split("T")[0]);
      setPaymentDate(new Date().toISOString().split("T")[0]);
    }
  }, [users, currentUser]);

  // Sync custom splits input fields when users list changes
  useEffect(() => {
    const initialSplits: Record<string, string> = {};
    users.forEach((u) => {
      initialSplits[u.id] = "";
    });
    setCustomSplits(initialSplits);
  }, [users]);

  // Handle CSV Selection & Preview
  const handleCSVImport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!importFile) return;
    setImporting(true);
    setFormError(null);

    const formData = new FormData();
    formData.append("file", importFile);
    formData.append("action", "preview");

    try {
      const res = await fetch("/api/import", {
        method: "POST",
        body: formData,
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to preview CSV");
      }
      setPreviewData(data);
    } catch (err: any) {
      setFormError(err.message || "Failed to read CSV.");
    } finally {
      setImporting(false);
    }
  };

  // Handle Manual Expense Creation
  const handleCreateExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (!expenseDesc || !expenseAmount || !expensePayerId) {
      setFormError("Please fill in all required fields.");
      return;
    }

    const total = parseFloat(expenseAmount);
    if (isNaN(total) || total <= 0) {
      setFormError("Please enter a valid amount.");
      return;
    }

    let splits = [];
    if (expenseSplitType === "EQUAL") {
      const splitAmount = total / users.length;
      splits = users.map((u) => ({
        userId: u.id,
        amountOwed: splitAmount,
      }));
    } else {
      // EXACT Split
      let sum = 0;
      for (const u of users) {
        const amt = parseFloat(customSplits[u.id] || "0");
        sum += amt;
        splits.push({
          userId: u.id,
          amountOwed: amt,
          exactAmount: amt,
        });
      }

      if (Math.abs(sum - total) > 0.01) {
        setFormError(`Exact split total (${sum.toFixed(2)}) must equal expense total (${total.toFixed(2)}).`);
        return;
      }
    }

    try {
      const res = await fetch("/api/expenses", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type: "EXPENSE",
          paidById: expensePayerId,
          description: expenseDesc,
          amount: total,
          currency: "INR",
          date: expenseDate,
          splitType: expenseSplitType,
          splits,
        }),
      });

      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || "Failed to save expense");
      }

      // Reset Form & reload
      setExpenseDesc("");
      setExpenseAmount("");
      loadData();
    } catch (err: any) {
      setFormError(err.message || "Failed to save expense.");
    }
  };

  // Handle Manual Payment (Settlement) Creation
  const handleCreatePayment = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (!paymentPayerId || !paymentPayeeId || !paymentAmount) {
      setFormError("Please fill in all fields.");
      return;
    }

    if (paymentPayerId === paymentPayeeId) {
      setFormError("Payer and Payee cannot be the same person.");
      return;
    }

    const total = parseFloat(paymentAmount);
    if (isNaN(total) || total <= 0) {
      setFormError("Please enter a valid amount.");
      return;
    }

    try {
      const res = await fetch("/api/expenses", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type: "PAYMENT",
          payerId: paymentPayerId,
          payeeId: paymentPayeeId,
          amount: total,
          currency: "INR",
          date: paymentDate,
        }),
      });

      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || "Failed to save payment");
      }

      setPaymentAmount("");
      loadData();
    } catch (err: any) {
      setFormError(err.message || "Failed to save settlement.");
    }
  };

  // Quick Resolve: Auto-fill payment form from Aisha's simplified debt transfers
  const handleQuickResolve = (transfer: Transfer) => {
    setFormTab("payment");
    setPaymentPayerId(transfer.fromId);
    setPaymentPayeeId(transfer.toId);
    setPaymentAmount(transfer.amount.toString());
    const el = document.getElementById("form-card");
    if (el) el.scrollIntoView({ behavior: "smooth" });
  };

  // Delete Expense or Payment
  const handleDelete = async (id: string, type: "EXPENSE" | "PAYMENT") => {
    if (!confirm(`Are you sure you want to delete this ${type.toLowerCase()}?`)) return;
    try {
      const res = await fetch(`/api/expenses?id=${id}&type=${type}`, {
        method: "DELETE",
      });
      if (!res.ok) {
        throw new Error("Failed to delete record");
      }
      loadData();
    } catch (err: any) {
      alert(err.message);
    }
  };

  // Active ledger user object
  const activeLedgerUser = users.find((u) => u.id === activeLedgerUserId);
  const activeLedgerItems = activeLedgerUserId ? ledgers[activeLedgerUserId] || [] : [];
  const activeBalance = activeLedgerUserId
    ? balances.find((b) => b.userId === activeLedgerUserId)
    : null;

  return (
    <div className="space-y-8 pb-12">
      {/* Overview stats header */}
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 bg-gradient-to-r from-indigo-900 to-slate-900 p-6 md:p-8 rounded-3xl text-white shadow-xl shadow-indigo-950/20 border border-slate-800">
        <div className="space-y-1">
          <h2 className="text-2xl md:text-3xl font-extrabold tracking-tight">SplitEase Dashboard</h2>
          <p className="text-indigo-200/80 text-sm font-medium">
            Shared expense calculations for the Flatmates group.
          </p>
        </div>
        <div className="flex gap-4">
          <div className="px-4 py-2 bg-white/10 backdrop-blur-md rounded-2xl border border-white/10 text-center min-w-[100px]">
            <div className="text-xs text-indigo-200 font-semibold uppercase">Total Spending</div>
            <div className="text-lg font-bold">
              ₹{expenses.reduce((sum, e) => sum + e.amount, 0).toLocaleString("en-IN")}
            </div>
          </div>
          <div className="px-4 py-2 bg-white/10 backdrop-blur-md rounded-2xl border border-white/10 text-center min-w-[100px]">
            <div className="text-xs text-indigo-200 font-semibold uppercase">Active Members</div>
            <div className="text-lg font-bold">{users.length}</div>
          </div>
        </div>
      </div>

      {loading ? (
        <div className="flex justify-center items-center py-20">
          <div className="w-10 h-10 border-4 border-indigo-600 border-t-transparent rounded-full animate-spin"></div>
        </div>
      ) : (
        <>
          {/* Roommate balances section */}
          <div className="space-y-4">
            <div className="flex justify-between items-center">
              <h3 className="text-lg font-bold text-gray-800">Roommate Ledger Balance Summary</h3>
              <span className="text-xs text-gray-500 font-medium">Click on any member to view details</span>
            </div>
            
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {balances.map((bal) => {
                const isPositive = bal.netBalance >= 0.01;
                const isNegative = bal.netBalance <= -0.01;
                const formattedBalance = bal.netBalance.toFixed(2);
                
                // Fetch member status notes (Meera left, Sam joined mid-April)
                let dateNote = "";
                if (bal.userName === "Meera") dateNote = "Left end of March";
                else if (bal.userName === "Sam") dateNote = "Joined mid-April";
                else if (bal.userName === "Dev") dateNote = "Joined for trip";

                return (
                  <div
                    key={bal.userId}
                    onClick={() => setActiveLedgerUserId(bal.userId)}
                    className="p-5 bg-white rounded-2xl shadow-sm border border-gray-100 hover:border-indigo-400 hover:shadow-md transition-all cursor-pointer flex flex-col justify-between group"
                  >
                    <div className="flex justify-between items-start">
                      <div>
                        <div className="font-bold text-gray-800 text-base flex items-center gap-2">
                          {bal.userName}
                          {dateNote && (
                            <span className="text-[10px] px-1.5 py-0.5 bg-gray-100 text-gray-500 rounded font-semibold">
                              {dateNote}
                            </span>
                          )}
                        </div>
                        <div className="text-xs text-gray-500 mt-0.5">
                          Paid: ₹{bal.totalPaid.toLocaleString("en-IN")} • Owed: ₹{bal.totalOwed.toLocaleString("en-IN")}
                        </div>
                      </div>
                      <span className="text-xs font-semibold text-indigo-600 opacity-0 group-hover:opacity-100 transition-opacity">
                        View Details →
                      </span>
                    </div>

                    <div className="mt-4 flex items-baseline justify-between">
                      <span className="text-xs text-gray-500 font-medium">Net Status:</span>
                      <span
                        className={`text-lg font-extrabold ${
                          isPositive
                            ? "text-emerald-600"
                            : isNegative
                            ? "text-rose-600"
                            : "text-gray-500"
                        }`}
                      >
                        {isPositive ? "+" : ""}
                        ₹{formattedBalance}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            
            {/* LEFT COLUMN: Transfers, Forms & Import (7 cols) */}
            <div className="lg:col-span-7 space-y-8">
              
              {/* Aisha's Simplified Transfers */}
              <div className="p-6 bg-white rounded-2xl shadow-sm border border-gray-100 space-y-4">
                <h3 className="text-lg font-bold text-gray-800 flex items-center gap-2">
                  <span>Aisha's Settlement Summary</span>
                  <span className="text-xs font-normal text-gray-500">(Debt Simplification Active)</span>
                </h3>
                
                {transfers.length === 0 ? (
                  <div className="p-4 bg-gray-50 text-gray-500 text-center rounded-xl text-sm font-medium">
                    🎉 All balances are settled! No payments required.
                  </div>
                ) : (
                  <div className="space-y-3">
                    {transfers.map((t, idx) => (
                      <div
                        key={idx}
                        className="flex items-center justify-between p-3.5 bg-indigo-50/40 rounded-xl border border-indigo-100/50"
                      >
                        <div className="flex items-center gap-3">
                          <span className="font-bold text-gray-800 text-sm">{t.fromName}</span>
                          <span className="text-xs text-indigo-500 font-medium">pays</span>
                          <span className="font-bold text-gray-800 text-sm">{t.toName}</span>
                        </div>
                        <div className="flex items-center gap-3">
                          <span className="font-extrabold text-indigo-700 text-sm">
                            ₹{t.amount.toLocaleString("en-IN")}
                          </span>
                          <button
                            onClick={() => handleQuickResolve(t)}
                            className="px-2.5 py-1 bg-white hover:bg-indigo-50 text-indigo-600 border border-indigo-200 rounded-lg text-xs font-bold transition-all shadow-sm"
                          >
                            Record Payment
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Form Card (Manual add) */}
              <div id="form-card" className="p-6 bg-white rounded-2xl shadow-sm border border-gray-100 space-y-4">
                <div className="flex border-b border-gray-100 pb-2 gap-4">
                  <button
                    onClick={() => {
                      setFormTab("expense");
                      setFormError(null);
                    }}
                    className={`text-sm font-bold pb-2 transition-all border-b-2 px-1 ${
                      formTab === "expense"
                        ? "text-indigo-600 border-indigo-600"
                        : "text-gray-400 border-transparent hover:text-gray-600"
                    }`}
                  >
                    Add Manual Expense
                  </button>
                  <button
                    onClick={() => {
                      setFormTab("payment");
                      setFormError(null);
                    }}
                    className={`text-sm font-bold pb-2 transition-all border-b-2 px-1 ${
                      formTab === "payment"
                        ? "text-indigo-600 border-indigo-600"
                        : "text-gray-400 border-transparent hover:text-gray-600"
                    }`}
                  >
                    Record Payment Settlement
                  </button>
                </div>

                {formError && (
                  <div className="p-3 bg-red-50 text-red-700 rounded-lg text-xs font-semibold border border-red-100">
                    ⚠️ {formError}
                  </div>
                )}

                {formTab === "expense" ? (
                  <form onSubmit={handleCreateExpense} className="space-y-4">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div className="space-y-1">
                        <label className="text-xs font-bold text-gray-500">Payer (Who Paid)</label>
                        <select
                          value={expensePayerId}
                          onChange={(e) => setExpensePayerId(e.target.value)}
                          className="w-full px-3 py-2 border border-gray-200 rounded-xl text-sm bg-white"
                        >
                          {users.map((u) => (
                            <option key={u.id} value={u.id}>
                              {u.name}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="space-y-1">
                        <label className="text-xs font-bold text-gray-500">Date</label>
                        <input
                          type="date"
                          value={expenseDate}
                          onChange={(e) => setExpenseDate(e.target.value)}
                          className="w-full px-3 py-2 border border-gray-200 rounded-xl text-sm bg-white"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                      <div className="sm:col-span-2 space-y-1">
                        <label className="text-xs font-bold text-gray-500">Description</label>
                        <input
                          type="text"
                          placeholder="e.g. Electric bill, Uber"
                          value={expenseDesc}
                          onChange={(e) => setExpenseDesc(e.target.value)}
                          className="w-full px-3 py-2 border border-gray-200 rounded-xl text-sm outline-none focus:border-indigo-500"
                        />
                      </div>
                      <div className="space-y-1">
                        <label className="text-xs font-bold text-gray-500">Amount (INR)</label>
                        <input
                          type="number"
                          placeholder="0.00"
                          value={expenseAmount}
                          onChange={(e) => setExpenseAmount(e.target.value)}
                          className="w-full px-3 py-2 border border-gray-200 rounded-xl text-sm outline-none focus:border-indigo-500 font-semibold"
                        />
                      </div>
                    </div>

                    {/* Split Type Selector */}
                    <div className="space-y-2">
                      <label className="text-xs font-bold text-gray-500 block">Split type</label>
                      <div className="flex gap-4">
                        <label className="inline-flex items-center gap-2 text-sm font-medium text-gray-700 cursor-pointer">
                          <input
                            type="radio"
                            name="splitType"
                            checked={expenseSplitType === "EQUAL"}
                            onChange={() => setExpenseSplitType("EQUAL")}
                            className="text-indigo-600 focus:ring-indigo-500"
                          />
                          Split Equally among all active members
                        </label>
                        <label className="inline-flex items-center gap-2 text-sm font-medium text-gray-700 cursor-pointer">
                          <input
                            type="radio"
                            name="splitType"
                            checked={expenseSplitType === "EXACT"}
                            onChange={() => setExpenseSplitType("EXACT")}
                            className="text-indigo-600 focus:ring-indigo-500"
                          />
                          Split Exactly (Specify amounts)
                        </label>
                      </div>
                    </div>

                    {/* Exact split values fields */}
                    {expenseSplitType === "EXACT" && (
                      <div className="p-4 bg-gray-50 rounded-xl space-y-3 border border-gray-100">
                        <span className="text-xs font-bold text-gray-500 block mb-1">
                          Specify amount for each person:
                        </span>
                        <div className="grid grid-cols-2 gap-3">
                          {users.map((u) => (
                            <div key={u.id} className="flex items-center justify-between gap-2 bg-white px-3 py-1.5 rounded-lg border border-gray-150">
                              <span className="text-xs font-semibold text-gray-700">{u.name}</span>
                              <div className="flex items-center gap-1">
                                <span className="text-xs text-gray-400">₹</span>
                                <input
                                  type="number"
                                  placeholder="0"
                                  value={customSplits[u.id] || ""}
                                  onChange={(e) => {
                                    const val = e.target.value;
                                    setCustomSplits((prev) => ({ ...prev, [u.id]: val }));
                                  }}
                                  className="w-16 px-1 border-b border-gray-200 outline-none text-right text-xs font-bold focus:border-indigo-500"
                                />
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    <button
                      type="submit"
                      className="w-full py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-sm font-bold shadow-md shadow-indigo-600/10 transition-colors"
                    >
                      Add Expense
                    </button>
                  </form>
                ) : (
                  <form onSubmit={handleCreatePayment} className="space-y-4">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div className="space-y-1">
                        <label className="text-xs font-bold text-gray-500">Payer (Who Paid)</label>
                        <select
                          value={paymentPayerId}
                          onChange={(e) => setPaymentPayerId(e.target.value)}
                          className="w-full px-3 py-2 border border-gray-200 rounded-xl text-sm bg-white"
                        >
                          {users.map((u) => (
                            <option key={u.id} value={u.id}>
                              {u.name}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="space-y-1">
                        <label className="text-xs font-bold text-gray-500">Payee (Recipient)</label>
                        <select
                          value={paymentPayeeId}
                          onChange={(e) => setPaymentPayeeId(e.target.value)}
                          className="w-full px-3 py-2 border border-gray-200 rounded-xl text-sm bg-white"
                        >
                          {users.map((u) => (
                            <option key={u.id} value={u.id}>
                              {u.name}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div className="space-y-1">
                        <label className="text-xs font-bold text-gray-500">Amount (INR)</label>
                        <input
                          type="number"
                          placeholder="0.00"
                          value={paymentAmount}
                          onChange={(e) => setPaymentAmount(e.target.value)}
                          className="w-full px-3 py-2 border border-gray-200 rounded-xl text-sm outline-none focus:border-indigo-500 font-bold"
                        />
                      </div>
                      <div className="space-y-1">
                        <label className="text-xs font-bold text-gray-500">Date</label>
                        <input
                          type="date"
                          value={paymentDate}
                          onChange={(e) => setPaymentDate(e.target.value)}
                          className="w-full px-3 py-2 border border-gray-200 rounded-xl text-sm bg-white"
                        />
                      </div>
                    </div>

                    <button
                      type="submit"
                      className="w-full py-2.5 bg-green-600 hover:bg-green-700 text-white rounded-xl text-sm font-bold shadow-md shadow-green-600/10 transition-colors"
                    >
                      Record Settlement
                    </button>
                  </form>
                )}
              </div>

              {/* CSV Import Zone */}
              <div className="p-6 bg-white rounded-2xl shadow-sm border border-gray-100 space-y-4">
                <h3 className="text-lg font-bold text-gray-800">Direct Ingestion (CSV Import)</h3>
                <p className="text-xs text-gray-500 leading-relaxed">
                  Ingest `expenses_export.csv` directly. Our system will analyze the sheet, detect the 12 deliberate data anomalies, and present a wizard to customize corrections.
                </p>

                <form onSubmit={handleCSVImport} className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center">
                  <input
                    type="file"
                    accept=".csv"
                    onChange={(e) => setImportFile(e.target.files?.[0] || null)}
                    className="block w-full text-xs text-gray-500 file:mr-4 file:py-2 file:px-4 file:rounded-xl file:border-0 file:text-xs file:font-bold file:bg-indigo-50 file:text-indigo-700 hover:file:bg-indigo-100 transition-colors"
                  />
                  <button
                    type="submit"
                    disabled={!importFile || importing}
                    className="px-6 py-2 bg-indigo-600 text-white rounded-xl text-xs font-bold hover:bg-indigo-700 disabled:opacity-50 transition-colors whitespace-nowrap"
                  >
                    {importing ? "Processing CSV..." : "Ingest & Preview"}
                  </button>
                </form>
              </div>

            </div>

            {/* RIGHT COLUMN: Transaction timeline history (5 cols) */}
            <div className="lg:col-span-5 p-6 bg-white rounded-2xl shadow-sm border border-gray-100 space-y-4">
              <h3 className="text-lg font-bold text-gray-800">Transaction Timeline</h3>

              {expenses.length === 0 && payments.length === 0 ? (
                <div className="py-12 text-center text-gray-400 text-sm font-medium">
                  No transactions yet. Create one above or import the CSV sheet.
                </div>
              ) : (
                <div className="space-y-4 max-h-[700px] overflow-y-auto pr-1">
                  {/* Merge and sort timeline list */}
                  {[
                    ...expenses.map((e) => ({ ...e, timelineType: "EXPENSE" as const })),
                    ...payments.map((p) => ({ ...p, timelineType: "PAYMENT" as const }))
                  ]
                    .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())
                    .map((item) => {
                      const isExpense = item.timelineType === "EXPENSE";

                      return (
                        <div
                          key={item.id}
                          className="p-3 bg-gray-50 rounded-xl border border-gray-150 flex items-start justify-between gap-3 group relative"
                        >
                          <div className="space-y-1">
                            <div className="flex items-center gap-1.5">
                              <span className={`w-2 h-2 rounded-full ${isExpense ? 'bg-indigo-500' : 'bg-green-500'}`}></span>
                              <span className="font-bold text-gray-800 text-xs">
                                {isExpense ? (item as Expense).description : "Settlement Settlement"}
                              </span>
                            </div>
                            <div className="text-[11px] text-gray-500">
                              {item.date.split("T")[0]} • Paid by{" "}
                              <span className="font-bold text-gray-600">
                                {isExpense ? (item as Expense).paidBy.name : (item as Payment).payer.name}
                              </span>
                            </div>
                            {!isExpense && (
                              <div className="text-[10px] text-green-700 bg-green-50 px-1.5 py-0.5 rounded inline-block font-semibold">
                                Settled to: {(item as Payment).payee.name}
                              </div>
                            )}
                          </div>
                          
                          <div className="flex items-center gap-3">
                            <span className={`text-xs font-bold ${isExpense ? 'text-gray-800' : 'text-green-700'}`}>
                              ₹{item.amount.toLocaleString("en-IN")}
                            </span>
                            <button
                              onClick={() => handleDelete(item.id, item.timelineType)}
                              className="text-gray-300 hover:text-red-600 text-xs font-bold transition-colors"
                              title="Delete Transaction"
                            >
                              ✕
                            </button>
                          </div>
                        </div>
                      );
                    })}
                </div>
              )}
            </div>

          </div>

          {/* Rohan's Ledger Detailed Modal Drawer (Clicking on users opens this) */}
          {activeLedgerUserId && activeLedgerUser && (
            <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex justify-end">
              <div className="bg-white w-full max-w-lg h-full shadow-2xl flex flex-col animate-slide-in p-6 overflow-hidden">
                
                {/* Header */}
                <div className="flex justify-between items-start pb-4 border-b border-gray-100">
                  <div>
                    <h3 className="text-xl font-extrabold text-gray-800">{activeLedgerUser.name}'s Ledger</h3>
                    <p className="text-xs text-gray-500 mt-1">
                      Full breakdown of split expense shares and settlements.
                    </p>
                  </div>
                  <button
                    onClick={() => setActiveLedgerUserId(null)}
                    className="p-1.5 text-gray-400 hover:text-gray-600 hover:bg-gray-100 rounded-full"
                  >
                    ✕
                  </button>
                </div>

                {/* Stat summary */}
                {activeBalance && (
                  <div className="my-4 p-4 bg-indigo-50/50 rounded-2xl flex justify-between items-center border border-indigo-100/50">
                    <span className="text-xs font-bold text-indigo-900">Total Net Ledger Balance:</span>
                    <span
                      className={`text-base font-extrabold ${
                        activeBalance.netBalance >= 0.01
                          ? "text-emerald-600"
                          : activeBalance.netBalance <= -0.01
                          ? "text-rose-600"
                          : "text-gray-500"
                      }`}
                    >
                      {activeBalance.netBalance >= 0.01 ? "+" : ""}
                      ₹{activeBalance.netBalance.toFixed(2)}
                    </span>
                  </div>
                )}

                {/* Ledger Itemization list */}
                <div className="flex-1 overflow-y-auto space-y-3 pr-1">
                  {activeLedgerItems.length === 0 ? (
                    <div className="py-20 text-center text-gray-400 text-sm">
                      No ledger history found.
                    </div>
                  ) : (
                    activeLedgerItems.map((item) => {
                      const isCredit = item.amount > 0;
                      let typeLabel = "";
                      let typeBg = "";

                      switch (item.type) {
                        case "PAID_EXPENSE":
                          typeLabel = "Paid Full Cost";
                          typeBg = "bg-indigo-50 text-indigo-700 border-indigo-150";
                          break;
                        case "OWED_SPLIT":
                          typeLabel = "Owed split share";
                          typeBg = "bg-rose-50 text-rose-700 border-rose-150";
                          break;
                        case "PAYMENT_SENT":
                          typeLabel = "Settlement payment sent";
                          typeBg = "bg-emerald-50 text-emerald-700 border-emerald-150";
                          break;
                        case "PAYMENT_RECV":
                          typeLabel = "Settlement payment received";
                          typeBg = "bg-amber-50 text-amber-700 border-amber-150";
                          break;
                      }

                      return (
                        <div
                          key={item.id}
                          className="p-3 bg-white rounded-xl border border-gray-150 flex justify-between items-center gap-2"
                        >
                          <div className="space-y-1">
                            <div className="text-xs font-bold text-gray-800">{item.description}</div>
                            <div className="text-[10px] text-gray-500">{item.date} • Payer: {item.payerName}</div>
                            <div className={`inline-block text-[9px] px-1.5 py-0.5 rounded border font-semibold ${typeBg}`}>
                              {typeLabel}
                            </div>
                          </div>

                          <div className="text-right">
                            <span
                              className={`text-xs font-bold ${
                                isCredit ? "text-emerald-600" : "text-rose-600"
                              }`}
                            >
                              {isCredit ? "+" : ""}
                              ₹{item.amount.toFixed(2)}
                            </span>
                            {item.totalAmount && (
                              <div className="text-[9px] text-gray-400 mt-0.5">
                                Total: ₹{item.totalAmount}
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>

                {/* Footer */}
                <div className="mt-4 pt-4 border-t border-gray-100">
                  <button
                    onClick={() => setActiveLedgerUserId(null)}
                    className="w-full py-2 bg-gray-100 hover:bg-gray-250 text-gray-800 rounded-xl text-xs font-bold transition-all"
                  >
                    Close Drawer
                  </button>
                </div>

              </div>
            </div>
          )}

          {/* ImportReview Modal */}
          {previewData && (
            <ImportReview
              filename={previewData.filename}
              initialRows={previewData.previewRows}
              users={previewData.users}
              onConfirm={() => {
                setPreviewData(null);
                setImportFile(null);
                loadData();
              }}
              onClose={() => setPreviewData(null)}
            />
          )}
        </>
      )}
    </div>
  );
}
