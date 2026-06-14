"use client";

import { useState } from "react";

interface User {
  id: string;
  name: string;
}

interface Anomaly {
  type: "INFO" | "WARNING" | "ERROR";
  code: string;
  message: string;
}

interface PreviewRow {
  index: number;
  original: {
    date: string;
    description: string;
    paid_by: string;
    amount: string;
    currency: string;
    split_type: string;
    members: string;
    notes: string;
  };
  anomalies: Anomaly[];
  suggestedAction: string;
  resolution: {
    action: string;
    amount: number;
    currency: string;
    paidById: string;
    payerName: string;
    excludeMembers: string[];
    shouldSkip: boolean;
    isPayment: boolean;
  };
}

interface ImportReviewProps {
  filename: string;
  initialRows: PreviewRow[];
  users: User[];
  onConfirm: () => void;
  onClose: () => void;
}

export default function ImportReview({
  filename,
  initialRows,
  users,
  onConfirm,
  onClose,
}: ImportReviewProps) {
  const [rows, setRows] = useState<PreviewRow[]>(
    initialRows.map((r) => JSON.parse(JSON.stringify(r))) // deep copy
  );
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  // General exchange rate helper
  const [usdRate, setUsdRate] = useState<number>(83);

  const handleActionChange = (index: number, action: string) => {
    setRows((prev) =>
      prev.map((r) => {
        if (r.index !== index) return r;
        return {
          ...r,
          resolution: {
            ...r.resolution,
            action: action,
            shouldSkip: action === "SKIP",
          },
        };
      })
    );
  };

  const handlePayerChange = (index: number, payerId: string) => {
    const user = users.find((u) => u.id === payerId);
    setRows((prev) =>
      prev.map((r) => {
        if (r.index !== index) return r;
        return {
          ...r,
          resolution: {
            ...r.resolution,
            paidById: payerId,
            payerName: user ? user.name : "",
          },
        };
      })
    );
  };

  const handleAmountChange = (index: number, val: string) => {
    const num = parseFloat(val) || 0;
    setRows((prev) =>
      prev.map((r) => {
        if (r.index !== index) return r;
        return {
          ...r,
          resolution: {
            ...r.resolution,
            amount: num,
          },
        };
      })
    );
  };

  const handleToggleExclude = (index: number, userName: string) => {
    setRows((prev) =>
      prev.map((r) => {
        if (r.index !== index) return r;
        const currentExcludes = r.resolution.excludeMembers || [];
        const nextExcludes = currentExcludes.includes(userName)
          ? currentExcludes.filter((n) => n !== userName)
          : [...currentExcludes, userName];
        return {
          ...r,
          resolution: {
            ...r.resolution,
            excludeMembers: nextExcludes,
          },
        };
      })
    );
  };

  const applyUsdRate = (rate: number) => {
    setRows((prev) =>
      prev.map((r) => {
        if (r.original.currency === "USD" && r.resolution.action === "IMPORT_EXPENSE") {
          const originalAmount = parseFloat(r.original.amount) || 0;
          return {
            ...r,
            resolution: {
              ...r.resolution,
              amount: Number((originalAmount * rate).toFixed(2)),
            },
          };
        }
        return r;
      })
    );
  };

  const handleSubmit = async () => {
    setSubmitting(true);
    setError(null);
    setSuccess(null);

    // Validate that all non-skipped rows have a payer
    const invalidRow = rows.find(
      (r) => r.resolution.action !== "SKIP" && !r.resolution.paidById
    );
    if (invalidRow) {
      setError(
        `Row ${invalidRow.index + 1} (${
          invalidRow.original.description
        }) is missing a valid payer.`
      );
      setSubmitting(false);
      return;
    }

    try {
      const res = await fetch("/api/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "confirm",
          filename,
          resolvedRows: rows,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to confirm import");
      }

      setSuccess(
        `Import completed! Imported: ${data.importedCount} Expenses, ${data.paymentCount} Payments. Skipped: ${data.skippedCount} rows.`
      );
      setTimeout(() => {
        onConfirm();
      }, 2000);
    } catch (err: any) {
      setError(err.message || "An unexpected error occurred.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex justify-center items-center p-4 overflow-y-auto">
      <div className="bg-white rounded-2xl shadow-xl w-full max-w-6xl max-h-[90vh] flex flex-col overflow-hidden border border-gray-100">
        
        {/* Header */}
        <div className="px-6 py-4 border-b border-gray-100 flex justify-between items-center bg-gray-50">
          <div>
            <h3 className="text-lg font-bold text-gray-900">Review & Resolve Anomaly Logs</h3>
            <p className="text-sm text-gray-500">File: {filename}</p>
          </div>
          <button
            onClick={onClose}
            className="text-gray-400 hover:text-gray-600 transition-colors p-1.5 hover:bg-gray-150 rounded-full"
          >
            ✕
          </button>
        </div>

        {/* Global Controls */}
        <div className="p-4 bg-indigo-50 border-b border-indigo-100/50 flex flex-wrap gap-4 items-center justify-between">
          <div className="flex items-center gap-3">
            <span className="text-sm font-semibold text-indigo-900">Configure USD rate:</span>
            <input
              type="number"
              value={usdRate}
              onChange={(e) => {
                const r = parseFloat(e.target.value) || 1;
                setUsdRate(r);
                applyUsdRate(r);
              }}
              className="w-20 px-2 py-1 bg-white border border-indigo-200 rounded-md text-sm text-center outline-none focus:ring-1 focus:ring-indigo-500 font-medium"
            />
            <span className="text-xs text-indigo-700">Modifying this will update all USD row conversions</span>
          </div>
          <div className="text-xs text-indigo-700 font-medium">
            Review decisions below to fulfill Meera's duplicate cleanup request and other flatmates' policies.
          </div>
        </div>

        {/* Table/Content Area */}
        <div className="flex-1 overflow-y-auto p-6 space-y-4">
          {error && (
            <div className="p-4 bg-red-50 text-red-800 rounded-lg text-sm font-semibold border border-red-150">
              ⚠️ {error}
            </div>
          )}
          {success && (
            <div className="p-4 bg-green-50 text-green-800 rounded-lg text-sm font-semibold border border-green-150">
              ✅ {success}
            </div>
          )}

          <div className="border border-gray-150 rounded-xl overflow-hidden">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-gray-50 text-xs font-semibold text-gray-500 border-b border-gray-150 uppercase tracking-wider">
                  <th className="px-4 py-3 w-12 text-center">Row</th>
                  <th className="px-4 py-3">Expense Date & Details</th>
                  <th className="px-4 py-3">Payer (Who Paid)</th>
                  <th className="px-4 py-3">Original CSV Fields</th>
                  <th className="px-4 py-3">Import Action & Splits</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100 text-sm">
                {rows.map((row, idx) => {
                  const hasErrors = row.anomalies.some((a) => a.type === "ERROR");
                  const hasWarnings = row.anomalies.some((a) => a.type === "WARNING");
                  const isSkipped = row.resolution.action === "SKIP";

                  let rowBg = "bg-white";
                  if (isSkipped) rowBg = "bg-gray-50 opacity-70";
                  else if (hasErrors) rowBg = "bg-red-50/20";
                  else if (hasWarnings) rowBg = "bg-amber-50/20";

                  return (
                    <tr key={row.index} className={`${rowBg} transition-colors hover:bg-gray-50/30`}>
                      {/* Row Index */}
                      <td className="px-4 py-4 align-top text-center text-xs font-bold text-gray-400">
                        {row.index + 1}
                      </td>

                      {/* Date & Details */}
                      <td className="px-4 py-4 align-top space-y-1">
                        <div className="font-semibold text-gray-900">{row.original.description}</div>
                        <div className="text-xs text-gray-500 font-medium">Date: {row.original.date}</div>
                        
                        {/* Anomalies Output */}
                        {row.anomalies.length > 0 && (
                          <div className="mt-2 space-y-1">
                            {row.anomalies.map((anom, aIdx) => (
                              <div
                                key={aIdx}
                                className={`text-xs px-2.5 py-1 rounded-md border inline-flex items-center gap-1.5 font-medium ${
                                  anom.type === "ERROR"
                                    ? "bg-red-50 text-red-700 border-red-150"
                                    : anom.type === "WARNING"
                                    ? "bg-amber-50 text-amber-700 border-amber-150"
                                    : "bg-blue-50 text-blue-700 border-blue-150"
                                }`}
                              >
                                <span>
                                  {anom.type === "ERROR" ? "🛑" : anom.type === "WARNING" ? "⚠️" : "ℹ️"}
                                </span>
                                <span>{anom.message}</span>
                              </div>
                            ))}
                          </div>
                        )}
                      </td>

                      {/* Payer Dropdown */}
                      <td className="px-4 py-4 align-top">
                        {isSkipped ? (
                          <span className="text-gray-400 font-medium">-</span>
                        ) : (
                          <select
                            value={row.resolution.paidById}
                            onChange={(e) => handlePayerChange(row.index, e.target.value)}
                            className="w-full px-2 py-1.5 border border-gray-200 rounded-lg text-xs font-medium outline-none bg-white focus:border-indigo-500"
                          >
                            <option value="">Select Roommate</option>
                            {users.map((u) => (
                              <option key={u.id} value={u.id}>
                                {u.name}
                              </option>
                            ))}
                          </select>
                        )}
                      </td>

                      {/* Original CSV info */}
                      <td className="px-4 py-4 align-top text-xs text-gray-500 space-y-0.5">
                        <div>
                          <strong className="text-gray-600">CSV Amount:</strong> {row.original.amount} {row.original.currency}
                        </div>
                        <div>
                          <strong className="text-gray-600">Split Type:</strong> {row.original.split_type}
                        </div>
                        <div className="max-w-[200px] truncate" title={row.original.members}>
                          <strong className="text-gray-600">CSV Members:</strong> {row.original.members}
                        </div>
                        {row.original.notes && (
                          <div className="italic text-gray-400">"{row.original.notes}"</div>
                        )}
                      </td>

                      {/* Resolution actions & splits */}
                      <td className="px-4 py-4 align-top space-y-3">
                        <div className="flex gap-2">
                          <button
                            type="button"
                            onClick={() => handleActionChange(row.index, "IMPORT_EXPENSE")}
                            disabled={hasErrors && row.suggestedAction === "SKIP"}
                            className={`px-3 py-1 rounded-md text-xs font-semibold border transition-all ${
                              row.resolution.action === "IMPORT_EXPENSE"
                                ? "bg-indigo-600 text-white border-indigo-600"
                                : "bg-white text-gray-700 border-gray-200 hover:bg-gray-50"
                            }`}
                          >
                            Expense
                          </button>
                          {row.original.split_type === "SETTLEMENT" && (
                            <button
                              type="button"
                              onClick={() => handleActionChange(row.index, "IMPORT_PAYMENT")}
                              className={`px-3 py-1 rounded-md text-xs font-semibold border transition-all ${
                                row.resolution.action === "IMPORT_PAYMENT"
                                  ? "bg-green-600 text-white border-green-600"
                                  : "bg-white text-gray-700 border-gray-200 hover:bg-gray-50"
                              }`}
                            >
                              Payment
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => handleActionChange(row.index, "SKIP")}
                            className={`px-3 py-1 rounded-md text-xs font-semibold border transition-all ${
                              row.resolution.action === "SKIP"
                                ? "bg-red-600 text-white border-red-600"
                                : "bg-white text-gray-700 border-gray-200 hover:bg-gray-50"
                            }`}
                          >
                            Skip / Exclude
                          </button>
                        </div>

                        {/* Adjust details for active rows */}
                        {!isSkipped && (
                          <div className="space-y-2 pt-1 border-t border-gray-100">
                            {/* Editable Amount */}
                            <div className="flex items-center gap-2">
                              <span className="text-xs text-gray-500 font-semibold">Final Amount:</span>
                              <input
                                type="number"
                                value={row.resolution.amount}
                                onChange={(e) => handleAmountChange(row.index, e.target.value)}
                                className="w-24 px-2 py-0.5 border border-gray-200 rounded text-xs font-semibold"
                              />
                              <span className="text-xs text-gray-600 font-bold">INR</span>
                            </div>

                            {/* Split Members Checklist */}
                            {row.resolution.action === "IMPORT_EXPENSE" && (
                              <div className="space-y-1">
                                <span className="text-xs text-gray-500 font-semibold block">Split members (uncheck to exclude):</span>
                                <div className="flex flex-wrap gap-2 pt-0.5">
                                  {users.map((u) => {
                                    const isExcluded = row.resolution.excludeMembers?.includes(u.name);
                                    return (
                                      <label
                                        key={u.id}
                                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs border font-medium cursor-pointer transition-colors ${
                                          isExcluded
                                            ? "bg-gray-50 text-gray-400 border-gray-200 line-through"
                                            : "bg-indigo-50 text-indigo-700 border-indigo-150"
                                        }`}
                                      >
                                        <input
                                          type="checkbox"
                                          checked={!isExcluded}
                                          onChange={() => handleToggleExclude(row.index, u.name)}
                                          className="sr-only"
                                        />
                                        {u.name}
                                      </label>
                                    );
                                  })}
                                </div>
                              </div>
                            )}
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-gray-100 flex justify-between items-center bg-gray-50">
          <button
            onClick={onClose}
            className="px-5 py-2 border border-gray-200 rounded-xl text-sm font-semibold hover:bg-gray-100 transition-colors"
          >
            Cancel
          </button>
          <button
            onClick={handleSubmit}
            disabled={submitting}
            className="px-6 py-2 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white rounded-xl text-sm font-semibold shadow-md shadow-indigo-600/10 transition-colors"
          >
            {submitting ? "Processing Import..." : "Approve & Confirm Import"}
          </button>
        </div>

      </div>
    </div>
  );
}
