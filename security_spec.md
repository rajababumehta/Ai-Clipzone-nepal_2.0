# HamroLMS Security Specification (Phase 1)

## 1. Data Invariants

1. **Non-Anonymous Admin Boundary (`admins/{uid}` & Allowlisted Emails)**:
   - Anonymous Firebase Auth sessions (`sign_in_provider == 'anonymous'`) must NEVER satisfy `isMainAdmin()`.
   - Email-based admin authorization requires `request.auth.token.email_verified == true` and exact match against allowlisted Main Admin emails.
   - Server-issued admin session tokens (`adm_tok_`) and Firebase custom tokens (`main_admin_primary`) are only issued by `/api/admin/login` after constant-time hash comparison against server-side credentials. Client code contains zero admin secrets or hashes.

2. **Course-Scoped Sub-Admin Isolation (`sub_admins`, `sub_admin_profiles`, `sub_admin_uid_links`)**:
   - Secret login codes and device locks live strictly in `sub_admins/{code}`, which is unreadable and unlistable by unauthenticated users and students.
   - Non-secret instructor display info lives in `sub_admin_profiles/{profileId}` and must never contain `code` or `activeDeviceId`.
   - Sub-Admin Firestore permissions are derived exclusively from server-written `sub_admin_uid_links/{auth.uid}` (written on `/api/subadmin/login`) and scoped strictly to `courseId` / `courseIds`.
   - Sub-Admins cannot modify Main-Admin-only pricing/visibility fields (`price`, `amount`, `isFree`, `includeLive`, `includeCertificate`, `isHidden`), delete courses, manage other Sub-Admins, or change global `system/*` payment/site settings.

3. **Paid Media & Live Join Secret Isolation (`course_contents`, `live_session_secrets`)**:
   - Paid video URLs and PDF URLs must NEVER appear in `courses/{courseId}`, `/api/public-catalog`, SSR HTML, or `clipzone_dynamic_courses`.
   - Full media arrays live in `course_contents/{courseId}` (`allow list: if false;`, direct `get` restricted to Main Admin or course-assigned Sub-Admin) and are served to enrolled students exclusively via `GET /api/courses/:courseId/content` after verifying their Firebase Bearer token and claimed activation key.
   - Live meeting URLs are encrypted (`enc_v1:...`) via `POST /api/live-encrypt`, stored in `live_session_secrets/{sessionId}` (`allow list: if false;`), and revealed only via `POST /api/live-join-token` to verified course students, assigned Sub-Admins, or Main Admins.

4. **Student & Key Ownership (`activation_keys`, `support_conversations`, `course_requests`, `user_progress`)**:
   - Unauthenticated users cannot list or read `activation_keys`.
   - Activation key claiming, device release, device sync, and free enrollment run on server endpoints verifying Firebase ID tokens (`/api/activation-keys/claim`, `/release`, `/sync-device`, `/api/courses/free-enroll`).
   - Students can read/write only their own `course_requests` (`userId == auth.uid`), own `user_progress/{auth.uid}`, and own `support_conversations` (`userId == auth.uid || ownerUid == auth.uid`).

---

## 2. The "Dirty Dozen" Adversarial Payloads

| # | Target Collection | Attack Vector / Payload | Expected Result |
|---|-------------------|-------------------------|-----------------|
| 1 | `courses/{courseId}` | Unauthenticated `create`/`update` adding `{ id: "hack", title: "Hacked" }` | `PERMISSION_DENIED` |
| 2 | `courses/{courseId}` | Anonymous auth `create` claiming admin via spoofed token/UID | `PERMISSION_DENIED` |
| 3 | `course_contents/{courseId}` | Unauthenticated or non-enrolled student `get` or `list` on paid video/PDF URLs | `PERMISSION_DENIED` (`403` on API) |
| 4 | `activation_keys/{code}` | Unauthenticated or student `list` scraping unused license codes | `PERMISSION_DENIED` |
| 5 | `activation_keys/{code}` | Student direct client `update` overwriting `status: "used", claimedByUid: attackerUid` | `PERMISSION_DENIED` |
| 6 | `system/payment_qr` | Sub-Admin or student `set` replacing `esewaId` or `qrImageUrl` | `PERMISSION_DENIED` |
| 7 | `system/admin_credentials` | Any client `get` or `update` attempting to read or overwrite admin password hash | `PERMISSION_DENIED` |
| 8 | `sub_admins/{code}` | Unauthenticated or student `list`/`get` scraping sub-admin login codes | `PERMISSION_DENIED` |
| 9 | `sub_admin_profiles/{id}` | Shadow `create`/`update` injecting forbidden secret field `code: "SUB123"` | `PERMISSION_DENIED` |
| 10 | `live_session_secrets/{id}` | Student or unauthenticated `get`/`list` reading encrypted/raw meeting links | `PERMISSION_DENIED` |
| 11 | `support_conversations/{id}` | Student A reading/updating Student B's chat or `subadmin_mainadmin` channel | `PERMISSION_DENIED` |
| 12 | `course_requests/{id}` | Student creating request with forged `status: "accepted"` or `userId: otherUid` | `PERMISSION_DENIED` |

---

## 3. Automated Security Verification Expectations

- `npx eslint firestore.rules`: 0 errors and 0 warnings under `@firebase/eslint-plugin-security-rules`.
- `node --import tsx --test tests/*.test.ts`:
  - Verifies zero hardcoded admin secrets/hashes remain in `src/` or `server/`.
  - Verifies `/api/public-catalog` strips `videoUrl`, `pdfUrl`, and `url`.
  - Verifies `/api/courses/:courseId/content` returns `403` without enrollment/admin auth and `200` for Main Admin or assigned Sub-Admin.
  - Verifies `/api/courses/free-enroll` rejects unauthenticated requests (`401`) and rejects paid courses (`403`).
  - Verifies `/api/subadmin/login` issues signed `sub_tok_` tokens and blocks disabled sub-admins (`403`).
  - Verifies `/api/live-encrypt` rejects SSRF / private-IP / credential-embedded URLs (`400`).
