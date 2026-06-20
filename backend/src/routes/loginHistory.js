/**
 * loginHistory.js — Login history routes (v2.0)
 *
 * GET /api/login-history  → paginated login history for current user
 *                           Admin can pass ?userId=xxx to view any user's history
 */
"use strict";

const express = require("express");
const { query }        = require("../config/db");
const { authenticate } = require("../middleware/auth");

const router = express.Router();
router.use(authenticate);

// ── GET /api/login-history ─────────────────────────────────────────────────
router.get("/", async (req, res) => {
  const page  = Math.max(parseInt(req.query.page) || 1, 1);
  const limit = Math.min(parseInt(req.query.limit) || 20, 100);
  const offset = (page - 1) * limit;

  // Admin can view any user's history
  let targetUserId = req.user.id;
  if (req.query.userId && req.user.role === "admin") {
    targetUserId = req.query.userId;
  }

  try {
    const { rows } = await query(
      `SELECT lh.id, lh.user_id, lh.login_time, lh.ip_address,
              lh.browser, lh.device, lh.os, lh.location,
              lh.success, lh.failure_reason,
              u.email, u.user_id_display, u.username
       FROM login_history lh
       LEFT JOIN users u ON u.id = lh.user_id
       WHERE lh.user_id = $1
       ORDER BY lh.login_time DESC
       LIMIT $2 OFFSET $3`,
      [targetUserId, limit, offset]
    );

    const { rows: countRows } = await query(
      "SELECT COUNT(*) FROM login_history WHERE user_id = $1",
      [targetUserId]
    );

    res.json({
      history: rows.map((h) => ({
        id:            h.id,
        userId:        h.user_id_display,
        email:         h.email,
        username:      h.username,
        loginTime:     h.login_time,
        ipAddress:     h.ip_address,
        browser:       h.browser,
        device:        h.device,
        os:            h.os,
        location:      h.location,
        success:       h.success,
        failureReason: h.failure_reason,
      })),
      total: parseInt(countRows[0].count),
      page,
      limit,
    });
  } catch (err) {
    console.error("[LoginHistory] Error:", err.message);
    res.status(500).json({ error: "Failed to retrieve login history." });
  }
});

module.exports = router;
