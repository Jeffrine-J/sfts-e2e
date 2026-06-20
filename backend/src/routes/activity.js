/**
 * activity.js — Activity timeline/log routes (v2.0)
 *
 * GET /api/activity  → paginated activity log for current user
 *                      Admin can pass ?userId=xxx to view any user's activity
 *                      Supports ?format=timeline or ?format=table
 */
"use strict";

const express = require("express");
const { query }        = require("../config/db");
const { authenticate } = require("../middleware/auth");

const router = express.Router();
router.use(authenticate);

// ── GET /api/activity ──────────────────────────────────────────────────────
router.get("/", async (req, res) => {
  const page   = Math.max(parseInt(req.query.page) || 1, 1);
  const limit  = Math.min(parseInt(req.query.limit) || 30, 100);
  const offset = (page - 1) * limit;
  const action = req.query.action; // optional filter

  // Admin can view any user's activity
  let targetUserId = req.user.id;
  if (req.query.userId && req.user.role === "admin") {
    targetUserId = req.query.userId;
  }

  try {
    const filterParams = [targetUserId];
    let whereClause = "WHERE al.user_id = $1";
    
    if (action) {
      filterParams.push(action);
      whereClause += ` AND al.action = $${filterParams.length}`;
    }

    const dataParams = [...filterParams, limit, offset];
    const { rows } = await query(
      `SELECT al.id, al.user_id, al.username, al.action, al.timestamp,
              al.ip_address, al.device, al.details,
              u.email, u.user_id_display, u.profile_photo
       FROM activity_logs al
       LEFT JOIN users u ON u.id = al.user_id
       ${whereClause}
       ORDER BY al.timestamp DESC
       LIMIT $${filterParams.length + 1} OFFSET $${filterParams.length + 2}`,
      dataParams
    );

    const { rows: countRows } = await query(
      `SELECT COUNT(*) FROM activity_logs al ${whereClause}`,
      filterParams
    );

    // Action metadata for display
    const actionMeta = {
      REGISTER:           { icon: "👤", color: "success", label: "Registered" },
      LOGIN:              { icon: "🔓", color: "success", label: "Logged In" },
      LOGOUT:             { icon: "🔒", color: "neutral", label: "Logged Out" },
      UPLOAD:             { icon: "⬆️", color: "info",    label: "Uploaded File" },
      DOWNLOAD:           { icon: "⬇️", color: "info",    label: "Downloaded File" },
      DELETE:             { icon: "🗑️", color: "danger",  label: "Deleted File" },
      PROFILE_UPDATE:     { icon: "✏️", color: "warning", label: "Updated Profile" },
      PASSWORD_CHANGE:    { icon: "🔑", color: "warning", label: "Changed Password" },
      TOKEN_REVOKED:      { icon: "🚫", color: "danger",  label: "Token Revoked" },
      ACCOUNT_BLOCKED:    { icon: "🚫", color: "danger",  label: "Account Blocked" },
      ACCOUNT_UNBLOCKED:  { icon: "✅", color: "success", label: "Account Unblocked" },
      SESSION_TERMINATED: { icon: "⏏️", color: "warning", label: "Session Terminated" },
      FORCE_LOGOUT:       { icon: "⚡", color: "danger",  label: "Force Logout" },
      ROLE_CHANGE:        { icon: "👑", color: "warning", label: "Role Changed" },
      PASSWORD_RESET:     { icon: "🔄", color: "warning", label: "Password Reset" },
    };

    const activities = rows.map((a) => ({
      id:           a.id,
      userId:       a.user_id_display,
      email:        a.email,
      username:     a.username,
      profilePhoto: a.profile_photo,
      action:       a.action,
      timestamp:    a.timestamp,
      ipAddress:    a.ip_address,
      device:       a.device,
      details:      a.details,
      meta:         actionMeta[a.action] || { icon: "•", color: "neutral", label: a.action },
    }));

    res.json({
      activities,
      total: parseInt(countRows[0].count),
      page,
      limit,
    });
  } catch (err) {
    console.error("[Activity] Error:", err.message);
    res.status(500).json({ error: "Failed to retrieve activity log." });
  }
});

module.exports = router;
