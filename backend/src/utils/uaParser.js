/**
 * uaParser.js — User-Agent and Geo-IP parsing utilities
 * Extracts browser, device, OS from User-Agent string
 * and resolves IP to city/country using geoip-lite.
 */
"use strict";

const UAParser = require("ua-parser-js");
const geoip    = require("geoip-lite");

/**
 * Parse a User-Agent string into structured device info.
 *
 * @param {string} userAgent - Raw User-Agent header string.
 * @returns {{ browser: string, device: string, os: string }}
 */
function parseUserAgent(userAgent) {
  if (!userAgent) {
    return { browser: "Unknown", device: "Unknown", os: "Unknown" };
  }

  const parser = new UAParser(userAgent);
  const result = parser.getResult();

  const browser = result.browser.name
    ? `${result.browser.name} ${result.browser.version || ""}`.trim()
    : "Unknown";

  const device = result.device.vendor
    ? `${result.device.vendor} ${result.device.model || ""}`.trim()
    : result.device.type || "Desktop";

  const os = result.os.name
    ? `${result.os.name} ${result.os.version || ""}`.trim()
    : "Unknown";

  return { browser, device, os };
}

/**
 * Resolve an IP address to a location string (city, country).
 * Returns "Unknown" for private/local IPs (127.0.0.1, ::1, etc.)
 *
 * @param {string} ip - IP address to resolve.
 * @returns {string} Location string like "Mumbai, IN" or "Unknown".
 */
function resolveGeoIP(ip) {
  if (!ip || ip === "unknown") return "Unknown";

  // Strip IPv6 prefix if present
  const cleanIp = ip.replace(/^::ffff:/, "");

  // Skip private/local IPs
  if (["127.0.0.1", "::1", "localhost"].includes(cleanIp) || cleanIp.startsWith("192.168.") || cleanIp.startsWith("10.")) {
    return "Local Network";
  }

  try {
    const geo = geoip.lookup(cleanIp);
    if (!geo) return "Unknown";

    const parts = [];
    if (geo.city) parts.push(geo.city);
    if (geo.region) parts.push(geo.region);
    if (geo.country) parts.push(geo.country);

    return parts.length > 0 ? parts.join(", ") : "Unknown";
  } catch {
    return "Unknown";
  }
}

/**
 * Extract full request context: IP, browser, device, OS, location.
 *
 * @param {import('express').Request} req - Express request object.
 * @returns {{ ip: string, browser: string, device: string, os: string, location: string }}
 */
function parseRequestContext(req) {
  const ip = (
    req.headers["x-forwarded-for"]?.split(",")[0]?.trim() ||
    req.socket.remoteAddress ||
    "unknown"
  );
  const { browser, device, os } = parseUserAgent(req.headers["user-agent"]);
  const location = resolveGeoIP(ip);

  return { ip, browser, device, os, location };
}

module.exports = { parseUserAgent, resolveGeoIP, parseRequestContext };
