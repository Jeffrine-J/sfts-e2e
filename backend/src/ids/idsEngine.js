/**
 * idsEngine.js — Intrusion Detection System core
 *
 * Stores and evaluates Redis-based counters for:
 *  - Excessive downloads per IP (sliding window)
 *  - Login failures per IP
 *  - File upload bursts per user
 *
 * On threshold breach: inserts ids_alerts row + sends admin email.
 */
"use strict";

const { getRedisClient } = require("../config/redis");
const { query }          = require("../config/db");
const nodemailer         = require("nodemailer");

// ── Thresholds (override via .env) ────────────────────────────────────────
const MAX_DOWNLOADS_PER_HOUR  = parseInt(process.env.IDS_MAX_DOWNLOADS_PER_HOUR)  || 5;
const MAX_LOGIN_FAILURES      = parseInt(process.env.IDS_MAX_LOGIN_FAILURES)       || 3;
const LOGIN_FAILURE_WINDOW_S  = parseInt(process.env.IDS_LOGIN_FAILURE_WINDOW_SECONDS) || 900;
const MAX_UPLOAD_BURST        = parseInt(process.env.IDS_MAX_UPLOAD_BURST)         || 10;
const UPLOAD_BURST_WINDOW_S   = parseInt(process.env.IDS_UPLOAD_BURST_WINDOW_SECONDS) || 300;

// ── Redis Key Naming Convention ────────────────────────────────────────────
// ids:dl:{ip}         → download counter (1h window)
// ids:lf:{ip}         → login failure counter (15m window)
// ids:ub:{userId}     → upload burst counter (5m window)
const KEYS = {
  download: (ip)     => `ids:dl:${ip}`,
  loginFail: (ip)    => `ids:lf:${ip}`,
  uploadBurst: (uid) => `ids:ub:${uid}`,
};

// ── Mailer ─────────────────────────────────────────────────────────────────
let _transporter = null;

function getTransporter() {
  if (_transporter) return _transporter;

  // Always use SMTP config from environment variables.
  // For local dev/Docker without real SMTP, emails will gracefully fail-safe.
  // Set SMTP_HOST/USER/PASS in .env to receive real alerts.
  _transporter = nodemailer.createTransport({
    host:   process.env.SMTP_HOST   || "smtp.ethereal.email",
    port:   parseInt(process.env.SMTP_PORT) || 587,
    secure: process.env.SMTP_SECURE === "true",
    auth: process.env.SMTP_USER && process.env.SMTP_USER !== "your_ethereal_user@ethereal.email"
      ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS }
      : undefined,   // no auth → connection will fail safely; error is caught below
  });
  return _transporter;
}

/**
 * Sends an HTML email alert to the admin.
 * @param {string} subject - Email subject.
 * @param {string} html    - HTML body.
 */
async function sendAdminAlert(subject, html) {
  try {
    const transporter = getTransporter();
    await transporter.sendMail({
      from:    process.env.SMTP_FROM || '"SFTS Security" <no-reply@sfts-e2e.local>',
      to:      process.env.ADMIN_EMAIL || "admin@sfts-e2e.local",
      subject,
      html,
    });
    return true;
  } catch (err) {
    console.error("[IDS] Email send failed (non-critical):", err.message);
    return false;
  }
}

/**
 * Records an IDS alert to the database and sends an admin email.
 *
 * @param {object} opts
 * @param {string}      opts.alertType - One of the ids_alerts.alert_type enum values
 * @param {string}      opts.severity  - 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL'
 * @param {string|null} opts.userId    - Associated user UUID (nullable)
 * @param {string}      opts.ip        - Source IP
 * @param {object}      opts.details   - Extra context object
 */
async function evaluateAndAlert({ alertType, severity = "HIGH", userId, ip, details }) {
  // ── Insert alert into DB ─────────────────────────────────────────────────
  let emailSent = false;
  try {
    const subject = `[SFTS-E2E ALERT] ${severity}: ${alertType.replace(/_/g, " ")}`;
    const html = `
      <div style="font-family:monospace;background:#0a0f1e;color:#00d4aa;padding:24px;border-radius:8px">
        <h2 style="color:#ff4757">🚨 Intrusion Detection Alert</h2>
        <table style="color:#e2e8f0;border-collapse:collapse;width:100%">
          <tr><td style="padding:6px;font-weight:bold">Type</td><td>${alertType}</td></tr>
          <tr><td style="padding:6px;font-weight:bold">Severity</td><td style="color:${severity === 'CRITICAL' ? '#ff4757' : '#ffa726'}">${severity}</td></tr>
          <tr><td style="padding:6px;font-weight:bold">IP Address</td><td>${ip}</td></tr>
          <tr><td style="padding:6px;font-weight:bold">User ID</td><td>${userId || "N/A"}</td></tr>
          <tr><td style="padding:6px;font-weight:bold">Details</td><td><pre style="color:#94a3b8">${JSON.stringify(details, null, 2)}</pre></td></tr>
          <tr><td style="padding:6px;font-weight:bold">Time</td><td>${new Date().toISOString()}</td></tr>
        </table>
        <p style="margin-top:16px;color:#64748b">Review in the <a href="${process.env.APP_URL || "http://localhost"}/admin" style="color:#00d4aa">Admin Dashboard</a></p>
      </div>`;

    emailSent = await sendAdminAlert(subject, html);

    await query(
      `INSERT INTO ids_alerts (user_id, ip_address, alert_type, severity, details, email_sent)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [userId || null, ip, alertType, severity, JSON.stringify(details), emailSent]
    );

    console.warn(`[IDS] ALERT [${severity}] ${alertType} | IP: ${ip} | User: ${userId || "anon"}`);
  } catch (err) {
    console.error("[IDS] evaluateAndAlert error:", err.message);
  }
}

// ── Rate Check Functions ────────────────────────────────────────────────────

/**
 * Checks if an IP has exceeded the download rate limit (>5/hour).
 * Uses Redis INCR with TTL for a sliding window counter.
 *
 * @param {string} ip - Client IP address.
 * @param {string} userId - User UUID for alert context.
 * @returns {Promise<boolean>} true if the request should be blocked.
 */
async function checkDownloadRate(ip, userId) {
  const redis = getRedisClient();
  const key   = KEYS.download(ip);
  const count = await redis.incr(key);

  if (count === 1) await redis.expire(key, 3600);     // 1-hour window

  if (count > MAX_DOWNLOADS_PER_HOUR) {
    await evaluateAndAlert({
      alertType: "excessive_downloads",
      severity:  "HIGH",
      userId,
      ip,
      details:   { count, limit: MAX_DOWNLOADS_PER_HOUR, window: "1h" },
    });
    return true;  // block
  }
  return false;
}

/**
 * Tracks failed login attempts per IP. Blocks after IDS_MAX_LOGIN_FAILURES.
 *
 * @param {string} ip - Client IP address.
 * @returns {Promise<boolean>} true if further logins should be blocked.
 */
async function checkLoginFailures(ip) {
  const redis = getRedisClient();
  const key   = KEYS.loginFail(ip);
  const count = await redis.incr(key);

  if (count === 1) await redis.expire(key, LOGIN_FAILURE_WINDOW_S);

  if (count >= MAX_LOGIN_FAILURES) {
    await evaluateAndAlert({
      alertType: "login_failures",
      severity:  "CRITICAL",
      userId:    null,
      ip,
      details:   { count, limit: MAX_LOGIN_FAILURES, window: `${LOGIN_FAILURE_WINDOW_S}s` },
    });
    return true;
  }
  return false;
}

/**
 * Resets the login failure counter for an IP (called on successful login).
 *
 * @param {string} ip
 */
async function resetLoginFailures(ip) {
  const redis = getRedisClient();
  await redis.del(KEYS.loginFail(ip));
}

/**
 * Checks if a user is uploading files in an anomalous burst (>10 in 5 min).
 *
 * @param {string} userId - User UUID.
 * @param {string} ip     - Client IP for alert context.
 * @returns {Promise<boolean>} true if burst threshold exceeded.
 */
async function checkFileBurst(userId, ip) {
  const redis = getRedisClient();
  const key   = KEYS.uploadBurst(userId);
  const count = await redis.incr(key);

  if (count === 1) await redis.expire(key, UPLOAD_BURST_WINDOW_S);

  if (count > MAX_UPLOAD_BURST) {
    await evaluateAndAlert({
      alertType: "file_upload_burst",
      severity:  "MEDIUM",
      userId,
      ip,
      details:   { count, limit: MAX_UPLOAD_BURST, window: `${UPLOAD_BURST_WINDOW_S}s` },
    });
    return true;
  }
  return false;
}

module.exports = {
  checkDownloadRate,
  checkLoginFailures,
  resetLoginFailures,
  checkFileBurst,
  evaluateAndAlert,
  sendAdminAlert,
};
