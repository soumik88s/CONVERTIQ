# CONVERTIQ — Convert Anything. Instantly.

Production-grade web platform for **Image to Text**, **Voice to Text**, and **Text to Voice** powered by React, TypeScript, Express, Google Gemini API, and PostgreSQL (Cloud SQL + Drizzle ORM).

---

## 1. Architecture Overview

- **Frontend**: React 19 + TypeScript + Vite + Tailwind CSS (`src/`)
- **Backend**: Node.js + Express (`server.ts`, `server/`)
- **AI Engine**: Server-side `@google/genai` SDK (`server/services/geminiImage.ts`, `geminiAudio.ts`, `geminiTts.ts`)
- **Primary Database**: Google Cloud SQL for PostgreSQL via Drizzle ORM + `pg` (`src/db/schema.ts`, `src/db/index.ts`, `server/services/postgresStore.ts`)
- **Private Media Storage**: Server-side private object bucket (`server/data/private-bucket`, isolated from static public routes) accessed exclusively via HMAC-signed, ownership-verified temporary URLs (`server/services/privateStorage.ts`)

---

## 2. Database Schema & Migrations

Schema definitions live in `src/db/schema.ts` and versioned SQL migrations live in `drizzle/0000_init_convertiq_schema.sql`:

1. **`users`** — UUID PK, `full_name`, unique `email`, `password_hash` (`bcryptjs` cost 12), optional `firebase_uid`, `profile_image_url`, `role` (`user` | `admin`), `account_status` (`active` | `suspended` | `disabled`), `email_verified`, `auth_provider`, `preferred_theme`, `default_language`, `default_tts_voice`, `session_version`, `created_at`, `updated_at`.
2. **`sessions`** — UUID PK, `user_id` FK (`ON DELETE CASCADE`), SHA-256 `token_hash`, `user_agent`, `ip_hash`, `expires_at`, `revoked_at`, `created_at`.
3. **`verification_tokens`** — UUID PK, `user_id` FK (`ON DELETE CASCADE`), `purpose` (`email_verification` | `password_reset`), SHA-256 `token_hash`, `expires_at`, `consumed_at`, `created_at`.
4. **`conversions`** — UUID PK, `user_id` FK (`ON DELETE CASCADE`), `conversion_type` (`image_to_text` | `voice_to_text` | `text_to_voice`), `original_filename`, `input_metadata` (JSONB), `output_metadata` (JSONB), `processing_status`, `error_details`, `processing_duration_ms`, `created_at`.
5. **`files`** — UUID PK, `user_id` FK (`ON DELETE CASCADE`), `conversion_id` FK (`ON DELETE CASCADE`), `original_filename`, `file_type`, `file_size`, `file_role` (`input` | `output`), `storage_bucket`, unique `private_storage_key`, `expires_at`, `created_at`.
6. **`usage_logs`** — UUID PK, `user_id` FK (`ON DELETE CASCADE`), `conversion_id` FK (`ON DELETE SET NULL`), `conversion_type`, `usage_units`, `request_status`, `created_at`.
7. **`subscriptions`** — UUID PK, `user_id` FK (`ON DELETE CASCADE`), `plan_name` (`free` | `pro` | `enterprise`), `subscription_status`, `start_date`, `expiration_date`, `created_at`, `updated_at`.
8. **`api_logs`** — UUID PK, `conversion_id` FK (`ON DELETE SET NULL`), `api_endpoint`, `http_status`, `error_code`, `safe_diagnostics` (JSONB — sanitized metadata only, never credentials or raw payloads), `created_at`.

### Migration Workflow

- Generate SQL migrations from schema edits:
  ```bash
  npx drizzle-kit generate
  ```
- Apply schema updates to Cloud SQL in AI Studio via `cloudsql-update-schema` (or `npx drizzle-kit push` when connecting locally to an authorized PostgreSQL instance).

---

## 3. Security & Access Control

- **Authentication**:
  - Passwords hashed with `bcryptjs` (cost factor 12; legacy `scrypt` verification supported).
  - Timing-safe dummy hash check on unknown emails to prevent account enumeration.
  - HTTP-only `Secure; SameSite=None; Partitioned` HMAC-signed cookies (`convertiq_session`) bound to PostgreSQL `sessions` rows (`sid`, `tokenHash`, `revokedAt`, `expiresAt`) and `users.sessionVersion`.
  - Mandatory authentication gate enforced independently on all conversion routes (`/api/image-to-text`, `/api/voice-to-text`, `/api/text-to-voice`), history routes (`/api/history*`), file downloads (`/api/files/:fileId/download`), and admin routes (`/api/admin/*`).
- **Role-Based Access Control (RBAC)**:
  - `/admin` and `/api/admin/*` require both a valid active session and `role === 'admin'`, returning HTTP `403` for standard users.
  - Admin accounts are granted via `ADMIN_EMAILS` (comma-separated) or updated by an existing admin in PostgreSQL.
- **Private Object Storage**:
  - Binary images and audio are never stored as large BLOBs in PostgreSQL and never exposed as static files.
  - Files use confined storage keys (`users/<userId>/<YYYY-MM>/<fileId>.<ext>`), MIME allowlists, 30-day default retention, periodic expired-asset cleanup, and 15-minute HMAC-signed download URLs checked against file ownership on every request.
- **Anti-Brute-Force & CSRF**:
  - Login and password reset endpoints enforce strict per-IP rate limiting (15 requests / 15 minutes).
  - State-changing cookie routes require origin validation and `X-Requested-With: CONVERTIQ-Auth`.

---

## 4. Backup & Recovery Strategy (Cloud SQL)

> **Important**: Automated backups and Point-in-Time Recovery (PITR) are managed in Google Cloud Console for your Cloud SQL instance (`still-avenue-7vrbg` / `asia-southeast1`) and must be enabled/verified there before production launch.

1. **Automated Daily Backups**:
   - Enable automated daily backups in Cloud SQL with a dedicated maintenance window and at least **7–30 days** of backup retention.
2. **Point-in-Time Recovery (PITR)**:
   - Enable binary/transaction logging (WAL archiving) in Cloud SQL to restore to any second within the transaction log retention window (typically 7 days).
3. **Private Storage Backups**:
   - Synchronize `server/data/private-bucket` (or mount a private GCS bucket in production) with object versioning and a 30-day lifecycle policy matching `files.expires_at`.
4. **Recovery Drill & Migration Rollback**:
   - **PITR Recovery Drill**: Clone the Cloud SQL instance to a target timestamp in a staging project, run `SELECT count(*) FROM users; SELECT count(*) FROM conversions;`, and verify integrity before swapping traffic.
   - **Migration Rollback**: Maintain forward-fix or explicit down-SQL scripts paired with pre-migration on-demand Cloud SQL snapshots taken right before schema changes.

---

## 5. Setup & Testing

1. Configure `.env` (copy from `.env.example`): set `GEMINI_API_KEY`, a strong 32+ byte `SESSION_SECRET`, Cloud SQL `SQL_*` parameters, and optionally `ADMIN_EMAILS`, `RESEND_API_KEY`, and `EMAIL_FROM`.
2. Install dependencies: `npm install`
3. Start development server: `npm run dev`
4. Type-check & build: `npm run lint && npm run build`
5. Run automated tests:
   ```bash
   npx --yes tsx --test server/services/*.test.ts server/routes/*.test.ts server/utils/*.test.ts src/utils/*.test.ts src/services/*.test.ts
   ```
