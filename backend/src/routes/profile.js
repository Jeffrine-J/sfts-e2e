/**
 * profile.js — User profile management routes (v2.0)
 *
 * GET    /api/profile              → get full profile
 * PUT    /api/profile              → update profile fields
 * POST   /api/profile/avatar       → upload profile photo
 * GET    /api/profile/avatar/:file → serve avatar
 * PUT    /api/profile/password     → change password
 * GET    /api/profile/stats        → storage & activity stats
 */
"use strict";

const express = require("express");
const multer  = require("multer");
const path    = require("path");
const fs      = require("fs");
const bcrypt  = require("bcryptjs");
const { body, validationResult } = require("express-validator");

const { query }          = require("../config/db");
const { authenticate }   = require("../middleware/auth");
const { logEvent }       = require("../logger/auditLogger");
const { parseRequestContext } = require("../utils/uaParser");

const router = express.Router();

const AVATARS_DIR    = path.resolve(process.env.AVATARS_DIR || "./uploads/avatars");
const MAX_AVATAR_MB  = parseInt(process.env.MAX_AVATAR_SIZE_MB) || 5;
const SALT_ROUNDS    = 12;

// Ensure avatars directory exists
if (!fs.existsSync(AVATARS_DIR)) fs.mkdirSync(AVATARS_DIR, { recursive: true });

// Multer for avatar uploads
const avatarUpload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, AVATARS_DIR),
    filename: (req, file, cb) => {
      const ext = path.extname(file.originalname).toLowerCase();
      cb(null, `${req.user.id}${ext}`);
    },
  }),
  limits: { fileSize: MAX_AVATAR_MB * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const allowed = [".jpg", ".jpeg", ".png", ".gif", ".webp"];
    const ext = path.extname(file.originalname).toLowerCase();
    if (!allowed.includes(ext)) {
      return cb(new Error("Only image files are allowed (jpg, png, gif, webp)."));
    }
    cb(null, true);
  },
});

// All profile routes require authentication
router.use(authenticate);

// ── GET /api/profile ───────────────────────────────────────────────────────
router.get("/", async (req, res) => {
  try {
    const { rows } = await query(
      `SELECT id, user_id_display, email, role, is_blocked, full_name, username,
              phone_number, date_of_birth, gender, address, city, state, country,
              profile_photo, bio, last_login, upload_count, download_count,
              storage_used, created_at, updated_at
       FROM users WHERE id = $1`,
      [req.user.id]
    );
    if (!rows.length) return res.status(404).json({ error: "User not found." });

    const u = rows[0];
    res.json({
      profile: {
        userId:         u.user_id_display,
        id:             u.id,
        email:          u.email,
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
        role:           u.role,
        accountStatus:  u.is_blocked ? "blocked" : "active",
        registrationDate: u.created_at,
        lastLogin:      u.last_login,
        uploadCount:    u.upload_count,
        downloadCount:  u.download_count,
        storageUsed:    u.storage_used,
        updatedAt:      u.updated_at,
      },
    });
  } catch (err) {
    console.error("[Profile] Get error:", err.message);
    res.status(500).json({ error: "Failed to fetch profile." });
  }
});

// ── PUT /api/profile ───────────────────────────────────────────────────────
router.put(
  "/",
  [
    body("fullName").optional().trim().isLength({ max: 255 }),
    body("username").optional().trim().isLength({ min: 3, max: 100 })
      .matches(/^[a-zA-Z0-9_]+$/).withMessage("Alphanumeric + underscores only"),
    body("phoneNumber").optional().trim().isLength({ max: 20 }),
    body("dateOfBirth").optional().isISO8601().toDate(),
    body("gender").optional().isIn(["male", "female", "other", "prefer_not_to_say"]),
    body("address").optional().trim().isLength({ max: 500 }),
    body("city").optional().trim().isLength({ max: 100 }),
    body("state").optional().trim().isLength({ max: 100 }),
    body("country").optional().trim().isLength({ max: 100 }),
    body("bio").optional().trim().isLength({ max: 1000 }),
  ],
  async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ error: errors.array().map(e => e.msg).join("; ") });
    }

    const ctx = parseRequestContext(req);
    const fields = ["fullName", "username", "phoneNumber", "dateOfBirth", "gender",
                    "address", "city", "state", "country", "bio"];
    const dbFields = ["full_name", "username", "phone_number", "date_of_birth", "gender",
                      "address", "city", "state", "country", "bio"];

    try {
      // Check username uniqueness
      if (req.body.username) {
        const { rows: existing } = await query(
          "SELECT id FROM users WHERE username = $1 AND id != $2",
          [req.body.username, req.user.id]
        );
        if (existing.length) {
          return res.status(409).json({ error: "Username already taken." });
        }
      }

      // Build dynamic UPDATE query
      const setClauses = [];
      const values = [];
      let paramIdx = 1;

      for (let i = 0; i < fields.length; i++) {
        if (req.body[fields[i]] !== undefined) {
          setClauses.push(`${dbFields[i]} = $${paramIdx}`);
          values.push(req.body[fields[i]]);
          paramIdx++;
        }
      }

      if (setClauses.length === 0) {
        return res.status(400).json({ error: "No fields to update." });
      }

      values.push(req.user.id);
      const sql = `UPDATE users SET ${setClauses.join(", ")} WHERE id = $${paramIdx}
                   RETURNING id, user_id_display, email, full_name, username`;
      const { rows } = await query(sql, values);

      // Audit & activity log
      await logEvent({
        userId:    req.user.id,
        action:    "profile_update",
        ip:        ctx.ip,
        userAgent: req.headers["user-agent"],
        metadata:  { updatedFields: setClauses.map(c => c.split(" = ")[0]) },
      });

      await query(
        `INSERT INTO activity_logs (user_id, username, action, ip_address, device, details)
         VALUES ($1, $2, 'PROFILE_UPDATE', $3, $4, $5)`,
        [req.user.id, req.user.username || req.user.email, ctx.ip,
         `${ctx.browser} / ${ctx.device}`,
         JSON.stringify({ updatedFields: setClauses.map(c => c.split(" = ")[0]) })]
      );

      res.json({ message: "Profile updated successfully.", user: rows[0] });
    } catch (err) {
      console.error("[Profile] Update error:", err.message);
      res.status(500).json({ error: "Failed to update profile." });
    }
  }
);

// ── POST /api/profile/avatar ───────────────────────────────────────────────
router.post("/avatar", avatarUpload.single("avatar"), async (req, res) => {
  if (!req.file) {
    return res.status(400).json({ error: "No image file provided." });
  }

  try {
    const filename = req.file.filename;

    // Update user record
    await query(
      "UPDATE users SET profile_photo = $1 WHERE id = $2",
      [filename, req.user.id]
    );

    const ctx = parseRequestContext(req);
    await query(
      `INSERT INTO activity_logs (user_id, username, action, ip_address, device, details)
       VALUES ($1, $2, 'PROFILE_UPDATE', $3, $4, $5)`,
      [req.user.id, req.user.username || req.user.email, ctx.ip,
       `${ctx.browser} / ${ctx.device}`,
       JSON.stringify({ field: "profilePhoto", filename })]
    );

    res.json({
      message: "Profile photo uploaded successfully.",
      profilePhoto: filename,
    });
  } catch (err) {
    console.error("[Profile] Avatar upload error:", err.message);
    res.status(500).json({ error: "Failed to upload profile photo." });
  }
});

// ── GET /api/profile/avatar/:filename ──────────────────────────────────────
router.get("/avatar/:filename", (req, res) => {
  const filePath = path.join(AVATARS_DIR, path.basename(req.params.filename));
  if (!fs.existsSync(filePath)) {
    return res.status(404).json({ error: "Avatar not found." });
  }
  res.sendFile(filePath);
});

// ── PUT /api/profile/password ──────────────────────────────────────────────
router.put(
  "/password",
  [
    body("currentPassword").notEmpty().withMessage("Current password required"),
    body("newPassword")
      .isLength({ min: 8 })
      .matches(/[A-Z]/).withMessage("Must include uppercase")
      .matches(/[0-9]/).withMessage("Must include a number")
      .matches(/[^A-Za-z0-9]/).withMessage("Must include a special character"),
  ],
  async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ error: errors.array().map(e => e.msg).join("; ") });
    }

    const { currentPassword, newPassword } = req.body;
    const ctx = parseRequestContext(req);

    try {
      // Verify current password
      const { rows } = await query(
        "SELECT password_hash FROM users WHERE id = $1",
        [req.user.id]
      );
      if (!rows.length) return res.status(404).json({ error: "User not found." });

      const match = await bcrypt.compare(currentPassword, rows[0].password_hash);
      if (!match) {
        return res.status(401).json({ error: "Current password is incorrect." });
      }

      // Hash new password
      const newHash = await bcrypt.hash(newPassword, SALT_ROUNDS);
      await query("UPDATE users SET password_hash = $1 WHERE id = $2", [newHash, req.user.id]);

      // Audit & activity log
      await logEvent({
        userId: req.user.id,
        action: "password_change",
        ip:     ctx.ip,
        userAgent: req.headers["user-agent"],
      });

      await query(
        `INSERT INTO activity_logs (user_id, username, action, ip_address, device, details)
         VALUES ($1, $2, 'PASSWORD_CHANGE', $3, $4, '{}')`,
        [req.user.id, req.user.username || req.user.email, ctx.ip,
         `${ctx.browser} / ${ctx.device}`]
      );

      res.json({ message: "Password changed successfully." });
    } catch (err) {
      console.error("[Profile] Password change error:", err.message);
      res.status(500).json({ error: "Failed to change password." });
    }
  }
);

// ── GET /api/profile/stats ─────────────────────────────────────────────────
router.get("/stats", async (req, res) => {
  try {
    const { rows } = await query(
      `SELECT upload_count, download_count, storage_used, created_at, last_login
       FROM users WHERE id = $1`,
      [req.user.id]
    );
    if (!rows.length) return res.status(404).json({ error: "User not found." });

    // Get active sessions count
    const { rows: sessionRows } = await query(
      "SELECT COUNT(*) FROM user_sessions WHERE user_id = $1 AND is_active = TRUE",
      [req.user.id]
    );

    // Get total files count
    const { rows: fileRows } = await query(
      "SELECT COUNT(*) FROM files WHERE owner_id = $1 AND deleted_at IS NULL",
      [req.user.id]
    );

    res.json({
      stats: {
        uploadCount:    rows[0].upload_count,
        downloadCount:  rows[0].download_count,
        storageUsed:    rows[0].storage_used,
        activeSessions: parseInt(sessionRows[0].count),
        totalFiles:     parseInt(fileRows[0].count),
        memberSince:    rows[0].created_at,
        lastLogin:      rows[0].last_login,
      },
    });
  } catch (err) {
    console.error("[Profile] Stats error:", err.message);
    res.status(500).json({ error: "Failed to fetch stats." });
  }
});

module.exports = router;
