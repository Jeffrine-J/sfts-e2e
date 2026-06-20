/**
 * auth.js — Authentication routes (v2.0)
 *
 * POST /api/auth/register        → create user, generate RSA key pair, session, return JWT
 * POST /api/auth/login           → verify credentials, IDS check, create session, return JWT
 * POST /api/auth/refresh         → refresh access token using refresh token cookie
 * GET  /api/auth/me              → return current user profile
 * POST /api/auth/logout          → revoke current session
 * POST /api/auth/logout-all      → revoke all sessions
 * POST /api/auth/logout-session/:sessionId → revoke specific session
 */
"use strict";

const express  = require("express");
const bcrypt   = require("bcryptjs");
const jwt      = require("jsonwebtoken");
const { body, validationResult } = require("express-validator");

const { query }                  = require("../config/db");
const { authenticate }           = require("../middleware/auth");
const { logEvent }               = require("../logger/auditLogger");
const { checkLoginFailures, resetLoginFailures, evaluateAndAlert } = require("../ids/idsEngine");
const { generateUserKeyPair, encryptWithMasterKey } = require("../crypto/hybridCrypto");
const { parseRequestContext }    = require("../utils/uaParser");
const {
  generateAccessToken,
  generateRefreshToken,
  hashToken,
  blacklistToken,
  revokeAllUserSessions,
  getRefreshExpiry,
} = require("../utils/tokenUtils");

const router = express.Router();
const SALT_ROUNDS = 12;

// ── Helpers ────────────────────────────────────────────────────────────────
function formatValidationErrors(errors) {
  return errors.array().map((e) => `${e.path}: ${e.msg}`).join("; ");
}

/**
 * Create a full session (DB record + tokens + cookies).
 * Used by both register and login.
 */
async function createSession(user, req, res) {
  const ctx = parseRequestContext(req);
  const { v4: uuidv4 } = require("uuid");
  const familyId = uuidv4();

  // Generate access token (JWT)
  const { token: accessToken, jti, expiresAt } = generateAccessToken(user);

  // Generate refresh token
  const refreshToken = generateRefreshToken();
  const refreshHash  = hashToken(refreshToken);
  const accessHash   = hashToken(accessToken);
  const refreshExpiresAt = getRefreshExpiry();

  // Create session record
  const { rows: sessionRows } = await query(
    `INSERT INTO user_sessions
       (user_id, jti, access_token_hash, refresh_token_hash,
        ip_address, user_agent, browser, device, os, location,
        is_active, expires_at, refresh_expires_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, TRUE, $11, $12)
     RETURNING id`,
    [user.id, jti, accessHash, refreshHash,
     ctx.ip, req.headers["user-agent"], ctx.browser, ctx.device, ctx.os, ctx.location,
     expiresAt, refreshExpiresAt]
  );
  const sessionId = sessionRows[0].id;

  // Create refresh token record
  await query(
    `INSERT INTO refresh_tokens (user_id, session_id, token_hash, family_id, expires_at)
     VALUES ($1, $2, $3, $4, $5)`,
    [user.id, sessionId, refreshHash, familyId, refreshExpiresAt]
  );

  // Set refresh token as HTTP-only cookie
  res.cookie("sfts_refresh_token", refreshToken, {
    httpOnly: true,
    secure:   process.env.NODE_ENV === "production",
    sameSite: "strict",
    maxAge:   7 * 24 * 60 * 60 * 1000, // 7 days
    path:     "/api/auth",
  });

  return { accessToken, sessionId, jti, expiresAt, ctx };
}

// ── POST /api/auth/register ────────────────────────────────────────────────
router.post(
  "/register",
  [
    body("email").isEmail().normalizeEmail().withMessage("Valid email required"),
    body("password")
      .isLength({ min: 8 })
      .matches(/[A-Z]/).withMessage("Password must include uppercase")
      .matches(/[0-9]/).withMessage("Password must include a number")
      .matches(/[^A-Za-z0-9]/).withMessage("Password must include a special character"),
    body("fullName").optional().trim().isLength({ max: 255 }),
    body("username").optional().trim().isLength({ min: 3, max: 100 })
      .matches(/^[a-zA-Z0-9_]+$/).withMessage("Username must be alphanumeric"),
  ],
  async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ error: formatValidationErrors(errors) });
    }

    const { email, password, fullName, username } = req.body;
    const ctx = parseRequestContext(req);

    try {
      // Check if email already exists
      const existing = await query("SELECT id FROM users WHERE email = $1", [email]);
      if (existing.rows.length) {
        return res.status(409).json({ error: "Email already registered." });
      }

      // Check username uniqueness if provided
      if (username) {
        const existingUsername = await query("SELECT id FROM users WHERE username = $1", [username]);
        if (existingUsername.rows.length) {
          return res.status(409).json({ error: "Username already taken." });
        }
      }

      // Hash password
      const passwordHash = await bcrypt.hash(password, SALT_ROUNDS);

      // Generate RSA-2048 key pair for this user
      const { publicKeyPem, privateKeyPem } = generateUserKeyPair();
      const encryptedPrivateKey = encryptWithMasterKey(privateKeyPem);

      // Insert user (user_id_display auto-generated by DB default)
      const { rows } = await query(
        `INSERT INTO users (email, password_hash, public_key, encrypted_private_key, role, full_name, username)
         VALUES ($1, $2, $3, $4, 'user', $5, $6)
         RETURNING id, email, role, user_id_display, full_name, username, created_at`,
        [email, passwordHash, publicKeyPem, encryptedPrivateKey, fullName || null, username || null]
      );
      const user = rows[0];

      // Create session
      const { accessToken } = await createSession(user, req, res);

      // Audit log
      await logEvent({
        userId:    user.id,
        fileId:    null,
        action:    "register",
        ip:        ctx.ip,
        userAgent: req.headers["user-agent"],
      });

      // Activity log
      await query(
        `INSERT INTO activity_logs (user_id, username, action, ip_address, device, details)
         VALUES ($1, $2, 'REGISTER', $3, $4, $5)`,
        [user.id, user.username || user.email, ctx.ip, `${ctx.browser} / ${ctx.device}`,
         JSON.stringify({ email: user.email })]
      );

      // Login history
      await query(
        `INSERT INTO login_history (user_id, ip_address, browser, device, os, location, success)
         VALUES ($1, $2, $3, $4, $5, $6, TRUE)`,
        [user.id, ctx.ip, ctx.browser, ctx.device, ctx.os, ctx.location]
      );

      res.status(201).json({
        message: "Registration successful.",
        token: accessToken,
        user: {
          id: user.id,
          userIdDisplay: user.user_id_display,
          email: user.email,
          role: user.role,
          fullName: user.full_name,
          username: user.username,
          createdAt: user.created_at,
        },
      });
    } catch (err) {
      console.error("[Auth] Register error:", err.message);
      res.status(500).json({ error: "Registration failed. Please try again." });
    }
  }
);

// ── POST /api/auth/login ───────────────────────────────────────────────────
router.post(
  "/login",
  [
    body("email").isEmail().normalizeEmail(),
    body("password").notEmpty(),
  ],
  async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ error: "Valid email and password required." });
    }

    const { email, password } = req.body;
    const ctx = parseRequestContext(req);

    try {
      // Check if IP is already flagged for too many failures
      const blocked = await checkLoginFailures(ctx.ip);
      if (blocked) {
        return res.status(429).json({
          error: "Too many failed login attempts. Try again later.",
          code:  "IDS_LOGIN_BLOCKED",
        });
      }

      // Lookup user
      const { rows } = await query(
        `SELECT id, email, password_hash, role, is_blocked, user_id_display,
                full_name, username, profile_photo
         FROM users WHERE email = $1`,
        [email]
      );

      // Use constant-time-like approach: always hash even if no user found
      const dummyHash = "$2b$12$invalidhashthatisnevervalid000000000000000000";
      const storedHash = rows.length ? rows[0].password_hash : dummyHash;
      const passwordMatch = await bcrypt.compare(password, storedHash);

      if (!rows.length || !passwordMatch) {
        // Log failed login to history
        await query(
          `INSERT INTO login_history (user_id, ip_address, browser, device, os, location, success, failure_reason)
           VALUES ($1, $2, $3, $4, $5, $6, FALSE, $7)`,
          [rows.length ? rows[0].id : null, ctx.ip, ctx.browser, ctx.device, ctx.os, ctx.location,
           "Invalid credentials"]
        );

        // Audit log
        await logEvent({
          userId:    rows.length ? rows[0].id : null,
          action:    "failed_login",
          ip:        ctx.ip,
          userAgent: req.headers["user-agent"],
          metadata:  { email },
        });

        // IDS: re-check (increments counter)
        await checkLoginFailures(ctx.ip);

        return res.status(401).json({ error: "Invalid email or password." });
      }

      const user = rows[0];

      if (user.is_blocked) {
        // Log failed login attempt for blocked user
        await query(
          `INSERT INTO login_history (user_id, ip_address, browser, device, os, location, success, failure_reason)
           VALUES ($1, $2, $3, $4, $5, $6, FALSE, $7)`,
          [user.id, ctx.ip, ctx.browser, ctx.device, ctx.os, ctx.location, "Account blocked"]
        );

        await logEvent({
          userId:    user.id,
          action:    "failed_login",
          ip:        ctx.ip,
          userAgent: req.headers["user-agent"],
          metadata:  { reason: "account_blocked" },
        });

        await evaluateAndAlert({
          alertType: "blocked_user_attempt",
          severity:  "HIGH",
          userId:    user.id,
          ip:        ctx.ip,
          details:   { email },
        });

        return res.status(403).json({ error: "Account is blocked. Contact administrator." });
      }

      // Successful login — reset failure counter
      await resetLoginFailures(ctx.ip);

      // Create session
      const { accessToken } = await createSession(user, req, res);

      // Update last_login
      await query("UPDATE users SET last_login = NOW() WHERE id = $1", [user.id]);

      // Audit log
      await logEvent({
        userId:    user.id,
        action:    "login",
        ip:        ctx.ip,
        userAgent: req.headers["user-agent"],
      });

      // Activity log
      await query(
        `INSERT INTO activity_logs (user_id, username, action, ip_address, device, details)
         VALUES ($1, $2, 'LOGIN', $3, $4, $5)`,
        [user.id, user.username || user.email, ctx.ip, `${ctx.browser} / ${ctx.device}`,
         JSON.stringify({ browser: ctx.browser, os: ctx.os, location: ctx.location })]
      );

      // Login history
      await query(
        `INSERT INTO login_history (user_id, ip_address, browser, device, os, location, success)
         VALUES ($1, $2, $3, $4, $5, $6, TRUE)`,
        [user.id, ctx.ip, ctx.browser, ctx.device, ctx.os, ctx.location]
      );

      res.json({
        message: "Login successful.",
        token: accessToken,
        user: {
          id: user.id,
          userIdDisplay: user.user_id_display,
          email: user.email,
          role: user.role,
          fullName: user.full_name,
          username: user.username,
          profilePhoto: user.profile_photo,
        },
      });
    } catch (err) {
      console.error("[Auth] Login error:", err.message);
      res.status(500).json({ error: "Login failed. Please try again." });
    }
  }
);

// ── POST /api/auth/refresh ─────────────────────────────────────────────────
router.post("/refresh", async (req, res) => {
  const refreshToken = req.cookies?.sfts_refresh_token;
  if (!refreshToken) {
    return res.status(401).json({ error: "No refresh token provided." });
  }

  const tokenHash = hashToken(refreshToken);

  try {
    // Find the refresh token record
    const { rows: rtRows } = await query(
      `SELECT rt.*, us.user_id, us.id AS session_id, us.is_active AS session_active
       FROM refresh_tokens rt
       JOIN user_sessions us ON us.id = rt.session_id
       WHERE rt.token_hash = $1`,
      [tokenHash]
    );

    if (!rtRows.length) {
      return res.status(401).json({ error: "Invalid refresh token." });
    }

    const rt = rtRows[0];

    // Check if token is revoked (potential token theft via family reuse)
    if (rt.is_revoked) {
      // Revoke entire token family — potential theft detected
      await query(
        "UPDATE refresh_tokens SET is_revoked = TRUE WHERE family_id = $1",
        [rt.family_id]
      );
      await query(
        "UPDATE user_sessions SET is_active = FALSE, revoked_at = NOW() WHERE id = $1",
        [rt.session_id]
      );
      console.warn(`[Auth] Refresh token reuse detected! Family: ${rt.family_id}, User: ${rt.user_id}`);
      return res.status(401).json({ error: "Token reuse detected. All sessions revoked for security." });
    }

    // Check if expired
    if (new Date(rt.expires_at) < new Date()) {
      return res.status(401).json({ error: "Refresh token expired. Please log in again." });
    }

    // Check if session is still active
    if (!rt.session_active) {
      return res.status(401).json({ error: "Session has been revoked." });
    }

    // Load user
    const { rows: userRows } = await query(
      `SELECT id, email, role, is_blocked, user_id_display, full_name, username, profile_photo
       FROM users WHERE id = $1`,
      [rt.user_id]
    );

    if (!userRows.length || userRows[0].is_blocked) {
      return res.status(401).json({ error: "Account not found or blocked." });
    }

    const user = userRows[0];

    // ── Refresh Token Rotation ──────────────────────────────────────────
    // 1. Revoke old refresh token
    await query(
      "UPDATE refresh_tokens SET is_revoked = TRUE WHERE id = $1",
      [rt.id]
    );

    // 2. Generate new access token
    const { token: newAccessToken, jti: newJti, expiresAt: newExpiresAt } =
      generateAccessToken(user, rt.session_id);

    // 3. Generate new refresh token
    const newRefreshToken = generateRefreshToken();
    const newRefreshHash  = hashToken(newRefreshToken);
    const newRefreshExpiry = getRefreshExpiry();

    // 4. Store new refresh token (same family)
    await query(
      `INSERT INTO refresh_tokens (user_id, session_id, token_hash, family_id, expires_at)
       VALUES ($1, $2, $3, $4, $5)`,
      [user.id, rt.session_id, newRefreshHash, rt.family_id, newRefreshExpiry]
    );

    // 5. Update session with new JTI and hashes
    await query(
      `UPDATE user_sessions
       SET jti = $1, access_token_hash = $2, refresh_token_hash = $3,
           expires_at = $4, refresh_expires_at = $5, last_active_at = NOW()
       WHERE id = $6`,
      [newJti, hashToken(newAccessToken), newRefreshHash, newExpiresAt, newRefreshExpiry, rt.session_id]
    );

    // 6. Set new refresh token cookie
    res.cookie("sfts_refresh_token", newRefreshToken, {
      httpOnly: true,
      secure:   process.env.NODE_ENV === "production",
      sameSite: "strict",
      maxAge:   7 * 24 * 60 * 60 * 1000,
      path:     "/api/auth",
    });

    res.json({
      token: newAccessToken,
      user: {
        id: user.id,
        userIdDisplay: user.user_id_display,
        email: user.email,
        role: user.role,
        fullName: user.full_name,
        username: user.username,
        profilePhoto: user.profile_photo,
      },
    });
  } catch (err) {
    console.error("[Auth] Refresh error:", err.message);
    res.status(500).json({ error: "Token refresh failed." });
  }
});

// ── GET /api/auth/me ───────────────────────────────────────────────────────
router.get("/me", authenticate, async (req, res) => {
  try {
    const { rows } = await query(
      `SELECT id, email, role, is_blocked, user_id_display, full_name, username,
              phone_number, date_of_birth, gender, address, city, state, country,
              profile_photo, bio, last_login, upload_count, download_count,
              storage_used, created_at
       FROM users WHERE id = $1`,
      [req.user.id]
    );
    if (!rows.length) return res.status(404).json({ error: "User not found." });

    const u = rows[0];
    res.json({
      user: {
        id:             u.id,
        userIdDisplay:  u.user_id_display,
        email:          u.email,
        role:           u.role,
        isBlocked:      u.is_blocked,
        fullName:       u.full_name,
        username:       u.username,
        phoneNumber:    u.phone_number,
        dateOfBirth:    u.date_of_birth,
        gender:         u.gender,
        address:        u.address,
        city:           u.city,
        state:          u.state,
        country:        u.country,
        profilePhoto:   u.profile_photo,
        bio:            u.bio,
        lastLogin:      u.last_login,
        uploadCount:    u.upload_count,
        downloadCount:  u.download_count,
        storageUsed:    u.storage_used,
        createdAt:      u.created_at,
      },
    });
  } catch (err) {
    res.status(500).json({ error: "Failed to fetch profile." });
  }
});

// ── POST /api/auth/logout ──────────────────────────────────────────────────
router.post("/logout", authenticate, async (req, res) => {
  const ctx = parseRequestContext(req);
  const payload = req.tokenPayload;

  try {
    // Blacklist current access token
    if (payload && payload.jti) {
      const expiresAt = payload.exp ? new Date(payload.exp * 1000) : new Date(Date.now() + 900000);
      await blacklistToken(payload.jti, req.user.id, "logout", expiresAt);
    }

    // Revoke the session
    if (payload && payload.sessionId) {
      await query(
        "UPDATE user_sessions SET is_active = FALSE, revoked_at = NOW() WHERE id = $1",
        [payload.sessionId]
      );
      await query(
        "UPDATE refresh_tokens SET is_revoked = TRUE WHERE session_id = $1",
        [payload.sessionId]
      );
    }

    // Clear refresh token cookie
    res.clearCookie("sfts_refresh_token", { path: "/api/auth" });

    // Audit log
    await logEvent({
      userId:    req.user.id,
      action:    "logout",
      ip:        ctx.ip,
      userAgent: req.headers["user-agent"],
    });

    // Activity log
    await query(
      `INSERT INTO activity_logs (user_id, username, action, ip_address, device, details)
       VALUES ($1, $2, 'LOGOUT', $3, $4, '{}')`,
      [req.user.id, req.user.username || req.user.email, ctx.ip, `${ctx.browser} / ${ctx.device}`]
    );

    res.json({ message: "Logged out successfully." });
  } catch (err) {
    console.error("[Auth] Logout error:", err.message);
    res.status(500).json({ error: "Logout failed." });
  }
});

// ── POST /api/auth/logout-all ──────────────────────────────────────────────
router.post("/logout-all", authenticate, async (req, res) => {
  const ctx = parseRequestContext(req);

  try {
    await revokeAllUserSessions(req.user.id, "logout_all");

    // Clear refresh token cookie
    res.clearCookie("sfts_refresh_token", { path: "/api/auth" });

    // Activity log
    await query(
      `INSERT INTO activity_logs (user_id, username, action, ip_address, device, details)
       VALUES ($1, $2, 'FORCE_LOGOUT', $3, $4, $5)`,
      [req.user.id, req.user.username || req.user.email, ctx.ip, `${ctx.browser} / ${ctx.device}`,
       JSON.stringify({ reason: "User initiated logout all" })]
    );

    res.json({ message: "All sessions have been terminated." });
  } catch (err) {
    console.error("[Auth] Logout-all error:", err.message);
    res.status(500).json({ error: "Failed to logout all sessions." });
  }
});

// ── POST /api/auth/logout-session/:sessionId ───────────────────────────────
router.post("/logout-session/:sessionId", authenticate, async (req, res) => {
  const { sessionId } = req.params;
  const ctx = parseRequestContext(req);

  try {
    // Verify the session belongs to the current user
    const { rows } = await query(
      "SELECT id, jti, expires_at FROM user_sessions WHERE id = $1 AND user_id = $2 AND is_active = TRUE",
      [sessionId, req.user.id]
    );

    if (!rows.length) {
      return res.status(404).json({ error: "Session not found or already revoked." });
    }

    const session = rows[0];

    // Blacklist the JWT
    await blacklistToken(session.jti, req.user.id, "session_revoke", session.expires_at);

    // Revoke session
    await query(
      "UPDATE user_sessions SET is_active = FALSE, revoked_at = NOW() WHERE id = $1",
      [sessionId]
    );

    // Revoke refresh tokens for this session
    await query(
      "UPDATE refresh_tokens SET is_revoked = TRUE WHERE session_id = $1",
      [sessionId]
    );

    // Activity log
    await query(
      `INSERT INTO activity_logs (user_id, username, action, ip_address, device, details)
       VALUES ($1, $2, 'SESSION_TERMINATED', $3, $4, $5)`,
      [req.user.id, req.user.username || req.user.email, ctx.ip, `${ctx.browser} / ${ctx.device}`,
       JSON.stringify({ sessionId })]
    );

    res.json({ message: "Session terminated successfully." });
  } catch (err) {
    console.error("[Auth] Logout-session error:", err.message);
    res.status(500).json({ error: "Failed to terminate session." });
  }
});

module.exports = router;
