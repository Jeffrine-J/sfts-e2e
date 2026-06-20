-- ==========================================================
--  SFTS-E2E v2.0  ·  PostgreSQL Schema (Full)
--  Run: psql -U sfts -d sfts_db -f schema.sql
-- ==========================================================

-- Enable UUID extension
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ── Sequence for user display IDs ──────────────────────────
CREATE SEQUENCE IF NOT EXISTS user_display_id_seq START 1;

-- ==========================================================
--  USERS
-- ==========================================================
CREATE TABLE IF NOT EXISTS users (
    id                     UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id_display        VARCHAR(12) UNIQUE NOT NULL
                               DEFAULT ('USER-' || LPAD(nextval('user_display_id_seq')::TEXT, 6, '0')),
    email                  VARCHAR(255) UNIQUE NOT NULL,
    password_hash          TEXT NOT NULL,
    public_key             TEXT NOT NULL,           -- RSA-2048 PEM public key
    encrypted_private_key  TEXT NOT NULL,           -- AES-256-GCM encrypted with AES_MASTER_KEY
    role                   VARCHAR(20) NOT NULL DEFAULT 'user'
                               CHECK (role IN ('user', 'admin')),
    is_blocked             BOOLEAN NOT NULL DEFAULT FALSE,
    -- Profile fields (v2)
    full_name              VARCHAR(255),
    username               VARCHAR(100) UNIQUE,
    phone_number           VARCHAR(20),
    date_of_birth          DATE,
    gender                 VARCHAR(20)
                               CHECK (gender IS NULL OR gender IN ('male', 'female', 'other', 'prefer_not_to_say')),
    address                TEXT,
    city                   VARCHAR(100),
    state                  VARCHAR(100),
    country                VARCHAR(100),
    profile_photo          VARCHAR(500),
    bio                    TEXT,
    -- Stats (v2)
    last_login             TIMESTAMPTZ,
    upload_count           INTEGER NOT NULL DEFAULT 0,
    download_count         INTEGER NOT NULL DEFAULT 0,
    storage_used           BIGINT NOT NULL DEFAULT 0,
    -- Timestamps
    failed_login_count     INTEGER NOT NULL DEFAULT 0,
    last_failed_login      TIMESTAMPTZ,
    created_at             TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at             TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_users_email      ON users(email);
CREATE INDEX IF NOT EXISTS idx_users_role       ON users(role);
CREATE INDEX IF NOT EXISTS idx_users_display_id ON users(user_id_display);
CREATE INDEX IF NOT EXISTS idx_users_username   ON users(username);
CREATE INDEX IF NOT EXISTS idx_users_phone      ON users(phone_number);

-- ==========================================================
--  FILES
-- ==========================================================
CREATE TABLE IF NOT EXISTS files (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    owner_id            UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    original_name       VARCHAR(500) NOT NULL,       -- original filename (plaintext)
    stored_name         VARCHAR(500) NOT NULL,       -- UUID-based filename on disk
    size_bytes          BIGINT NOT NULL,
    mime_type           VARCHAR(255),
    sha256_hash         VARCHAR(64) NOT NULL,        -- SHA-256 of plaintext file
    encrypted_aes_key   TEXT NOT NULL,               -- RSA-OAEP wrapped AES key (base64)
    iv                  VARCHAR(64) NOT NULL,        -- AES-GCM IV (base64)
    auth_tag            VARCHAR(64) NOT NULL,        -- AES-GCM auth tag (base64)
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    deleted_at          TIMESTAMPTZ                  -- soft delete
);

CREATE INDEX IF NOT EXISTS idx_files_owner_id  ON files(owner_id);
CREATE INDEX IF NOT EXISTS idx_files_created_at ON files(created_at);

-- ==========================================================
--  AUDIT LOGS
-- ==========================================================
CREATE TABLE IF NOT EXISTS audit_logs (
    id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id      UUID REFERENCES users(id) ON DELETE SET NULL,
    file_id      UUID REFERENCES files(id) ON DELETE SET NULL,
    action       VARCHAR(50) NOT NULL
                     CHECK (action IN (
                         'register', 'login', 'logout',
                         'failed_login', 'upload', 'download',
                         'delete', 'admin_block', 'admin_unblock',
                         'ids_alert', 'profile_update', 'password_change',
                         'session_revoke', 'force_logout', 'role_change',
                         'password_reset', 'user_delete'
                     )),
    ip_address   VARCHAR(45),                        -- supports IPv6
    user_agent   TEXT,
    metadata     JSONB,                              -- extra context (error msg, etc.)
    created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_audit_user_id   ON audit_logs(user_id);
CREATE INDEX IF NOT EXISTS idx_audit_action    ON audit_logs(action);
CREATE INDEX IF NOT EXISTS idx_audit_created   ON audit_logs(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_ip        ON audit_logs(ip_address);

-- ==========================================================
--  IDS ALERTS
-- ==========================================================
CREATE TABLE IF NOT EXISTS ids_alerts (
    id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id       UUID REFERENCES users(id) ON DELETE SET NULL,
    ip_address    VARCHAR(45),
    alert_type    VARCHAR(100) NOT NULL
                      CHECK (alert_type IN (
                          'excessive_downloads',
                          'login_failures',
                          'file_upload_burst',
                          'large_file_anomaly',
                          'blocked_user_attempt'
                      )),
    severity      VARCHAR(20) NOT NULL DEFAULT 'MEDIUM'
                      CHECK (severity IN ('LOW', 'MEDIUM', 'HIGH', 'CRITICAL')),
    details       JSONB NOT NULL DEFAULT '{}',
    email_sent    BOOLEAN NOT NULL DEFAULT FALSE,
    resolved      BOOLEAN NOT NULL DEFAULT FALSE,
    resolved_at   TIMESTAMPTZ,
    triggered_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_ids_user_id     ON ids_alerts(user_id);
CREATE INDEX IF NOT EXISTS idx_ids_alert_type  ON ids_alerts(alert_type);
CREATE INDEX IF NOT EXISTS idx_ids_triggered   ON ids_alerts(triggered_at DESC);
CREATE INDEX IF NOT EXISTS idx_ids_resolved    ON ids_alerts(resolved);

-- ==========================================================
--  USER SESSIONS (v2)
-- ==========================================================
CREATE TABLE IF NOT EXISTS user_sessions (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id             UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    jti                 VARCHAR(64) UNIQUE NOT NULL,
    access_token_hash   VARCHAR(128),
    refresh_token_hash  VARCHAR(128),
    ip_address          VARCHAR(45),
    user_agent          TEXT,
    browser             VARCHAR(100),
    device              VARCHAR(100),
    os                  VARCHAR(100),
    location            VARCHAR(200),
    is_active           BOOLEAN NOT NULL DEFAULT TRUE,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    expires_at          TIMESTAMPTZ NOT NULL,
    refresh_expires_at  TIMESTAMPTZ,
    revoked_at          TIMESTAMPTZ,
    last_active_at      TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_sessions_user_id   ON user_sessions(user_id);
CREATE INDEX IF NOT EXISTS idx_sessions_jti       ON user_sessions(jti);
CREATE INDEX IF NOT EXISTS idx_sessions_active    ON user_sessions(is_active);
CREATE INDEX IF NOT EXISTS idx_sessions_created   ON user_sessions(created_at DESC);

-- ==========================================================
--  REFRESH TOKENS (v2)
-- ==========================================================
CREATE TABLE IF NOT EXISTS refresh_tokens (
    id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id       UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    session_id    UUID NOT NULL REFERENCES user_sessions(id) ON DELETE CASCADE,
    token_hash    VARCHAR(128) UNIQUE NOT NULL,
    family_id     UUID NOT NULL,
    is_revoked    BOOLEAN NOT NULL DEFAULT FALSE,
    created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    expires_at    TIMESTAMPTZ NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_refresh_user_id    ON refresh_tokens(user_id);
CREATE INDEX IF NOT EXISTS idx_refresh_session    ON refresh_tokens(session_id);
CREATE INDEX IF NOT EXISTS idx_refresh_family     ON refresh_tokens(family_id);
CREATE INDEX IF NOT EXISTS idx_refresh_hash       ON refresh_tokens(token_hash);

-- ==========================================================
--  TOKEN BLACKLIST (v2)
-- ==========================================================
CREATE TABLE IF NOT EXISTS token_blacklist (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    jti             VARCHAR(64) UNIQUE NOT NULL,
    user_id         UUID REFERENCES users(id) ON DELETE SET NULL,
    reason          VARCHAR(100),
    blacklisted_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    expires_at      TIMESTAMPTZ NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_blacklist_jti      ON token_blacklist(jti);
CREATE INDEX IF NOT EXISTS idx_blacklist_expires  ON token_blacklist(expires_at);

-- ==========================================================
--  LOGIN HISTORY (v2)
-- ==========================================================
CREATE TABLE IF NOT EXISTS login_history (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id         UUID REFERENCES users(id) ON DELETE SET NULL,
    login_time      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    ip_address      VARCHAR(45),
    browser         VARCHAR(100),
    device          VARCHAR(100),
    os              VARCHAR(100),
    location        VARCHAR(200),
    success         BOOLEAN NOT NULL DEFAULT TRUE,
    failure_reason  VARCHAR(200)
);

CREATE INDEX IF NOT EXISTS idx_login_user_id    ON login_history(user_id);
CREATE INDEX IF NOT EXISTS idx_login_time       ON login_history(login_time DESC);
CREATE INDEX IF NOT EXISTS idx_login_ip         ON login_history(ip_address);
CREATE INDEX IF NOT EXISTS idx_login_success    ON login_history(success);

-- ==========================================================
--  ACTIVITY LOGS (v2)
-- ==========================================================
CREATE TABLE IF NOT EXISTS activity_logs (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id     UUID REFERENCES users(id) ON DELETE SET NULL,
    username    VARCHAR(100),
    action      VARCHAR(50) NOT NULL
                    CHECK (action IN (
                        'REGISTER', 'LOGIN', 'LOGOUT',
                        'UPLOAD', 'DOWNLOAD', 'DELETE',
                        'PROFILE_UPDATE', 'PASSWORD_CHANGE',
                        'TOKEN_REVOKED', 'ACCOUNT_BLOCKED',
                        'ACCOUNT_UNBLOCKED', 'SESSION_TERMINATED',
                        'FORCE_LOGOUT', 'ROLE_CHANGE',
                        'PASSWORD_RESET'
                    )),
    timestamp   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    ip_address  VARCHAR(45),
    device      VARCHAR(200),
    details     JSONB DEFAULT '{}'
);

CREATE INDEX IF NOT EXISTS idx_activity_user_id    ON activity_logs(user_id);
CREATE INDEX IF NOT EXISTS idx_activity_action     ON activity_logs(action);
CREATE INDEX IF NOT EXISTS idx_activity_timestamp  ON activity_logs(timestamp DESC);

-- ==========================================================
--  ADMIN USER SETUP
--  Do NOT seed admin here — RSA keys must be generated at runtime.
--  After starting containers, run:
--    docker exec sfts_backend node scripts/create-admin.js
--  Or set ADMIN_EMAIL / ADMIN_PASSWORD env vars first for custom credentials.
-- ==========================================================

-- ==========================================================
--  UPDATED_AT trigger for users
-- ==========================================================
CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS set_users_updated_at ON users;
CREATE TRIGGER set_users_updated_at
    BEFORE UPDATE ON users
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- ==========================================================
--  Cleanup functions (v2)
-- ==========================================================
CREATE OR REPLACE FUNCTION cleanup_expired_blacklist()
RETURNS INTEGER AS $$
DECLARE
    deleted_count INTEGER;
BEGIN
    DELETE FROM token_blacklist WHERE expires_at < NOW();
    GET DIAGNOSTICS deleted_count = ROW_COUNT;
    RETURN deleted_count;
END;
$$ LANGUAGE plpgsql;

CREATE OR REPLACE FUNCTION cleanup_expired_sessions()
RETURNS INTEGER AS $$
DECLARE
    updated_count INTEGER;
BEGIN
    UPDATE user_sessions
    SET is_active = FALSE
    WHERE is_active = TRUE AND expires_at < NOW();
    GET DIAGNOSTICS updated_count = ROW_COUNT;
    RETURN updated_count;
END;
$$ LANGUAGE plpgsql;
