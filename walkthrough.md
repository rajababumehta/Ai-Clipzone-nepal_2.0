# Security Summary

Phase 1 hardened database access rules, moved privileged authentication and activation workflows to server endpoints that verify Firebase ID tokens and signed server tokens, removed hardcoded secrets from client source, and separated paid video/PDF media and live session links from public catalog data.

Key protections implemented:
- **Strict Database Access Control**: All Firestore collections now require explicit identity and ownership or role checks. Unauthenticated users can no longer list or modify `courses`, `activation_keys`, `system/*`, `sub_admins`, `notifications`, `support_conversations`, or `live_sessions`.
- **Non-Anonymous Admin Enforcement**: Anonymous Firebase sessions are explicitly blocked from counting as Main Admin (`!isAnonymous()`). Main Admin verification requires either a verified allowlisted Google Admin email or an explicit non-anonymous grant created by the server.
- **Server-Verified Sub-Admin Sessions**: Sub-Admin login runs through `POST /api/subadmin/login`, issuing signed HMAC-GCM `sub_tok_` session tokens bound to the active device and syncing a server-written UID link (`sub_admin_uid_links/{uid}`) scoped to assigned course IDs. Sub-Admins cannot change pricing, visibility, other Sub-Admins, or Main Admin settings.
- **Server-Side Key Activation & Free Enrollment**: Claiming activation keys, releasing devices, syncing student avatars, and enrolling in free courses now execute via server endpoints (`/api/activation-keys/claim`, `/api/activation-keys/release`, `/api/activation-keys/sync-device`, `/api/courses/free-enroll`) that verify Firebase Bearer ID tokens.
- **Paid Video & PDF Isolation**: Paid video URLs and PDF URLs are stripped from `/api/public-catalog`, SSR HTML, `courses/{courseId}`, and browser catalog caches, and stored exclusively in `course_contents/{courseId}` (`allow list: if false;`). Enrolled students, assigned Sub-Admins, and Main Admins retrieve media on demand through `GET /api/courses/:courseId/content`.
- **Encrypted Live Meeting Links & SSRF Protection**: Live meeting URLs are encrypted server-side (`POST /api/live-encrypt`) after blocking private/loopback/credential-embedded URLs, stored in `live_session_secrets/{sessionId}` (non-listable), and revealed only through `POST /api/live-join-token` to verified course participants.

## PoC Verification

- **Database Rules Linting (`npx eslint firestore.rules`)**: Passed with 0 errors and 0 warnings.
- **Security Audit Suite (`node --import tsx --test tests/*.test.ts`)**: Verified zero hardcoded admin secrets in source, hardened catch-all and least-privilege checks in `firestore.rules`, SSRF host rejection, URL stripping in `/api/public-catalog`, course-scoped media access control on `/api/courses/:courseId/content`, authentication gate on `/api/courses/free-enroll`, signed token issuance and disabled-account rejection on `/api/subadmin/login`, and authenticated URL encryption on `/api/live-encrypt`.
- **Live Rules Deployment**: Deployed `firestore.rules` to the Firebase project.
