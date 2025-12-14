//---------------------------------------------------------
// SMART CAMPUS ASSISTANT - GROQ (llama-3.1-8b-instant) SERVER
//---------------------------------------------------------

const express = require("express");
const cors = require("cors");
const multer = require("multer");
const fs = require("fs");
const path = require("path");
const pdfParse = require("pdf-parse");
const mammoth = require("mammoth");
const unzipper = require("unzipper");
const xml2js = require("xml2js");
const jwt = require("jsonwebtoken");
const bcrypt = require("bcryptjs");
const axios = require("axios");
require("dotenv").config();

// ---------- Config ----------
const PORT = process.env.PORT || 5000;
const GROQ_URL = "https://api.groq.com/openai/v1/chat/completions";
const MAX_DOC_CHARS = 28000; // allow larger document context
const DEFAULT_MODEL = "llama-3.1-8b-instant";
const WIKI_USER_AGENT = "SmartCampusAssistant/1.0 (contact@example.com)"; // change email if desired

console.log("Starting backend...");
console.log("GROQ key present:", !!process.env.GROQ_API_KEY);

// ---------- DB models (assume these exist) ----------
const connectDB = require("./config/db");
const User = require("./models/User");
const Document = require("./models/Document");
const ChatHistory = require("./models/ChatHistory");

connectDB();

// ---------- App ----------
const app = express();
app.use(cors());
app.use(express.json({ limit: "10mb" }));

// ---------- Upload setup ----------
const uploadsDir = path.join(__dirname, "uploads");
if (!fs.existsSync(uploadsDir)) fs.mkdirSync(uploadsDir);

const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, uploadsDir),
  filename: (req, file, cb) =>
    cb(null, Date.now() + "-" + Math.round(Math.random() * 1e9) + path.extname(file.originalname)),
});
const upload = multer({ storage });

// ---------- Auth middleware ----------
const authenticate = (req, res, next) => {
  const auth = req.headers.authorization;
  if (!auth) return res.status(401).json({ error: "No token provided" });

  const token = auth.split(" ")[1];
  try {
    req.user = jwt.verify(token, process.env.JWT_SECRET);
    next();
  } catch (err) {
    return res.status(401).json({ error: "Invalid or expired token" });
  }
};

// ---------- Helper: parse PPTX ----------
async function parsePPTX(filePath) {
  let text = "";
  const zip = await unzipper.Open.file(filePath);
  for (const file of zip.files) {
    if (file.path.startsWith("ppt/slides/") && file.path.endsWith(".xml")) {
      const xmlBuffer = await file.buffer();
      try {
        const parsed = await xml2js.parseStringPromise(xmlBuffer);
        const shapes = parsed["p:sld"]?.["p:cSld"]?.[0]?.["p:spTree"]?.[0]?.["p:sp"] || [];
        shapes.forEach((shape) => {
          const t = shape["p:txBody"]?.[0]?.["a:p"]?.[0]?.["a:r"]?.[0]?.["a:t"];
          if (t) text += t + "\n";
        });
      } catch (ex) {
        // skip unreadable slide
      }
    }
  }
  return text || "No readable text found";
}

// ---------- Helper: call Groq ----------
async function callGroq(messages = [], model = DEFAULT_MODEL, timeout = 20000) {
  const key = process.env.GROQ_API_KEY;
  if (!key) {
    const e = new Error("GROQ_API_KEY not set in .env");
    e.code = "GROQ_MISSING";
    throw e;
  }

  try {
    const resp = await axios.post(
      GROQ_URL,
      { model, messages },
      {
        headers: {
          Authorization: `Bearer ${key}`,
          "Content-Type": "application/json",
        },
        timeout,
      }
    );
    return resp.data;
  } catch (err) {
    // attach the body for better diagnostics
    const remote = err.response?.data;
    const status = err.response?.status;

    console.error("callGroq ERROR", status, remote || err.message || err);

    // Normalize common Groq cases
    if (status === 401) {
      const e = new Error("GROQ Unauthorized (401). Check your GROQ_API_KEY.");
      e.code = "GROQ_401";
      e.remote = remote;
      throw e;
    }
    if (status === 429) {
      const e = new Error("GROQ Rate limit (429). Try again later or upgrade plan.");
      e.code = "GROQ_429";
      e.remote = remote;
      throw e;
    }

    // Generic
    const e = new Error("GROQ request failed");
    e.code = "GROQ_ERR";
    e.remote = remote;
    throw e;
  }
}

// ---------- WIKIPEDIA HELPERS ----------
async function wikiSearchExtract(query) {
  const params = {
    action: "query",
    list: "search",
    srsearch: query,
    format: "json",
    srlimit: 1,
  };
  const headers = { "User-Agent": WIKI_USER_AGENT };

  try {
    const s = await axios.get("https://en.wikipedia.org/w/api.php", { params, headers, timeout: 10000 });
    const first = s.data?.query?.search?.[0];
    if (!first) return null;

    const title = first.title;
    try {
      const summary = await axios.get(
        `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(title)}`,
        { headers, timeout: 10000 }
      );
      return { title, extract: summary.data.extract || "" };
    } catch (summaryErr) {
      // fallback to search snippet without html
      const snippet = first.snippet ? first.snippet.replace(/<\/?[^>]+(>|$)/g, "") : "";
      return { title, extract: snippet || "" };
    }
  } catch (err) {
    console.warn("WIKI SEARCH ERROR:", err?.response?.status, err?.message);
    // retry once with longer timeout
    try {
      const s2 = await axios.get("https://en.wikipedia.org/w/api.php", { params, headers, timeout: 15000 });
      const first2 = s2.data?.query?.search?.[0];
      if (!first2) return null;
      const snippet = first2.snippet ? first2.snippet.replace(/<\/?[^>]+(>|$)/g, "") : "";
      return { title: first2.title, extract: snippet || "" };
    } catch (err2) {
      console.warn("WIKI RETRY FAILED:", err2?.message);
      return null;
    }
  }
}

// ---------- REGISTER ----------
app.post("/api/register", async (req, res) => {
  try {
    const { email, password } = req.body;
    if (!email || !password) return res.status(400).json({ error: "Email and password required" });

    const exists = await User.findOne({ email });
    if (exists) return res.status(400).json({ error: "User already exists" });

    const passwordHash = await bcrypt.hash(password, 10);
    await User.create({ email, passwordHash, documents: [] });
    res.json({ success: true });
  } catch (err) {
    console.error("REGISTER ERROR:", err);
    res.status(500).json({ error: "Registration failed" });
  }
});

// ---------- LOGIN ----------
app.post("/api/login", async (req, res) => {
  try {
    const { email, password } = req.body;
    const user = await User.findOne({ email });
    if (!user) return res.status(401).json({ error: "Invalid credentials" });

    const valid = await bcrypt.compare(password, user.passwordHash);
    if (!valid) return res.status(401).json({ error: "Invalid credentials" });

    const token = jwt.sign({ email }, process.env.JWT_SECRET, { expiresIn: "7d" });
    res.json({ token, email });
  } catch (err) {
    console.error("LOGIN ERROR:", err);
    res.status(500).json({ error: "Login failed" });
  }
});

// ---------- UPLOAD ----------
app.post("/api/upload", authenticate, upload.single("file"), async (req, res) => {
  try {
    const filePath = req.file.path;
    const ext = path.extname(req.file.originalname).toLowerCase();
    let text = "";

    if (ext === ".pdf") {
      const buffer = fs.readFileSync(filePath);
      text = (await pdfParse(buffer)).text || "";
    } else if (ext === ".docx") {
      text = (await mammoth.extractRawText({ path: filePath })).value || "";
    } else if (ext === ".pptx") {
      text = await parsePPTX(filePath);
    } else {
      return res.status(400).json({ error: "Unsupported file type" });
    }

    const doc = await Document.create({
      ownerEmail: req.user.email,
      filename: req.file.filename,
      originalName: req.file.originalname,
      text,
    });

    await User.updateOne({ email: req.user.email }, { $push: { documents: doc._id } });

    await ChatHistory.create({ filename: doc.filename, ownerEmail: req.user.email, messages: [] });

    res.json({ success: true, filename: doc.filename, originalName: doc.originalName });
  } catch (err) {
    console.error("UPLOAD ERROR:", err);
    res.status(500).json({ error: "Upload failed" });
  }
});

// ---------- GET MY DOCUMENTS ----------
app.get("/api/my-documents", authenticate, async (req, res) => {
  try {
    const docs = await Document.find({ ownerEmail: req.user.email });
    res.json({
      documents: docs.map((d) => ({ id: d.filename, name: d.originalName })),
    });
  } catch (err) {
    console.error("MY_DOCUMENTS ERROR:", err);
    res.status(500).json({ error: "Failed to load documents" });
  }
});

// ---------- DELETE DOCUMENT ----------
app.delete("/api/delete-document", authenticate, async (req, res) => {
  try {
    const { filename } = req.body;
    if (!filename) return res.status(400).json({ error: "filename is required" });

    const doc = await Document.findOne({ filename, ownerEmail: req.user.email });
    if (!doc) return res.status(404).json({ error: "Document not found" });

    await Document.deleteOne({ filename });
    await ChatHistory.deleteOne({ filename });
    await User.updateOne({ email: req.user.email }, { $pull: { documents: doc._id } });

    // delete file from disk if exists
    const fp = path.join(uploadsDir, filename);
    if (fs.existsSync(fp)) fs.unlinkSync(fp);

    res.json({ success: true });
  } catch (err) {
    console.error("DELETE ERROR:", err);
    res.status(500).json({ error: "Failed to delete document" });
  }
});

// ---------- CHAT HISTORY (POST) - returns stored messages array [{q, a}, ...] ----------
app.post("/api/chat-history", authenticate, async (req, res) => {
  try {
    const { filename } = req.body;
    const history = await ChatHistory.findOne({ filename, ownerEmail: req.user.email });
    res.json({ messages: history?.messages || [] });
  } catch (err) {
    console.error("CHAT HISTORY ERROR:", err);
    res.json({ messages: [] });
  }
});

// ---------- CHAT HISTORY (GET by filename) - returns flattened messages for UI ----------
app.get("/api/chat/history/:filename", authenticate, async (req, res) => {
  try {
    const { filename } = req.params;
    const history = await ChatHistory.findOne({ filename, ownerEmail: req.user.email });
    if (!history) return res.json({ messages: [] });

    const flat = history.messages.flatMap((m) => [
      { role: "user", content: m.q },
      { role: "assistant", content: m.a },
    ]);
    res.json({ messages: flat });
  } catch (err) {
    console.error("CHAT HISTORY (GET) ERROR:", err);
    res.status(500).json({ messages: [] });
  }
});

// ---------- CHAT (GPT-4 Turbo Style + Suggestions + Token Safe) ----------
app.post("/api/chat", authenticate, async (req, res) => {
  try {
    const { filename, question, mode } = req.body;   // <-- FIX ADDED HERE

    if (!filename || !question)
      return res.status(400).json({ error: "filename and question required" });

    const doc = await Document.findOne({ filename, ownerEmail: req.user.email });
    if (!doc) return res.status(404).json({ error: "Document not found" });

    // Handle suggestions (quiz tab switch)
    if (mode === "quiz") {
      return res.json({ suggestions: [], redirect: "quiz" });
    }

    let systemBehavior = "";
    if (mode === "simplify") systemBehavior = "Explain in simple child-friendly words with examples.";
    if (mode === "examples") systemBehavior = "Provide ONLY real-life examples.";
    if (mode === "deeper") systemBehavior = "Provide deeper and more advanced explanation.";

    const systemPrompt = `
      You are a GPT-4 style assistant.
      ${systemBehavior}
      Always end with: "Would you like anything else?"
    `.trim();

    const docText = doc.text.substring(0, 5000);

    const messages = [
      { role: "system", content: systemPrompt },
      { role: "user", content: question },
      { role: "assistant", content: `DOCUMENT:\n${docText}` }
    ];

    const data = await callGroq(messages);

    const answer =
      data?.choices?.[0]?.message?.content || "Error: No response";

    res.json({
      answer,
      suggestions: [
        { label: "Deeper Explanation", mode: "deeper" },
        { label: "Simplify Answer", mode: "simplify" },
        { label: "Give Examples", mode: "examples" },
        { label: "Generate Quiz", mode: "quiz" },
      ],
    });

  } catch (err) {
    console.error("CHAT ERROR:", err);
    res.status(500).json({ error: "Chat failed" });
  }
});


// ---------- SUMMARY (GROQ) — BULLET POINT SAFE ----------
app.post("/api/summary", authenticate, async (req, res) => {
  try {
    const { filename } = req.body;
    if (!filename) return res.status(400).json({ error: "filename required" });

    const doc = await Document.findOne({
      filename,
      ownerEmail: req.user.email,
    });
    if (!doc) return res.status(404).json({ error: "Document not found" });

    const docText = (doc.text || "").substring(0, 5000);

    const messages = [
      {
        role: "system",
        content: `
You are an academic summarization engine.

STRICT RULES (NO EXCEPTIONS):
- Output MUST be BULLET POINTS ONLY
- Each bullet MUST start with "- "
- ONE bullet per line
- NO paragraphs
- NO headings
- NO explanations outside bullets
- MAXIMUM 10 bullets
- Short, clear academic language

If you violate format, the response is INVALID.

EXAMPLE (VALID OUTPUT):
- First point
- Second point
- Third point
        `.trim(),
      },
      {
        role: "user",
        content: `
Summarize the following document strictly following the rules above.

DOCUMENT:
${docText}
        `.trim(),
      },
    ];

    const data = await callGroq(messages, DEFAULT_MODEL, 25000);

    let summary =
      data?.choices?.[0]?.message?.content?.trim() || "";

    if (!summary) {
      return res.status(500).json({ error: "Empty summary from Groq" });
    }

    // -----------------------------
    // 🔒 FINAL SAFETY CLEANUP
    // -----------------------------
    summary = summary
      .split("\n")
      .filter((line) => line.trim().startsWith("- "))
      .slice(0, 10)
      .join("\n");

    if (!summary.startsWith("- ")) {
      return res.status(500).json({
        error: "Invalid summary format returned",
      });
    }

    res.json({ summary });
  } catch (err) {
    console.error("SUMMARY ERROR:", err.remote ?? err.message);

    if (err.code === "GROQ_401") {
      return res.status(401).json({
        error: "Groq unauthorized – check API key",
      });
    }

    if (err.code === "GROQ_429") {
      return res.status(429).json({
        error: "Groq rate limit – try again later",
      });
    }

    res.status(500).json({
      error: "Failed to generate summary",
    });
  }
});


// ---------- QUIZ GENERATOR (GROQ) — HARD FIX ----------
app.post("/api/quiz", authenticate, async (req, res) => {
  try {
    const { filename } = req.body;
    if (!filename) return res.status(400).json({ error: "filename required" });

    const doc = await Document.findOne({ filename, ownerEmail: req.user.email });
    if (!doc) return res.status(404).json({ error: "Document not found" });

    const docText = (doc.text || "").substring(0, 6000);

    const systemPrompt = `
You are a STRICT JSON generator.

RULES (DO NOT BREAK):
- Output ONLY valid JSON
- Each question MUST contain an explanation
- Explanation must be 1–2 sentences, plain English
- NO markdown
- NO comments
- NO trailing commas

FORMAT:
[
  {
    "question": "string",
    "options": ["A","B","C","D"],
    "correctAnswer": 0,
    "explanation": "string"
  }
]
`;

    const userPrompt = `
Create a quiz (5–8 questions) strictly from this document.

DOCUMENT:
${docText}

Rules:
- MCQs only
- 4 options each
- correctAnswer = index (0–3)
- explanation is MANDATORY
- Return ONLY JSON array
`;

    const data = await callGroq(
      [
        { role: "system", content: systemPrompt },
        { role: "user", content: userPrompt },
      ],
      DEFAULT_MODEL,
      35000
    );

    let raw = data?.choices?.[0]?.message?.content || "";
    if (!raw) throw new Error("Empty response from Groq");

    // 🔧 CLEAN MARKDOWN
    raw = raw.replace(/```json|```/g, "").trim();

    let parsed;
    try {
      parsed = JSON.parse(raw);
    } catch {
      const match = raw.match(/\[[\s\S]*\]/);
      if (!match) throw new Error("Invalid JSON from Groq");
      parsed = JSON.parse(match[0]);
    }

    if (!Array.isArray(parsed)) {
      throw new Error("Quiz is not an array");
    }

    // ✅ NORMALIZE + GUARANTEE EXPLANATION
    const normalized = parsed.map((q, i) => ({
      question: q.question || `Question ${i + 1}`,
      options: Array.isArray(q.options) && q.options.length === 4
        ? q.options
        : ["Option A", "Option B", "Option C", "Option D"],
      correctAnswer:
        typeof q.correctAnswer === "number" ? q.correctAnswer : 0,
      explanation:
        typeof q.explanation === "string" && q.explanation.trim()
          ? q.explanation.trim()
          : "This answer is correct based on the document content.",
    }));

    return res.json({
      quiz: JSON.stringify(normalized),
    });

  } catch (err) {
    console.error("QUIZ ERROR:", err.message || err);

    if (err.code === "GROQ_429") {
      return res.status(429).json({ error: "Groq rate limit" });
    }

    return res.status(500).json({ error: "Quiz generation failed" });
  }
});

// ---------- START ----------
app.listen(PORT, () => {
  console.log(`🚀 Backend running at http://localhost:${PORT}`);
  if (!process.env.GROQ_API_KEY) console.warn("⚠️ GROQ_API_KEY is missing - set it in .env");
});
