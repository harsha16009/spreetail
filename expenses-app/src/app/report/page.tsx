"use client";

import { useState, useEffect } from "react";
import Link from "next/link";

interface Anomaly {
  id: string;
  importLogId: string;
  rowData: string;
  issueDetected: string;
  resolutionAction: string | null;
  userApproved: boolean;
  createdAt: string;
}

interface ImportLog {
  id: string;
  filename: string;
  date: string;
  status: string;
  anomalies: Anomaly[];
}

export default function ImportReportPage() {
  const [logs, setLogs] = useState<ImportLog[]>([]);
  const [selectedLogId, setSelectedLogId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const fetchReports = async () => {
    try {
      setLoading(true);
      const res = await fetch("/api/reports");
      const data = await res.json();
      setLogs(data);
      if (data.length > 0 && !selectedLogId) {
        setSelectedLogId(data[0].id);
      }
    } catch (err) {
      console.error("Failed to load reports:", err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchReports();
  }, []);

  const selectedLog = logs.find((l) => l.id === selectedLogId);

  return (
    <div className="space-y-6 pb-12">
      {/* Back button and title */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div className="space-y-1">
          <div className="text-xs font-semibold text-indigo-600 uppercase tracking-wider">
            System Log History
          </div>
          <h2 className="text-2xl font-black text-gray-800">CSV Import Anomaly Reports</h2>
        </div>
        <Link
          href="/"
          className="px-4 py-2 border border-gray-200 rounded-xl text-xs font-bold text-gray-700 hover:bg-gray-50 bg-white transition-colors"
        >
          ← Back to Dashboard
        </Link>
      </div>

      {loading ? (
        <div className="flex justify-center items-center py-20">
          <div className="w-8 h-8 border-4 border-indigo-600 border-t-transparent rounded-full animate-spin"></div>
        </div>
      ) : logs.length === 0 ? (
        <div className="p-8 text-center bg-white rounded-2xl border border-gray-150 text-gray-500 shadow-sm">
          <div className="text-3xl mb-2">📥</div>
          <p className="font-semibold text-sm">No imports recorded yet.</p>
          <p className="text-xs text-gray-400 mt-1">
            Go back to the dashboard to upload your `expenses_export.csv` sheet.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          
          {/* LEFT: Import Sessions List (4 cols) */}
          <div className="lg:col-span-4 bg-white p-4 rounded-2xl border border-gray-100 shadow-sm space-y-4">
            <h3 className="text-sm font-bold text-gray-800 uppercase tracking-wider border-b border-gray-100 pb-2">
              Import Sessions
            </h3>
            
            <div className="space-y-2">
              {logs.map((log) => {
                const isActive = log.id === selectedLogId;
                return (
                  <button
                    key={log.id}
                    onClick={() => setSelectedLogId(log.id)}
                    className={`w-full text-left p-3.5 rounded-xl border transition-all flex flex-col justify-between ${
                      isActive
                        ? "bg-indigo-600 text-white border-indigo-600 shadow-md shadow-indigo-600/10"
                        : "bg-white text-gray-700 border-gray-200 hover:bg-gray-50"
                    }`}
                  >
                    <div className="font-bold text-sm truncate">{log.filename}</div>
                    <div className={`text-[10px] mt-1.5 font-medium ${isActive ? 'text-indigo-200' : 'text-gray-400'}`}>
                      {log.date.split("T")[0]} at {log.date.split("T")[1].substring(0, 5)}
                    </div>
                    <div className="mt-3 flex justify-between items-center w-full">
                      <span className={`text-[10px] px-1.5 py-0.5 rounded font-bold uppercase ${
                        isActive
                          ? "bg-white/20 text-white"
                          : "bg-indigo-50 text-indigo-700"
                      }`}>
                        {log.anomalies.length} Issues Detected
                      </span>
                      <span className={`text-[10px] font-bold ${isActive ? 'text-white' : 'text-emerald-600'}`}>
                        {log.status}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* RIGHT: Selected Session Details & Anomaly Logs (8 cols) */}
          <div className="lg:col-span-8 bg-white p-6 rounded-2xl border border-gray-100 shadow-sm space-y-6">
            {selectedLog ? (
              <>
                <div className="border-b border-gray-100 pb-4 flex justify-between items-start">
                  <div>
                    <h3 className="font-extrabold text-gray-800 text-lg">Session Details</h3>
                    <p className="text-xs text-gray-400 mt-0.5 font-medium">Session ID: {selectedLog.id}</p>
                  </div>
                  <div className="text-right">
                    <div className="text-xs font-bold text-gray-500">Import Date</div>
                    <div className="text-sm font-semibold text-gray-800">
                      {selectedLog.date.split("T")[0]}
                    </div>
                  </div>
                </div>

                {selectedLog.anomalies.length === 0 ? (
                  <div className="p-8 text-center text-gray-400 text-sm bg-gray-50 rounded-xl">
                    ✅ No anomalies detected for this import. All rows parsed and saved successfully.
                  </div>
                ) : (
                  <div className="space-y-4">
                    <h4 className="text-xs font-extrabold text-gray-500 uppercase tracking-wider">
                      Detected Anomalies & Resolution History
                    </h4>

                    <div className="space-y-3">
                      {selectedLog.anomalies.map((anom) => {
                        const parsedRow = JSON.parse(anom.rowData || "{}");
                        // Identify severity level
                        let isError = anom.issueDetected.startsWith("ERROR") || anom.issueDetected.includes("UNKNOWN_PAYER") || anom.issueDetected.includes("INVALID_AMOUNT");
                        let isWarning = !isError;

                        return (
                          <div
                            key={anom.id}
                            className="p-4 bg-gray-50/50 hover:bg-gray-50 rounded-xl border border-gray-150 space-y-3 transition-colors"
                          >
                            <div className="flex flex-col sm:flex-row sm:justify-between sm:items-start gap-2">
                              <div>
                                <span className={`text-[10px] px-2 py-0.5 rounded font-bold uppercase inline-block border ${
                                  isError
                                    ? "bg-red-50 text-red-700 border-red-150"
                                    : "bg-amber-50 text-amber-700 border-amber-150"
                                }`}>
                                  {isError ? "🛑 Error" : "⚠️ Warning"}
                                </span>
                                <div className="text-xs font-extrabold text-gray-800 mt-2">
                                  {anom.issueDetected}
                                </div>
                              </div>
                              <span className="text-[10px] text-gray-400 font-bold">
                                Approved by Roommate
                              </span>
                            </div>

                            {/* Show original fields */}
                            <div className="text-[11px] text-gray-500 bg-white p-2.5 rounded-lg border border-gray-100 grid grid-cols-2 sm:grid-cols-4 gap-2">
                              <div>
                                <strong className="text-gray-700">Desc:</strong> {parsedRow.description || "-"}
                              </div>
                              <div>
                                <strong className="text-gray-700">Date:</strong> {parsedRow.date || "-"}
                              </div>
                              <div>
                                <strong className="text-gray-700">Payer:</strong> {parsedRow.paid_by || "-"}
                              </div>
                              <div>
                                <strong className="text-gray-700">Amt:</strong> {parsedRow.amount} {parsedRow.currency}
                              </div>
                            </div>

                            {/* Show resolution action taken */}
                            <div className="text-xs bg-indigo-50/30 p-2.5 rounded-lg border border-indigo-100/50 flex gap-2 items-center">
                              <span className="text-indigo-600 font-bold">🛠️ Action Taken:</span>
                              <span className="text-gray-700 font-semibold">{anom.resolutionAction || "None"}</span>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </>
            ) : (
              <div className="text-center text-gray-400 py-10">Select a session to view details</div>
            )}
          </div>

        </div>
      )}
    </div>
  );
}
