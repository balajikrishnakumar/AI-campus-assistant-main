// src/pages/Dashboard.tsx
import React, { useEffect, useState } from "react";
import { useAuth } from "../contexts/AuthContext";
import { studyAPI } from "../lib/api";
import { LogOut } from "lucide-react";

import DocumentSidebar from "../components/DocumentSidebar";
import ChatTab from "../components/ChatTab";
import SummaryTab from "../components/SummaryTab";
import QuizTab from "../components/QuizTab";

export default function Dashboard() {
  const { user, logout } = useAuth();
  const username = user?.email?.split("@")[0] || "User";

  const [activeTab, setActiveTab] = useState("chat");
  const [documents, setDocuments] = useState<any[]>([]);
  const [selectedDoc, setSelectedDoc] = useState<string>("");

  /** Load documents on page load */
  const loadDocuments = async () => {
    try {
      const res = await studyAPI.getDocuments();
      setDocuments(res.documents || []);
    } catch (err) {
      console.error("LOAD DOCS ERROR:", err);
    }
  };

  /** Delete document */
  const handleDeleteDocument = async (filename: string) => {
    try {
      await studyAPI.deleteDocument(filename);
      await loadDocuments();

      if (selectedDoc === filename) {
        setSelectedDoc("");
      }
    } catch (err) {
      console.error("DELETE DOC ERROR:", err);
    }
  };

  useEffect(() => {
    loadDocuments();
  }, []);

  useEffect(() => {
    // Reset to chat whenever switching documents
    setActiveTab("chat");
  }, [selectedDoc]);

  return (
    <div className="flex h-screen bg-[#0a0f1a] text-white overflow-hidden">
      {/* LEFT SIDEBAR */}
      <div className="w-64 border-r border-gray-800 p-4 flex flex-col">

        {/* Username */}
        <div className="mb-4">
          <p className="text-sm text-gray-400">Welcome,</p>
          <p className="text-lg font-semibold text-purple-400">{username}</p>
        </div>

        {/* Upload button */}
        <button
          onClick={() => document.getElementById("fileUpload")?.click()}
          className="w-full py-2 rounded-lg bg-purple-600 hover:bg-purple-500 font-medium"
        >
          Upload Document
        </button>

        <input
          id="fileUpload"
          type="file"
          className="hidden"
          onChange={async (e) => {
            if (!e.target.files?.length) return;
            const file = e.target.files[0];
            await studyAPI.upload(file);
            await loadDocuments();
          }}
        />

        {/* Document List */}
        <h2 className="mt-6 mb-2 text-sm text-gray-300">Your Documents</h2>

        <DocumentSidebar
          documents={documents}
          selected={selectedDoc}
          onSelect={(id: string) => setSelectedDoc(id)}
          onDelete={handleDeleteDocument}
        />
      </div>

      {/* RIGHT MAIN AREA */}
      <div className="flex-1 flex flex-col">

        {/* ⭐ UPDATED TOP TABS WITH LOGOUT ON RIGHT ⭐ */}
        <div className="flex items-center justify-between px-6 py-3 border-b border-gray-800">

          {/* LEFT SIDE: TABS */}
          <div className="flex gap-6">
            <button
              className={`flex items-center gap-2 pb-1 text-lg ${
                activeTab === "chat"
                  ? "text-white border-b-2 border-purple-500"
                  : "text-gray-400 hover:text-gray-200"
              }`}
              onClick={() => setActiveTab("chat")}
            >
              💬 Chat
            </button>

            <button
              className={`flex items-center gap-2 pb-1 text-lg ${
                activeTab === "summary"
                  ? "text-white border-b-2 border-purple-500"
                  : "text-gray-400 hover:text-gray-200"
              }`}
              onClick={() => setActiveTab("summary")}
            >
              📄 Summary
            </button>

            <button
              className={`flex items-center gap-2 pb-1 text-lg ${
                activeTab === "quiz"
                  ? "text-white border-b-2 border-purple-500"
                  : "text-gray-400 hover:text-gray-200"
              }`}
              onClick={() => setActiveTab("quiz")}
            >
              🧠 Quiz
            </button>
          </div>

          {/* RIGHT SIDE: LOGOUT ICON */}
          <button
            onClick={logout}
            title="Logout"
            className="text-red-400 hover:text-red-300 transition"
          >
            <LogOut size={22} />
          </button>
        </div>

        {/* Content Area */}
        <div className="flex-1 overflow-y-auto p-6">
          {!selectedDoc && (
            <p className="text-gray-400 text-center mt-20">
              Select a document to start.
            </p>
          )}

          {selectedDoc && activeTab === "chat" && (
            <ChatTab selectedDoc={selectedDoc} setActiveTab={setActiveTab} />

          )}

          {selectedDoc && activeTab === "summary" && (
            <SummaryTab documentId={selectedDoc} />
          )}

          {selectedDoc && activeTab === "quiz" && (
            <QuizTab documentId={selectedDoc} />
          )}
        </div>
      </div>
    </div>
  );
}
