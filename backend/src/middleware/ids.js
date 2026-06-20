/**
 * ids.js — IDS Express middleware
 * Wraps idsEngine checks into reusable Express middleware functions.
 */
"use strict";

const { checkDownloadRate, checkLoginFailures, checkFileBurst } = require("../ids/idsEngine");

/**
 * Gets real client IP (supports X-Forwarded-For from Nginx proxy).
 */
function getClientIp(req) {
  return (
    req.headers["x-forwarded-for"]?.split(",")[0]?.trim() ||
    req.socket.remoteAddress ||
    "unknown"
  );
}

/**
 * Middleware: enforce download rate limit per IP.
 * Must be used on download routes. req.user must be set by authenticate().
 */
async function downloadRateLimit(req, res, next) {
  const ip = getClientIp(req);
  const userId = req.user?.id || null;

  try {
    const blocked = await checkDownloadRate(ip, userId);
    if (blocked) {
      return res.status(429).json({
        error: "Download rate limit exceeded. Suspicious activity flagged.",
        code:  "IDS_DOWNLOAD_LIMIT",
      });
    }
    next();
  } catch (err) {
    console.error("[IDS Middleware] downloadRateLimit error:", err.message);
    next(); // fail open — don't block legitimate users on Redis failure
  }
}

/**
 * Middleware: enforce upload burst detection per user.
 * Must be used on upload routes. req.user must be set.
 */
async function uploadBurstCheck(req, res, next) {
  const ip     = getClientIp(req);
  const userId = req.user?.id;

  try {
    const flagged = await checkFileBurst(userId, ip);
    if (flagged) {
      // Burst = flagged but not fully blocked; add warning header
      res.setHeader("X-IDS-Warning", "Upload burst detected");
    }
    next();
  } catch (err) {
    console.error("[IDS Middleware] uploadBurstCheck error:", err.message);
    next();
  }
}

module.exports = { downloadRateLimit, uploadBurstCheck, getClientIp };
