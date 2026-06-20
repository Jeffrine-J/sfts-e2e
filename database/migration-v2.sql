-- ==========================================================
--  SFTS-E2E v2.0  ·  Migration Script
--  Run on existing v1 database to upgrade to v2.
--  Safe to run multiple times (idempotent).
--
--  Run: psql -U sfts -d sfts_db -f migration-v2.sql
-- ==========================================================

-- ── Sequence for user display IDs ──────────────────────────
CREATE SEQUENCE IF NOT EXISTS user_display_id_seq START 1;

-- ── Add new columns to users table ─────────────────────────
ALTER TABLE users ADD COLUMN IF NOT EXISTS user_id_display VARCHAR(12) UNIQUE;
ALTER TABLE users ADD COLUMN IF NOT EXISTS full_name VARCHAR(255);
ALTER TABLE users ADD COLUMN IF NOT EXISTS username VARCHAR(100) UNIQUE;
ALTER TABLE users ADD COLUMN IF NOT EXISTS phone_number VARCHAR(20);
ALTER TABLE users ADD COLUMN IF NOT EXISTS date_of_birth DATE;
ALTER TABLE users ADD COLUMN IF NOT EXISTS gender VARCHAR(20)
    CHECK (gender IS NULL OR gender IN ('male', 'female', 'other', 'prefer_not_to_say'));
ALTER TABLE users ADD COLUMN IF NOT EXISTS address TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS city VARCHAR(100);
ALTER TABLE users ADD COLUMN IF NOT EXISTS state VARCHAR(100);
ALTER TABLE users ADD COLUMN IF NOT EXISTS country VARCHAR(100);
ALTER TABLE users ADD COLUMN IF NOT EXISTS profile_photo VARCHAR(500);
ALTER TABLE users ADD COLUMN IF NOT EXISTS bio TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS last_login TIMESTAMPTZ;
ALTER TABLE users ADD COLUMN IF NOT EXISTS upload_count INTEGER NOT NULL DEFAULT 0;
ALTER TABLE users ADD COLUMN IF NOT EXISTS download_count INTEGER NOT NULL DEFAULT 0;
ALTER TABLE users ADD COLUMN IF NOT EXISTS storage_used BIGINT NOT NULL DEFAULT 0;

-- Backfill display IDs for existing users
UPDATE users
SET user_id_display = 'USER-' || LPAD(nextval('user_display_id_seq')::TEXT, 6, '0')
WHERE user_id_display IS NULL;

-- Make user_id_display NOT NULL after backfill
ALTER TABLE users ALTER COLUMN user_id_display SET NOT NULL;

CREATE INDEX IF NOT EXISTS idx_users_display_id ON users(user_id_display);
CREATE INDEX IF NOT EXISTS idx_users_username   ON users(username);
CREATE INDEX IF NOT EXISTS idx_users_phone      ON users(phone_number);

-- ==========================================================
--  USER SESSIONS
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
--  REFRESH TOKENS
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
--  TOKEN BLACKLIST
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
--  LOGIN HISTORY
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
--  ACTIVITY LOGS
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
--  Extend audit_logs action CHECK (add new actions)
-- ==========================================================
ALTER TABLE audit_logs DROP CONSTRAINT IF EXISTS audit_logs_action_check;
ALTER TABLE audit_logs ADD CONSTRAINT audit_logs_action_check
    CHECK (action IN (
        'register', 'login', 'logout',
        'failed_login', 'upload', 'download',
        'delete', 'admin_block', 'admin_unblock',
        'ids_alert', 'profile_update', 'password_change',
        'session_revoke', 'force_logout', 'role_change',
        'password_reset', 'user_delete'
    ));

-- ==========================================================
--  Cleanup function for expired blacklist tokens (optional cron)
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

-- ==========================================================
--  Cleanup function for expired sessions
-- ==========================================================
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
