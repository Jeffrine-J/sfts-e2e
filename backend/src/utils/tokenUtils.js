/**
 * tokenUtils.js — JWT & Refresh Token utilities for SFTS-E2E v2.0
 *
 * Handles:
 *  - Access token generation (JWT with jti, 15-min expiry)
 *  - Refresh token generation (crypto-random)
 *  - Token hashing (SHA-256)
 *  - Token blacklisting (Redis cache + DB)
 *  - Blacklist checking
 */
"use strict";

const crypto = require("crypto");
const jwt    = require("jsonwebtoken");
const { v4: uuidv4 } = require("uuid");
const { query }           = require("../config/db");
const { getRedisClient }  = require("../config/redis");

// ── Config ────────────────────────────────────────────────────
const ACCESS_EXPIRES  = process.env.JWT_ACCESS_EXPIRES_IN  || "15m";
const REFRESH_EXPIRES = process.env.JWT_REFRESH_EXPIRES_IN || "7d";
const JWT_SECRET      = process.env.JWT_SECRET;
const REFRESH_SECRET  = process.env.JWT_REFRESH_SECRET || JWT_SECRET;

/**
 * Convert a duration string like "15m", "8h", "7d" to seconds.
 * @param {string} dur
 * @returns {number}
 */
function durationToSeconds(dur) {
  const match = dur.match(/^(\d+)(s|m|h|d)$/);
  if (!match) return 900; // default 15 min
  const val = parseInt(match[1]);
  const unit = match[2];
  switch (unit) {
    case "s": return val;
    case "m": return val * 60;
    case "h": return val * 3600;
    case "d": return val * 86400;
    default:  return 900;
  }
}

/**
 * Generate a JWT access token with a unique jti.
 *
 * @param {{ id: string, email: string, role: string, user_id_display: string }} user
 * @param {string} sessionId - Associated session UUID
 * @returns {{ token: string, jti: string, expiresAt: Date }}
 */
function generateAccessToken(user, sessionId) {
  const jti = uuidv4();
  const expiresInSec = durationToSeconds(ACCESS_EXPIRES);
  const expiresAt = new Date(Date.now() + expiresInSec * 1000);

  const token = jwt.sign(
    {
      userId:        user.id,
      email:         user.email,
      role:          user.role,
      userIdDisplay: user.user_id_display,
      sessionId,
      jti,
    },
    JWT_SECRET,
    { expiresIn: ACCESS_EXPIRES }
  );

  return { token, jti, expiresAt };
}

/**
 * Generate a cryptographically secure refresh token string.
 *
 * @returns {string} 64-byte hex string
 */
function generateRefreshToken() {
  return crypto.randomBytes(64).toString("hex");
}

/**
 * Hash a token using SHA-256 for secure storage.
 *
 * @param {string} token - Raw token string
 * @returns {string} Hex-encoded SHA-256 hash
 */
function hashToken(token) {
  return crypto.createHash("sha256").update(token).digest("hex");
}

/**
 * Get the seconds remaining until a JWT's expiry.
 * @param {string} token
 * @returns {number}
 */
function getTokenTTL(token) {
  try {
    const decoded = jwt.decode(token);
    if (!decoded || !decoded.exp) return 0;
    return Math.max(0, decoded.exp - Math.floor(Date.now() / 1000));
  } catch {
    return 0;
  }
}

/**
 * Add a JTI to the token blacklist (DB + Redis cache).
 *
 * @param {string} jti      - JWT ID to blacklist
 * @param {string} userId   - User UUID
 * @param {string} reason   - Reason for blacklisting
 * @param {Date}   expiresAt - When the original JWT expires (for cleanup)
 */
async function blacklistToken(jti, userId, reason, expiresAt) {
  try {
    // Store in DB (permanent record)
    await query(
      `INSERT INTO token_blacklist (jti, user_id, reason, expires_at)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (jti) DO NOTHING`,
      [jti, userId, reason, expiresAt]
    );

    // Cache in Redis with TTL matching token expiry
    const redis = getRedisClient();
    const ttl = Math.max(1, Math.floor((expiresAt.getTime() - Date.now()) / 1000));
    await redis.setex(`bl:${jti}`, ttl, "1");
  } catch (err) {
    console.error("[TokenUtils] blacklistToken error:", err.message);
  }
}

/**
 * Check if a JTI is blacklisted.
 * Checks Redis first (fast), falls back to DB.
 *
 * @param {string} jti - JWT ID to check
 * @returns {Promise<boolean>} true if blacklisted
 */
async function isTokenBlacklisted(jti) {
  try {
    // Check Redis cache first
    const redis = getRedisClient();
    const cached = await redis.get(`bl:${jti}`);
    if (cached) return true;

    // Fallback to DB
    const { rows } = await query(
      "SELECT 1 FROM token_blacklist WHERE jti = $1 AND expires_at > NOW()",
      [jti]
    );
    if (rows.length) {
      // Re-cache in Redis
      await redis.setex(`bl:${jti}`, 900, "1"); // cache for 15 min
      return true;
    }
    return false;
  } catch (err) {
    console.error("[TokenUtils] isTokenBlacklisted error:", err.message);
    return false; // fail open
  }
}

/**
 * Revoke all active sessions for a user.
 * Blacklists all active JTIs and marks sessions as inactive.
 *
 * @param {string} userId - User UUID
 * @param {string} reason - Reason for revocation
 * @param {string|null} exceptSessionId - Optional session to keep active
 */
async function revokeAllUserSessions(userId, reason, exceptSessionId = null) {
  try {
    // Get all active JTIs for this user
    let sql = "SELECT jti, expires_at FROM user_sessions WHERE user_id = $1 AND is_active = TRUE";
    const params = [userId];
    if (exceptSessionId) {
      sql += " AND id != $2";
      params.push(exceptSessionId);
    }
    const { rows } = await query(sql, params);

    // Blacklist all active JTIs
    for (const session of rows) {
      await blacklistToken(session.jti, userId, reason, session.expires_at);
    }

    // Mark sessions as inactive
    let updateSql = "UPDATE user_sessions SET is_active = FALSE, revoked_at = NOW() WHERE user_id = $1 AND is_active = TRUE";
    const updateParams = [userId];
    if (exceptSessionId) {
      updateSql += " AND id != $2";
      updateParams.push(exceptSessionId);
    }
    await query(updateSql, updateParams);

    // Revoke all refresh tokens
    let revokeRtSql = "UPDATE refresh_tokens SET is_revoked = TRUE WHERE user_id = $1 AND is_revoked = FALSE";
    const revokeRtParams = [userId];
    if (exceptSessionId) {
      revokeRtSql += " AND session_id != $2";
      revokeRtParams.push(exceptSessionId);
    }
    await query(revokeRtSql, revokeRtParams);
  } catch (err) {
    console.error("[TokenUtils] revokeAllUserSessions error:", err.message);
  }
}

/**
 * Refresh token expiry as Date.
 * @returns {Date}
 */
function getRefreshExpiry() {
  return new Date(Date.now() + durationToSeconds(REFRESH_EXPIRES) * 1000);
}

/**
 * Access token expiry as Date.
 * @returns {Date}
 */
function getAccessExpiry() {
  return new Date(Date.now() + durationToSeconds(ACCESS_EXPIRES) * 1000);
}

module.exports = {
  generateAccessToken,
  generateRefreshToken,
  hashToken,
  getTokenTTL,
  blacklistToken,
  isTokenBlacklisted,
  revokeAllUserSessions,
  getRefreshExpiry,
  getAccessExpiry,
  durationToSeconds,
  ACCESS_EXPIRES,
  REFRESH_EXPIRES,
};
