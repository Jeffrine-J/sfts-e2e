/**
 * admin.js — Admin-only routes (v2.0)
 *
 * EXISTING (preserved):
 *   GET  /api/admin/logs              → paginated audit_logs
 *   GET  /api/admin/alerts            → paginated ids_alerts
 *   GET  /api/admin/users             → list all users (enhanced with search/filter)
 *   POST /api/admin/users/:id/block   → block user
 *   POST /api/admin/users/:id/unblock → unblock user
 *   POST /api/admin/alerts/:id/resolve→ mark alert resolved
 *
 * NEW (v2.0):
 *   GET    /api/admin/users/:id       → detailed user view
 *   PUT    /api/admin/users/:id       → edit user profile
 *   PUT    /api/admin/users/:id/role  → change user role
 *   POST   /api/admin/users/:id/reset-password → reset password
 *   DELETE /api/admin/users/:id       → delete user
 *   POST   /api/admin/users/:id/force-logout   → terminate all sessions
 *   GET    /api/admin/sessions        → all active sessions
 *   DELETE /api/admin/sessions/:id    → terminate session
 *   DELETE /api/admin/sessions/user/:userId → terminate all for user
 *   GET    /api/admin/analytics       → analytics data
 */
"use strict";

const express = require("express");
const bcrypt  = require("bcryptjs");
const crypto  = require("crypto");
const { query }          = require("../config/db");
const { authenticate, requireAdmin } = require("../middleware/auth");
const { logEvent }       = require("../logger/auditLogger");
const { parseRequestContext } = require("../utils/uaParser");
const { blacklistToken, revokeAllUserSessions } = require("../utils/tokenUtils");

const router = express.Router();
const SALT_ROUNDS = 12;

// All admin routes require authentication + admin role
router.use(authenticate, requireAdmin);

// ── GET /api/admin/logs ────────────────────────────────────────────────────
router.get("/logs", async (req, res) => {
  const page  = Math.max(parseInt(req.query.page)  || 1, 1);
  const limit = Math.min(parseInt(req.query.limit) || 50, 100);
  const offset = (page - 1) * limit;
  const action = req.query.action;
  const search = req.query.search;

  try {
    const filterParams = [];
    const conditions = [];

    if (action) {
      filterParams.push(action);
      conditions.push(`al.action = $${filterParams.length}`);
    }
    if (search) {
      filterParams.push(`%${search}%`);
      conditions.push(`(u.email ILIKE $${filterParams.length} OR al.ip_address ILIKE $${filterParams.length})`);
    }

    const whereClause = conditions.length ? ` WHERE ${conditions.join(" AND ")}` : "";

    const dataParams = [...filterParams, limit, offset];
    const sql = `
      SELECT
        al.id, al.action, al.ip_address, al.user_agent,
        al.metadata, al.created_at,
        u.email AS user_email, u.user_id_display,
        f.original_name AS file_name
      FROM audit_logs al
      LEFT JOIN users u ON u.id = al.user_id
      LEFT JOIN files f ON f.id = al.file_id
      ${whereClause}
      ORDER BY al.created_at DESC
      LIMIT $${filterParams.length + 1} OFFSET $${filterParams.length + 2}
    `;

    const countSql = `
      SELECT COUNT(*) FROM audit_logs al
      LEFT JOIN users u ON u.id = al.user_id
      ${whereClause}
    `;

    const [{ rows }, { rows: countRows }] = await Promise.all([
      query(sql, dataParams),
      query(countSql, filterParams),
    ]);

    res.json({
      logs:  rows,
      total: parseInt(countRows[0].count),
      page,
      limit,
    });
  } catch (err) {
    console.error("[Admin] Logs error:", err.message);
    res.status(500).json({ error: "Failed to retrieve audit logs." });
  }
});

// ── GET /api/admin/alerts ──────────────────────────────────────────────────
router.get("/alerts", async (req, res) => {
  const page     = Math.max(parseInt(req.query.page)  || 1, 1);
  const limit    = Math.min(parseInt(req.query.limit) || 50, 100);
  const offset   = (page - 1) * limit;
  const resolved = req.query.resolved === "true";

  try {
    const { rows } = await query(
      `SELECT
         ia.id, ia.alert_type, ia.severity, ia.ip_address,
         ia.details, ia.email_sent, ia.resolved, ia.resolved_at,
         ia.triggered_at, u.email AS user_email, u.user_id_display
       FROM ids_alerts ia
       LEFT JOIN users u ON u.id = ia.user_id
       WHERE ia.resolved = $1
       ORDER BY ia.triggered_at DESC
       LIMIT $2 OFFSET $3`,
      [resolved, limit, offset]
    );

    const { rows: countRows } = await query(
      "SELECT COUNT(*) FROM ids_alerts WHERE resolved = $1",
      [resolved]
    );

    res.json({
      alerts: rows,
      total:  parseInt(countRows[0].count),
      page,
      limit,
    });
  } catch (err) {
    console.error("[Admin] Alerts error:", err.message);
    res.status(500).json({ error: "Failed to retrieve alerts." });
  }
});

// ── GET /api/admin/users (enhanced with search/filter) ─────────────────────
router.get("/users", async (req, res) => {
  const page   = Math.max(parseInt(req.query.page)  || 1, 1);
  const limit  = Math.min(parseInt(req.query.limit) || 50, 100);
  const offset = (page - 1) * limit;
  const search = req.query.search;
  const role   = req.query.role;
  const status = req.query.status; // "active" | "blocked"

  try {
    const filterParams = [];
    const conditions = [];

    if (search) {
      filterParams.push(`%${search}%`);
      const idx = filterParams.length;
      conditions.push(`(u.email ILIKE $${idx} OR u.user_id_display ILIKE $${idx} OR u.username ILIKE $${idx} OR u.full_name ILIKE $${idx} OR u.phone_number ILIKE $${idx})`);
    }
    if (role) {
      filterParams.push(role);
      conditions.push(`u.role = $${filterParams.length}`);
    }
    if (status === "active") conditions.push("u.is_blocked = FALSE");
    if (status === "blocked") conditions.push("u.is_blocked = TRUE");

    const whereClause = conditions.length ? `WHERE ${conditions.join(" AND ")}` : "";

    const dataParams = [...filterParams, limit, offset];
    const { rows } = await query(
      `SELECT
         u.id, u.user_id_display, u.email, u.role, u.is_blocked, u.full_name,
         u.username, u.phone_number, u.profile_photo, u.last_login, u.created_at,
         u.upload_count, u.download_count, u.storage_used,
         COUNT(DISTINCT f.id) FILTER (WHERE f.deleted_at IS NULL) AS file_count,
         COUNT(DISTINCT ia.id) AS alert_count
       FROM users u
       LEFT JOIN files      f  ON f.owner_id = u.id
       LEFT JOIN ids_alerts ia ON ia.user_id  = u.id
       ${whereClause}
       GROUP BY u.id
       ORDER BY u.created_at DESC
       LIMIT $${filterParams.length + 1} OFFSET $${filterParams.length + 2}`,
      dataParams
    );

    const { rows: countRows } = await query(
      `SELECT COUNT(*) FROM users u ${whereClause}`,
      filterParams
    );

    res.json({
      users: rows.map((u) => ({
        id:             u.id,
        userIdDisplay:  u.user_id_display,
        email:          u.email,
        fullName:       u.full_name,
        username:       u.username,
        phoneNumber:    u.phone_number,
        profilePhoto:   u.profile_photo,
        role:           u.role,
        isBlocked:      u.is_blocked,
        lastLogin:      u.last_login,
        createdAt:      u.created_at,
        uploadCount:    u.upload_count,
        downloadCount:  u.download_count,
        storageUsed:    u.storage_used,
        fileCount:      parseInt(u.file_count) || 0,
        alertCount:     parseInt(u.alert_count) || 0,
      })),
      total: parseInt(countRows[0].count),
      page,
      limit,
    });
  } catch (err) {
    console.error("[Admin] Users error:", err.message);
    res.status(500).json({ error: "Failed to retrieve users." });
  }
});

// ── GET /api/admin/users/:id (detailed view) ──────────────────────────────
router.get("/users/:id", async (req, res) => {
  const { id } = req.params;
  try {
    // Personal info
    const { rows: userRows } = await query(
      `SELECT id, user_id_display, email, role, is_blocked, full_name, username,
              phone_number, date_of_birth, gender, address, city, state, country,
              profile_photo, bio, last_login, upload_count, download_count,
              storage_used, created_at, updated_at, failed_login_count, last_failed_login
       FROM users WHERE id = $1`,
      [id]
    );
    if (!userRows.length) return res.status(404).json({ error: "User not found." });
    const user = userRows[0];

    // Active sessions
    const { rows: sessions } = await query(
      `SELECT id, jti, ip_address, browser, device, os, location,
              is_active, created_at, expires_at, last_active_at
       FROM user_sessions WHERE user_id = $1
       ORDER BY created_at DESC LIMIT 20`,
      [id]
    );

    // Refresh tokens
    const { rows: refreshTokens } = await query(
      `SELECT id, family_id, is_revoked, created_at, expires_at
       FROM refresh_tokens WHERE user_id = $1
       ORDER BY created_at DESC LIMIT 20`,
      [id]
    );

    // Login history
    const { rows: loginHist } = await query(
      `SELECT id, login_time, ip_address, browser, device, os, location, success, failure_reason
       FROM login_history WHERE user_id = $1
       ORDER BY login_time DESC LIMIT 20`,
      [id]
    );

    // Files
    const { rows: files } = await query(
      `SELECT id, original_name, size_bytes, mime_type, created_at, deleted_at
       FROM files WHERE owner_id = $1
       ORDER BY created_at DESC LIMIT 20`,
      [id]
    );

    // Stats
    const { rows: sessionCount } = await query(
      "SELECT COUNT(*) FROM user_sessions WHERE user_id = $1 AND is_active = TRUE", [id]
    );
    const { rows: failedLogins } = await query(
      "SELECT COUNT(*) FROM login_history WHERE user_id = $1 AND success = FALSE", [id]
    );

    res.json({
      user: {
        // Personal
        id:              user.id,
        userIdDisplay:   user.user_id_display,
        email:           user.email,
        fullName:        user.full_name,
        username:        user.username,
        phoneNumber:     user.phone_number,
        dateOfBirth:     user.date_of_birth,
        gender:          user.gender,
        address:         user.address,
        city:            user.city,
        state:           user.state,
        country:         user.country,
        profilePhoto:    user.profile_photo,
        bio:             user.bio,
        role:            user.role,
        isBlocked:       user.is_blocked,
        createdAt:       user.created_at,
        updatedAt:       user.updated_at,
        lastLogin:       user.last_login,
      },
      security: {
        sessions,
        refreshTokens,
        loginHistory:     loginHist,
        failedLoginCount: parseInt(failedLogins[0].count),
        activeSessions:   parseInt(sessionCount[0].count),
      },
      files: {
        items: files,
        uploadCount:   user.upload_count,
        downloadCount: user.download_count,
        storageUsed:   user.storage_used,
      },
      statistics: {
        uploadCount:    user.upload_count,
        downloadCount:  user.download_count,
        activeSessions: parseInt(sessionCount[0].count),
        lastActivity:   user.last_login,
      },
    });
  } catch (err) {
    console.error("[Admin] User detail error:", err.message);
    res.status(500).json({ error: "Failed to retrieve user details." });
  }
});

// ── PUT /api/admin/users/:id ───────────────────────────────────────────────
router.put("/users/:id", async (req, res) => {
  const { id } = req.params;
  const ctx = parseRequestContext(req);

  const allowed = ["full_name", "username", "phone_number", "date_of_birth",
                   "gender", "address", "city", "state", "country", "bio"];
  const bodyMap = { fullName: "full_name", username: "username", phoneNumber: "phone_number",
                    dateOfBirth: "date_of_birth", gender: "gender", address: "address",
                    city: "city", state: "state", country: "country", bio: "bio" };

  try {
    const setClauses = [];
    const values = [];
    let paramIdx = 1;

    for (const [bodyKey, dbKey] of Object.entries(bodyMap)) {
      if (req.body[bodyKey] !== undefined) {
        setClauses.push(`${dbKey} = $${paramIdx}`);
        values.push(req.body[bodyKey]);
        paramIdx++;
      }
    }

    if (setClauses.length === 0) {
      return res.status(400).json({ error: "No fields to update." });
    }

    values.push(id);
    await query(`UPDATE users SET ${setClauses.join(", ")} WHERE id = $${paramIdx}`, values);

    await logEvent({
      userId: req.user.id, action: "profile_update", ip: ctx.ip,
      userAgent: req.headers["user-agent"],
      metadata: { adminAction: true, targetUserId: id },
    });

    res.json({ message: "User updated successfully." });
  } catch (err) {
    console.error("[Admin] Update user error:", err.message);
    res.status(500).json({ error: "Failed to update user." });
  }
});

// ── POST /api/admin/users/:id/block ───────────────────────────────────────
router.post("/users/:id/block", async (req, res) => {
  const { id } = req.params;
  const ctx = parseRequestContext(req);

  try {
    const { rows } = await query(
      "UPDATE users SET is_blocked = TRUE WHERE id = $1 AND role != 'admin' RETURNING id, email, username",
      [id]
    );
    if (!rows.length) {
      return res.status(404).json({ error: "User not found or cannot block an admin." });
    }
    await logEvent({
      userId: req.user.id, action: "admin_block", ip: ctx.ip,
      userAgent: req.headers["user-agent"],
      metadata: { targetUserId: id, targetEmail: rows[0].email },
    });
    await query(
      `INSERT INTO activity_logs (user_id, username, action, ip_address, device, details)
       VALUES ($1, $2, 'ACCOUNT_BLOCKED', $3, $4, $5)`,
      [id, rows[0].username || rows[0].email, ctx.ip, `${ctx.browser} / ${ctx.device}`,
       JSON.stringify({ blockedBy: req.user.email })]
    );
    res.json({ message: `User ${rows[0].email} has been blocked.` });
  } catch (err) {
    res.status(500).json({ error: "Failed to block user." });
  }
});

// ── POST /api/admin/users/:id/unblock ─────────────────────────────────────
router.post("/users/:id/unblock", async (req, res) => {
  const { id } = req.params;
  const ctx = parseRequestContext(req);

  try {
    const { rows } = await query(
      "UPDATE users SET is_blocked = FALSE WHERE id = $1 RETURNING id, email, username",
      [id]
    );
    if (!rows.length) {
      return res.status(404).json({ error: "User not found." });
    }
    await logEvent({
      userId: req.user.id, action: "admin_unblock", ip: ctx.ip,
      userAgent: req.headers["user-agent"],
      metadata: { targetUserId: id, targetEmail: rows[0].email },
    });
    await query(
      `INSERT INTO activity_logs (user_id, username, action, ip_address, device, details)
       VALUES ($1, $2, 'ACCOUNT_UNBLOCKED', $3, $4, $5)`,
      [id, rows[0].username || rows[0].email, ctx.ip, `${ctx.browser} / ${ctx.device}`,
       JSON.stringify({ unblockedBy: req.user.email })]
    );
    res.json({ message: `User ${rows[0].email} has been unblocked.` });
  } catch (err) {
    res.status(500).json({ error: "Failed to unblock user." });
  }
});

// ── PUT /api/admin/users/:id/role ──────────────────────────────────────────
router.put("/users/:id/role", async (req, res) => {
  const { id } = req.params;
  const { role } = req.body;
  const ctx = parseRequestContext(req);

  if (!["user", "admin"].includes(role)) {
    return res.status(400).json({ error: "Role must be 'user' or 'admin'." });
  }

  try {
    const { rows } = await query(
      "UPDATE users SET role = $1 WHERE id = $2 RETURNING id, email, username",
      [role, id]
    );
    if (!rows.length) return res.status(404).json({ error: "User not found." });

    await logEvent({
      userId: req.user.id, action: "role_change", ip: ctx.ip,
      userAgent: req.headers["user-agent"],
      metadata: { targetUserId: id, newRole: role },
    });
    await query(
      `INSERT INTO activity_logs (user_id, username, action, ip_address, device, details)
       VALUES ($1, $2, 'ROLE_CHANGE', $3, $4, $5)`,
      [id, rows[0].username || rows[0].email, ctx.ip, `${ctx.browser} / ${ctx.device}`,
       JSON.stringify({ newRole: role, changedBy: req.user.email })]
    );

    res.json({ message: `User role changed to ${role}.` });
  } catch (err) {
    res.status(500).json({ error: "Failed to change role." });
  }
});

// ── POST /api/admin/users/:id/reset-password ──────────────────────────────
router.post("/users/:id/reset-password", async (req, res) => {
  const { id } = req.params;
  const ctx = parseRequestContext(req);

  try {
    // Generate a random temporary password
    const tempPassword = crypto.randomBytes(8).toString("hex") + "A1!";
    const hash = await bcrypt.hash(tempPassword, SALT_ROUNDS);

    const { rows } = await query(
      "UPDATE users SET password_hash = $1 WHERE id = $2 AND role != 'admin' RETURNING id, email, username",
      [hash, id]
    );
    if (!rows.length) return res.status(404).json({ error: "User not found or cannot reset admin password." });

    await logEvent({
      userId: req.user.id, action: "password_reset", ip: ctx.ip,
      userAgent: req.headers["user-agent"],
      metadata: { targetUserId: id },
    });
    await query(
      `INSERT INTO activity_logs (user_id, username, action, ip_address, device, details)
       VALUES ($1, $2, 'PASSWORD_RESET', $3, $4, $5)`,
      [id, rows[0].username || rows[0].email, ctx.ip, `${ctx.browser} / ${ctx.device}`,
       JSON.stringify({ resetBy: req.user.email })]
    );

    res.json({ message: "Password reset successfully.", temporaryPassword: tempPassword });
  } catch (err) {
    res.status(500).json({ error: "Failed to reset password." });
  }
});

// ── DELETE /api/admin/users/:id ───────────────────────────────────────────
router.delete("/users/:id", async (req, res) => {
  const { id } = req.params;
  const ctx = parseRequestContext(req);

  try {
    // Prevent deleting admin accounts
    const { rows: check } = await query("SELECT role, email FROM users WHERE id = $1", [id]);
    if (!check.length) return res.status(404).json({ error: "User not found." });
    if (check[0].role === "admin") return res.status(403).json({ error: "Cannot delete admin accounts." });

    // Soft delete: block and mark
    await query("UPDATE users SET is_blocked = TRUE WHERE id = $1", [id]);

    // Revoke all sessions
    await revokeAllUserSessions(id, "account_deleted");

    await logEvent({
      userId: req.user.id, action: "user_delete", ip: ctx.ip,
      userAgent: req.headers["user-agent"],
      metadata: { targetUserId: id, targetEmail: check[0].email },
    });

    res.json({ message: `User ${check[0].email} has been deleted (blocked).` });
  } catch (err) {
    res.status(500).json({ error: "Failed to delete user." });
  }
});

// ── POST /api/admin/users/:id/force-logout ─────────────────────────────────
router.post("/users/:id/force-logout", async (req, res) => {
  const { id } = req.params;
  const ctx = parseRequestContext(req);

  try {
    await revokeAllUserSessions(id, "admin_force_logout");

    const { rows } = await query("SELECT email, username FROM users WHERE id = $1", [id]);
    const user = rows[0];

    await logEvent({
      userId: req.user.id, action: "force_logout", ip: ctx.ip,
      userAgent: req.headers["user-agent"],
      metadata: { targetUserId: id },
    });
    await query(
      `INSERT INTO activity_logs (user_id, username, action, ip_address, device, details)
       VALUES ($1, $2, 'FORCE_LOGOUT', $3, $4, $5)`,
      [id, user?.username || user?.email || "unknown", ctx.ip,
       `${ctx.browser} / ${ctx.device}`,
       JSON.stringify({ forcedBy: req.user.email })]
    );

    res.json({ message: "All sessions terminated for user." });
  } catch (err) {
    res.status(500).json({ error: "Failed to force logout." });
  }
});

// ── POST /api/admin/alerts/:id/resolve ────────────────────────────────────
router.post("/alerts/:id/resolve", async (req, res) => {
  try {
    const { rows } = await query(
      `UPDATE ids_alerts
       SET resolved = TRUE, resolved_at = NOW()
       WHERE id = $1 AND resolved = FALSE
       RETURNING id, alert_type`,
      [req.params.id]
    );
    if (!rows.length) {
      return res.status(404).json({ error: "Alert not found or already resolved." });
    }
    res.json({ message: `Alert ${rows[0].alert_type} resolved.`, alertId: rows[0].id });
  } catch (err) {
    res.status(500).json({ error: "Failed to resolve alert." });
  }
});

// ── GET /api/admin/sessions ────────────────────────────────────────────────
router.get("/sessions", async (req, res) => {
  const page  = Math.max(parseInt(req.query.page)  || 1, 1);
  const limit = Math.min(parseInt(req.query.limit) || 50, 100);
  const offset = (page - 1) * limit;
  const activeOnly = req.query.active !== "false";

  try {
    const activeFilter = activeOnly ? "AND us.is_active = TRUE" : "";
    const { rows } = await query(
      `SELECT us.id, us.jti, us.ip_address, us.browser, us.device, us.os,
              us.location, us.is_active, us.created_at, us.expires_at,
              us.last_active_at, us.revoked_at, us.user_agent,
              u.id AS user_uuid, u.user_id_display, u.email, u.username, u.profile_photo
       FROM user_sessions us
       JOIN users u ON u.id = us.user_id
       WHERE 1=1 ${activeFilter}
       ORDER BY us.created_at DESC
       LIMIT $1 OFFSET $2`,
      [limit, offset]
    );

    const { rows: countRows } = await query(
      `SELECT COUNT(*) FROM user_sessions us WHERE 1=1 ${activeFilter}`, []
    );

    res.json({
      sessions: rows.map((s) => ({
        id:             s.id,
        jti:            s.jti,
        userId:         s.user_id_display,
        userUuid:       s.user_uuid,
        email:          s.email,
        username:       s.username,
        profilePhoto:   s.profile_photo,
        ipAddress:      s.ip_address,
        browser:        s.browser,
        device:         s.device,
        os:             s.os,
        location:       s.location,
        userAgent:      s.user_agent,
        isActive:       s.is_active,
        createdAt:      s.created_at,
        expiresAt:      s.expires_at,
        lastActiveAt:   s.last_active_at,
        revokedAt:      s.revoked_at,
        status:         s.revoked_at ? "revoked" : !s.is_active ? "expired" :
                        new Date(s.expires_at) < new Date() ? "expired" : "active",
      })),
      total: parseInt(countRows[0].count),
      page,
      limit,
    });
  } catch (err) {
    console.error("[Admin] Sessions error:", err.message);
    res.status(500).json({ error: "Failed to retrieve sessions." });
  }
});

// ── DELETE /api/admin/sessions/:id ─────────────────────────────────────────
router.delete("/sessions/:id", async (req, res) => {
  const ctx = parseRequestContext(req);

  try {
    const { rows } = await query(
      "SELECT id, jti, expires_at, user_id FROM user_sessions WHERE id = $1 AND is_active = TRUE",
      [req.params.id]
    );
    if (!rows.length) return res.status(404).json({ error: "Session not found." });

    const session = rows[0];
    await blacklistToken(session.jti, session.user_id, "admin_terminate", session.expires_at);
    await query("UPDATE user_sessions SET is_active = FALSE, revoked_at = NOW() WHERE id = $1", [req.params.id]);
    await query("UPDATE refresh_tokens SET is_revoked = TRUE WHERE session_id = $1", [req.params.id]);

    res.json({ message: "Session terminated." });
  } catch (err) {
    res.status(500).json({ error: "Failed to terminate session." });
  }
});

// ── DELETE /api/admin/sessions/user/:userId ────────────────────────────────
router.delete("/sessions/user/:userId", async (req, res) => {
  try {
    await revokeAllUserSessions(req.params.userId, "admin_terminate_all");
    res.json({ message: "All sessions terminated for user." });
  } catch (err) {
    res.status(500).json({ error: "Failed to terminate sessions." });
  }
});

// ── GET /api/admin/analytics ───────────────────────────────────────────────
router.get("/analytics", async (req, res) => {
  try {
    // Summary cards
    const [
      totalUsers, activeUsers, blockedUsers, onlineUsers,
      totalFiles, uploadsToday, downloadsToday, storageSql,
      activeSessions, jwtIssued, failedLogins, idsAlerts,
    ] = await Promise.all([
      query("SELECT COUNT(*) FROM users"),
      query("SELECT COUNT(*) FROM users WHERE is_blocked = FALSE"),
      query("SELECT COUNT(*) FROM users WHERE is_blocked = TRUE"),
      query("SELECT COUNT(DISTINCT user_id) FROM user_sessions WHERE is_active = TRUE AND expires_at > NOW()"),
      query("SELECT COUNT(*) FROM files WHERE deleted_at IS NULL"),
      query("SELECT COUNT(*) FROM audit_logs WHERE action = 'upload' AND created_at >= CURRENT_DATE"),
      query("SELECT COUNT(*) FROM audit_logs WHERE action = 'download' AND created_at >= CURRENT_DATE"),
      query("SELECT COALESCE(SUM(storage_used), 0) AS total FROM users"),
      query("SELECT COUNT(*) FROM user_sessions WHERE is_active = TRUE AND expires_at > NOW()"),
      query("SELECT COUNT(*) FROM user_sessions"),
      query("SELECT COUNT(*) FROM login_history WHERE success = FALSE AND login_time >= CURRENT_DATE"),
      query("SELECT COUNT(*) FROM ids_alerts WHERE resolved = FALSE"),
    ]);

    // Time-series: user growth (last 12 months)
    const { rows: userGrowth } = await query(`
      SELECT DATE_TRUNC('month', created_at) AS month, COUNT(*) AS count
      FROM users
      WHERE created_at >= NOW() - INTERVAL '12 months'
      GROUP BY month ORDER BY month
    `);

    // Time-series: login activity (last 30 days)
    const { rows: loginActivity } = await query(`
      SELECT DATE_TRUNC('day', login_time) AS day,
             COUNT(*) FILTER (WHERE success = TRUE) AS successful,
             COUNT(*) FILTER (WHERE success = FALSE) AS failed
      FROM login_history
      WHERE login_time >= NOW() - INTERVAL '30 days'
      GROUP BY day ORDER BY day
    `);

    // Time-series: upload/download activity (last 30 days)
    const { rows: fileActivity } = await query(`
      SELECT DATE_TRUNC('day', created_at) AS day,
             COUNT(*) FILTER (WHERE action = 'upload') AS uploads,
             COUNT(*) FILTER (WHERE action = 'download') AS downloads
      FROM audit_logs
      WHERE action IN ('upload', 'download') AND created_at >= NOW() - INTERVAL '30 days'
      GROUP BY day ORDER BY day
    `);

    // Time-series: security events (last 30 days)
    const { rows: securityEvents } = await query(`
      SELECT DATE_TRUNC('day', triggered_at) AS day, COUNT(*) AS count,
             severity
      FROM ids_alerts
      WHERE triggered_at >= NOW() - INTERVAL '30 days'
      GROUP BY day, severity ORDER BY day
    `);

    res.json({
      cards: {
        totalUsers:     parseInt(totalUsers.rows[0].count),
        activeUsers:    parseInt(activeUsers.rows[0].count),
        blockedUsers:   parseInt(blockedUsers.rows[0].count),
        onlineUsers:    parseInt(onlineUsers.rows[0].count),
        totalFiles:     parseInt(totalFiles.rows[0].count),
        uploadsToday:   parseInt(uploadsToday.rows[0].count),
        downloadsToday: parseInt(downloadsToday.rows[0].count),
        storageUsed:    parseInt(storageSql.rows[0].total),
        activeSessions: parseInt(activeSessions.rows[0].count),
        jwtTokensIssued: parseInt(jwtIssued.rows[0].count),
        failedLogins:   parseInt(failedLogins.rows[0].count),
        idsAlerts:      parseInt(idsAlerts.rows[0].count),
      },
      charts: {
        userGrowth:     userGrowth,
        loginActivity:  loginActivity,
        fileActivity:   fileActivity,
        securityEvents: securityEvents,
      },
    });
  } catch (err) {
    console.error("[Admin] Analytics error:", err.message);
    res.status(500).json({ error: "Failed to retrieve analytics." });
  }
});

module.exports = router;
