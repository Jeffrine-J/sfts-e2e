/**
 * index.js — SFTS-E2E Express application entry point (v2.0)
 */
"use strict";

require("dotenv").config();

const express      = require("express");
const helmet       = require("helmet");
const cors         = require("cors");
const morgan       = require("morgan");
const rateLimit    = require("express-rate-limit");
const cookieParser = require("cookie-parser");
const path         = require("path");

const authRoutes         = require("./routes/auth");
const fileRoutes         = require("./routes/files");
const adminRoutes        = require("./routes/admin");
const profileRoutes      = require("./routes/profile");
const sessionRoutes      = require("./routes/sessions");
const loginHistoryRoutes = require("./routes/loginHistory");
const activityRoutes     = require("./routes/activity");
const { getRedisClient } = require("./config/redis");
const { pool }           = require("./config/db");

const app  = express();
const PORT = process.env.PORT || 5000;

// ── Security Headers ────────────────────────────────────────────────────────
app.use(helmet({
  crossOriginResourcePolicy: { policy: "cross-origin" },
  contentSecurityPolicy: false, // Frontend handles its own CSP
}));

// ── CORS ────────────────────────────────────────────────────────────────────
const allowedOrigins = [
  "http://localhost",          // Nginx reverse proxy (Docker)
  "http://localhost:80",       // explicit port form
  "http://localhost:3000",     // Vite dev server
  "http://localhost:5173",     // Vite default port
  process.env.FRONTEND_URL,
].filter(Boolean);

app.use(cors({
  origin: (origin, cb) => {
    if (!origin || allowedOrigins.includes(origin)) return cb(null, true);
    cb(new Error(`CORS blocked: ${origin}`));
  },
  credentials: true,
  methods: ["GET", "POST", "PUT", "DELETE", "OPTIONS"],
  allowedHeaders: ["Content-Type", "Authorization"],
}));

// ── Cookie Parser ───────────────────────────────────────────────────────────
app.use(cookieParser());

// ── Request Parsing ─────────────────────────────────────────────────────────
app.use(express.json({ limit: "1mb" }));
app.use(express.urlencoded({ extended: true }));

// ── HTTP Logging ────────────────────────────────────────────────────────────
if (process.env.NODE_ENV !== "test") {
  app.use(morgan(process.env.NODE_ENV === "production" ? "combined" : "dev"));
}

// ── Global Rate Limiter (backstop — Nginx handles per-endpoint) ─────────────
const globalLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,  // 15 minutes
  max: 500,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Too many requests. Please slow down." },
});
app.use(globalLimiter);

// ── Trust proxy (for correct IP behind Nginx) ────────────────────────────────
app.set("trust proxy", 1);

// ── Health Check ────────────────────────────────────────────────────────────
app.get("/health", async (_req, res) => {
  let dbOk = false, redisOk = false;
  try {
    await pool.query("SELECT 1");
    dbOk = true;
  } catch { /* ignore */ }
  try {
    const redis = getRedisClient();
    await redis.ping();
    redisOk = true;
  } catch { /* ignore */ }

  const healthy = dbOk && redisOk;
  res.status(healthy ? 200 : 503).json({
    status:    healthy ? "healthy" : "degraded",
    database:  dbOk    ? "up" : "down",
    redis:     redisOk ? "up" : "down",
    timestamp: new Date().toISOString(),
  });
});

// ── API Routes ──────────────────────────────────────────────────────────────
app.use("/api/auth",          authRoutes);
app.use("/api/files",         fileRoutes);
app.use("/api/admin",         adminRoutes);
app.use("/api/profile",       profileRoutes);
app.use("/api/sessions",      sessionRoutes);
app.use("/api/login-history", loginHistoryRoutes);
app.use("/api/activity",      activityRoutes);

// ── 404 Handler ─────────────────────────────────────────────────────────────
app.use((_req, res) => {
  res.status(404).json({ error: "Endpoint not found." });
});

// ── Global Error Handler ────────────────────────────────────────────────────
app.use((err, _req, res, _next) => {
  console.error("[Express] Unhandled error:", err.message);

  if (err.code === "LIMIT_FILE_SIZE") {
    return res.status(413).json({ error: "File too large." });
  }

  const status = err.status || 500;
  const message = process.env.NODE_ENV === "production"
    ? "Internal server error."
    : err.message;

  res.status(status).json({ error: message });
});

// ── Start Server ─────────────────────────────────────────────────────────────
async function startServer() {
  // Warm up connections
  try {
    await pool.query("SELECT 1");
    console.log("[DB] PostgreSQL connected");
  } catch (err) {
    console.error("[DB] Connection failed:", err.message);
  }

  try {
    const redis = getRedisClient();
    await redis.ping();
  } catch (err) {
    console.error("[Redis] Connection failed:", err.message);
  }

  app.listen(PORT, () => {
    console.log(`\n🔐 SFTS-E2E v2.0 Backend running on http://localhost:${PORT}`);
    console.log(`   Environment: ${process.env.NODE_ENV || "development"}`);
    console.log(`   Health:      http://localhost:${PORT}/health\n`);
  });
}

startServer();

module.exports = app; // for testing
