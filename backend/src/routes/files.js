/**
 * files.js — File transfer routes (v2.0)
 *
 * POST   /api/files/upload        → encrypt & store file
 * GET    /api/files               → list user's files
 * GET    /api/files/:id/download  → decrypt & stream file
 * DELETE /api/files/:id           → soft delete
 *
 * v2.0: Added activity logging, user stats tracking (upload/download/storage counts)
 */
"use strict";

const express = require("express");
const multer  = require("multer");
const path    = require("path");
const fs      = require("fs");
const { v4: uuidv4 } = require("uuid");

const { query }              = require("../config/db");
const { authenticate }       = require("../middleware/auth");
const { downloadRateLimit, uploadBurstCheck } = require("../middleware/ids");
const { logEvent }           = require("../logger/auditLogger");
const { parseRequestContext } = require("../utils/uaParser");
const {
  encryptFile,
  decryptFile,
  wrapAesKey,
  unwrapAesKey,
  hashFile,
  decryptWithMasterKey,
} = require("../crypto/hybridCrypto");

const router = express.Router();
const MAX_SIZE_BYTES = (parseInt(process.env.MAX_FILE_SIZE_MB) || 500) * 1024 * 1024;
const UPLOADS_DIR    = path.resolve(process.env.UPLOADS_DIR || "./uploads");

// Ensure uploads directory exists
if (!fs.existsSync(UPLOADS_DIR)) fs.mkdirSync(UPLOADS_DIR, { recursive: true });

// ── Multer: memory storage (encrypt before writing to disk) ────────────────
const upload = multer({
  storage: multer.memoryStorage(),
  limits:  { fileSize: MAX_SIZE_BYTES },
  fileFilter: (_req, file, cb) => {
    // Block dangerous file types
    const blocked = [".exe", ".bat", ".cmd", ".sh", ".ps1", ".msi"];
    const ext = path.extname(file.originalname).toLowerCase();
    if (blocked.includes(ext)) {
      return cb(new Error(`File type ${ext} is not allowed.`));
    }
    cb(null, true);
  },
});

// ── POST /api/files/upload ─────────────────────────────────────────────────
router.post(
  "/upload",
  authenticate,
  uploadBurstCheck,
  upload.single("file"),
  async (req, res) => {
    if (!req.file) {
      return res.status(400).json({ error: "No file provided." });
    }

    const ctx = parseRequestContext(req);

    try {
      const fileBuffer = req.file.buffer;

      // 1. Hash original plaintext
      const sha256Hash = hashFile(fileBuffer);

      // 2. AES-256-GCM encrypt
      const { ciphertext, iv, authTag, aesKey } = encryptFile(fileBuffer);

      // 3. Get user's public key and RSA-wrap the AES key
      const { rows: userRows } = await query(
        "SELECT public_key FROM users WHERE id = $1",
        [req.user.id]
      );
      if (!userRows.length) return res.status(404).json({ error: "User not found." });

      const encryptedAesKey = wrapAesKey(aesKey, userRows[0].public_key);

      // 4. Write encrypted file to disk asynchronously (non-blocking)
      const storedName = `${uuidv4()}.enc`;
      const filePath   = path.join(UPLOADS_DIR, storedName);
      await fs.promises.writeFile(filePath, ciphertext);

      // 5. Insert metadata into DB
      const { rows } = await query(
        `INSERT INTO files
           (owner_id, original_name, stored_name, size_bytes, mime_type,
            sha256_hash, encrypted_aes_key, iv, auth_tag)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
         RETURNING id, original_name, size_bytes, created_at`,
        [
          req.user.id,
          req.file.originalname,
          storedName,
          req.file.size,
          req.file.mimetype,
          sha256Hash,
          encryptedAesKey,
          iv,
          authTag,
        ]
      );

      const file = rows[0];

      // 6. Update user stats (non-blocking)
      query(
        "UPDATE users SET upload_count = upload_count + 1, storage_used = storage_used + $1 WHERE id = $2",
        [req.file.size, req.user.id]
      ).catch(() => {});

      // 7. Audit log
      await logEvent({
        userId:    req.user.id,
        fileId:    file.id,
        action:    "upload",
        ip:        ctx.ip,
        userAgent: req.headers["user-agent"],
        metadata:  { originalName: file.original_name, size: file.size_bytes },
      });

      // 8. Activity log
      query(
        `INSERT INTO activity_logs (user_id, username, action, ip_address, device, details)
         VALUES ($1, $2, 'UPLOAD', $3, $4, $5)`,
        [req.user.id, req.user.username || req.user.email, ctx.ip,
         `${ctx.browser} / ${ctx.device}`,
         JSON.stringify({ fileName: file.original_name, sizeBytes: file.size_bytes })]
      ).catch(() => {});

      res.status(201).json({
        message: "File uploaded and encrypted successfully.",
        file: {
          id:           file.id,
          originalName: file.original_name,
          sizeBytes:    file.size_bytes,
          createdAt:    file.created_at,
          encrypted:    true,
          algorithm:    "AES-256-GCM + RSA-2048-OAEP",
        },
      });
    } catch (err) {
      console.error("[Files] Upload error:", err.message);
      if (err.code === "LIMIT_FILE_SIZE") {
        return res.status(413).json({ error: `File exceeds ${process.env.MAX_FILE_SIZE_MB || 500} MB limit.` });
      }
      res.status(500).json({ error: "Upload failed. Please try again." });
    }
  }
);

// ── GET /api/files ─────────────────────────────────────────────────────────
router.get("/", authenticate, async (req, res) => {
  try {
    const { rows } = await query(
      `SELECT id, original_name, size_bytes, mime_type, sha256_hash, created_at
       FROM files
       WHERE owner_id = $1 AND deleted_at IS NULL
       ORDER BY created_at DESC`,
      [req.user.id]
    );
    res.json({
      files: rows.map((f) => ({
        id:           f.id,
        originalName: f.original_name,
        sizeBytes:    f.size_bytes,
        mimeType:     f.mime_type,
        sha256Hash:   f.sha256_hash,
        createdAt:    f.created_at,
        encrypted:    true,
      })),
    });
  } catch (err) {
    console.error("[Files] List error:", err.message);
    res.status(500).json({ error: "Failed to retrieve files." });
  }
});

// ── GET /api/files/:id/download ────────────────────────────────────────────
router.get("/:id/download", authenticate, downloadRateLimit, async (req, res) => {
  const ctx = parseRequestContext(req);

  try {
    // Fetch file metadata (owner-gated)
    const { rows } = await query(
      `SELECT f.*, u.encrypted_private_key
       FROM files f
       JOIN users u ON u.id = f.owner_id
       WHERE f.id = $1 AND f.owner_id = $2 AND f.deleted_at IS NULL`,
      [req.params.id, req.user.id]
    );

    if (!rows.length) {
      return res.status(404).json({ error: "File not found or access denied." });
    }

    const file = rows[0];

    // Decrypt user's private key with master key
    const privateKeyPem = decryptWithMasterKey(file.encrypted_private_key);

    // RSA-unwrap AES key
    const aesKey = unwrapAesKey(file.encrypted_aes_key, privateKeyPem);

    // Read encrypted file from disk (async, non-blocking)
    const filePath = path.join(UPLOADS_DIR, file.stored_name);
    if (!fs.existsSync(filePath)) {
      return res.status(404).json({ error: "Encrypted file not found on disk." });
    }
    const ciphertext = await fs.promises.readFile(filePath);

    // AES-256-GCM decrypt (auth tag verified internally — throws on tamper)
    const plaintext = decryptFile(ciphertext, file.iv, file.auth_tag, aesKey);

    // ── Integrity check: verify decrypted content matches stored SHA-256 ────
    const actualHash = hashFile(plaintext);
    if (actualHash !== file.sha256_hash) {
      console.error(`[Files] Integrity check FAILED for file ${file.id}: expected ${file.sha256_hash}, got ${actualHash}`);
      return res.status(500).json({ error: "File integrity check failed. File may be corrupted." });
    }

    // Update user download count (non-blocking)
    query(
      "UPDATE users SET download_count = download_count + 1 WHERE id = $1",
      [req.user.id]
    ).catch(() => {});

    // Audit log
    await logEvent({
      userId:    req.user.id,
      fileId:    file.id,
      action:    "download",
      ip:        ctx.ip,
      userAgent: req.headers["user-agent"],
      metadata:  { originalName: file.original_name },
    });

    // Activity log (non-blocking)
    query(
      `INSERT INTO activity_logs (user_id, username, action, ip_address, device, details)
       VALUES ($1, $2, 'DOWNLOAD', $3, $4, $5)`,
      [req.user.id, req.user.username || req.user.email, ctx.ip,
       `${ctx.browser} / ${ctx.device}`,
       JSON.stringify({ fileName: file.original_name })]
    ).catch(() => {});

    // Stream decrypted file to client
    res.setHeader("Content-Disposition", `attachment; filename="${encodeURIComponent(file.original_name)}"`);
    res.setHeader("Content-Type", file.mime_type || "application/octet-stream");
    res.setHeader("Content-Length", plaintext.length);
    res.setHeader("X-File-Hash-SHA256", file.sha256_hash);
    res.send(plaintext);
  } catch (err) {
    console.error("[Files] Download error:", err.message);
    res.status(500).json({ error: "Download failed. Please try again." });
  }
});

// ── DELETE /api/files/:id ──────────────────────────────────────────────────
router.delete("/:id", authenticate, async (req, res) => {
  const ctx = parseRequestContext(req);

  try {
    const { rows } = await query(
      `UPDATE files
       SET deleted_at = NOW()
       WHERE id = $1 AND owner_id = $2 AND deleted_at IS NULL
       RETURNING id, original_name, size_bytes`,
      [req.params.id, req.user.id]
    );

    if (!rows.length) {
      return res.status(404).json({ error: "File not found or already deleted." });
    }

    // Update storage used (non-blocking)
    query(
      "UPDATE users SET storage_used = GREATEST(0, storage_used - $1) WHERE id = $2",
      [rows[0].size_bytes || 0, req.user.id]
    ).catch(() => {});

    await logEvent({
      userId:    req.user.id,
      fileId:    rows[0].id,
      action:    "delete",
      ip:        ctx.ip,
      userAgent: req.headers["user-agent"],
      metadata:  { originalName: rows[0].original_name },
    });

    // Activity log (non-blocking)
    query(
      `INSERT INTO activity_logs (user_id, username, action, ip_address, device, details)
       VALUES ($1, $2, 'DELETE', $3, $4, $5)`,
      [req.user.id, req.user.username || req.user.email, ctx.ip,
       `${ctx.browser} / ${ctx.device}`,
       JSON.stringify({ fileName: rows[0].original_name })]
    ).catch(() => {});

    res.json({ message: "File deleted successfully.", fileId: rows[0].id });
  } catch (err) {
    console.error("[Files] Delete error:", err.message);
    res.status(500).json({ error: "Delete failed." });
  }
});

module.exports = router;
