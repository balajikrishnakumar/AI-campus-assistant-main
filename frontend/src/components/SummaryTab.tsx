// src/components/SummaryTab.tsx
import React, { useEffect, useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { studyAPI } from "../lib/api";

export default function SummaryTab({ documentId }: { documentId: string }) {
  const [summary, setSummary] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const cacheKey = `summary_${documentId}`;

  // -----------------------------
  // LOAD FROM CACHE ONLY
  // -----------------------------
  useEffect(() => {
    if (!documentId) return;

    const cached = localStorage.getItem(cacheKey);
    if (cached) {
      setSummary(cached);
    } else {
      setSummary(null);
    }
  }, [documentId]);

  // -----------------------------
  // GENERATE SUMMARY (MANUAL ONLY)
  // -----------------------------
  const generateSummary = async () => {
    if (!documentId || loading) return;

    setLoading(true);
    setError("");

    try {
      const res = await studyAPI.summary(documentId);
      const text = String(res.summary || "").trim();

      if (!text) {
        setError("No summary generated.");
        return;
      }

      localStorage.setItem(cacheKey, text);
      setSummary(text);
    } catch (err: any) {
      console.error("SUMMARY ERROR:", err);

      if (err?.response?.status === 429) {
        setError(
          "⚠️ AI rate limit reached. Please wait 1–2 minutes and try again."
        );
      } else {
        setError("Failed to generate summary. Please try again.");
      }
    } finally {
      setLoading(false);
    }
  };

  const clearCached = () => {
    localStorage.removeItem(cacheKey);
    setSummary(null);
    setError("");
  };

  return (
    <div className="p-6 max-w-4xl">
      {!summary && (
        <button
          onClick={generateSummary}
          disabled={loading}
          className="px-5 py-2 bg-purple-600 hover:bg-purple-700 rounded-lg text-white disabled:opacity-50"
        >
          {loading ? "Generating…" : "Generate Summary"}
        </button>
      )}

      {error && (
        <p className="mt-4 text-red-400 font-medium">{error}</p>
      )}

      {summary && (
        <div className="space-y-4">
          <div className="bg-[#0f1724] p-6 rounded-xl text-gray-200">
            <ReactMarkdown remarkPlugins={[remarkGfm]}>
              {summary}
            </ReactMarkdown>
          </div>

          <div className="flex gap-3">
            <button
              onClick={generateSummary}
              disabled={loading}
              className="px-4 py-2 bg-purple-600 rounded text-white disabled:opacity-50"
            >
              Regenerate
            </button>

            <button
              onClick={clearCached}
              className="px-4 py-2 bg-gray-700 rounded text-white"
            >
              Clear Summary
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
