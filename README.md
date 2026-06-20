# SFTS-E2E: Secure File Transfer System with End-to-End Encryption

> An academic/enterprise-grade secure file transfer platform featuring **AES-256-GCM** encryption, **RSA-2048** key management, JWT authentication, audit logging, and a real-time Intrusion Detection System.

## Architecture

```
┌─────────────────────────────────────────────────────────────┐
│                         Nginx (Port 80/443)                  │
│              Reverse proxy + SSL termination                 │
└──────────────┬──────────────────────────┬───────────────────┘
               │ /api/*                   │ /
     ┌─────────▼─────────┐     ┌──────────▼──────────┐
     │  Express Backend  │     │  React Frontend      │
     │  (Node.js :5000)  │     │  (Vite/Nginx :3000)  │
     └─────────┬─────────┘     └─────────────────────┘
               │
     ┌─────────┴──────────┐
     │                    │
┌────▼─────┐      ┌───────▼──────┐
│PostgreSQL│      │    Redis     │
│  :5432   │      │    :6379     │
└──────────┘      └──────────────┘
```

## Security Features

| Layer | Implementation |
|-------|---------------|
| **File Encryption** | AES-256-GCM (per-file random key + IV) |
| **Key Transport** | RSA-2048-OAEP (public key wraps AES key) |
| **Key Storage** | Private key encrypted with AES_MASTER_KEY |
| **Integrity** | AES-GCM auth tag + SHA-256 hash |
| **Authentication** | JWT (HS256) + bcrypt (12 rounds) |
| **IDS** | Redis sliding-window counters |
| **Transport** | HTTPS (Nginx TLS termination) |
| **Headers** | Helmet.js (HSTS, CSP, X-Frame-Options) |

## Quick Start

### Prerequisites
- Node.js ≥ 18, Docker & Docker Compose, PostgreSQL 16, Redis 7

### 1. Clone & Configure

```bash
git clone https://github.com/youruser/sfts-e2e.git
cd sfts-e2e
cp .env.example .env
# Edit .env — set JWT_SECRET, AES_MASTER_KEY, SMTP_*, DB passwords
```

Generate secrets:
```bash
node -e "console.log(require('crypto').randomBytes(64).toString('hex'))"  # JWT_SECRET
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"  # AES_MASTER_KEY
```

### 2. Docker Compose (Recommended)

```bash
docker-compose up --build
# Frontend: http://localhost
# Backend:  http://localhost/api
# Health:   http://localhost/health
```

### 3. Local Development

**Backend:**
```bash
cd backend
npm install
# Ensure PostgreSQL + Redis are running locally
psql -U postgres -c "CREATE DATABASE sfts_db;"
psql -U sfts -d sfts_db -f ../database/schema.sql
npm run dev      # http://localhost:5000
```

**Frontend:**
```bash
cd frontend
npm install
npm run dev      # http://localhost:3000
```

## API Reference

### Auth
| Method | Endpoint | Description |
|--------|----------|-------------|
| POST | `/api/auth/register` | Register user, generate RSA-2048 key pair |
| POST | `/api/auth/login` | Login, get JWT (IDS-monitored) |
| GET  | `/api/auth/me` | Get current user profile |
| POST | `/api/auth/logout` | Logout (audit logged) |

### Files
| Method | Endpoint | Description |
|--------|----------|-------------|
| POST | `/api/files/upload` | Upload + AES-256-GCM encrypt file (max 500 MB) |
| GET  | `/api/files` | List user's files (metadata only) |
| GET  | `/api/files/:id/download` | Decrypt + stream file (IDS rate-limited) |
| DELETE | `/api/files/:id` | Soft delete file |

### Admin (Admin role required)
| Method | Endpoint | Description |
|--------|----------|-------------|
| GET  | `/api/admin/logs` | Paginated audit logs (filterable) |
| GET  | `/api/admin/alerts` | IDS alerts with severity |
| GET  | `/api/admin/users` | All users with stats |
| POST | `/api/admin/users/:id/block` | Block user |
| POST | `/api/admin/users/:id/unblock` | Unblock user |
| POST | `/api/admin/alerts/:id/resolve` | Mark alert resolved |

## IDS Rules

| Rule | Threshold | Window | Severity |
|------|-----------|--------|----------|
| Excessive downloads | >5 downloads | 1 hour / IP | HIGH |
| Login failures | >3 failures | 15 minutes / IP | CRITICAL |
| Upload burst | >10 uploads | 5 minutes / user | MEDIUM |
| Blocked user attempt | Any | — | HIGH |

## Encryption Flow

```
Upload:
  plaintext → SHA-256(hash) → AES-256-GCM(random key, random IV)
           → RSA-OAEP wrap(AES key, user.public_key)
           → store: encrypted_blob + encrypted_aes_key + iv + auth_tag

Download:
  RSA-OAEP unwrap(encrypted_aes_key, user.private_key_decrypted)
           → AES-256-GCM decrypt(encrypted_blob, key, iv, auth_tag)
           → stream plaintext to client
```

## Week-by-Week Progress

- [x] Weeks 1–2: Planning, threat modeling, DB schema
- [x] Weeks 3–4: System design, API spec, encryption workflow
- [x] Weeks 5–6: Auth module + crypto module
- [x] Weeks 7–8: File routes + audit logging
- [x] Weeks 9–10: IDS engine + Redis rate limiting
- [x] Week 11: React frontend (Login, Dashboard, Admin)
- [ ] Week 12: Testing + Docker deployment + OWASP ZAP scan

## Testing

```bash
# Backend unit tests
cd backend && npm test

# API integration (Postman collection)
# Import: docs/sfts-e2e.postman_collection.json

# Security scan
docker run -t owasp/zap2docker-stable zap-baseline.py -t http://localhost
```

## Project Structure

```
sfts-e2e/
├── frontend/                    # React + Vite + Tailwind
│   ├── src/
│   │   ├── api/axios.js         # Axios instance
│   │   ├── context/AuthContext  # JWT state management
│   │   ├── pages/               # Login, Register, Dashboard, Admin
│   │   └── components/          # FileCard, FileUploadZone, DataTable, AlertBadge, Navbar
│   └── Dockerfile
├── backend/
│   ├── src/
│   │   ├── config/              # db.js, redis.js
│   │   ├── crypto/hybridCrypto.js  # AES-256-GCM + RSA-2048
│   │   ├── middleware/          # auth.js (JWT), ids.js (rate limits)
│   │   ├── logger/auditLogger.js
│   │   ├── ids/idsEngine.js     # Redis counters + email alerts
│   │   └── routes/              # auth.js, files.js, admin.js
│   └── Dockerfile
├── database/schema.sql          # PostgreSQL schema
├── nginx/nginx.conf             # Reverse proxy
├── docker-compose.yml
└── .env.example
```

## License
MIT — For educational/academic use. Apply additional hardening before production deployment.
