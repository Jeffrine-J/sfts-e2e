/**
 * hybridCrypto.js
 * ─────────────────────────────────────────────────────────────────────────────
 * Hybrid Encryption module for SFTS-E2E.
 * Implements AES-256-GCM for symmetric file encryption and
 * RSA-2048-OAEP for asymmetric key wrapping.
 *
 * Algorithm choices:
 *  - AES-256-GCM: authenticated encryption (confidentiality + integrity)
 *  - RSA-2048-OAEP + SHA-256: secure key transport (PKCS#1 v2.1)
 *  - SHA-256: file integrity hash
 * ─────────────────────────────────────────────────────────────────────────────
 */

"use strict";

const crypto = require("crypto");
const forge = require("node-forge");

// ── Constants ──────────────────────────────────────────────────────────────
const AES_KEY_BYTES = 32;   // 256-bit
const AES_IV_BYTES  = 12;   // 96-bit IV recommended for GCM
const AUTH_TAG_LEN  = 16;   // 128-bit auth tag

/**
 * Generates an RSA-2048 key pair in PEM format.
 *
 * @returns {{ publicKeyPem: string, privateKeyPem: string }}
 *   PEM-encoded RSA public and private keys.
 */
function generateUserKeyPair() {
  const keypair = forge.pki.rsa.generateKeyPair({ bits: 2048, e: 0x10001 });
  const publicKeyPem  = forge.pki.publicKeyToPem(keypair.publicKey);
  const privateKeyPem = forge.pki.privateKeyToPem(keypair.privateKey);
  return { publicKeyPem, privateKeyPem };
}

/**
 * Encrypts a plaintext Buffer using AES-256-GCM with a random key and IV.
 * Returns the raw ciphertext and all parameters needed for decryption.
 *
 * @param {Buffer} buffer - Plaintext file data.
 * @returns {{
 *   ciphertext: Buffer,
 *   iv:         string,   Base64-encoded 12-byte IV
 *   authTag:    string,   Base64-encoded 16-byte GCM auth tag
 *   aesKey:     Buffer    Raw 32-byte AES key (handle with care)
 * }}
 */
function encryptFile(buffer) {
  const aesKey = crypto.randomBytes(AES_KEY_BYTES);
  const iv     = crypto.randomBytes(AES_IV_BYTES);

  const cipher = crypto.createCipheriv("aes-256-gcm", aesKey, iv);
  const encrypted = Buffer.concat([cipher.update(buffer), cipher.final()]);
  const authTag = cipher.getAuthTag();

  return {
    ciphertext: encrypted,
    iv:         iv.toString("base64"),
    authTag:    authTag.toString("base64"),
    aesKey,
  };
}

/**
 * Decrypts a ciphertext Buffer using AES-256-GCM.
 * Throws if the auth tag verification fails (tampered data).
 *
 * @param {Buffer} ciphertext - Encrypted file data.
 * @param {string} ivBase64    - Base64-encoded IV (from encryptFile).
 * @param {string} authTagBase64 - Base64-encoded auth tag (from encryptFile).
 * @param {Buffer} aesKey      - Raw 32-byte AES key.
 * @returns {Buffer} Decrypted plaintext.
 * @throws {Error} If decryption or auth tag verification fails.
 */
function decryptFile(ciphertext, ivBase64, authTagBase64, aesKey) {
  const iv      = Buffer.from(ivBase64, "base64");
  const authTag = Buffer.from(authTagBase64, "base64");

  const decipher = crypto.createDecipheriv("aes-256-gcm", aesKey, iv);
  decipher.setAuthTag(authTag);

  try {
    return Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  } catch {
    throw new Error("Decryption failed: authentication tag mismatch. File may be corrupted or tampered.");
  }
}

/**
 * Wraps (encrypts) a raw AES key using RSA-OAEP with the recipient's
 * RSA-2048 public key. Returns a Base64-encoded ciphertext.
 *
 * @param {Buffer} aesKey        - Raw AES key to wrap.
 * @param {string} publicKeyPem  - PEM-encoded RSA public key.
 * @returns {string} Base64-encoded RSA-encrypted AES key.
 */
function wrapAesKey(aesKey, publicKeyPem) {
  const publicKey = forge.pki.publicKeyFromPem(publicKeyPem);
  const encrypted = publicKey.encrypt(
    aesKey.toString("binary"),
    "RSA-OAEP",
    { md: forge.md.sha256.create() }
  );
  return Buffer.from(encrypted, "binary").toString("base64");
}

/**
 * Unwraps (decrypts) an RSA-OAEP-wrapped AES key using the owner's
 * RSA-2048 private key.
 *
 * @param {string} wrappedKeyBase64 - Base64-encoded wrapped key (from wrapAesKey).
 * @param {string} privateKeyPem    - PEM-encoded RSA private key.
 * @returns {Buffer} Raw 32-byte AES key.
 * @throws {Error} If RSA decryption fails (wrong key or corrupted data).
 */
function unwrapAesKey(wrappedKeyBase64, privateKeyPem) {
  const privateKey = forge.pki.privateKeyFromPem(privateKeyPem);
  const encrypted  = Buffer.from(wrappedKeyBase64, "base64").toString("binary");

  try {
    const decrypted = privateKey.decrypt(
      encrypted,
      "RSA-OAEP",
      { md: forge.md.sha256.create() }
    );
    return Buffer.from(decrypted, "binary");
  } catch {
    throw new Error("RSA unwrap failed: wrong private key or corrupted wrapped key.");
  }
}

/**
 * Computes the SHA-256 hash of a Buffer.
 *
 * @param {Buffer} buffer - Data to hash (plaintext file data).
 * @returns {string} Lowercase hex-encoded SHA-256 digest.
 */
function hashFile(buffer) {
  return crypto.createHash("sha256").update(buffer).digest("hex");
}

/**
 * Encrypts a plaintext string (e.g. a PEM private key) using AES-256-GCM
 * with the application's AES_MASTER_KEY from environment. Used to store
 * user private keys at rest.
 *
 * @param {string} plaintext - String to encrypt.
 * @returns {string} JSON string: { iv, authTag, ciphertext } all Base64-encoded.
 */
function encryptWithMasterKey(plaintext) {
  const masterKey = Buffer.from(process.env.AES_MASTER_KEY, "hex");
  if (masterKey.length !== AES_KEY_BYTES) {
    throw new Error("AES_MASTER_KEY must be a 64-char hex string (32 bytes).");
  }
  const iv = crypto.randomBytes(AES_IV_BYTES);
  const cipher = crypto.createCipheriv("aes-256-gcm", masterKey, iv);
  const ciphertextBuf = Buffer.concat([
    cipher.update(Buffer.from(plaintext, "utf8")),
    cipher.final(),
  ]);
  return JSON.stringify({
    iv:         iv.toString("base64"),
    authTag:    cipher.getAuthTag().toString("base64"),
    ciphertext: ciphertextBuf.toString("base64"),
  });
}

/**
 * Decrypts a string encrypted with encryptWithMasterKey().
 *
 * @param {string} encryptedJson - JSON string from encryptWithMasterKey().
 * @returns {string} Original plaintext string.
 */
function decryptWithMasterKey(encryptedJson) {
  const { iv, authTag, ciphertext } = JSON.parse(encryptedJson);
  const masterKey = Buffer.from(process.env.AES_MASTER_KEY, "hex");
  const decipher = crypto.createDecipheriv(
    "aes-256-gcm",
    masterKey,
    Buffer.from(iv, "base64")
  );
  decipher.setAuthTag(Buffer.from(authTag, "base64"));
  return Buffer.concat([
    decipher.update(Buffer.from(ciphertext, "base64")),
    decipher.final(),
  ]).toString("utf8");
}

module.exports = {
  generateUserKeyPair,
  encryptFile,
  decryptFile,
  wrapAesKey,
  unwrapAesKey,
  hashFile,
  encryptWithMasterKey,
  decryptWithMasterKey,
};
