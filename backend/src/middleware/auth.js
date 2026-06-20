/**
 * auth.js — JWT authentication middleware (v2.0)
 *
 * Verifies Bearer token, checks blacklist, attaches req.user + req.session.
 * Supports both access tokens (JWT) and session-based auth.
 */
"use strict";

const jwt = require("jsonwebtoken");
const { query } = require("../config/db");
const { isTokenBlacklisted } = require("../utils/tokenUtils");

/**
 * Middleware: verify JWT, check blacklist, load user from DB.
 * Attaches req.user = { id, email, role, is_blocked, user_id_display, ... }
 * Attaches req.tokenPayload = decoded JWT payload
 */
async function authenticate(req, res, next) {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith("Bearer ")) {
      return res.status(401).json({ error: "Missing or invalid Authorization header." });
    }

    const token = authHeader.slice(7);
    let payload;
    try {
      payload = jwt.verify(token, process.env.JWT_SECRET);
    } catch (err) {
      return res.status(401).json({ error: "Token invalid or expired." });
    }

    // Check if token JTI is blacklisted
    if (payload.jti) {
      const blacklisted = await isTokenBlacklisted(payload.jti);
      if (blacklisted) {
        return res.status(401).json({ error: "Token has been revoked." });
      }
    }

    // Load fresh user data (catches is_blocked changes after token issue)
    const { rows } = await query(
      `SELECT id, email, role, is_blocked, user_id_display, full_name, username,
              profile_photo, upload_count, download_count, storage_used, created_at
       FROM users WHERE id = $1`,
      [payload.userId]
    );

    if (!rows.length) {
      return res.status(401).json({ error: "User not found." });
    }

    if (rows[0].is_blocked) {
      return res.status(403).json({ error: "Account is blocked. Contact administrator." });
    }

    req.user = rows[0];
    req.tokenPayload = payload;

    // Update session last_active_at if sessionId is in the JWT
    if (payload.sessionId) {
      // Non-blocking update — don't await
      query(
        "UPDATE user_sessions SET last_active_at = NOW() WHERE id = $1 AND is_active = TRUE",
        [payload.sessionId]
      ).catch(() => {}); // fire-and-forget
    }

    next();
  } catch (err) {
    console.error("[Auth] Middleware error:", err.message);
    res.status(500).json({ error: "Authentication error." });
  }
}

/**
 * Middleware: require admin role.
 * Must be used AFTER authenticate().
 */
function requireAdmin(req, res, next) {
  if (!req.user || req.user.role !== "admin") {
    return res.status(403).json({ error: "Admin access required." });
  }
  next();
}

module.exports = { authenticate, requireAdmin };
