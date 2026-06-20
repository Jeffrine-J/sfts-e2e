/**
 * auditLogger.js — Write structured events to the audit_logs table.
 */
"use strict";

const { query } = require("../config/db");

/**
 * Log a file/auth event to the audit_logs table.
 *
 * @param {object} opts
 * @param {string|null} opts.userId     - User UUID (null for unauthenticated events)
 * @param {string|null} opts.fileId     - File UUID (null for non-file events)
 * @param {string}      opts.action     - One of the allowed action strings
 * @param {string}      opts.ip         - Client IP address
 * @param {string}      [opts.userAgent] - User-Agent header string
 * @param {object}      [opts.metadata]  - Extra JSONB data (error msg, etc.)
 */
async function logEvent({ userId, fileId, action, ip, userAgent = null, metadata = {} }) {
  try {
    await query(
      `INSERT INTO audit_logs (user_id, file_id, action, ip_address, user_agent, metadata)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [userId || null, fileId || null, action, ip, userAgent, JSON.stringify(metadata)]
    );
  } catch (err) {
    // Audit logging must never crash the request — just warn
    console.error("[AuditLog] Failed to write log:", err.message);
  }
}

module.exports = { logEvent };
