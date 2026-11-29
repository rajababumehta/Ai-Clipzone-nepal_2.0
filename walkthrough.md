# Security Summary

**Reviewed Files**: 22
**Issues Resolved**: 10

### Issues Resolved
| Area | File | Line | What Was Happening | Impact | Status | How It Was Fixed |
|---|---|---|---|---|---|---|
| Embedded Admin Credentials | `src/App.tsx` | 206 | Client bundle previously held fallback admin codes/hashes (`ADMIN_CODE_HASH`), exposing privileged validation logic in browser code. | High | Fixed | Removed all client-embedded admin hashes/secrets and routed Main Admin and Sub-Admin logins through server endpoints (`/api/admin/login`, `/api/admin/setup`, `/api/subadmin/login`). |
| Email Allowlist Spoofing | `server/authAndEnrollment.ts` | 12 | Admin email check used overly permissive prefix matching and accepted unverified email claims in some paths. | High | Fixed | Replaced prefix matching with an exact allowlist (`ADMIN_EMAILS`) and required verified token email checks in both backend middleware and `firestore.rules`. |
| Unauthenticated Live Link Encryption | `server/coreApiRoutes.ts` | 367 | `/api/live-encrypt` could encrypt meeting URLs without proving an active Main Admin or Sub-Admin identity. | High | Fixed | Enforced `verifyAdminIdentity` on `/api/live-encrypt` and `/api/live-decrypt-admin`, returning `403` whenever verification fails. |
| Static Fallback Encryption Key | `server/liveCrypto.ts` | 6 | AES-256-GCM live-token encryption could fall back to a constant placeholder key when env secrets were absent. | High | Fixed | Switched to dynamic key derivation from server env secrets (`LIVE_TOKEN_SECRET`, `ADMIN_SECRET_CODE`, `GEMINI_API_KEY`, `FIREBASE_PRIVATE_KEY`) with a per-process CSPRNG fallback. |
| Public Sub-Admin Code Exposure | `firestore.rules` | 68 | Public instructor lookups queried `/sub_admins`, exposing sensitive login codes and device IDs to client reads. | High | Fixed | Separated public display metadata into `/sub_admin_profiles/{profileId}` and locked `/sub_admins/{code}` reads/updates behind signed-in rules and server login sync. |
| Unscoped Support Chat & Key Reads | `src/components/AskChatModal.tsx` | 1640 | Admin and Sub-Admin listeners previously queried broad `support_conversations` and full `activation_keys` collections client-side. | Medium | Fixed | Scoped chat listeners by `channelType` and `subAdminUid` matching `firestore.rules`, and added bounded cursor pagination (`KEYS_PAGE_SIZE = 200`) for activation keys. |
| Live Join Fallback Bypass | `src/components/LiveSessionsPanel.tsx` | 240 | When `/api/live-join-token` failed, the client could fall back to a plain `zoomLink` if present. | Medium | Fixed | Blocked raw link fallback whenever `encryptedZoomLink` exists or `/api/live-join-token` returns a non-OK response, enforcing enrollment verification server-side. |
| Unauthenticated Cron Triggers | `functions/src/index.ts` | 1 | Scheduled/manual reminder handlers risked running without checking a shared `CRON_SECRET` bearer header. | Medium | Fixed | Enforced fail-closed `CRON_SECRET` validation on reminder triggers before dispatching notifications. |
| Zoom Waiting Room Defaults | `server/zoomService.ts` | 120 | Meeting creation settings allowed early student join before the host under certain defaults. | Medium | Fixed | Hardened Zoom S2S OAuth payloads to enforce `waiting_room: true` and `join_before_host: false`. |
| Unsafe Popup Calls | `src/App.tsx` | 280 | Legacy external links used `window.open` / browser alert patterns restricted inside embedded frames. | Low | Fixed | Replaced all `window.open` / `window.alert` calls with safe anchor-based navigation (`openExternalLinkSafe`) and in-app toast feedback. |

### Safeguards Verified
| Area | File | How It's Protected |
|---|---|---|
| Firestore Database Rules | `firestore.rules` | Default-deny catch-all at top; role checks verify `email_verified == true` allowlist or `/admins/{uid}`, isolate `live_session_secrets` and `system/admin_credentials`, and validate student enrollment ownership. |
| Live Session Enrollment Gate | `server/coreApiRoutes.ts` | `/api/live-join-token` runs `verifyStudentEnrollment` before decrypting `encryptedZoomLink` and minting short-lived (15-minute) single-purpose join passes. |
| Multi-Course Sub-Admin Scope | `server/authAndEnrollment.ts` | `isSubAdminAllowedForCourse` authorizes Sub-Admins strictly for their assigned `courseIds` or `courseId`. |
| First-Paint Performance & Instructor Resolution | `server/seoCatalog.js` | Server bootstraps catalog data and active `sub_admin_profiles` (`subAdminsResolved`) with a 2800ms REST timeout, eliminating first-visit skeleton loaders and false default-instructor flashes. |
| Existing Data Preservation | `src/firebase.ts` | Preserves Firebase project `gen-lang-client-0360487518` and Firestore database ID `ai-studio-aiclipzonenepal-13e41d9c-1db8-4842-a387-8c950c1f5b2a` with zero destructive resets or schema wipes. |

---

## PoC Verification

### Unauthenticated Admin Endpoint & Spoofed Admin Email Bypass

#### Summary
| Field | Value |
|---|---|
| Issue Type | Missing Authentication & Permissive Admin Email Check |
| Impact | High |
| Affected File | `server/coreApiRoutes.ts:367` & `server/authAndEnrollment.ts:12` |
| Test Scenario | Send an unauthenticated `POST /api/live-encrypt` request and test `isEmailMainAdmin('admin.spoof@gmail.com')` alongside an unenrolled `POST /api/live-join-token` request. |

#### How It Was Fixed
`isEmailMainAdmin` now checks exact membership in the lowercase `ADMIN_EMAILS` set (`ai.clipzone.edu@gmail.com`, `rajababum426@gmail.com`), and `/api/live-encrypt` invokes `verifyAdminIdentity` before touching AES-GCM encryption, returning `403` when no valid admin token or verified Google Admin ID token is supplied. Similarly, `/api/live-join-token` calls `verifyStudentEnrollment` and returns `403 ENROLLMENT_REQUIRED` without minting a pass if the caller lacks an active key for `targetCourseId`.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | `POST /api/live-encrypt` arrives with no admin bearer token or session header | Enters handler at `server/coreApiRoutes.ts:367` |
| 2 | `verifyAdminIdentity(req, db, getAdminAuth())` inspects bearer token, `system/admin_session`, and HMAC-signed `adm_tok_` token | Returns `null` at `server/coreApiRoutes.ts:371` |
| 3 | Handler rejects the request before `encryptZoomUrl` executes | **HTTP 403 Forbidden (`verified Main Admin or Sub-Admin required`)** |
| 4 | `isEmailMainAdmin('admin.spoof@gmail.com')` evaluates `ADMIN_EMAILS.has(lower)` at `server/authAndEnrollment.ts:15` | **Returns `false` (spoofed email rejected)** |

#### Conclusion
**Fix Verified** - Verified automated test suite (`tests/securityAudit.test.ts` and `tests/liveClassSystem.test.ts`: 13/13 passing), `npx eslint firestore.rules` (0 errors/warnings, deployed cleanly), `npm run build`, and TypeScript check (`tsc --noEmit`: 0 errors) all confirm fail-closed admin, live-class, and Firestore access controls.

---

### First-Visit Skeleton & Premature Instructor Fallback Flash

#### Summary
| Field | Value |
|---|---|
| Issue Type | Race Condition in Initial Catalog & Instructor Rendering |
| Impact | Medium |
| Affected File | `server/seoCatalog.js:1858` & `src/App.tsx:563` |
| Test Scenario | First-time page load before client Firestore listeners resolve, requesting HTML with SSR catalog bootstrap (`injectRouteSeoMeta`). |

#### How It Was Fixed
`server/seoCatalog.js` fetches active `sub_admin_profiles` within a bounded 2800ms timeout and embeds `subAdminsResolved` inside `window.__HAMROLMS_BOOTSTRAP__`. On the client, `src/App.tsx` initializes directly from SSR bootstrap or the static `COURSES` catalog (skipping blocking full-screen skeletons) and gates course-card instructor badges on `isSubAdminsResolved || Boolean(course.instructorName?.trim())`, preventing premature fallback to `CORE_INSTRUCTORS[0]` (`Rajababu Mehta`) before real instructor profiles arrive.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Browser requests `/` on cold first visit | Server invokes `injectRouteSeoMeta` in `server/seoCatalog.js` |
| 2 | Server embeds courses + `sub_admin_profiles` + `subAdminsResolved` into `__HAMROLMS_BOOTSTRAP__` | Initial HTML contains resolved catalog state |
| 3 | React mounts in `src/App.tsx:563` and checks `isSubAdminsResolved` before falling back to `CORE_INSTRUCTORS[0]` | **Immediate course render with zero skeleton and zero false instructor flash** |

#### Conclusion
**Fix Verified** - Verified via `tests/securityAudit.test.ts` (`Performance & UX: injectRouteSeoMeta embeds __HAMROLMS_BOOTSTRAP__ with subAdminsResolved`) and full production Vite + SSR template build (`dist/_app_shell.html` generated, `dist/index.html` stripped).

---

## Deployment & Database Preservation Notes

- **Database & Project Preserved**: All modules connect to Firebase project `gen-lang-client-0360487518` and Firestore database `ai-studio-aiclipzonenepal-13e41d9c-1db8-4842-a387-8c950c1f5b2a`. No reset, overwrite, or destructive migration was performed. If older records ever appeared missing after a previous Vercel deploy, check whether Vercel environment variables (`FIREBASE_PROJECT_ID`, `FIREBASE_DATABASE_ID`, or `FIREBASE_SERVICE_ACCOUNT_KEY`) previously pointed to `(default)` instead of `ai-studio-aiclipzonenepal-13e41d9c-1db8-4842-a387-8c950c1f5b2a`, or restore from Firestore Point-in-Time Recovery / automated exports in Google Cloud Console before modifying live data.
- **Recommended Vercel Environment Variables**: Ensure `ADMIN_SECRET_CODE` (or `ADMIN_SECRET_HASH`), `LIVE_TOKEN_SECRET`, `FIREBASE_SERVICE_ACCOUNT_KEY` (or `FIREBASE_CLIENT_EMAIL` + `FIREBASE_PRIVATE_KEY`), `FIREBASE_DATABASE_ID`, and `CRON_SECRET` are configured in Vercel Project Settings for full server-side token minting and persistent encryption keys across serverless cold starts.
