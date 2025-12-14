// src/lib/api.ts
import axios from "axios";

const BASE = "http://localhost:5000/api";

export const studyAPI = {
  upload: (file: File) => {
    const form = new FormData();
    form.append("file", file);
    return axios
      .post(`${BASE}/upload`, form, {
        headers: { Authorization: `Bearer ${localStorage.getItem("token")}` },
      })
      .then((r) => r.data);
  },

  getDocuments: () =>
    axios
      .get(`${BASE}/my-documents`, {
        headers: { Authorization: `Bearer ${localStorage.getItem("token")}` },
      })
      .then((r) => r.data),

  deleteDocument: (filename: string) =>
    axios
      .delete(`${BASE}/delete-document`, {
        headers: { Authorization: `Bearer ${localStorage.getItem("token")}` },
        data: { filename },
      })
      .then((r) => r.data),

  // ✅ FIXED — Chat now sends MODE (simplify, examples, deeper, quiz)
  chat: (filename: string, question: string, mode: string = "normal") =>
  axios
    .post(
      `${BASE}/chat`,
      { filename, question, mode }, // <-- FIXED
      { headers: { Authorization: `Bearer ${localStorage.getItem("token")}` } }
    )
    .then((r) => r.data),


  getChatHistory: (filename: string) =>
    axios
      .get(`${BASE}/chat/history/${filename}`, {
        headers: { Authorization: `Bearer ${localStorage.getItem("token")}` },
      })
      .then((r) => r.data),

  // summary / summarize
  summary: (filename: string) =>
    axios
      .post(
        `${BASE}/summary`,
        { filename },
        { headers: { Authorization: `Bearer ${localStorage.getItem("token")}` } }
      )
      .then((r) => r.data),

  summarize: (filename: string) => studyAPI.summary(filename),

  // quiz
  generateQuiz: (filename: string) =>
    axios
      .post(
        `${BASE}/quiz`,
        { filename },
        { headers: { Authorization: `Bearer ${localStorage.getItem("token")}` } }
      )
      .then((r) => r.data),
};
