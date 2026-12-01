# HamroLMS — Security Specification & Threat Model

## 1. Core Data Invariants
1. **Strict Admin Gate (`email_verified == true`)**: Only Firebase users with `email_verified == true` and allowlisted email (`ai.clipzone.edu@gmail.com` or `rajababum426@gmail.com`) or an explicit `/admins/{uid}` grant are treated as Main Administrators. Zero pattern matching (`^admin.*`) or open wildcards (`if true`) are permitted.
2. **Sub-Admin Secret Code Isolation & Cryptographic UID Link**: `/sub_admins/{code}` contains secret login codes (`SUB-*`) and is NEVER listable by students or public callers (`allow list: if isAdminToken()`). On login, Sub-Admins create a verified `/sub_admin_uid_links/{uid}` validated directly against `/sub_admins/{code}` (`activeUid == request.auth.uid`, `status == 'active'`, exact `courseId`). Students route support chats exclusively through non-secret `/sub_admin_profiles/{profileId}` documents (which strictly prohibit storing `code`).
3. **Zoom / Meeting Link Confidentiality**: `/live_sessions/{sessionId}` and `/liveClasses/{classId}` store only public metadata. Raw links reside exclusively in `/live_session_secrets/{sessionId}` (`allow list: if false`) and server-only `/liveClassSecrets/{classId}` (`allow read, write: if false`), resolved lazily on demand.
4. **Activation Key Single-Device & Ownership Lock**: Students may read an exact `/activation_keys/{code}` by knowing the secret code, or list ONLY keys where `claimedByUid == request.auth.uid` / `originalOwnerUid == request.auth.uid`. Students can never alter `code`, `courseId`, `duration`, or `createdAt`. Free-enrollment key creation verifies `courses/{courseId}.isFree == true`. Sub-Admins manage keys strictly within their `sub_admin_uid_links` assigned courses.
5. **Course Flag Integrity**: Only verified Main Admins can create/delete courses or toggle `includeLive`, `includeCertificate`, and `isHidden`. Assigned Sub-Admins may update curriculum/payment fields only for their active assigned courses without mutating admin-only flags.
6. **Student Progress Ownership**: `/user_progress/{userId}` is strictly private to `userId == request.auth.uid` (or Main Admin).
7. **Support Conversation & Attachment Bounds**: `/support_conversations/{id}` enforces participant ownership (`userId == auth.uid`, `ownerUid == auth.uid`, `isSubAdminForCode`, `isSubAdminForCourse`, or `isAdminToken()`) on both reads and writes, validates document IDs, and caps text (`<= 5000` chars) and attachment payloads (`<= 900KB`).
8. **Notification & Push Token Boundaries**: `/fcmTokens/{tokenId}` is owner-scoped (`userId == auth.uid`) with admin-only `list`. `/notificationDeliveries/{deliveryId}` is readable only by Main Admin and writable exclusively via Firebase Admin SDK.
9. **Global Default-Deny Net**: `match /{document=**} { allow read, write: if false; }` sits at the top of `/databases/{database}/documents`.

---

## 2. The "Dirty Dozen" Attack Payloads (Expected Result: `PERMISSION_DENIED`)

1. **Unverified Admin Email Spoof (`isAdmin` bypass)** — Attacker signs up with unverified email `ai.clipzone.edu@gmail.com` (`email_verified: false`), attempts `setDoc('/courses/hack', ...)`. Blocked by `request.auth.token.email_verified == true`.
2. **Prefix Pattern Admin Forgery (`admin@attacker.com`)** — Attacker signs in with `admin123@gmail.com`, attempts write to `/system/payment_qr`. Blocked by exact email allowlist (`ai.clipzone.edu@gmail.com`, `rajababum426@gmail.com`).
3. **Sub-Admin Secret Code Scraping (`list /sub_admins`)** — Signed-in student executes `getDocs(collection(db, 'sub_admins'))`. Blocked by `allow list: if isAdminToken()`.
4. **Forged Sub-Admin UID Link (`/sub_admin_uid_links/{uid}`)** — Attacker writes `{ subAdminCode: 'SUB-REAL', courseId: 'c1', status: 'active' }` without holding `activeUid` in `/sub_admins/SUB-REAL`. Blocked by parent `get()` rule verification.
5. **Sub-Admin Privilege Escalation Across Courses** — Sub-Admin assigned to `course-A` tries creating an activation key or `live_session` for `course-B`, or toggling `includeLive: true`. Blocked by `isSubAdminForCourse()` and immutable flag checks.
6. **Free-Key Spoofing on Paid Course** — Student submits `/activation_keys/CLIP-FREE` with `isFreeEnrollment: true` for a paid course (`isFree: false`). Blocked by cross-document `courses/{courseId}.isFree == true` check.
7. **Activation Key Field Tampering on Claim** — Student claims unused key while altering `courseId`, `duration`, or `createdAt`. Blocked by immutable field assertions and `affectedKeys().hasOnly(...)`.
8. **Live Secret Scraping (`list /live_session_secrets` or `get /liveClassSecrets/*`)** — Blocked by `allow list: if false` and `allow read, write: if false`.
9. **Cross-User Progress & Support Scraping** — Student queries `/user_progress` or `/support_conversations` without owning docs. Blocked by owner/participant predicates.
10. **Orphaned Support Message Injection** — Attacker writes `/support_conversations/fake/messages/m1` where caller is not a participant of parent conversation. Blocked by parent `exists()` + `get()` gate.
11. **Course Request Auto-Approval Fraud** — Student creates `/course_requests/r1` with `status: 'accepted'` for a paid course or updates `status` from `pending` to `accepted`. Blocked by `status == 'pending'` / `courses.isFree == true` check and status lock.
12. **Global System Config Overwrite (`/system/payment_qr`, `/system/admin_session`)** — Non-admin overwrites checkout QR/eSewa ID or admin session doc. Blocked by `isAdminToken()`.
