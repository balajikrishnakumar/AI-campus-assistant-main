// src/components/ChatTab.tsx
import React, { useEffect, useRef, useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import rehypeKatex from "rehype-katex";
import "katex/dist/katex.min.css";
import { studyAPI } from "../lib/api";
import { FiSend } from "react-icons/fi";

interface Message {
  role: "user" | "assistant";
  content: string;
}

export default function ChatTab({
  selectedDoc,
  setActiveTab,
}: {
  selectedDoc: string;
  setActiveTab: (tab: string) => void;
}) {
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);

  const bottomRef = useRef<HTMLDivElement | null>(null);
  const dropRef = useRef<HTMLDivElement | null>(null);

  const storageKey = selectedDoc ? `chat_${selectedDoc}` : "";

  /* -------------------------------
     SCROLL TO BOTTOM
  -------------------------------- */
  const scrollToBottom = () => {
    setTimeout(() => {
      bottomRef.current?.scrollIntoView({ behavior: "smooth" });
    }, 50);
  };
  useEffect(scrollToBottom, [messages]);

  /* -------------------------------
     LOAD CHAT (CACHE FIRST → BACKEND)
  -------------------------------- */
  useEffect(() => {
    if (!selectedDoc) return;

    // 1️⃣ Restore from localStorage (instant, prevents wipe)
    const cached = localStorage.getItem(storageKey);
    if (cached) {
      setMessages(JSON.parse(cached));
      return;
    }

    // 2️⃣ Load from backend only if no cache
    const loadHistory = async () => {
      try {
        const res = await studyAPI.getChatHistory(selectedDoc);
        const msgs = (res.messages || []).map((m: any) => ({
          role: m.role,
          content: normalizeText(String(m.content || "")),
        }));
        setMessages(msgs);
        localStorage.setItem(storageKey, JSON.stringify(msgs));
      } catch (err) {
        console.error("Chat history load failed:", err);
      }
    };

    loadHistory();
  }, [selectedDoc]);

  /* -------------------------------
     SAVE CHAT ON EVERY CHANGE
  -------------------------------- */
  useEffect(() => {
    if (!selectedDoc) return;
    localStorage.setItem(storageKey, JSON.stringify(messages));
  }, [messages, selectedDoc]);

  /* -------------------------------
     TEXT NORMALIZATION
  -------------------------------- */
  function normalizeText(raw: string) {
    if (!raw) return "";
    let t = raw.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
    t = t.replace(/\n{3,}/g, "\n\n");
    return t.trim();
  }

  const prepareForRender = (s: string) =>
    normalizeText(s)
      .replace(/\u2013|\u2014/g, "-")
      .replace(/\u00A0/g, " ")
      .replace(/\t/g, "    ");

  /* -------------------------------
     SEND MESSAGE
  -------------------------------- */
  const sendMessage = async (mode: string = "normal", customQ?: string) => {
    const question = (customQ || input).trim();
    if (!question) return;

    setMessages((prev) => [...prev, { role: "user", content: question }]);
    setInput("");
    setLoading(true);

    try {
      const res = await studyAPI.chat(selectedDoc, question, mode);
      const formatted = prepareForRender(String(res.answer || ""));
      setMessages((prev) => [...prev, { role: "assistant", content: formatted }]);
    } catch {
      setMessages((prev) => [
        ...prev,
        { role: "assistant", content: "❌ Error: Could not get a response." },
      ]);
    }

    setLoading(false);
  };

  /* -------------------------------
     GENERATE QUIZ (UNCHANGED UI)
  -------------------------------- */
  const generateQuizFromChat = async () => {
    if (!selectedDoc) return;

    try {
      const res = await studyAPI.generateQuiz(selectedDoc);

      let parsed = null;
      if (res.quiz) parsed = JSON.parse(res.quiz);
      else if (res.quizRaw) {
        const match = res.quizRaw.match(/\[([\s\S]*?)\]/);
        if (match) parsed = JSON.parse(match[0]);
      }

      if (!Array.isArray(parsed)) {
        alert("Quiz could not be generated.");
        return;
      }

      localStorage.setItem(`quiz_${selectedDoc}`, JSON.stringify(parsed));
      setActiveTab("quiz");
    } catch {
      alert("Failed to generate quiz.");
    }
  };

  /* -------------------------------
     SUGGESTION HANDLER (UNCHANGED)
  -------------------------------- */
  const handleSuggestionClick = (mode: string) => {
    if (mode === "quiz") return generateQuizFromChat();
    if (mode === "simplify") sendMessage("simplify", "Simplify this answer.");
    if (mode === "examples") sendMessage("examples", "Give real-life examples.");
    if (mode === "deeper") sendMessage("deeper", "Give a deeper explanation.");
  };

  /* -------------------------------
     PREVENT DRAG DROP
  -------------------------------- */
  useEffect(() => {
    const div = dropRef.current;
    if (!div) return;
    const prevent = (e: any) => e.preventDefault();

    div.addEventListener("dragenter", prevent);
    div.addEventListener("dragover", prevent);
    div.addEventListener("drop", prevent);

    return () => {
      div.removeEventListener("dragenter", prevent);
      div.removeEventListener("dragover", prevent);
      div.removeEventListener("drop", prevent);
    };
  }, []);

  const mdComponents = {
    p: (props: any) => <p className="text-sm leading-relaxed mb-2" {...props} />,
    a: (props: any) => (
      <a {...props} target="_blank" rel="noopener noreferrer" className="underline text-purple-300 hover:text-purple-200" />
    ),
    ul: (props: any) => <ul className="list-disc ml-5 mb-2" {...props} />,
    ol: (props: any) => <ol className="list-decimal ml-5 mb-2" {...props} />,
  };

  return (
    <div ref={dropRef} className="flex flex-col h-full px-6 py-4 overflow-y-auto">

      <div className="flex-1 overflow-y-auto space-y-4 mb-3">
        {messages.map((m, idx) => {
          const isLastAssistant = m.role === "assistant" && idx === messages.length - 1;

          return (
            <div key={idx} className="space-y-2">
              <div
                className={`w-fit max-w-[75%] px-4 py-3 rounded-xl whitespace-pre-wrap leading-relaxed break-words ${
                  m.role === "user"
                    ? "ml-auto bg-purple-600 text-white"
                    : "bg-[#1a2036] text-gray-200"
                }`}
              >
                <ReactMarkdown
                  remarkPlugins={[remarkGfm, remarkMath]}
                  rehypePlugins={[rehypeKatex]}
                  components={mdComponents}
                >
                  {m.content}
                </ReactMarkdown>
              </div>

              {isLastAssistant && (
                <div className="flex flex-wrap gap-2 ml-2">
                  <button onClick={() => handleSuggestionClick("deeper")} className="px-3 py-1 text-xs bg-purple-700 hover:bg-purple-800 rounded-full text-white">● Deeper Explanation</button>
                  <button onClick={() => handleSuggestionClick("simplify")} className="px-3 py-1 text-xs bg-purple-700 hover:bg-purple-800 rounded-full text-white">✨ Simplify Answer</button>
                  <button onClick={() => handleSuggestionClick("examples")} className="px-3 py-1 text-xs bg-purple-700 hover:bg-purple-800 rounded-full text-white">📘 Give Examples</button>
                  <button onClick={() => handleSuggestionClick("quiz")} className="px-3 py-1 text-xs bg-purple-700 hover:bg-purple-800 rounded-full text-white">🎯 Generate Quiz</button>
                </div>
              )}
            </div>
          );
        })}

        {loading && <div className="text-gray-400 animate-pulse">Typing…</div>}
        <div ref={bottomRef} />
      </div>

      {selectedDoc && (
        <div className="flex items-center gap-3 bg-[#0d1021] p-3 rounded-xl border border-[#1f2347]">
          <input
            className="flex-1 bg-transparent outline-none text-gray-200"
            placeholder="Ask something about the document..."
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && sendMessage()}
          />
          <button onClick={() => sendMessage()} className="bg-purple-600 px-4 py-2 rounded-xl text-white">
            <FiSend size={18} />
          </button>
        </div>
      )}
    </div>
  );
}
