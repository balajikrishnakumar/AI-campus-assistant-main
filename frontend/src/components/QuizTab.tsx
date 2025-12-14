import React, { useEffect, useState } from "react";
import { studyAPI } from "../lib/api";

type QuizQ = {
  question: string;
  options: string[];
  correctAnswer: number;
  explanation: string;
};

export default function QuizTab({ documentId }: { documentId: string }) {
  const [quiz, setQuiz] = useState<QuizQ[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [current, setCurrent] = useState(0);
  const [score, setScore] = useState(0);
  const [selected, setSelected] = useState<number | null>(null);

  const cacheKey = `quiz_${documentId}`;

  // ------------------------------
  // LOAD QUIZ FROM CACHE
  // ------------------------------
  useEffect(() => {
    if (!documentId) return;

    const cached = localStorage.getItem(cacheKey);
    if (cached) {
      try {
        const parsed = JSON.parse(cached);
        if (Array.isArray(parsed)) {
          setQuiz(parsed);
          return;
        }
      } catch {}
    }

    setQuiz(null);
    setCurrent(0);
    setScore(0);
    setSelected(null);
  }, [documentId]);

  // ------------------------------
  // GENERATE QUIZ
  // ------------------------------
  const generateQuiz = async () => {
    setLoading(true);
    try {
      const res = await studyAPI.generateQuiz(documentId);

      let parsed: QuizQ[] | null = null;
      if (res.quiz) parsed = JSON.parse(res.quiz);
      else if (res.quizRaw) {
        const match = res.quizRaw.match(/\[([\s\S]*?)\]/);
        if (match) parsed = JSON.parse(match[0]);
      }

      if (!Array.isArray(parsed)) {
        alert("Quiz generation failed.");
        return;
      }

      localStorage.setItem(cacheKey, JSON.stringify(parsed));
      setQuiz(parsed);
      setCurrent(0);
      setScore(0);
      setSelected(null);
    } catch (err) {
      console.error("QUIZ ERROR:", err);
      alert("Quiz generation failed.");
    } finally {
      setLoading(false);
    }
  };

  // ------------------------------
  // HANDLE OPTION SELECT
  // ------------------------------
  const handleOption = (idx: number) => {
    if (selected !== null || !quiz) return;

    setSelected(idx);
    if (quiz[current].correctAnswer === idx) {
      setScore((s) => s + 1);
    }
  };

  const nextQuestion = () => {
    if (!quiz) return;
    setCurrent((c) => c + 1);
    setSelected(null);
  };

  const prevQuestion = () => {
    if (!quiz || current === 0) return;
    setCurrent((c) => c - 1);
    setSelected(null);
  };

  const clearCache = () => {
    localStorage.removeItem(cacheKey);
    setQuiz(null);
    setCurrent(0);
    setScore(0);
    setSelected(null);
  };

  // ✅ FIXED CONDITION
  const validQuiz =
    Array.isArray(quiz) && quiz.length > 0 && current <= quiz.length;

  return (
    <div className="p-6 text-gray-200">
      {!quiz && !loading && (
        <button
          onClick={generateQuiz}
          className="px-5 py-2 bg-purple-600 hover:bg-purple-700 rounded-lg text-white"
        >
          Generate Quiz
        </button>
      )}

      {loading && (
        <p className="text-gray-400 mt-4 animate-pulse">Generating quiz…</p>
      )}

      {validQuiz && quiz && !loading && (
        <div className="max-w-3xl">

          {/* ===========================
              🎉 RESULT SCREEN
             =========================== */}
          {current === quiz.length && (
            <div className="bg-[#0f1724] p-6 rounded-xl text-center">
              <h2 className="text-2xl font-bold mb-4">Quiz Completed 🎉</h2>

              <p className="text-lg">
                Score: <b>{score}</b> / {quiz.length}
              </p>

              <p className="text-lg mt-2">
                Percentage:{" "}
                <b>{Math.round((score / quiz.length) * 100)}%</b>
              </p>

              <div className="flex gap-3 justify-center mt-6">
                <button
                  onClick={generateQuiz}
                  className="px-4 py-2 bg-purple-600 rounded"
                >
                  Generate Different Questions
                </button>

                <button
                  onClick={clearCache}
                  className="px-4 py-2 bg-gray-700 rounded"
                >
                  Clear Quiz
                </button>
              </div>
            </div>
          )}

          {/* ===========================
              📝 QUESTION SCREEN
             =========================== */}
          {current < quiz.length && (
            <>
              <div className="flex justify-between mb-4">
                <h2 className="text-xl font-semibold">
                  Question {current + 1} of {quiz.length}
                </h2>
                <span className="text-sm text-gray-400">
                  Score: {score}
                </span>
              </div>

              <div className="mb-4 text-lg">
                {quiz[current].question}
              </div>

              <div className="space-y-3">
                {quiz[current].options.map((opt, i) => {
                  const correct = quiz[current].correctAnswer === i;
                  const isSelected = selected === i;

                  const cls =
                    selected === null
                      ? "bg-gray-800 hover:bg-gray-700"
                      : correct
                      ? "bg-green-600 text-white"
                      : isSelected
                      ? "bg-red-600 text-white"
                      : "bg-gray-800 text-gray-300";

                  return (
                    <button
                      key={i}
                      onClick={() => handleOption(i)}
                      className={`w-full text-left px-4 py-3 rounded-lg border border-gray-700 ${cls}`}
                    >
                      {opt}
                    </button>
                  );
                })}
              </div>

              {selected !== null && (
                <div className="bg-[#0f1724] p-4 rounded mt-4">
                  <b>Explanation:</b>
                  <p className="mt-2 text-gray-300">
                    {quiz[current].explanation ||
                      "Explanation not available."}
                  </p>
                </div>
              )}

              <div className="flex gap-3 mt-4">
                <button
                  onClick={prevQuestion}
                  disabled={current === 0}
                  className="px-4 py-2 bg-gray-700 rounded disabled:opacity-40"
                >
                  Prev
                </button>

                {current < quiz.length - 1 ? (
                  <button
                    onClick={nextQuestion}
                    className="px-4 py-2 bg-purple-600 rounded"
                  >
                    Next Question
                  </button>
                ) : (
                  <button
                    onClick={() => setCurrent(quiz.length)}
                    className="px-4 py-2 bg-purple-600 rounded"
                  >
                    Finish Quiz
                  </button>
                )}
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}
