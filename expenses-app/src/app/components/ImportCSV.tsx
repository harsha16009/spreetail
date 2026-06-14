"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export default function ImportCSV() {
  const [file, setFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [result, setResult] = useState<any>(null);
  const router = useRouter();

  const handleImport = async () => {
    if (!file) return;
    setUploading(true);
    setResult(null);

    const formData = new FormData();
    formData.append("file", file);

    try {
      const res = await fetch("/api/import", {
        method: "POST",
        body: formData,
      });

      const data = await res.json();
      setResult(data);
      if (res.ok) {
        router.refresh();
      }
    } catch (error: any) {
      setResult({ error: error.message });
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="p-6 bg-white rounded-xl shadow-sm border border-gray-100 mb-6">
      <h2 className="text-xl font-semibold mb-4 text-gray-800">Import Expenses</h2>
      <div className="flex gap-4 items-center">
        <input
          type="file"
          accept=".csv"
          onChange={(e) => setFile(e.target.files?.[0] || null)}
          className="block w-full text-sm text-gray-500 file:mr-4 file:py-2 file:px-4 file:rounded-md file:border-0 file:text-sm file:font-semibold file:bg-indigo-50 file:text-indigo-700 hover:file:bg-indigo-100 transition-colors"
        />
        <button
          onClick={handleImport}
          disabled={!file || uploading}
          className="px-6 py-2 bg-indigo-600 text-white rounded-md font-medium hover:bg-indigo-700 disabled:opacity-50 transition-colors whitespace-nowrap"
        >
          {uploading ? "Importing..." : "Run Import"}
        </button>
      </div>

      {result && (
        <div className={`mt-4 p-4 rounded-md ${result.error ? 'bg-red-50 text-red-700' : 'bg-green-50 text-green-700'}`}>
          {result.error ? (
            <p>Error: {result.error}</p>
          ) : (
            <div>
              <p className="font-semibold">Import Successful!</p>
              <p>Detected {result.anomaliesDetected} anomalies.</p>
              <button 
                onClick={() => router.push('/report')}
                className="mt-2 text-sm underline font-medium hover:text-indigo-800"
              >
                View Import Report
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
