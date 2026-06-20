/**
 * sessions.js — JWT Session management routes (v2.0)
 *
 * GET    /api/sessions       → list all sessions for current user
 * GET    /api/sessions/:id   → get single session detail with JWT claims
 * DELETE /api/sessions/:id   → revoke specific session
 * DELETE /api/sessions       → revoke all sessions (except current)
 */
"use strict";

const express = require("express");
const jwt     = require("jsonwebtoken");
const { query }          = require("../config/db");
const { authenticate }   = require("../middleware/auth");
const { parseRequestContext } = require("../utils/uaParser");
const { blacklistToken } = require("../utils/tokenUtils");

const router = express.Router();
router.use(authenticate);

// ── GET /api/sessions ──────────────────────────────────────────────────────
router.get("/", async (req, res) => {
  const page  = Math.max(parseInt(req.query.page) || 1, 1);
  const limit = Math.min(parseInt(req.query.limit) || 20, 100);
  const offset = (page - 1) * limit;

  try {
    const { rows } = await query(
      `SELECT id, jti, ip_address, user_agent, browser, device, os, location,
              is_active, created_at, expires_at, refresh_expires_at, revoked_at,
              last_active_at, access_token_hash
       FROM user_sessions
       WHERE user_id = $1
       ORDER BY created_at DESC
       LIMIT $2 OFFSET $3`,
      [req.user.id, limit, offset]
    );

    const { rows: countRows } = await query(
      "SELECT COUNT(*) FROM user_sessions WHERE user_id = $1",
      [req.user.id]
    );

    // Determine current session
    const currentSessionId = req.tokenPayload?.sessionId;

    const sessions = rows.map((s) => ({
      id:              s.id,
      jti:             s.jti,
      ipAddress:       s.ip_address,
      browser:         s.browser,
      device:          s.device,
      os:              s.os,
      location:        s.location,
      isActive:        s.is_active,
      isCurrent:       s.id === currentSessionId,
      issuedAt:        s.created_at,
      expiryTime:      s.expires_at,
      refreshExpiry:   s.refresh_expires_at,
      revokedAt:       s.revoked_at,
      lastActiveAt:    s.last_active_at,
      status:          s.revoked_at ? "revoked" : !s.is_active ? "expired" :
                       new Date(s.expires_at) < new Date() ? "expired" : "active",
    }));

    res.json({
      sessions,
      total: parseInt(countRows[0].count),
      page,
      limit,
    });
  } catch (err) {
    console.error("[Sessions] List error:", err.message);
    res.status(500).json({ error: "Failed to retrieve sessions." });
  }
});

// ── GET /api/sessions/:id ──────────────────────────────────────────────────
router.get("/:id", async (req, res) => {
  try {
    const { rows } = await query(
      `SELECT id, jti, ip_address, user_agent, browser, device, os, location,
              is_active, created_at, expires_at, refresh_expires_at, revoked_at,
              last_active_at, access_token_hash
       FROM user_sessions
       WHERE id = $1 AND user_id = $2`,
      [req.params.id, req.user.id]
    );

    if (!rows.length) {
      return res.status(404).json({ error: "Session not found." });
    }

    const s = rows[0];
    const currentSessionId = req.tokenPayload?.sessionId;

    // Build decoded JWT claims (from stored data, not actual token for security)
    const decodedClaims = {
      jti:       s.jti,
      userId:    req.user.id,
      email:     req.user.email,
      role:      req.user.role,
      sessionId: s.id,
      iat:       Math.floor(new Date(s.created_at).getTime() / 1000),
      exp:       Math.floor(new Date(s.expires_at).getTime() / 1000),
    };

    res.json({
      session: {
        id:              s.id,
        jti:             s.jti,
        ipAddress:       s.ip_address,
        userAgent:       s.user_agent,
        browser:         s.browser,
        device:          s.device,
        os:              s.os,
        location:        s.location,
        isActive:        s.is_active,
        isCurrent:       s.id === currentSessionId,
        issuedAt:        s.created_at,
        expiryTime:      s.expires_at,
        refreshExpiry:   s.refresh_expires_at,
        revokedAt:       s.revoked_at,
        lastActiveAt:    s.last_active_at,
        status:          s.revoked_at ? "revoked" : !s.is_active ? "expired" :
                         new Date(s.expires_at) < new Date() ? "expired" : "active",
        decodedClaims,
      },
    });
  } catch (err) {
    console.error("[Sessions] Detail error:", err.message);
    res.status(500).json({ error: "Failed to retrieve session details." });
  }
});

// ── DELETE /api/sessions/:id ───────────────────────────────────────────────
router.delete("/:id", async (req, res) => {
  const ctx = parseRequestContext(req);

  try {
    const { rows } = await query(
      "SELECT id, jti, expires_at FROM user_sessions WHERE id = $1 AND user_id = $2 AND is_active = TRUE",
      [req.params.id, req.user.id]
    );

    if (!rows.length) {
      return res.status(404).json({ error: "Session not found or already revoked." });
    }

    const session = rows[0];

    // Blacklist the JWT
    await blacklistToken(session.jti, req.user.id, "session_revoke", session.expires_at);

    // Revoke session and refresh tokens
    await query(
      "UPDATE user_sessions SET is_active = FALSE, revoked_at = NOW() WHERE id = $1",
      [req.params.id]
    );
    await query(
      "UPDATE refresh_tokens SET is_revoked = TRUE WHERE session_id = $1",
      [req.params.id]
    );

    // Activity log
    await query(
      `INSERT INTO activity_logs (user_id, username, action, ip_address, device, details)
       VALUES ($1, $2, 'SESSION_TERMINATED', $3, $4, $5)`,
      [req.user.id, req.user.username || req.user.email, ctx.ip,
       `${ctx.browser} / ${ctx.device}`,
       JSON.stringify({ terminatedSessionId: req.params.id })]
    );

    res.json({ message: "Session terminated successfully." });
  } catch (err) {
    console.error("[Sessions] Revoke error:", err.message);
    res.status(500).json({ error: "Failed to terminate session." });
  }
});

// ── DELETE /api/sessions (all except current) ──────────────────────────────
router.delete("/", async (req, res) => {
  const ctx = parseRequestContext(req);
  const currentSessionId = req.tokenPayload?.sessionId;

  try {
    // Get all other active sessions
    const { rows } = await query(
      "SELECT id, jti, expires_at FROM user_sessions WHERE user_id = $1 AND is_active = TRUE AND id != $2",
      [req.user.id, currentSessionId || ""]
    );

    // Blacklist all JTIs
    for (const session of rows) {
      await blacklistToken(session.jti, req.user.id, "logout_other_sessions", session.expires_at);
    }

    // Revoke all other sessions
    await query(
      "UPDATE user_sessions SET is_active = FALSE, revoked_at = NOW() WHERE user_id = $1 AND is_active = TRUE AND id != $2",
      [req.user.id, currentSessionId || ""]
    );
    await query(
      "UPDATE refresh_tokens SET is_revoked = TRUE WHERE user_id = $1 AND is_revoked = FALSE AND session_id != $2",
      [req.user.id, currentSessionId || ""]
    );

    // Activity log
    await query(
      `INSERT INTO activity_logs (user_id, username, action, ip_address, device, details)
       VALUES ($1, $2, 'FORCE_LOGOUT', $3, $4, $5)`,
      [req.user.id, req.user.username || req.user.email, ctx.ip,
       `${ctx.browser} / ${ctx.device}`,
       JSON.stringify({ terminatedCount: rows.length, reason: "Logout all other sessions" })]
    );

    res.json({ message: `${rows.length} session(s) terminated.` });
  } catch (err) {
    console.error("[Sessions] Revoke-all error:", err.message);
    res.status(500).json({ error: "Failed to terminate sessions." });
  }
});

module.exports = router;
