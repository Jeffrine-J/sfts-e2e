#!/usr/bin/env node
/**
 * create-admin.js — SFTS-E2E v2.0 Admin Account Setup Script
 * ────────────────────────────────────────────────────────────
 * Creates or resets the admin account with:
 *   - Real bcrypt-hashed password
 *   - Real RSA-2048 key pair (AES-256-GCM encrypted at rest)
 *   - Admin role
 *   - Auto-generated USER-XXXXXX display ID
 *   - Full name and username
 *
 * Usage:
 *   node scripts/create-admin.js
 *   ADMIN_EMAIL=admin@example.com ADMIN_PASSWORD=MyPass@123 node scripts/create-admin.js
 *
 * Requires: DB_URL or POSTGRES_* env vars set (from .env)
 */
"use strict";

require("dotenv").config({ path: require("path").resolve(__dirname, "../.env") });

const bcrypt = require("bcryptjs");
const { Pool } = require("pg");
const forge  = require("node-forge");
const crypto = require("crypto");

// ── Config ──────────────────────────────────────────────────────────────────
const ADMIN_EMAIL    = process.env.ADMIN_EMAIL    || "admin@sfts-e2e.local";
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || "Admin@SFTS2024!";

// ── DB connection ────────────────────────────────────────────────────────────
const pool = new Pool({
  connectionString: process.env.DB_URL,
  host:     process.env.POSTGRES_HOST || "localhost",
  port:     parseInt(process.env.POSTGRES_PORT) || 5432,
  database: process.env.POSTGRES_DB   || "sfts_db",
  user:     process.env.POSTGRES_USER  || "sfts",
  password: process.env.POSTGRES_PASSWORD,
  ssl: process.env.DB_SSL === "true" ? { rejectUnauthorized: false } : false,
});

// ── Crypto helpers (inline to avoid circular deps) ───────────────────────────
function generateRsaKeyPair() {
  const keypair = forge.pki.rsa.generateKeyPair({ bits: 2048, e: 0x10001 });
  return {
    publicKeyPem:  forge.pki.publicKeyToPem(keypair.publicKey),
    privateKeyPem: forge.pki.privateKeyToPem(keypair.privateKey),
  };
}

function encryptWithMasterKey(plaintext) {
  const masterKey = Buffer.from(process.env.AES_MASTER_KEY, "hex");
  if (masterKey.length !== 32) throw new Error("AES_MASTER_KEY must be 64 hex chars.");
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", masterKey, iv);
  const ciphertext = Buffer.concat([
    cipher.update(Buffer.from(plaintext, "utf8")),
    cipher.final(),
  ]);
  return JSON.stringify({
    iv:         iv.toString("base64"),
    authTag:    cipher.getAuthTag().toString("base64"),
    ciphertext: ciphertext.toString("base64"),
  });
}

// ── Main ─────────────────────────────────────────────────────────────────────
async function main() {
  console.log("\n🔧 SFTS-E2E v2.0 Admin Account Setup");
  console.log("─".repeat(45));
  console.log(`  Email    : ${ADMIN_EMAIL}`);
  console.log(`  Password : ${"*".repeat(ADMIN_PASSWORD.length)}`);
  console.log("─".repeat(45));

  // Validate password strength
  const pwChecks = [
    [ADMIN_PASSWORD.length >= 8,       "At least 8 characters"],
    [/[A-Z]/.test(ADMIN_PASSWORD),     "One uppercase letter"],
    [/[0-9]/.test(ADMIN_PASSWORD),     "One number"],
    [/[^A-Za-z0-9]/.test(ADMIN_PASSWORD), "One special character"],
  ];
  const failed = pwChecks.filter(([ok]) => !ok);
  if (failed.length) {
    console.error("\n❌ Password too weak:");
    failed.forEach(([, msg]) => console.error(`   • ${msg}`));
    process.exit(1);
  }

  let client;
  try {
    client = await pool.connect();
    console.log("\n✅ Database connected");

    // Ensure the sequence exists
    await client.query("CREATE SEQUENCE IF NOT EXISTS user_display_id_seq START 1");

    console.log("⏳ Generating RSA-2048 key pair…");
    const { publicKeyPem, privateKeyPem } = generateRsaKeyPair();
    console.log("✅ RSA key pair generated");

    console.log("⏳ Hashing password (bcrypt 12 rounds)…");
    const passwordHash = await bcrypt.hash(ADMIN_PASSWORD, 12);
    console.log("✅ Password hashed");

    console.log("⏳ Encrypting private key with AES master key…");
    const encryptedPrivateKey = encryptWithMasterKey(privateKeyPem);
    console.log("✅ Private key encrypted");

    // Upsert admin user with v2 fields
    const { rows } = await client.query(
      `INSERT INTO users (email, password_hash, public_key, encrypted_private_key, role,
                          full_name, username,
                          user_id_display)
       VALUES ($1, $2, $3, $4, 'admin', $5, $6,
               'USER-' || LPAD(nextval('user_display_id_seq')::TEXT, 6, '0'))
       ON CONFLICT (email)
       DO UPDATE SET
         password_hash         = EXCLUDED.password_hash,
         public_key            = EXCLUDED.public_key,
         encrypted_private_key = EXCLUDED.encrypted_private_key,
         role                  = 'admin',
         is_blocked            = FALSE,
         full_name             = COALESCE(users.full_name, EXCLUDED.full_name),
         username              = COALESCE(users.username, EXCLUDED.username),
         updated_at            = NOW()
       RETURNING id, email, role, user_id_display`,
      [ADMIN_EMAIL, passwordHash, publicKeyPem, encryptedPrivateKey,
       "System Administrator", "admin"]
    );

    const admin = rows[0];
    console.log("\n🎉 Admin account ready!");
    console.log("─".repeat(45));
    console.log(`  UUID      : ${admin.id}`);
    console.log(`  User ID   : ${admin.user_id_display}`);
    console.log(`  Email     : ${admin.email}`);
    console.log(`  Role      : ${admin.role}`);
    console.log("─".repeat(45));
    console.log("\nLogin at: http://localhost/login");
    console.log(`Email   : ${ADMIN_EMAIL}`);
    console.log(`Password: ${ADMIN_PASSWORD}\n`);
  } catch (err) {
    console.error("\n❌ Setup failed:", err.message);
    process.exit(1);
  } finally {
    if (client) client.release();
    await pool.end();
  }
}

main();
