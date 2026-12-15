// server/vercelApp.ts
import express3 from "express";

// server/coreApiRoutes.ts
import crypto5 from "crypto";
import express2 from "express";

// server/liveCrypto.ts
import crypto from "crypto";
var ephemeralFallbackKey = null;
function getLiveTokenKey() {
  const configuredSecret = process.env.LIVE_TOKEN_SECRET?.trim() || process.env.ADMIN_SECRET_CODE?.trim() || process.env.GEMINI_API_KEY?.trim() || process.env.FIREBASE_PRIVATE_KEY?.trim() || "";
  if (configuredSecret) {
    return crypto.createHash("sha256").update(configuredSecret).digest();
  }
  if (!ephemeralFallbackKey) {
    if (process.env.NODE_ENV === "production") {
      console.warn("[Security] LIVE_TOKEN_SECRET is not set in production; using ephemeral process key.");
    }
    ephemeralFallbackKey = crypto.randomBytes(32);
  }
  return ephemeralFallbackKey;
}
var ENC_PREFIX = "enc_v1:";
function encryptLivePayload(payload) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", getLiveTokenKey(), iv);
  const json = JSON.stringify(payload);
  const encrypted = Buffer.concat([cipher.update(json, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return Buffer.concat([iv, tag, encrypted]).toString("base64url");
}
function decryptLivePayload(token) {
  try {
    const buf = Buffer.from(token, "base64url");
    if (buf.length < 29) return null;
    const iv = buf.subarray(0, 12);
    const tag = buf.subarray(12, 28);
    const encrypted = buf.subarray(28);
    const decipher = crypto.createDecipheriv("aes-256-gcm", getLiveTokenKey(), iv);
    decipher.setAuthTag(tag);
    const decrypted = Buffer.concat([decipher.update(encrypted), decipher.final()]).toString("utf8");
    return JSON.parse(decrypted);
  } catch {
    return null;
  }
}
var ADMIN_TOK_PREFIX = "adm_tok_";
function createSignedAdminToken(deviceId, ttlMs = 7 * 24 * 60 * 60 * 1e3) {
  const payload = {
    r: "main_admin",
    d: String(deviceId || "").trim().slice(0, 128),
    n: crypto.randomBytes(8).toString("hex"),
    exp: Date.now() + ttlMs
  };
  return `${ADMIN_TOK_PREFIX}${encryptLivePayload(payload)}`;
}
function verifySignedAdminToken(token, deviceId) {
  const raw = String(token || "").trim();
  if (!raw.startsWith(ADMIN_TOK_PREFIX)) return false;
  const payload = decryptLivePayload(raw.slice(ADMIN_TOK_PREFIX.length));
  if (!payload || payload.r !== "main_admin") return false;
  if (typeof payload.exp !== "number" || Date.now() > payload.exp) return false;
  if (payload.d && (!deviceId || payload.d !== String(deviceId).trim())) {
    return false;
  }
  return true;
}
var SUBADMIN_TOK_PREFIX = "sub_tok_";
function createSignedSubAdminToken(code, deviceId, courseIds, name, ttlMs = 7 * 24 * 60 * 60 * 1e3) {
  const payload = {
    r: "sub_admin",
    c: String(code || "").trim().toUpperCase().slice(0, 64),
    d: String(deviceId || "").trim().slice(0, 128),
    n: String(name || "Instructor").trim().slice(0, 80),
    cid: Array.isArray(courseIds) ? courseIds.map(String).filter(Boolean).slice(0, 50) : [],
    jti: crypto.randomBytes(8).toString("hex"),
    exp: Date.now() + ttlMs
  };
  return `${SUBADMIN_TOK_PREFIX}${encryptLivePayload(payload)}`;
}
function verifySignedSubAdminToken(token, deviceId) {
  const raw = String(token || "").trim();
  if (!raw.startsWith(SUBADMIN_TOK_PREFIX)) return null;
  const payload = decryptLivePayload(raw.slice(SUBADMIN_TOK_PREFIX.length));
  if (!payload || payload.r !== "sub_admin" || !payload.c) return null;
  if (typeof payload.exp !== "number" || Date.now() > payload.exp) return null;
  if (payload.d && (!deviceId || payload.d !== String(deviceId).trim())) {
    return null;
  }
  return {
    code: String(payload.c).trim().toUpperCase(),
    name: String(payload.n || "Instructor").trim(),
    courseIds: Array.isArray(payload.cid) ? payload.cid.map(String).filter(Boolean) : []
  };
}
function sanitizeHttpUrl(rawUrl) {
  try {
    const trimmed = String(rawUrl || "").trim();
    if (!trimmed || trimmed.length > 2048) return null;
    const match = trimmed.match(/https?:\/\/\S+/i);
    const candidate = match ? match[0] : trimmed;
    if (!/^https?:\/\//i.test(candidate)) return null;
    const parsed = new URL(candidate);
    if (!["http:", "https:"].includes(parsed.protocol)) return null;
    if (parsed.username || parsed.password) return null;
    const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, "");
    if (!host || host === "localhost" || host === "0.0.0.0" || host === "::1" || host === "::" || /^127\./.test(host) || /^10\./.test(host) || /^192\.168\./.test(host) || /^172\.(1[6-9]|2\d|3[01])\./.test(host) || /^169\.254\./.test(host) || /^100\.(6[4-9]|[7-9]\d|1([01]\d|2[0-7]))\./.test(host) || host.startsWith("fe80:") || host.startsWith("fc") || host.startsWith("fd") || host.startsWith("::ffff:") || host.endsWith(".local") || host.endsWith(".internal") || host.endsWith(".localhost")) {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}
function encryptZoomUrl(rawUrl) {
  const cleanUrl = sanitizeHttpUrl(rawUrl);
  if (!cleanUrl) return null;
  return ENC_PREFIX + encryptLivePayload({ u: cleanUrl, v: 1 });
}
function decryptZoomUrl(storedOrPlainUrl) {
  const val = String(storedOrPlainUrl || "").trim();
  if (!val) return null;
  if (val.startsWith(ENC_PREFIX)) {
    const payload = decryptLivePayload(val.slice(ENC_PREFIX.length));
    if (payload && typeof payload.u === "string") {
      return sanitizeHttpUrl(payload.u);
    }
    return null;
  }
  return sanitizeHttpUrl(val);
}
function buildZoomUrls(rawUrl, studentName) {
  try {
    const cleanUrl = sanitizeHttpUrl(rawUrl);
    if (!cleanUrl) return null;
    const parsed = new URL(cleanUrl);
    const cleanName = String(studentName || "Student").trim().slice(0, 60) || "Student";
    const base64Name = Buffer.from(cleanName, "utf8").toString("base64");
    const idMatch = parsed.pathname.match(/\/(?:j|wc\/join|s)\/(\d{9,12})/i) || parsed.pathname.match(/\/wc\/(\d{9,12})\/join/i);
    const meetingId = idMatch?.[1] || "";
    const pwd = parsed.searchParams.get("pwd") || "";
    const tk = parsed.searchParams.get("tk") || "";
    if (parsed.hostname.toLowerCase().includes("zoom.")) {
      parsed.searchParams.set("uname", cleanName);
    }
    const webUrl = parsed.toString();
    let embedUrl = webUrl;
    if (meetingId) {
      const wc = new URL(`https://app.zoom.us/wc/${meetingId}/join`);
      wc.searchParams.set("prefer", "1");
      wc.searchParams.set("un", base64Name);
      wc.searchParams.set("uname", cleanName);
      if (pwd) wc.searchParams.set("pwd", pwd);
      if (tk) wc.searchParams.set("tk", tk);
      embedUrl = wc.toString();
    }
    return { webUrl, embedUrl };
  } catch {
    return null;
  }
}
function escapeHtml(str) {
  return String(str || "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}
function securityHeadersMiddleware(_req, res, next) {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  res.setHeader("Permissions-Policy", "camera=(self), microphone=(self), display-capture=(self)");
  res.setHeader("X-DNS-Prefetch-Control", "off");
  next();
}

// server/appletConfig.ts
import fs from "fs";
import path from "path";

// firebase-applet-config.json
var firebase_applet_config_default = {
  projectId: "gen-lang-client-0360487518",
  appId: "1:822954278678:web:b3d9ef02cafaae3dedda37",
  apiKey: "AIzaSyC4G4zxJlahwFZgds5T_7JTgWNhwbmyDEI",
  authDomain: "gen-lang-client-0360487518.firebaseapp.com",
  storageBucket: "gen-lang-client-0360487518.firebasestorage.app",
  messagingSenderId: "822954278678",
  firestoreDatabaseId: "ai-studio-aiclipzonenepal-13e41d9c-1db8-4842-a387-8c950c1f5b2a",
  measurementId: "",
  oAuthClientId: "822954278678-rjdqvv9gld9ho4i8mbcpediu0t7i2qtn.apps.googleusercontent.com",
  recaptchaSiteKey: ""
};

// server/appletConfig.ts
function readAppletConfig() {
  try {
    const configPath = path.join(process.cwd(), "firebase-applet-config.json");
    if (fs.existsSync(configPath)) {
      const raw = fs.readFileSync(configPath, "utf-8");
      return JSON.parse(raw);
    }
  } catch {
  }
  return firebase_applet_config_default || {};
}

// server/firestoreRest.ts
function isValidFirestoreDatabaseId(val) {
  if (!val) return false;
  const trimmed = val.trim();
  if (!trimmed) return false;
  if (/^https?:\/\//i.test(trimmed) || trimmed.includes("/")) return false;
  return true;
}
function getFirestoreRestConfig() {
  const cfg = readAppletConfig();
  const projectId = cfg.projectId?.trim() || process.env.FIREBASE_PROJECT_ID?.trim() || "";
  const databaseId = isValidFirestoreDatabaseId(cfg.firestoreDatabaseId) ? cfg.firestoreDatabaseId.trim() : isValidFirestoreDatabaseId(process.env.FIREBASE_DATABASE_ID) ? process.env.FIREBASE_DATABASE_ID.trim() : "(default)";
  const apiKey = cfg.apiKey?.trim() || process.env.FIREBASE_WEB_API_KEY?.trim() || "";
  return { projectId, databaseId, apiKey };
}
function toFirestoreValue(val) {
  if (val === null || val === void 0) return { nullValue: null };
  if (typeof val === "boolean") return { booleanValue: val };
  if (typeof val === "number") {
    if (Number.isInteger(val)) return { integerValue: String(val) };
    return { doubleValue: val };
  }
  if (typeof val === "string") return { stringValue: val };
  if (val instanceof Date) return { timestampValue: val.toISOString() };
  if (Array.isArray(val)) {
    return {
      arrayValue: {
        values: val.filter((v) => v !== void 0).map((v) => toFirestoreValue(v))
      }
    };
  }
  if (typeof val === "object") {
    const fields = {};
    for (const [k, v] of Object.entries(val)) {
      if (v !== void 0) {
        fields[k] = toFirestoreValue(v);
      }
    }
    return { mapValue: { fields } };
  }
  return { stringValue: String(val) };
}
function fromFirestoreValue(v) {
  if (!v || typeof v !== "object") return null;
  if ("nullValue" in v) return null;
  if ("booleanValue" in v) return Boolean(v.booleanValue);
  if ("integerValue" in v) return Number(v.integerValue);
  if ("doubleValue" in v) return Number(v.doubleValue);
  if ("stringValue" in v) return String(v.stringValue);
  if ("timestampValue" in v) return Date.parse(v.timestampValue) || v.timestampValue;
  if ("arrayValue" in v) {
    const vals = Array.isArray(v.arrayValue?.values) ? v.arrayValue.values : [];
    return vals.map(fromFirestoreValue);
  }
  if ("mapValue" in v) {
    const out = {};
    const fields = v.mapValue?.fields || {};
    for (const [k, fv] of Object.entries(fields)) {
      out[k] = fromFirestoreValue(fv);
    }
    return out;
  }
  return null;
}
function toFirestoreFields(data) {
  const fields = {};
  for (const [k, v] of Object.entries(data || {})) {
    if (v !== void 0) {
      fields[k] = toFirestoreValue(v);
    }
  }
  return fields;
}
function fromFirestoreDoc(docJson) {
  const out = {};
  const fields = docJson?.fields || {};
  for (const [k, v] of Object.entries(fields)) {
    out[k] = fromFirestoreValue(v);
  }
  return out;
}
function randomDocId() {
  const chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
  let out = "";
  for (let i = 0; i < 20; i++) {
    out += chars[Math.floor(Math.random() * chars.length)];
  }
  return out;
}
var OP_MAP = {
  "==": "EQUAL",
  "!=": "NOT_EQUAL",
  "<": "LESS_THAN",
  "<=": "LESS_THAN_OR_EQUAL",
  ">": "GREATER_THAN",
  ">=": "GREATER_THAN_OR_EQUAL",
  "in": "IN",
  "array-contains": "ARRAY_CONTAINS",
  "array-contains-any": "ARRAY_CONTAINS_ANY"
};
async function verifyFirebaseIdTokenViaRest(idToken) {
  if (!idToken) return null;
  const { apiKey } = getFirestoreRestConfig();
  if (!apiKey) return null;
  try {
    const res = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(apiKey)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ idToken })
      }
    );
    if (!res.ok) return null;
    const data = await res.json();
    const user = Array.isArray(data?.users) ? data.users[0] : null;
    if (!user?.localId) return null;
    const providers = Array.isArray(user.providerUserInfo) ? user.providerUserInfo : [];
    const isAnonymous = !user.email && providers.length === 0;
    return {
      uid: String(user.localId),
      email: user.email ? String(user.email) : void 0,
      name: user.displayName ? String(user.displayName) : void 0,
      emailVerified: Boolean(user.emailVerified),
      isAnonymous
    };
  } catch {
    return null;
  }
}
function createRestFirestore(idToken) {
  const { projectId, databaseId } = getFirestoreRestConfig();
  const dbResourcePrefix = `projects/${projectId}/databases/${databaseId}/documents`;
  const baseUrl = `https://firestore.googleapis.com/v1/${dbResourcePrefix}`;
  function buildHeaders() {
    const headers = { "Content-Type": "application/json" };
    if (idToken) {
      headers["Authorization"] = `Bearer ${idToken}`;
    }
    return headers;
  }
  async function restFetch(url, init = {}) {
    const res = await fetch(url, {
      ...init,
      headers: {
        ...buildHeaders(),
        ...init.headers || {}
      }
    });
    const text = await res.text();
    let json = null;
    try {
      json = text ? JSON.parse(text) : null;
    } catch {
      json = { error: { message: text } };
    }
    return { ok: res.ok, status: res.status, json };
  }
  function makeDocRef(docPath) {
    const segments = docPath.split("/").filter(Boolean);
    const id = segments[segments.length - 1] || "";
    return {
      id,
      path: docPath,
      collection: (sub) => makeCollectionRef(`${docPath}/${sub}`),
      get: async () => {
        const { ok, status, json } = await restFetch(`${baseUrl}/${docPath}`, { method: "GET" });
        if (status === 404) {
          return { id, exists: false, ref: makeDocRef(docPath), data: () => void 0, _updateTime: void 0 };
        }
        if (!ok) {
          const msg = json?.error?.message || `Firestore REST get failed (${status})`;
          throw new Error(msg);
        }
        const parsed = fromFirestoreDoc(json);
        return {
          id,
          exists: true,
          ref: makeDocRef(docPath),
          data: () => parsed,
          _updateTime: json?.updateTime
        };
      },
      set: async (data, opts) => {
        const fields = toFirestoreFields(data);
        let url = `${baseUrl}/${docPath}`;
        if (opts?.merge) {
          const keys = Object.keys(fields);
          if (keys.length > 0) {
            const mask = keys.map((k) => `updateMask.fieldPaths=${encodeURIComponent(k)}`).join("&");
            url += `?${mask}`;
          }
        }
        const { ok, status, json } = await restFetch(url, {
          method: "PATCH",
          body: JSON.stringify({ fields })
        });
        if (!ok) {
          throw new Error(json?.error?.message || `Firestore REST set failed (${status})`);
        }
      },
      update: async (data) => {
        const fields = toFirestoreFields(data);
        const keys = Object.keys(fields);
        const mask = keys.map((k) => `updateMask.fieldPaths=${encodeURIComponent(k)}`).join("&");
        const url = `${baseUrl}/${docPath}?currentDocument.exists=true${mask ? `&${mask}` : ""}`;
        const { ok, status, json } = await restFetch(url, {
          method: "PATCH",
          body: JSON.stringify({ fields })
        });
        if (!ok) {
          throw new Error(json?.error?.message || `Firestore REST update failed (${status})`);
        }
      },
      delete: async () => {
        const { ok, status, json } = await restFetch(`${baseUrl}/${docPath}`, { method: "DELETE" });
        if (!ok && status !== 404) {
          throw new Error(json?.error?.message || `Firestore REST delete failed (${status})`);
        }
      }
    };
  }
  function makeQuery(collectionPath, filters = [], orderField, limitCount) {
    return {
      where: (field, op, value) => makeQuery(collectionPath, [...filters, { field, op, value }], orderField, limitCount),
      orderBy: (field, dir = "asc") => makeQuery(collectionPath, filters, { field, dir }, limitCount),
      limit: (n) => makeQuery(collectionPath, filters, orderField, n),
      get: async () => {
        const segments = collectionPath.split("/").filter(Boolean);
        const collectionId = segments[segments.length - 1];
        const parentRel = segments.slice(0, -1).join("/");
        const parentUrl = parentRel ? `${baseUrl}/${parentRel}:runQuery` : `${baseUrl}:runQuery`;
        const structuredQuery = {
          from: [{ collectionId }]
        };
        if (filters.length > 0) {
          const fieldFilters = filters.map((f) => ({
            fieldFilter: {
              field: { fieldPath: f.field },
              op: OP_MAP[f.op] || "EQUAL",
              value: toFirestoreValue(f.value)
            }
          }));
          structuredQuery.where = fieldFilters.length === 1 ? fieldFilters[0] : { compositeFilter: { op: "AND", filters: fieldFilters } };
        }
        if (orderField) {
          structuredQuery.orderBy = [
            {
              field: { fieldPath: orderField.field },
              direction: orderField.dir === "desc" ? "DESCENDING" : "ASCENDING"
            }
          ];
        }
        if (typeof limitCount === "number") {
          structuredQuery.limit = limitCount;
        }
        const { ok, status, json } = await restFetch(parentUrl, {
          method: "POST",
          body: JSON.stringify({ structuredQuery })
        });
        if (!ok) {
          throw new Error(json?.error?.message || `Firestore REST query failed (${status})`);
        }
        const rows = Array.isArray(json) ? json : [];
        const docs = rows.filter((r) => Boolean(r?.document?.name)).map((r) => {
          const fullName = String(r.document.name);
          const relPath = fullName.replace(`${dbResourcePrefix}/`, "");
          const id = relPath.split("/").pop() || "";
          const parsed = fromFirestoreDoc(r.document);
          return {
            id,
            exists: true,
            ref: makeDocRef(relPath),
            data: () => parsed
          };
        });
        return {
          empty: docs.length === 0,
          size: docs.length,
          docs,
          forEach: (cb) => docs.forEach(cb)
        };
      }
    };
  }
  function makeCollectionRef(collectionPath) {
    const q = makeQuery(collectionPath);
    return {
      ...q,
      doc: (id) => makeDocRef(`${collectionPath}/${id || randomDocId()}`),
      add: async (data) => {
        const ref = makeDocRef(`${collectionPath}/${randomDocId()}`);
        await ref.set(data);
        return ref;
      }
    };
  }
  return {
    isRestFallback: true,
    collection: (name) => makeCollectionRef(name),
    runTransaction: async (fn) => {
      const readMeta = /* @__PURE__ */ new Map();
      const writes = [];
      const tx = {
        get: async (docRef) => {
          const snap = await docRef.get();
          readMeta.set(docRef.path, { exists: snap.exists, updateTime: snap._updateTime });
          return snap;
        },
        set: (docRef, data, opts) => {
          const fields = toFirestoreFields(data);
          const meta = readMeta.get(docRef.path);
          const writeObj = {
            update: {
              name: `${dbResourcePrefix}/${docRef.path}`,
              fields
            }
          };
          if (opts?.merge) {
            writeObj.updateMask = { fieldPaths: Object.keys(fields) };
          }
          if (meta) {
            writeObj.currentDocument = meta.exists && meta.updateTime ? { updateTime: meta.updateTime } : { exists: false };
          }
          writes.push(writeObj);
        },
        update: (docRef, data) => {
          const fields = toFirestoreFields(data);
          const meta = readMeta.get(docRef.path);
          const writeObj = {
            update: {
              name: `${dbResourcePrefix}/${docRef.path}`,
              fields
            },
            updateMask: { fieldPaths: Object.keys(fields) },
            currentDocument: meta?.exists && meta.updateTime ? { updateTime: meta.updateTime } : { exists: true }
          };
          writes.push(writeObj);
        },
        delete: (docRef) => {
          writes.push({ delete: `${dbResourcePrefix}/${docRef.path}` });
        }
      };
      const result = await fn(tx);
      if (writes.length > 0) {
        const { ok, status, json } = await restFetch(`${baseUrl}:commit`, {
          method: "POST",
          body: JSON.stringify({ writes })
        });
        if (!ok) {
          throw new Error(json?.error?.message || `Firestore REST transaction commit failed (${status})`);
        }
      }
      return result;
    }
  };
}

// server/localStore.ts
import fs2 from "fs";
import path2 from "path";
var PROJECT_SNAPSHOT_PATH = path2.join(process.cwd(), "data", "site-snapshot.json");
var TMP_SNAPSHOT_PATH = "/tmp/hamrolms-site-snapshot.json";
var PROJECT_PRIVATE_SUBS_PATH = path2.join(process.cwd(), "data", "private-subadmins.json");
var TMP_PRIVATE_SUBS_PATH = "/tmp/hamrolms-private-subadmins.json";
var PROJECT_PRIVATE_ADMIN_CREDS_PATH = path2.join(process.cwd(), "data", "private-admin-creds.json");
var TMP_PRIVATE_ADMIN_CREDS_PATH = "/tmp/hamrolms-private-admin-creds.json";
var PROJECT_PRIVATE_CONTENT_PATH = path2.join(process.cwd(), "data", "private-course-contents.json");
var TMP_PRIVATE_CONTENT_PATH = "/tmp/hamrolms-private-course-contents.json";
var PROJECT_PRIVATE_LIVE_SECRETS_PATH = path2.join(process.cwd(), "data", "private-live-secrets.json");
var TMP_PRIVATE_LIVE_SECRETS_PATH = "/tmp/hamrolms-private-live-secrets.json";
var memorySnapshot = null;
var memoryPrivateSubs = null;
var memoryPrivateAdminCreds = null;
var memoryPrivateCourseContents = null;
var memoryPrivateLiveSecrets = null;
function readJsonFileSafe(filePath) {
  try {
    if (!fs2.existsSync(filePath)) return null;
    const raw = fs2.readFileSync(filePath, "utf-8");
    if (!raw.trim()) return null;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? parsed : null;
  } catch {
    return null;
  }
}
function writeJsonFileSafe(projectPath, tmpPath, data) {
  const serialized = JSON.stringify(data, null, 2);
  try {
    const dir = path2.dirname(projectPath);
    if (!fs2.existsSync(dir)) {
      fs2.mkdirSync(dir, { recursive: true });
    }
    fs2.writeFileSync(projectPath, serialized, "utf-8");
  } catch {
    try {
      fs2.writeFileSync(tmpPath, serialized, "utf-8");
    } catch {
    }
  }
}
function stripPublicCourseUrls(course) {
  if (!course || typeof course !== "object") return course;
  const next = { ...course };
  if (Array.isArray(next.videos)) {
    next.videos = next.videos.filter((v) => v && typeof v === "object" && v.title).map((v) => ({
      title: String(v.title),
      duration: v.duration ? String(v.duration) : "",
      ...v.chapterTitle ? { chapterTitle: String(v.chapterTitle) } : {}
    }));
  }
  if (Array.isArray(next.pdfs)) {
    next.pdfs = next.pdfs.filter((p) => p && typeof p === "object" && p.title).map((p) => ({
      title: String(p.title),
      ...p.fileSize ? { fileSize: String(p.fileSize) } : {},
      ...p.chapterTitle ? { chapterTitle: String(p.chapterTitle) } : {}
    }));
  }
  return next;
}
function readLocalCatalogSnapshot() {
  if (memorySnapshot) return memorySnapshot;
  const globalMem = globalThis.__HAMROLMS_LOCAL_SNAPSHOT__;
  if (globalMem && typeof globalMem === "object") {
    memorySnapshot = globalMem;
    return globalMem;
  }
  const fromProject = readJsonFileSafe(PROJECT_SNAPSHOT_PATH);
  if (fromProject) {
    memorySnapshot = fromProject;
    globalThis.__HAMROLMS_LOCAL_SNAPSHOT__ = fromProject;
    return fromProject;
  }
  const fromTmp = readJsonFileSafe(TMP_SNAPSHOT_PATH);
  if (fromTmp) {
    memorySnapshot = fromTmp;
    globalThis.__HAMROLMS_LOCAL_SNAPSHOT__ = fromTmp;
    return fromTmp;
  }
  return null;
}
function writeLocalCatalogSnapshot(patch) {
  const existing = readLocalCatalogSnapshot() || {};
  const sanitizedPatch = { ...patch };
  if (Array.isArray(sanitizedPatch.courses)) {
    for (const c of sanitizedPatch.courses) {
      if (!c || !c.id) continue;
      const hasSecretVideos = Array.isArray(c.videos) && c.videos.some((v) => v?.videoUrl);
      const hasSecretPdfs = Array.isArray(c.pdfs) && c.pdfs.some((p) => p?.url || p?.pdfUrl);
      if (hasSecretVideos || hasSecretPdfs) {
        const prevContent = getPrivateCourseContent(String(c.id));
        writePrivateCourseContent(String(c.id), {
          videos: hasSecretVideos ? c.videos.filter((v) => v && v.title && v.videoUrl).map((v) => ({
            title: String(v.title),
            duration: v.duration ? String(v.duration) : "",
            videoUrl: String(v.videoUrl),
            ...v.chapterTitle ? { chapterTitle: String(v.chapterTitle) } : {}
          })) : prevContent?.videos || [],
          pdfs: hasSecretPdfs ? c.pdfs.filter((p) => p && p.title && (p.url || p.pdfUrl)).map((p) => ({
            title: String(p.title),
            url: String(p.url || p.pdfUrl),
            ...p.fileSize ? { fileSize: String(p.fileSize) } : {},
            ...p.chapterTitle ? { chapterTitle: String(p.chapterTitle) } : {}
          })) : prevContent?.pdfs || []
        });
      }
    }
    sanitizedPatch.courses = sanitizedPatch.courses.map(stripPublicCourseUrls);
  }
  const next = {
    ...existing,
    ...sanitizedPatch,
    updatedAt: Date.now()
  };
  memorySnapshot = next;
  globalThis.__HAMROLMS_LOCAL_SNAPSHOT__ = next;
  writeJsonFileSafe(PROJECT_SNAPSHOT_PATH, TMP_SNAPSHOT_PATH, next);
  return next;
}
function readPrivateSubAdminsCache() {
  if (memoryPrivateSubs) return memoryPrivateSubs;
  const fromProject = readJsonFileSafe(PROJECT_PRIVATE_SUBS_PATH);
  if (Array.isArray(fromProject)) {
    memoryPrivateSubs = fromProject;
    return fromProject;
  }
  const fromTmp = readJsonFileSafe(TMP_PRIVATE_SUBS_PATH);
  if (Array.isArray(fromTmp)) {
    memoryPrivateSubs = fromTmp;
    return fromTmp;
  }
  return [];
}
function writePrivateSubAdminsCache(records) {
  const clean = Array.isArray(records) ? records.filter((r) => r && r.code).map((r) => ({ ...r, code: String(r.code).trim().toUpperCase() })) : [];
  memoryPrivateSubs = clean;
  writeJsonFileSafe(PROJECT_PRIVATE_SUBS_PATH, TMP_PRIVATE_SUBS_PATH, clean);
  return clean;
}
function readPrivateAdminCreds() {
  if (memoryPrivateAdminCreds) return memoryPrivateAdminCreds;
  const fromProject = readJsonFileSafe(PROJECT_PRIVATE_ADMIN_CREDS_PATH);
  if (fromProject?.hash && fromProject?.salt) {
    memoryPrivateAdminCreds = fromProject;
    return fromProject;
  }
  const fromTmp = readJsonFileSafe(TMP_PRIVATE_ADMIN_CREDS_PATH);
  if (fromTmp?.hash && fromTmp?.salt) {
    memoryPrivateAdminCreds = fromTmp;
    return fromTmp;
  }
  return null;
}
function writePrivateAdminCreds(creds) {
  memoryPrivateAdminCreds = creds;
  writeJsonFileSafe(PROJECT_PRIVATE_ADMIN_CREDS_PATH, TMP_PRIVATE_ADMIN_CREDS_PATH, creds);
  return creds;
}
function readPrivateCourseContents() {
  if (memoryPrivateCourseContents) return memoryPrivateCourseContents;
  const fromProject = readJsonFileSafe(PROJECT_PRIVATE_CONTENT_PATH);
  if (fromProject && typeof fromProject === "object") {
    memoryPrivateCourseContents = fromProject;
    return fromProject;
  }
  const fromTmp = readJsonFileSafe(TMP_PRIVATE_CONTENT_PATH);
  if (fromTmp && typeof fromTmp === "object") {
    memoryPrivateCourseContents = fromTmp;
    return fromTmp;
  }
  return {};
}
function getPrivateCourseContent(courseId) {
  const key = String(courseId || "").trim();
  if (!key) return null;
  const map = readPrivateCourseContents();
  return map[key] || null;
}
function writePrivateCourseContent(courseId, payload) {
  const key = String(courseId || "").trim();
  const map = { ...readPrivateCourseContents() };
  const record = {
    courseId: key,
    videos: Array.isArray(payload.videos) ? payload.videos.filter((v) => v && v.title && v.videoUrl).map((v) => ({
      title: String(v.title),
      duration: v.duration ? String(v.duration) : "",
      videoUrl: String(v.videoUrl),
      ...v.chapterTitle ? { chapterTitle: String(v.chapterTitle) } : {}
    })) : [],
    pdfs: Array.isArray(payload.pdfs) ? payload.pdfs.filter((p) => p && p.title && (p.url || p.pdfUrl)).map((p) => ({
      title: String(p.title),
      url: String(p.url || p.pdfUrl),
      ...p.fileSize ? { fileSize: String(p.fileSize) } : {},
      ...p.chapterTitle ? { chapterTitle: String(p.chapterTitle) } : {}
    })) : [],
    updatedAt: Date.now()
  };
  map[key] = record;
  memoryPrivateCourseContents = map;
  writeJsonFileSafe(PROJECT_PRIVATE_CONTENT_PATH, TMP_PRIVATE_CONTENT_PATH, map);
  return record;
}
function deletePrivateCourseContent(courseId) {
  const key = String(courseId || "").trim();
  if (!key) return;
  const map = { ...readPrivateCourseContents() };
  if (key in map) {
    delete map[key];
    memoryPrivateCourseContents = map;
    writeJsonFileSafe(PROJECT_PRIVATE_CONTENT_PATH, TMP_PRIVATE_CONTENT_PATH, map);
  }
}
function readPrivateLiveSecrets() {
  if (memoryPrivateLiveSecrets) return memoryPrivateLiveSecrets;
  const fromProject = readJsonFileSafe(PROJECT_PRIVATE_LIVE_SECRETS_PATH);
  if (fromProject && typeof fromProject === "object") {
    memoryPrivateLiveSecrets = fromProject;
    return fromProject;
  }
  const fromTmp = readJsonFileSafe(TMP_PRIVATE_LIVE_SECRETS_PATH);
  if (fromTmp && typeof fromTmp === "object") {
    memoryPrivateLiveSecrets = fromTmp;
    return fromTmp;
  }
  return {};
}
function getPrivateLiveSecret(sessionId) {
  const key = String(sessionId || "").trim();
  if (!key) return null;
  const map = readPrivateLiveSecrets();
  return map[key] || null;
}
function writePrivateLiveSecret(record) {
  const key = String(record.sessionId || "").trim();
  const map = { ...readPrivateLiveSecrets() };
  const next = {
    sessionId: key,
    courseId: String(record.courseId || "").trim(),
    encryptedZoomLink: String(record.encryptedZoomLink || "").trim(),
    updatedAt: Date.now()
  };
  map[key] = next;
  memoryPrivateLiveSecrets = map;
  writeJsonFileSafe(PROJECT_PRIVATE_LIVE_SECRETS_PATH, TMP_PRIVATE_LIVE_SECRETS_PATH, map);
  return next;
}
function deletePrivateLiveSecret(sessionId) {
  const key = String(sessionId || "").trim();
  if (!key) return;
  const map = { ...readPrivateLiveSecrets() };
  if (key in map) {
    delete map[key];
    memoryPrivateLiveSecrets = map;
    writeJsonFileSafe(PROJECT_PRIVATE_LIVE_SECRETS_PATH, TMP_PRIVATE_LIVE_SECRETS_PATH, map);
  }
}

// server/authAndEnrollment.ts
var ADMIN_EMAILS = /* @__PURE__ */ new Set([
  "ai.clipzone.edu@gmail.com",
  "rajababum426@gmail.com"
]);
function isEmailMainAdmin(email) {
  if (!email) return false;
  const lower = email.toLowerCase().trim();
  return ADMIN_EMAILS.has(lower);
}
function isSubAdminAllowedForCourse(adminCtx, courseId) {
  if (!adminCtx) return false;
  if (adminCtx.role === "main_admin") return true;
  const target = String(courseId || "").trim();
  if (!target) return false;
  if (Array.isArray(adminCtx.assignedCourseIds) && adminCtx.assignedCourseIds.includes(target)) {
    return true;
  }
  return adminCtx.assignedCourseId === target;
}
function createRateLimiter(options) {
  const hits = /* @__PURE__ */ new Map();
  return (req, res, next) => {
    const now = Date.now();
    const ip = req.headers["x-forwarded-for"]?.split(",")[0]?.trim() || req.socket?.remoteAddress || "unknown";
    const userHint = req.headers["x-student-uid"] || req.headers["x-device-id"] || "";
    const key = `${options.keyPrefix}:${ip}:${userHint}`;
    const timestamps = (hits.get(key) || []).filter((ts) => now - ts < options.windowMs);
    if (timestamps.length >= options.maxRequests) {
      return res.status(429).json({
        error: "Too many requests. Please wait a moment and try again.",
        code: "RATE_LIMITED"
      });
    }
    timestamps.push(now);
    hits.set(key, timestamps);
    if (hits.size > 5e3) {
      for (const [k, list] of hits.entries()) {
        if (list.length === 0 || now - list[list.length - 1] >= options.windowMs) {
          hits.delete(k);
        }
      }
    }
    next();
  };
}
function getBearerToken(req) {
  const authHeader = req.headers.authorization || "";
  if (authHeader.startsWith("Bearer ")) {
    return authHeader.slice(7).trim();
  }
  return "";
}
async function verifyCallerFirebaseUser(req, adminAuth) {
  const idToken = getBearerToken(req);
  if (!idToken) return null;
  try {
    const decoded = adminAuth ? await adminAuth.verifyIdToken(idToken) : await verifyFirebaseIdTokenViaRest(idToken);
    if (!decoded?.uid) return null;
    const signInProvider = String(decoded?.firebase?.sign_in_provider || "").toLowerCase();
    const emailVerified = decoded?.emailVerified === true || decoded?.email_verified === true;
    const isAnon = typeof decoded?.isAnonymous === "boolean" ? Boolean(decoded.isAnonymous) : signInProvider === "anonymous";
    return {
      uid: decoded.uid,
      email: decoded.email || void 0,
      name: decoded.name || void 0,
      emailVerified,
      isAnonymous: isAnon
    };
  } catch {
    return null;
  }
}
function parseActivationCodesHeader(req) {
  const headerVal = req.headers?.["x-activation-codes"];
  const headerItems = [];
  const pushRaw = (val) => {
    if (typeof val !== "string") return;
    const trimmed = val.trim();
    if (!trimmed) return;
    if (trimmed.startsWith("[")) {
      try {
        const parsed = JSON.parse(trimmed);
        if (Array.isArray(parsed)) {
          parsed.forEach((item) => {
            if (typeof item === "string") headerItems.push(item);
          });
          return;
        }
      } catch {
      }
    }
    trimmed.split(",").forEach((part) => headerItems.push(part));
  };
  if (Array.isArray(headerVal)) {
    headerVal.forEach(pushRaw);
  } else {
    pushRaw(headerVal);
  }
  if (req.body && Array.isArray(req.body.activationCodes)) {
    req.body.activationCodes.forEach((item) => {
      if (typeof item === "string") headerItems.push(item);
    });
  }
  if (req.body && typeof req.body.activationCode === "string") {
    headerItems.push(req.body.activationCode);
  }
  return Array.from(
    new Set(
      headerItems.map((c) => c.trim().toUpperCase()).filter((c) => c.length >= 4 && c.length <= 64)
    )
  );
}
function isActivationKeyExpiredServer(keyData, now = Date.now()) {
  if (!keyData) return true;
  if (keyData.status === "expired" || keyData.status === "deleted") return true;
  const durationMs = keyData.duration === "1day" ? 24 * 60 * 60 * 1e3 : keyData.duration === "1month" ? 30 * 24 * 60 * 60 * 1e3 : 365 * 24 * 60 * 60 * 1e3;
  const expiresAt = Number(keyData.expiresAt || (keyData.claimedAt ? Number(keyData.claimedAt) + durationMs : 0));
  if (expiresAt > 0 && now > expiresAt) return true;
  return false;
}
async function verifyAdminIdentity(req, db, adminAuth) {
  const callerUser = await verifyCallerFirebaseUser(req, adminAuth);
  if (callerUser) {
    if (callerUser.email && callerUser.emailVerified && isEmailMainAdmin(callerUser.email)) {
      return {
        isAdmin: true,
        role: "main_admin",
        uid: callerUser.uid,
        name: callerUser.name || "Main Admin",
        email: callerUser.email
      };
    }
    if (callerUser.uid && !callerUser.isAnonymous) {
      const adminDoc = await db.collection("admins").doc(callerUser.uid).get().catch(() => null);
      if (adminDoc?.exists) {
        return {
          isAdmin: true,
          role: "main_admin",
          uid: callerUser.uid,
          name: callerUser.name || "Main Admin",
          email: callerUser.email
        };
      }
    }
  }
  const adminSessionId = String(req.headers["x-admin-session-id"] || "").trim();
  const deviceId = String(req.headers["x-device-id"] || "").trim();
  if (adminSessionId.length >= 8) {
    const signedTokenValid = verifySignedAdminToken(adminSessionId, deviceId);
    let sessSnapExists = false;
    let firestoreMatched = false;
    let firestoreConflict = false;
    try {
      const sessSnap = await db.collection("system").doc("admin_session").get();
      if (sessSnap.exists) {
        sessSnapExists = true;
        const sessData = sessSnap.data();
        if (sessData?.activeSessionId) {
          if (sessData.activeSessionId === adminSessionId && (!sessData.deviceId || deviceId && sessData.deviceId === deviceId)) {
            firestoreMatched = true;
          } else {
            firestoreConflict = true;
          }
        }
      }
    } catch (err) {
      if (!signedTokenValid) {
        console.warn("[Auth] Admin session verification failed:", err);
      }
    }
    if (firestoreMatched || !sessSnapExists && !firestoreConflict && signedTokenValid) {
      return {
        isAdmin: true,
        role: "main_admin",
        uid: `admin_${adminSessionId.slice(0, 16)}`,
        name: "Main Admin"
      };
    }
  }
  const subAdminToken = String(req.headers["x-subadmin-token"] || "").trim();
  if (subAdminToken) {
    const verifiedSub = verifySignedSubAdminToken(subAdminToken, deviceId);
    if (verifiedSub) {
      let subData = null;
      try {
        const subSnap = await db.collection("sub_admins").doc(verifiedSub.code).get();
        if (subSnap.exists) {
          subData = subSnap.data();
        }
      } catch {
      }
      if (!subData) {
        const cached = readPrivateSubAdminsCache().find((s) => s.code === verifiedSub.code);
        if (cached) subData = cached;
      }
      if (subData && subData.status === "disabled") {
        return null;
      }
      if (subData?.activeDeviceId && deviceId && subData.activeDeviceId !== deviceId) {
        return null;
      }
      const courseIds = [];
      const sourceCourseIds = Array.isArray(subData?.courseIds) ? subData.courseIds : verifiedSub.courseIds;
      sourceCourseIds.forEach((cid) => {
        const s = String(cid || "").trim();
        if (s && !courseIds.includes(s)) courseIds.push(s);
      });
      if (subData?.courseId) {
        const s = String(subData.courseId).trim();
        if (s && !courseIds.includes(s)) courseIds.push(s);
      }
      return {
        isAdmin: true,
        role: "sub_admin",
        uid: verifiedSub.code,
        name: String(subData?.name || verifiedSub.name || "Sub-Admin"),
        subAdminCode: verifiedSub.code,
        assignedCourseId: courseIds[0] || subData?.courseId,
        assignedCourseIds: courseIds
      };
    }
  }
  const subAdminCode = String(req.headers["x-subadmin-code"] || "").trim().toUpperCase();
  if (subAdminCode && deviceId) {
    let subData = null;
    try {
      const subSnap = await db.collection("sub_admins").doc(subAdminCode).get();
      if (subSnap.exists) {
        subData = subSnap.data();
      }
    } catch (err) {
      console.warn("[Auth] Sub-admin Firestore lookup failed, checking local cache:", err);
    }
    if (!subData) {
      const cached = readPrivateSubAdminsCache().find((s) => s.code === subAdminCode);
      if (cached) {
        subData = cached;
      }
    }
    if (subData && subData.status === "active" && Boolean(subData.activeDeviceId) && subData.activeDeviceId === deviceId) {
      const courseIds = [];
      if (Array.isArray(subData.courseIds)) {
        subData.courseIds.forEach((cid) => {
          const s = String(cid || "").trim();
          if (s && !courseIds.includes(s)) courseIds.push(s);
        });
      }
      if (subData.courseId) {
        const s = String(subData.courseId).trim();
        if (s && !courseIds.includes(s)) courseIds.push(s);
      }
      return {
        isAdmin: true,
        role: "sub_admin",
        uid: subAdminCode,
        name: String(subData.name || "Sub-Admin"),
        subAdminCode,
        assignedCourseId: courseIds[0] || subData.courseId,
        assignedCourseIds: courseIds
      };
    }
  }
  return null;
}
async function verifyStudentEnrollment(req, db, adminAuth, requiredCourseId) {
  const adminCtx = await verifyAdminIdentity(req, db, adminAuth);
  if (adminCtx) {
    const subCourseIds = adminCtx.assignedCourseIds && adminCtx.assignedCourseIds.length > 0 ? adminCtx.assignedCourseIds : adminCtx.assignedCourseId ? [adminCtx.assignedCourseId] : [];
    const adminAllowedCourseIds = adminCtx.role === "main_admin" ? ["course-all"] : subCourseIds;
    const authorized = !requiredCourseId || adminCtx.role === "main_admin" || subCourseIds.includes(requiredCourseId);
    return {
      authorized,
      userId: adminCtx.uid,
      studentName: adminCtx.name,
      studentEmail: adminCtx.email,
      enrolledCourseIds: adminAllowedCourseIds,
      isAdminBypass: true,
      reason: authorized ? void 0 : "Sub-Admin is only authorized for their assigned course."
    };
  }
  let verifiedUid = "";
  let verifiedEmail = "";
  let verifiedName = "";
  let verifiedEmailOk = false;
  const idToken = getBearerToken(req);
  if (idToken) {
    try {
      const decoded = adminAuth ? await adminAuth.verifyIdToken(idToken) : await verifyFirebaseIdTokenViaRest(idToken);
      if (decoded) {
        verifiedUid = decoded.uid;
        verifiedEmail = decoded.email || "";
        verifiedName = decoded.name || "";
        verifiedEmailOk = Boolean(decoded?.emailVerified === true || decoded?.email_verified === true);
      }
    } catch {
    }
  }
  const headerStudentUid = String(req.headers["x-student-uid"] || "").trim();
  const deviceId = String(req.headers["x-device-id"] || "").trim();
  const candidateCodes = parseActivationCodesHeader(req);
  const now = Date.now();
  const enrolledCourseIds = /* @__PURE__ */ new Set();
  let matchedCode = "";
  let resolvedName = verifiedName;
  let resolvedEmail = verifiedEmail;
  let resolvedUid = verifiedUid;
  for (const code of candidateCodes) {
    try {
      const keySnap = await db.collection("activation_keys").doc(code).get();
      if (!keySnap.exists) continue;
      const keyData = keySnap.data();
      if (keyData.status !== "used") continue;
      if (isActivationKeyExpiredServer(keyData, now)) continue;
      const deviceMatches = !keyData.activeDeviceId || Boolean(deviceId) && keyData.activeDeviceId === deviceId;
      const emailMatches = Boolean(
        verifiedEmailOk && verifiedEmail && keyData.claimedByEmail && String(keyData.claimedByEmail).toLowerCase().trim() === verifiedEmail.toLowerCase().trim()
      );
      const uidMatches = Boolean(
        verifiedUid && (keyData.claimedByUid === verifiedUid || keyData.originalOwnerUid === verifiedUid)
      );
      if (!deviceMatches && !uidMatches && !emailMatches) continue;
      if (keyData.courseId) {
        enrolledCourseIds.add(String(keyData.courseId));
      }
      if (!matchedCode || keyData.courseId === requiredCourseId || keyData.courseId === "course-all") {
        matchedCode = code;
      }
      if (!resolvedName && (keyData.studentName || keyData.claimedByName)) {
        resolvedName = String(keyData.studentName || keyData.claimedByName);
      }
      if (!resolvedEmail && keyData.claimedByEmail) {
        resolvedEmail = String(keyData.claimedByEmail);
      }
      if (!resolvedUid && keyData.claimedByUid) {
        resolvedUid = String(keyData.claimedByUid);
      }
    } catch (err) {
      console.warn("[Enrollment] Key check error:", err);
    }
  }
  if (verifiedUid) {
    try {
      const [claimedSnap, originalSnap] = await Promise.all([
        db.collection("activation_keys").where("claimedByUid", "==", verifiedUid).get(),
        db.collection("activation_keys").where("originalOwnerUid", "==", verifiedUid).get().catch(() => null)
      ]);
      const seenKeyIds = /* @__PURE__ */ new Set();
      const handleKeyDoc = (docSnap) => {
        if (!docSnap?.id || seenKeyIds.has(docSnap.id)) return;
        seenKeyIds.add(docSnap.id);
        const keyData = docSnap.data();
        if (keyData.status === "used" && !isActivationKeyExpiredServer(keyData, now)) {
          if (keyData.courseId) enrolledCourseIds.add(String(keyData.courseId));
          if (!matchedCode) matchedCode = docSnap.id;
          if (!resolvedName && (keyData.studentName || keyData.claimedByName)) {
            resolvedName = String(keyData.studentName || keyData.claimedByName);
          }
        }
      };
      claimedSnap.forEach(handleKeyDoc);
      originalSnap?.forEach(handleKeyDoc);
    } catch (err) {
      console.warn("[Enrollment] UID key lookup error:", err);
    }
    try {
      const enrollSnap = await db.collection("enrollments").where("userId", "==", verifiedUid).where("status", "==", "active").get();
      enrollSnap.forEach((docSnap) => {
        const d = docSnap.data();
        if (!d.expiresAt || Number(d.expiresAt) > now) {
          if (d.courseId) enrolledCourseIds.add(String(d.courseId));
        }
      });
    } catch (err) {
      console.warn("[Enrollment] Enrollments lookup error:", err);
    }
    try {
      const reqSnap = await db.collection("course_requests").where("userId", "==", verifiedUid).where("status", "==", "accepted").get();
      reqSnap.forEach((docSnap) => {
        const d = docSnap.data();
        if (!d.expiresAt || Number(d.expiresAt) > now) {
          if (d.courseId) enrolledCourseIds.add(String(d.courseId));
        }
      });
    } catch (err) {
      console.warn("[Enrollment] course_requests lookup error:", err);
    }
  }
  const courseList = Array.from(enrolledCourseIds);
  const effectiveUserId = resolvedUid || (matchedCode ? `key_${matchedCode}` : headerStudentUid || "");
  if (courseList.length === 0 || !effectiveUserId) {
    return {
      authorized: false,
      userId: effectiveUserId,
      studentName: resolvedName || "Guest",
      studentEmail: resolvedEmail,
      enrolledCourseIds: [],
      reason: "No active verified course enrollment found for this account."
    };
  }
  const hasCourseAccess = !requiredCourseId || courseList.includes("course-all") || courseList.includes(requiredCourseId);
  return {
    authorized: hasCourseAccess,
    userId: effectiveUserId,
    studentName: resolvedName || "Enrolled Student",
    studentEmail: resolvedEmail || void 0,
    activationCode: matchedCode || void 0,
    enrolledCourseIds: courseList,
    reason: hasCourseAccess ? void 0 : "You must purchase and activate this course before accessing its live class."
  };
}

// server/liveClassRoutes.ts
import express from "express";
import crypto4 from "crypto";

// server/firebaseAdmin.ts
var cachedApp = null;
var cachedDb = null;
var cachedAuth = null;
var cachedMessaging = null;
var initAttempted = false;
var initPromise = null;
var initError = null;
function isValidFirestoreDatabaseId2(val) {
  if (!val) return false;
  const trimmed = val.trim();
  if (!trimmed) return false;
  if (/^https?:\/\//i.test(trimmed) || trimmed.includes("/")) return false;
  return true;
}
function getConfiguredDatabaseId() {
  const appletCfg = readAppletConfig();
  if (isValidFirestoreDatabaseId2(appletCfg.firestoreDatabaseId)) {
    return appletCfg.firestoreDatabaseId.trim();
  }
  if (isValidFirestoreDatabaseId2(process.env.FIREBASE_DATABASE_ID)) {
    return process.env.FIREBASE_DATABASE_ID.trim();
  }
  return "(default)";
}
function getConfiguredProjectId() {
  const appletCfg = readAppletConfig();
  if (appletCfg.projectId?.trim()) {
    return appletCfg.projectId.trim();
  }
  return process.env.FIREBASE_PROJECT_ID?.trim() || "";
}
function parseServiceAccountFromEnv() {
  const rawJson = process.env.FIREBASE_SERVICE_ACCOUNT_JSON?.trim();
  if (rawJson) {
    try {
      const jsonStr = rawJson.startsWith("{") ? rawJson : Buffer.from(rawJson, "base64").toString("utf-8");
      const parsed = JSON.parse(jsonStr);
      if (parsed && parsed.client_email && parsed.private_key) {
        parsed.private_key = String(parsed.private_key).replace(/\\n/g, "\n");
        return parsed;
      }
    } catch (err) {
      console.error("[FirebaseAdmin] Failed to parse FIREBASE_SERVICE_ACCOUNT_JSON:", err);
    }
  }
  const clientEmail = process.env.FIREBASE_CLIENT_EMAIL?.trim();
  const privateKey = process.env.FIREBASE_PRIVATE_KEY?.trim();
  const projectId = getConfiguredProjectId();
  if (clientEmail && privateKey && projectId) {
    return {
      project_id: projectId,
      client_email: clientEmail,
      private_key: privateKey.replace(/\\n/g, "\n")
    };
  }
  return null;
}
function hasAdminSdkCredentialsConfigured() {
  return Boolean(
    parseServiceAccountFromEnv() || process.env.GOOGLE_APPLICATION_CREDENTIALS?.trim() || process.env.FUNCTION_TARGET?.trim()
  );
}
async function ensureFirebaseAdminReady() {
  if (cachedApp) return cachedApp;
  if (initAttempted) return cachedApp;
  if (initPromise) return initPromise;
  const projectId = getConfiguredProjectId();
  const serviceAccount = parseServiceAccountFromEnv();
  const hasAdc = Boolean(
    process.env.GOOGLE_APPLICATION_CREDENTIALS?.trim() || process.env.FUNCTION_TARGET?.trim()
  );
  if (!serviceAccount && !hasAdc) {
    initAttempted = true;
    initError = "Using Firestore REST adapter (set FIREBASE_SERVICE_ACCOUNT_JSON for full Admin SDK privileges).";
    return null;
  }
  if (serviceAccount && projectId && serviceAccount.project_id && serviceAccount.project_id !== projectId) {
    initAttempted = true;
    initError = `Service account project_id (${serviceAccount.project_id}) does not match configured Firebase project (${projectId}). Using Firestore REST adapter.`;
    console.warn(`[FirebaseAdmin] ${initError}`);
    return null;
  }
  initPromise = (async () => {
    try {
      const [appMod, fsMod, authMod, msgMod] = await Promise.all([
        import("firebase-admin/app"),
        import("firebase-admin/firestore"),
        import("firebase-admin/auth"),
        import("firebase-admin/messaging")
      ]);
      if (appMod.getApps().length > 0) {
        cachedApp = appMod.getApps()[0];
      } else if (serviceAccount) {
        cachedApp = appMod.initializeApp({
          credential: appMod.cert(serviceAccount),
          projectId: projectId || serviceAccount.project_id || void 0
        });
      } else {
        cachedApp = appMod.initializeApp({
          credential: appMod.applicationDefault(),
          projectId: projectId || void 0
        });
      }
      if (cachedApp) {
        const databaseId = getConfiguredDatabaseId();
        cachedDb = databaseId && databaseId !== "(default)" ? fsMod.getFirestore(cachedApp, databaseId) : fsMod.getFirestore(cachedApp);
        cachedAuth = authMod.getAuth(cachedApp);
        cachedMessaging = msgMod.getMessaging(cachedApp);
      }
      initError = null;
      return cachedApp;
    } catch (err) {
      initError = err?.message || "Failed to initialize Firebase Admin SDK";
      console.error("[FirebaseAdmin] Initialization error:", initError);
      return null;
    } finally {
      initAttempted = true;
      initPromise = null;
    }
  })();
  return initPromise;
}
function initializeFirebaseAdmin() {
  if (!initAttempted && hasAdminSdkCredentialsConfigured()) {
    void ensureFirebaseAdminReady();
  }
  return cachedApp;
}
function markAdminSdkUnusable(reason) {
  cachedDb = null;
  cachedAuth = null;
  cachedMessaging = null;
  cachedApp = null;
  initAttempted = true;
  initError = reason;
}
function getAdminDb() {
  if (!cachedDb && !initAttempted && hasAdminSdkCredentialsConfigured()) {
    void ensureFirebaseAdminReady();
  }
  return cachedDb;
}
function getAdminAuth() {
  if (!cachedAuth && !initAttempted && hasAdminSdkCredentialsConfigured()) {
    void ensureFirebaseAdminReady();
  }
  return cachedAuth;
}
function getAdminMessaging() {
  if (!cachedMessaging && !initAttempted && hasAdminSdkCredentialsConfigured()) {
    void ensureFirebaseAdminReady();
  }
  return cachedMessaging;
}
function getFirebaseAdminInitError() {
  if (!initAttempted) {
    initializeFirebaseAdmin();
  }
  return initError;
}

// server/zoomService.ts
import crypto2 from "crypto";
var ZoomApiError = class extends Error {
  constructor(message, statusCode = 502, code) {
    super(message);
    this.name = "ZoomApiError";
    this.statusCode = statusCode;
    this.code = code;
  }
};
var cachedZoomToken = null;
function isZoomConfigured() {
  return Boolean(
    process.env.ZOOM_ACCOUNT_ID?.trim() && process.env.ZOOM_CLIENT_ID?.trim() && process.env.ZOOM_CLIENT_SECRET?.trim()
  );
}
function generateZoomPasscode() {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789";
  const bytes = crypto2.randomBytes(8);
  let out = "";
  for (let i = 0; i < 8; i++) {
    out += chars[bytes[i] % chars.length];
  }
  return out;
}
async function getZoomAccessToken(fetchFn = fetch) {
  if (!isZoomConfigured()) {
    throw new ZoomApiError(
      "Zoom Server-to-Server OAuth credentials are not configured on the backend (ZOOM_ACCOUNT_ID, ZOOM_CLIENT_ID, ZOOM_CLIENT_SECRET).",
      503,
      "ZOOM_NOT_CONFIGURED"
    );
  }
  const now = Date.now();
  if (cachedZoomToken && cachedZoomToken.expiresAt - 6e4 > now) {
    return cachedZoomToken.accessToken;
  }
  const accountId = process.env.ZOOM_ACCOUNT_ID.trim();
  const clientId = process.env.ZOOM_CLIENT_ID.trim();
  const clientSecret = process.env.ZOOM_CLIENT_SECRET.trim();
  const basicAuth = Buffer.from(`${clientId}:${clientSecret}`).toString("base64");
  const tokenUrl = `https://zoom.us/oauth/token?grant_type=account_credentials&account_id=${encodeURIComponent(accountId)}`;
  const res = await fetchFn(tokenUrl, {
    method: "POST",
    headers: {
      Authorization: `Basic ${basicAuth}`,
      "Content-Type": "application/x-www-form-urlencoded"
    }
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data?.access_token) {
    const rawMsg = data?.reason || data?.error_description || data?.message || `Zoom OAuth failed (${res.status})`;
    const lower = String(rawMsg).toLowerCase();
    if (lower.includes("disabled by the developer") || lower.includes("app has been disabled")) {
      throw new ZoomApiError(
        'The Zoom Server-to-Server OAuth app has been disabled by the developer in Zoom App Marketplace. Open marketplace.zoom.us -> Manage -> Created Apps -> your Server-to-Server OAuth app -> Activation tab -> click "Activate your app", or update ZOOM_ACCOUNT_ID / ZOOM_CLIENT_ID / ZOOM_CLIENT_SECRET.',
        401,
        "ZOOM_APP_DISABLED"
      );
    }
    throw new ZoomApiError(rawMsg, res.status >= 400 && res.status < 500 ? 401 : 502, "ZOOM_OAUTH_ERROR");
  }
  const expiresInSec = typeof data.expires_in === "number" ? data.expires_in : 3600;
  cachedZoomToken = {
    accessToken: data.access_token,
    expiresAt: now + expiresInSec * 1e3
  };
  return cachedZoomToken.accessToken;
}
async function createZoomMeeting(input, fetchFn = fetch) {
  const token = await getZoomAccessToken(fetchFn);
  const hostUserId = process.env.ZOOM_HOST_USER_ID?.trim() || "me";
  const durationMinutes = Math.min(Math.max(Math.round(input.durationMinutes || 40), 10), 300);
  const startTimeIso = new Date(input.startTimeMs).toISOString();
  const password = (input.password || generateZoomPasscode()).slice(0, 10);
  const payload = {
    topic: input.topic.slice(0, 200),
    type: 2,
    // Scheduled meeting
    start_time: startTimeIso,
    duration: durationMinutes,
    timezone: input.timezone || "Asia/Kathmandu",
    password,
    agenda: (input.agenda || "").slice(0, 2e3),
    settings: {
      host_video: true,
      participant_video: false,
      cn_meeting: false,
      in_meeting: false,
      join_before_host: false,
      mute_upon_entry: true,
      watermark: false,
      use_pmi: false,
      approval_type: 0,
      // Automatically approve
      audio: "both",
      auto_recording: "none",
      waiting_room: true,
      meeting_authentication: false,
      enforce_login: false,
      registrants_email_notification: false
    }
  };
  const res = await fetchFn(
    `https://api.zoom.us/v2/users/${encodeURIComponent(hostUserId)}/meetings`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify(payload)
    }
  );
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data?.id || !data?.join_url) {
    if (res.status === 401) {
      cachedZoomToken = null;
    }
    const msg = data?.message || (Array.isArray(data?.errors) ? data.errors.map((e) => e.message).join(", ") : "") || `Zoom Create Meeting failed (${res.status})`;
    throw new ZoomApiError(msg, res.status === 429 ? 429 : 502, "ZOOM_CREATE_FAILED");
  }
  return {
    meetingId: String(data.id),
    joinUrl: String(data.join_url),
    startUrl: String(data.start_url || data.join_url),
    password: String(data.password || password),
    hostEmail: data.host_email ? String(data.host_email) : void 0,
    startTimeIso: String(data.start_time || startTimeIso),
    durationMinutes: Number(data.duration || durationMinutes)
  };
}
async function updateZoomMeeting(meetingId, input, fetchFn = fetch) {
  if (!meetingId || !isZoomConfigured()) return;
  const token = await getZoomAccessToken(fetchFn);
  const body = {};
  if (input.topic) body.topic = input.topic.slice(0, 200);
  if (input.agenda !== void 0) body.agenda = input.agenda.slice(0, 2e3);
  if (input.startTimeMs) {
    body.start_time = new Date(input.startTimeMs).toISOString();
    body.timezone = input.timezone || "Asia/Kathmandu";
  }
  if (input.durationMinutes) {
    body.duration = Math.min(Math.max(Math.round(input.durationMinutes), 10), 300);
  }
  const res = await fetchFn(
    `https://api.zoom.us/v2/meetings/${encodeURIComponent(meetingId)}`,
    {
      method: "PATCH",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify(body)
    }
  );
  if (!res.ok && res.status !== 404) {
    if (res.status === 401) {
      cachedZoomToken = null;
    }
    const data = await res.json().catch(() => ({}));
    throw new ZoomApiError(data?.message || `Zoom update failed (${res.status})`, 502, "ZOOM_UPDATE_FAILED");
  }
}
async function deleteZoomMeeting(meetingId, fetchFn = fetch) {
  if (!meetingId || !isZoomConfigured()) return;
  const token = await getZoomAccessToken(fetchFn);
  const res = await fetchFn(
    `https://api.zoom.us/v2/meetings/${encodeURIComponent(meetingId)}`,
    {
      method: "DELETE",
      headers: {
        Authorization: `Bearer ${token}`
      }
    }
  );
  if (!res.ok && res.status !== 204 && res.status !== 404) {
    if (res.status === 401) {
      cachedZoomToken = null;
    }
    const data = await res.json().catch(() => ({}));
    throw new ZoomApiError(data?.message || `Zoom delete failed (${res.status})`, 502, "ZOOM_DELETE_FAILED");
  }
}
async function verifyZoomConnection(fetchFn = fetch) {
  cachedZoomToken = null;
  await getZoomAccessToken(fetchFn);
  return { ok: true };
}

// server/googleMeetService.ts
var GoogleMeetApiError = class extends Error {
  constructor(message, statusCode = 502, code = "GOOGLE_MEET_ERROR") {
    super(message);
    this.name = "GoogleMeetApiError";
    this.statusCode = statusCode;
    this.code = code;
  }
};
async function createGoogleMeetSpace(accessToken, fetchFn = fetch) {
  const token = String(accessToken || "").trim();
  if (!token) {
    throw new GoogleMeetApiError(
      'Please click "Sign in with Google" and grant permission before connecting Google Meet.',
      401,
      "GOOGLE_MEET_REAUTH"
    );
  }
  const res = await fetchFn("https://meet.googleapis.com/v2/spaces", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      config: {
        accessType: "OPEN"
      }
    })
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data?.meetingUri) {
    const rawMsg = data?.error?.message || data?.message || `Google Meet Space creation failed (${res.status})`;
    if (res.status === 401) {
      throw new GoogleMeetApiError(
        'Your Google Meet session has expired. Please click "Sign in with Google" again.',
        401,
        "GOOGLE_MEET_REAUTH"
      );
    }
    throw new GoogleMeetApiError(
      rawMsg,
      res.status >= 400 && res.status < 500 ? res.status : 502,
      "GOOGLE_MEET_CREATE_FAILED"
    );
  }
  const meetingUri = String(data.meetingUri);
  const meetingCode = String(data.meetingCode || "").trim() || meetingUri.replace(/^https?:\/\/meet\.google\.com\//i, "").split("?")[0];
  return {
    spaceName: String(data.name || ""),
    meetingUri,
    meetingCode
  };
}

// server/liveRoomHub.ts
import crypto3 from "crypto";
var BOOT_SECRET = crypto3.randomBytes(32).toString("hex");
function getRoomSecret() {
  return process.env.ROOM_TOKEN_SECRET?.trim() || BOOT_SECRET;
}
function mintRoomToken(payload) {
  const body = Buffer.from(JSON.stringify(payload), "utf-8").toString("base64url");
  const sig = crypto3.createHmac("sha256", getRoomSecret()).update(body).digest("base64url");
  return `${body}.${sig}`;
}
function verifyRoomToken(token, expectedClassId) {
  const raw = String(token || "").trim();
  const dotIdx = raw.indexOf(".");
  if (dotIdx <= 0) return null;
  const body = raw.slice(0, dotIdx);
  const sig = raw.slice(dotIdx + 1);
  if (!body || !sig) return null;
  const expectedSig = crypto3.createHmac("sha256", getRoomSecret()).update(body).digest("base64url");
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto3.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }
  try {
    const parsed = JSON.parse(Buffer.from(body, "base64url").toString("utf-8"));
    if (!parsed || parsed.classId !== expectedClassId || !parsed.userId || !parsed.role) {
      return null;
    }
    if (typeof parsed.exp !== "number" || Date.now() > parsed.exp) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}
var rooms = /* @__PURE__ */ new Map();
function getOrCreateRoom(classId) {
  let room = rooms.get(classId);
  if (!room) {
    room = {
      classId,
      peers: /* @__PURE__ */ new Map(),
      chat: [],
      ended: false
    };
    rooms.set(classId, room);
  }
  return room;
}
function toPublicPeer(p) {
  return {
    peerId: p.peerId,
    userId: p.userId,
    displayName: p.displayName,
    role: p.role,
    camOn: p.camOn,
    micOn: p.micOn,
    screenSharing: p.screenSharing,
    handRaised: p.handRaised,
    joinedAt: p.joinedAt
  };
}
function writeSse(res, event, data) {
  try {
    res.write(`event: ${event}
data: ${JSON.stringify(data)}

`);
  } catch {
  }
}
function broadcastRoom(room, event, data, excludePeerId) {
  for (const peer of room.peers.values()) {
    if (excludePeerId && peer.peerId === excludePeerId) continue;
    writeSse(peer.sseRes, event, data);
  }
}
function subscribeRoomSse(params) {
  const { tokenData, peerId, camOn = false, micOn = false, res } = params;
  const room = getOrCreateRoom(tokenData.classId);
  if (tokenData.role === "mentor" && room.ended) {
    room.ended = false;
  }
  const prev = room.peers.get(peerId);
  if (prev) {
    try {
      prev.sseRes.end();
    } catch {
    }
    room.peers.delete(peerId);
  }
  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache, no-transform");
  res.setHeader("Connection", "keep-alive");
  res.setHeader("X-Accel-Buffering", "no");
  res.flushHeaders?.();
  const peer = {
    peerId,
    userId: tokenData.userId,
    displayName: tokenData.displayName,
    role: tokenData.role,
    camOn: Boolean(camOn),
    micOn: Boolean(micOn),
    screenSharing: false,
    handRaised: false,
    joinedAt: Date.now(),
    lastPing: Date.now(),
    sseRes: res
  };
  room.peers.set(peerId, peer);
  writeSse(res, "room_state", {
    selfPeerId: peerId,
    ended: room.ended,
    peers: Array.from(room.peers.values()).map(toPublicPeer),
    chat: room.chat.slice(-100)
  });
  broadcastRoom(room, "peer_joined", { peer: toPublicPeer(peer) }, peerId);
  const heartbeat = setInterval(() => {
    try {
      peer.lastPing = Date.now();
      res.write(`: ping ${peer.lastPing}

`);
    } catch {
      clearInterval(heartbeat);
    }
  }, 15e3);
  res.on("close", () => {
    clearInterval(heartbeat);
    const current = room.peers.get(peerId);
    if (current && current.sseRes === res) {
      room.peers.delete(peerId);
      broadcastRoom(room, "peer_left", { peerId });
      if (room.peers.size === 0 && room.chat.length === 0) {
        rooms.delete(tokenData.classId);
      }
    }
  });
}
function relayRoomSignal(params) {
  const room = rooms.get(params.classId);
  if (!room) return false;
  const sender = room.peers.get(params.fromPeerId);
  const target = room.peers.get(params.toPeerId);
  if (!sender || !target) return false;
  writeSse(target.sseRes, "signal", {
    fromPeerId: params.fromPeerId,
    fromRole: sender.role,
    fromName: sender.displayName,
    signal: params.signal
  });
  return true;
}
function updatePeerMediaState(params) {
  const room = rooms.get(params.classId);
  if (!room) return null;
  const peer = room.peers.get(params.peerId);
  if (!peer) return null;
  if (typeof params.camOn === "boolean") peer.camOn = params.camOn;
  if (typeof params.micOn === "boolean") peer.micOn = params.micOn;
  if (typeof params.screenSharing === "boolean") peer.screenSharing = params.screenSharing;
  if (typeof params.handRaised === "boolean") peer.handRaised = params.handRaised;
  const pub = toPublicPeer(peer);
  broadcastRoom(room, "media_state", { peer: pub });
  return pub;
}
function postRoomChatMessage(params) {
  const room = getOrCreateRoom(params.tokenData.classId);
  const peer = room.peers.get(params.peerId);
  const msg = {
    id: `msg_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    senderPeerId: params.peerId,
    senderName: peer?.displayName || params.tokenData.displayName,
    role: params.tokenData.role,
    text: params.text.trim().slice(0, 1e3),
    timestamp: Date.now()
  };
  room.chat.push(msg);
  if (room.chat.length > 100) {
    room.chat = room.chat.slice(-100);
  }
  broadcastRoom(room, "chat_message", { message: msg });
  return msg;
}
function leaveRoomPeer(classId, peerId) {
  const room = rooms.get(classId);
  if (!room) return;
  const peer = room.peers.get(peerId);
  if (!peer) return;
  room.peers.delete(peerId);
  try {
    peer.sseRes.end();
  } catch {
  }
  broadcastRoom(room, "peer_left", { peerId });
}
function endLiveRoom(classId, endedByName) {
  const room = getOrCreateRoom(classId);
  room.ended = true;
  broadcastRoom(room, "room_ended", {
    endedBy: endedByName,
    endedAt: Date.now()
  });
}

// server/liveClassRoutes.ts
function normalizeProvider(raw, fallback = "zoom") {
  const val = String(raw || "").trim();
  if (val === "builtin" || val === "google_meet" || val === "manual" || val === "zoom") return val;
  return fallback;
}
function extractGoogleMeetToken(req) {
  const headerVal = String(req.headers["x-google-meet-token"] || "").trim();
  if (headerVal) {
    return headerVal.startsWith("Bearer ") ? headerVal.slice(7).trim() : headerVal;
  }
  return String(req.body?.googleMeetAccessToken || "").trim();
}
function sanitizeId(raw) {
  return String(raw || "").replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 120);
}
function maskMeetingId(meetingId) {
  if (!meetingId) return "";
  const str = String(meetingId);
  if (str.length <= 4) return "****";
  return `${str.slice(0, 3)}\u2022\u2022\u2022\u2022${str.slice(-3)}`;
}
function formatClassDateTime(ms) {
  try {
    return new Intl.DateTimeFormat("en-US", {
      timeZone: "Asia/Kathmandu",
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
      hour12: true
    }).format(new Date(ms)) + " NPT";
  } catch {
    return new Date(ms).toISOString();
  }
}
function computeEffectiveStatus(cls, now = Date.now()) {
  if (cls.status === "cancelled" || cls.status === "draft") return cls.status;
  const start = Number(cls.scheduledStartAt || 0);
  const durationMs = Number(cls.durationMinutes || 40) * 6e4;
  const end = Number(cls.scheduledEndAt || start + durationMs);
  const joinBeforeMs = Number(cls.joinWindowMinutesBefore ?? 15) * 6e4;
  if (now > end + 10 * 6e4) return "completed";
  if (now >= start - joinBeforeMs && now <= end + 10 * 6e4) return "live";
  return "published";
}
async function dispatchLiveClassNotifications(params) {
  const { db, messaging, classData, reminderType, customTitle, customBody } = params;
  const classId = String(classData.id);
  const deliveryKey = reminderType === "manual" ? `${classId}__manual_${Date.now()}` : `${classId}__${reminderType}`;
  if (reminderType !== "manual") {
    const lockRef = db.collection("notificationDeliveries").doc(deliveryKey);
    const acquired = await db.runTransaction(async (tx) => {
      const snap = await tx.get(lockRef);
      if (snap.exists) return false;
      tx.set(lockRef, {
        deliveryKey,
        liveClassId: classId,
        courseId: classData.courseId,
        reminderType,
        createdAt: Date.now()
      });
      return true;
    });
    if (!acquired) {
      return { sent: false, skippedDuplicate: true, tokenCount: 0, deliveredCount: 0 };
    }
  }
  const whenStr = formatClassDateTime(Number(classData.scheduledStartAt));
  let title = customTitle?.trim() || "";
  let body = customBody?.trim() || "";
  let badge = "LIVE CLASS";
  if (!title) {
    if (reminderType === "published") {
      title = `\u{1F534} New Live Class: ${classData.title}`;
      badge = "LIVE CLASS";
    } else if (reminderType === "30m") {
      title = `\u23F0 Starts in 30 mins: ${classData.title}`;
      badge = "30M REMINDER";
    } else if (reminderType === "5m") {
      title = `\u{1F6A8} Starting in 5 mins: ${classData.title}`;
      badge = "JOIN SOON";
    } else {
      title = `\u{1F4E2} Live Class Update: ${classData.title}`;
      badge = "LIVE UPDATE";
    }
  }
  if (!body) {
    body = `${classData.courseTitle || "Course"} \u2022 ${whenStr} (${classData.durationMinutes || 40} min). Tap to open Live Class.`;
  }
  const targetUrl = `/?tab=live&classId=${encodeURIComponent(classId)}`;
  const notifRef = db.collection("notifications").doc();
  const now = Date.now();
  await notifRef.set({
    id: notifRef.id,
    title,
    body,
    type: reminderType === "30m" || reminderType === "5m" ? "live_reminder" : "live_class",
    badge,
    url: targetUrl,
    target: "course_enrolled",
    courseId: classData.courseId,
    courseTitle: classData.courseTitle || "",
    liveClassId: classId,
    deliveryKey,
    reminderType,
    author: classData.instructorName || "HamroLms",
    createdAt: now
  });
  if (reminderType === "30m") {
    await db.collection("liveClasses").doc(classId).set({ reminder30mSent: true }, { merge: true }).catch(() => {
    });
  } else if (reminderType === "5m") {
    await db.collection("liveClasses").doc(classId).set({ reminder5mSent: true }, { merge: true }).catch(() => {
    });
  }
  let tokenCount = 0;
  let deliveredCount = 0;
  if (messaging) {
    try {
      const targetCourseId = String(classData.courseId || "").trim();
      const filterCourses = targetCourseId && targetCourseId !== "course-all" ? [targetCourseId, "course-all"] : ["course-all"];
      const fcmSnap = await db.collection("fcmTokens").where("enrolledCourseIds", "array-contains-any", filterCourses).limit(1e3).get();
      const targetTokens = [];
      for (const docSnap of fcmSnap.docs) {
        const d = docSnap.data();
        const token = typeof d.token === "string" ? d.token.trim() : "";
        if (!token) continue;
        targetTokens.push({ docId: docSnap.id, token });
      }
      tokenCount = targetTokens.length;
      if (targetTokens.length > 0) {
        for (let i = 0; i < targetTokens.length; i += 500) {
          const chunk = targetTokens.slice(i, i + 500);
          const response = await messaging.sendEachForMulticast({
            tokens: chunk.map((t) => t.token),
            notification: {
              title,
              body
            },
            data: {
              url: targetUrl,
              liveClassId: classId,
              courseId: String(classData.courseId || ""),
              courseTitle: String(classData.courseTitle || ""),
              deliveryKey,
              reminderType,
              title,
              body
            },
            webpush: {
              notification: {
                title,
                body,
                icon: "/pwa-192x192.png",
                badge: "/pwa-192x192.png",
                tag: deliveryKey,
                requireInteraction: reminderType === "5m"
              },
              fcmOptions: {
                link: targetUrl
              }
            }
          });
          deliveredCount += response.successCount;
          const invalidDeletes = [];
          response.responses.forEach((resp, idx) => {
            if (!resp.success) {
              const code = resp.error?.code || "";
              if (code === "messaging/registration-token-not-registered" || code === "messaging/invalid-registration-token") {
                invalidDeletes.push(
                  db.collection("fcmTokens").doc(chunk[idx].docId).delete().catch(() => {
                  })
                );
              }
            }
          });
          if (invalidDeletes.length > 0) await Promise.all(invalidDeletes);
        }
      }
    } catch (fcmErr) {
      console.warn("[FCM] Multicast send warning:", fcmErr);
    }
  }
  return { sent: true, skippedDuplicate: false, tokenCount, deliveredCount };
}
function createLiveClassRouter(deps = {}) {
  const router = express.Router();
  const resolveDb = deps.getDb || getAdminDb;
  const resolveAuth = deps.getAuth || getAdminAuth;
  const resolveMessaging = deps.getMessaging || getAdminMessaging;
  const zoomApi = deps.zoomApi || {
    isConfigured: isZoomConfigured,
    createMeeting: createZoomMeeting,
    updateMeeting: updateZoomMeeting,
    deleteMeeting: deleteZoomMeeting,
    verifyConnection: verifyZoomConnection
  };
  const createMeetSpaceFn = deps.createGoogleMeetSpace || createGoogleMeetSpace;
  const joinLimiter = createRateLimiter({ windowMs: 6e4, maxRequests: 25, keyPrefix: "join" });
  const adminMutationLimiter = createRateLimiter({ windowMs: 6e4, maxRequests: 30, keyPrefix: "admin" });
  router.get("/health", (_req, res) => {
    const db = resolveDb();
    const messaging = resolveMessaging();
    res.json({
      zoomConfigured: zoomApi.isConfigured(),
      googleMeetSupported: true,
      firebaseAdminConfigured: Boolean(db),
      restFallbackActive: !db,
      fcmConfigured: Boolean(messaging),
      cronConfigured: Boolean(process.env.CRON_SECRET),
      databaseId: getConfiguredDatabaseId(),
      initError: db ? null : getFirebaseAdminInitError()
    });
  });
  router.post("/verify-zoom", adminMutationLimiter, async (req, res) => {
    try {
      const db = getRequestDb(req);
      const adminCtx = await verifyAdminIdentity(req, db, resolveAuth());
      if (!adminCtx) {
        return res.status(403).json({ error: "Only verified Admin or Sub-Admin can test Zoom credentials." });
      }
      const verifyFn = zoomApi.verifyConnection || verifyZoomConnection;
      await verifyFn();
      return res.json({
        ok: true,
        message: "Zoom Server-to-Server OAuth credentials are active and verified."
      });
    } catch (err) {
      return res.json({
        ok: false,
        code: err instanceof ZoomApiError ? err.code : "ZOOM_OAUTH_ERROR",
        error: err?.message || "Zoom verification failed."
      });
    }
  });
  function getRequestDb(req) {
    const adminDb = resolveDb();
    if (adminDb) return adminDb;
    const authHeader = String(req.headers.authorization || "");
    const idToken = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
    return createRestFirestore(idToken);
  }
  function handleRouteError(res, fallbackMsg, err) {
    const msg = String(err?.message || "");
    if (msg.includes("PERMISSION_DENIED") || msg.includes("Missing or insufficient permissions") || err?.code === 7) {
      const initReason = getFirebaseAdminInitError();
      const detail = initReason ? ` (${initReason})` : "";
      return res.status(403).json({
        error: `Firestore permission denied in REST mode. Update FIREBASE_SERVICE_ACCOUNT_JSON to match the configured Firebase project or sign in with your Admin Email account.${detail}`,
        code: "FIRESTORE_PERMISSION_DENIED"
      });
    }
    return res.status(500).json({ error: msg || fallbackMsg });
  }
  function requireDb(_res, req) {
    if (req) return getRequestDb(req);
    const adminDb = resolveDb();
    return adminDb || createRestFirestore();
  }
  router.post("/fcm-token", async (req, res) => {
    try {
      const db = getRequestDb(req);
      const token = String(req.body?.token || "").trim();
      if (!token || token.length < 20 || token.length > 4096) {
        return res.status(400).json({ error: "Valid FCM device token is required." });
      }
      const adminAuth = resolveAuth();
      const studentCtx = await verifyStudentEnrollment(req, db, adminAuth);
      const tokenDocId = crypto4.createHash("sha256").update(token).digest("hex").slice(0, 40);
      try {
        await db.collection("fcmTokens").doc(tokenDocId).set(
          {
            token,
            userId: studentCtx.userId || String(req.headers["x-student-uid"] || req.headers["x-device-id"] || "anonymous"),
            enrolledCourseIds: studentCtx.enrolledCourseIds || [],
            activationCode: studentCtx.activationCode || "",
            platform: String(req.body?.platform || "web").slice(0, 40),
            isPwa: Boolean(req.body?.isPwa),
            updatedAt: Date.now()
          },
          { merge: true }
        );
      } catch (err) {
        console.warn("[FCM] Backend token write skipped/denied:", err?.message || err);
      }
      res.json({
        success: true,
        enrolledCourseIds: studentCtx.enrolledCourseIds
      });
    } catch (err) {
      return handleRouteError(res, "Failed to register FCM token.", err);
    }
  });
  router.get("/", async (req, res) => {
    let db = getRequestDb(req);
    try {
      const adminAuth = resolveAuth();
      const adminCtx = await verifyAdminIdentity(req, db, adminAuth);
      const studentCtx = adminCtx ? null : await verifyStudentEnrollment(req, db, adminAuth);
      const isRestDb = Boolean(db.isRestFallback);
      const pageLimit = Math.min(Math.max(Number(req.query.limit) || 20, 1), 50);
      const startAfterMs = Number(req.query.startAfter || 0);
      const needsOverfetch = Boolean(!adminCtx || adminCtx.role === "sub_admin");
      const queryLimit = needsOverfetch ? pageLimit * 3 + 1 : pageLimit + 1;
      let rawDocs = [];
      let usedFilteredCursorQuery = false;
      try {
        if (isRestDb && !adminCtx) {
          const publicRestDb = createRestFirestore();
          const snap = await publicRestDb.collection("liveClasses").where("status", "!=", "draft").limit(100).get();
          rawDocs = snap.docs;
        } else {
          let baseQuery = db.collection("liveClasses").orderBy("scheduledStartAt", "asc");
          if (startAfterMs > 0) {
            baseQuery = baseQuery.startAfter(startAfterMs);
          }
          const snap = await baseQuery.limit(queryLimit).get();
          rawDocs = snap.docs;
          usedFilteredCursorQuery = true;
        }
      } catch (queryErr) {
        const msg = String(queryErr?.message || "");
        if (!isRestDb && (msg.includes("PERMISSION_DENIED") || queryErr?.code === 7)) {
          markAdminSdkUnusable(msg);
          const authHeader = String(req.headers.authorization || "");
          const idToken = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
          db = createRestFirestore(adminCtx?.email ? idToken : void 0);
          const fallbackSnap = adminCtx ? await db.collection("liveClasses").orderBy("scheduledStartAt", "asc").limit(100).get() : await db.collection("liveClasses").where("status", "!=", "draft").limit(100).get();
          rawDocs = fallbackSnap.docs;
          usedFilteredCursorQuery = false;
        } else {
          throw queryErr;
        }
      }
      rawDocs.sort(
        (a, b) => Number(a.data()?.scheduledStartAt || 0) - Number(b.data()?.scheduledStartAt || 0)
      );
      if (!usedFilteredCursorQuery && startAfterMs > 0) {
        rawDocs = rawDocs.filter((d) => Number(d.data()?.scheduledStartAt || 0) > startAfterMs);
      }
      const now = Date.now();
      const filteredDocs = [];
      for (const docSnap of rawDocs) {
        const data = docSnap.data();
        if (adminCtx?.role === "sub_admin" && adminCtx.assignedCourseId && data.courseId !== adminCtx.assignedCourseId) {
          continue;
        }
        if (!adminCtx && data.status === "draft") {
          continue;
        }
        filteredDocs.push(docSnap);
      }
      const hasMore = filteredDocs.length > pageLimit || usedFilteredCursorQuery && rawDocs.length === queryLimit;
      const pageDocs = filteredDocs.slice(0, pageLimit);
      const items = [];
      for (const docSnap of pageDocs) {
        const data = docSnap.data();
        const effectiveStatus = computeEffectiveStatus(data, now);
        const safeItem = {
          id: docSnap.id,
          courseId: data.courseId,
          courseTitle: data.courseTitle,
          title: data.title,
          description: data.description || "",
          instructorName: data.instructorName || "HamroLms",
          provider: normalizeProvider(data.provider, "zoom"),
          scheduledStartAt: Number(data.scheduledStartAt),
          durationMinutes: Number(data.durationMinutes || 40),
          scheduledEndAt: Number(data.scheduledEndAt || Number(data.scheduledStartAt) + Number(data.durationMinutes || 40) * 6e4),
          maxCapacity: Number(data.maxCapacity || 80),
          registeredCount: Number(data.registeredCount || 0),
          status: effectiveStatus,
          joinWindowMinutesBefore: Number(data.joinWindowMinutesBefore ?? 15),
          zoomCreated: Boolean(data.zoomCreated),
          zoomMeetingStatus: data.zoomMeetingStatus || (data.zoomCreated ? "created" : "pending"),
          zoomMeetingIdMasked: data.zoomMeetingIdMasked || "",
          zoomError: adminCtx ? data.zoomError || "" : void 0,
          sendReminder30m: Boolean(data.sendReminder30m),
          sendReminder5m: Boolean(data.sendReminder5m),
          reminder30mSent: Boolean(data.reminder30mSent),
          reminder5mSent: Boolean(data.reminder5mSent),
          publishedAt: data.publishedAt || null,
          createdAt: Number(data.createdAt || 0),
          updatedAt: Number(data.updatedAt || 0)
        };
        if (adminCtx && data.zoomCreated && effectiveStatus !== "completed" && effectiveStatus !== "cancelled") {
          try {
            const secSnap = await db.collection("liveClassSecrets").doc(docSnap.id).get();
            if (secSnap.exists) {
              const sec = secSnap.data();
              safeItem.zoomMeetingId = sec.zoomMeetingId || "";
              safeItem.zoomPasscode = sec.zoomPasscode || "";
              safeItem.zoomStartUrl = sec.zoomStartUrl || "";
            }
          } catch {
          }
        }
        if (studentCtx?.authorized && studentCtx.userId) {
          try {
            const regSnap = await db.collection("liveClasses").doc(docSnap.id).collection("registrations").doc(sanitizeId(studentCtx.userId)).get();
            safeItem.isRegistered = regSnap.exists;
          } catch {
            safeItem.isRegistered = false;
          }
        }
        items.push(safeItem);
      }
      const nextCursor = hasMore && items.length > 0 ? items[items.length - 1].scheduledStartAt : null;
      res.json({
        classes: items,
        role: adminCtx?.role || (studentCtx?.authorized ? "student" : "guest"),
        hasMore,
        nextCursor
      });
    } catch (err) {
      console.error("[LiveClasses] List error:", err);
      return handleRouteError(res, "Failed to load live classes.", err);
    }
  });
  router.post("/", adminMutationLimiter, async (req, res) => {
    const db = requireDb(res, req);
    const adminAuth = resolveAuth();
    const adminCtx = await verifyAdminIdentity(req, db, adminAuth);
    if (!adminCtx) {
      return res.status(403).json({ error: "Unauthorized: Admin verification required." });
    }
    const title = String(req.body?.title || "").trim();
    const description = String(req.body?.description || "").trim();
    const courseId = String(req.body?.courseId || "").trim();
    const instructorName = String(req.body?.instructorName || adminCtx.name || "HamroLms").trim();
    const scheduledStartAt = Number(req.body?.scheduledStartAt || 0);
    const durationMinutes = Math.min(Math.max(Number(req.body?.durationMinutes || 40), 10), 300);
    const maxCapacity = Math.min(Math.max(Number(req.body?.maxCapacity || 80), 1), 1e3);
    const joinWindowMinutesBefore = Math.min(Math.max(Number(req.body?.joinWindowMinutesBefore ?? 15), 0), 120);
    const sendReminder30m = req.body?.sendReminder30m !== false;
    const sendReminder5m = req.body?.sendReminder5m !== false;
    const publishNow = Boolean(req.body?.publishNow ?? req.body?.publishImmediately);
    const idempotencyKey = String(req.body?.idempotencyKey || "").trim().slice(0, 128);
    const provider = normalizeProvider(req.body?.provider, "zoom");
    const manualMeetingUrl = String(req.body?.manualMeetingUrl || "").trim();
    const manualMeetingId = String(req.body?.manualMeetingId || "").trim();
    const manualPasscode = String(req.body?.manualPasscode || "").trim();
    if (!title || title.length < 3 || title.length > 200) {
      return res.status(400).json({ error: "Class title must be between 3 and 200 characters." });
    }
    if (!courseId) {
      return res.status(400).json({ error: "Please select an existing course." });
    }
    if (!scheduledStartAt || Number.isNaN(scheduledStartAt)) {
      return res.status(400).json({ error: "Valid class date and start time are required." });
    }
    if (adminCtx.role === "sub_admin" && adminCtx.assignedCourseId && adminCtx.assignedCourseId !== courseId) {
      return res.status(403).json({ error: "Sub-Admin can only create live classes for their assigned course." });
    }
    if (provider === "manual" && !/^https?:\/\/\S+/i.test(manualMeetingUrl)) {
      return res.status(400).json({
        error: "Please enter a valid live meeting URL starting with https:// or http://.",
        code: "MANUAL_URL_REQUIRED"
      });
    }
    try {
      if (idempotencyKey) {
        try {
          const dupSnap = await db.collection("liveClasses").where("idempotencyKey", "==", idempotencyKey).limit(1).get();
          if (!dupSnap.empty) {
            const existingDoc = dupSnap.docs[0];
            const existingData = existingDoc.data();
            const secSnap = await db.collection("liveClassSecrets").doc(existingDoc.id).get().catch(() => null);
            const sec = secSnap?.exists ? secSnap.data() : {};
            return res.status(200).json({
              deduplicated: true,
              liveClass: {
                id: existingDoc.id,
                ...existingData,
                provider: normalizeProvider(existingData?.provider, "zoom"),
                zoomMeetingId: sec?.zoomMeetingId || "",
                zoomPasscode: sec?.zoomPasscode || "",
                zoomStartUrl: sec?.zoomStartUrl || ""
              }
            });
          }
        } catch {
        }
      }
      const courseSnap = await db.collection("courses").doc(courseId).get();
      if (adminCtx.role === "sub_admin" && courseSnap.exists && !courseSnap.data()?.hasLiveSessions) {
        return res.status(403).json({
          error: "Live Classes are not enabled for this course by Main Admin.",
          code: "LIVE_NOT_ENABLED_BY_ADMIN"
        });
      }
      const courseTitle = courseSnap.exists ? String(courseSnap.data()?.title || req.body?.courseTitle || courseId) : String(req.body?.courseTitle || courseId);
      const classRef = db.collection("liveClasses").doc();
      const classId = classRef.id;
      let meetingResult = null;
      let providerError = "";
      if (provider === "builtin") {
        const roomUrl = `/?tab=live&classId=${encodeURIComponent(classId)}`;
        meetingResult = {
          meetingId: `ROOM-${classId.slice(0, 8).toUpperCase()}`,
          joinUrl: roomUrl,
          startUrl: roomUrl,
          password: "",
          hostEmail: adminCtx.email || ""
        };
      } else if (provider === "google_meet") {
        try {
          const accessToken = extractGoogleMeetToken(req);
          const space = await createMeetSpaceFn(accessToken);
          meetingResult = {
            meetingId: space.meetingCode,
            joinUrl: space.meetingUri,
            startUrl: space.meetingUri,
            password: "",
            hostEmail: adminCtx.email || "",
            meetSpaceName: space.spaceName
          };
        } catch (mErr) {
          providerError = mErr?.message || "Google Meet space creation failed.";
          console.warn("[GoogleMeet] Create space warning:", providerError);
          if (publishNow) {
            return res.status(mErr instanceof GoogleMeetApiError ? mErr.statusCode : 502).json({
              error: providerError,
              code: mErr instanceof GoogleMeetApiError ? mErr.code : "GOOGLE_MEET_ERROR"
            });
          }
        }
      } else if (provider === "manual") {
        meetingResult = {
          meetingId: manualMeetingId || "Direct Link",
          joinUrl: manualMeetingUrl,
          startUrl: manualMeetingUrl,
          password: manualPasscode,
          hostEmail: adminCtx.email || ""
        };
      } else {
        try {
          const z = await zoomApi.createMeeting({
            topic: `${title} \u2014 ${courseTitle}`,
            agenda: description || `Live Class for ${courseTitle}`,
            startTimeMs: scheduledStartAt,
            durationMinutes
          });
          meetingResult = {
            meetingId: z.meetingId,
            joinUrl: z.joinUrl,
            startUrl: z.startUrl,
            password: z.password,
            hostEmail: z.hostEmail || ""
          };
        } catch (zErr) {
          providerError = zErr?.message || "Zoom meeting creation failed.";
          console.warn("[Zoom] Create meeting warning:", providerError);
          if (publishNow) {
            return res.status(zErr instanceof ZoomApiError ? zErr.statusCode : 502).json({
              error: `Zoom API Error: ${providerError}`,
              code: zErr instanceof ZoomApiError ? zErr.code : "ZOOM_ERROR"
            });
          }
        }
      }
      const now = Date.now();
      const scheduledEndAt = scheduledStartAt + durationMinutes * 6e4;
      const initialStatus = publishNow && meetingResult ? "published" : "draft";
      const classDoc = {
        id: classId,
        courseId,
        courseTitle,
        title,
        description,
        instructorName,
        provider,
        scheduledStartAt,
        durationMinutes,
        scheduledEndAt,
        maxCapacity,
        registeredCount: 0,
        status: initialStatus,
        joinWindowMinutesBefore,
        zoomCreated: Boolean(meetingResult),
        zoomMeetingStatus: meetingResult ? "created" : "failed",
        zoomMeetingIdMasked: meetingResult ? maskMeetingId(meetingResult.meetingId) : "",
        zoomError: providerError || "",
        idempotencyKey: idempotencyKey || classId,
        sendReminder30m,
        sendReminder5m,
        reminder30mSent: false,
        reminder5mSent: false,
        publishedAt: initialStatus === "published" ? now : null,
        createdBy: adminCtx.uid,
        createdByRole: adminCtx.role,
        createdAt: now,
        updatedAt: now
      };
      await classRef.set(classDoc);
      if (meetingResult) {
        await db.collection("liveClassSecrets").doc(classId).set({
          liveClassId: classId,
          provider,
          zoomMeetingId: meetingResult.meetingId,
          zoomJoinUrl: meetingResult.joinUrl,
          zoomStartUrl: meetingResult.startUrl,
          zoomPasscode: meetingResult.password,
          hostEmail: meetingResult.hostEmail || "",
          ...meetingResult.meetSpaceName ? { meetSpaceName: meetingResult.meetSpaceName } : {},
          createdAt: now,
          updatedAt: now
        });
      }
      let notificationResult = null;
      if (initialStatus === "published") {
        notificationResult = await dispatchLiveClassNotifications({
          db,
          messaging: resolveMessaging(),
          classData: classDoc,
          reminderType: "published"
        });
      }
      res.status(201).json({
        success: true,
        liveClass: {
          ...classDoc,
          zoomMeetingId: meetingResult?.meetingId || "",
          zoomPasscode: meetingResult?.password || "",
          zoomStartUrl: meetingResult?.startUrl || ""
        },
        notificationResult,
        zoomWarning: providerError || void 0
      });
    } catch (err) {
      console.error("[LiveClasses] Create error:", err);
      return handleRouteError(res, "Failed to create live class.", err);
    }
  });
  router.post("/:id/retry-zoom", adminMutationLimiter, async (req, res) => {
    try {
      const db = requireDb(res, req);
      const adminCtx = await verifyAdminIdentity(req, db, resolveAuth());
      if (!adminCtx) return res.status(403).json({ error: "Admin verification required." });
      const classId = sanitizeId(req.params.id);
      const classRef = db.collection("liveClasses").doc(classId);
      const classSnap = await classRef.get();
      if (!classSnap.exists) return res.status(404).json({ error: "Live class not found." });
      const data = classSnap.data();
      if (adminCtx.role === "sub_admin" && adminCtx.assignedCourseId !== data.courseId) {
        return res.status(403).json({ error: "Unauthorized for this course." });
      }
      const secSnap = await db.collection("liveClassSecrets").doc(classId).get();
      if (secSnap.exists && secSnap.data()?.zoomMeetingId) {
        const sec = secSnap.data();
        return res.json({
          success: true,
          deduplicated: true,
          provider: normalizeProvider(sec.provider || data.provider, "zoom"),
          zoomMeetingId: sec.zoomMeetingId,
          zoomPasscode: sec.zoomPasscode,
          zoomStartUrl: sec.zoomStartUrl
        });
      }
      const targetProvider = normalizeProvider(req.body?.provider, normalizeProvider(data.provider, "zoom"));
      try {
        let meetingResult;
        if (targetProvider === "builtin") {
          const roomUrl = `/?tab=live&classId=${encodeURIComponent(classId)}`;
          meetingResult = {
            meetingId: `ROOM-${classId.slice(0, 8).toUpperCase()}`,
            joinUrl: roomUrl,
            startUrl: roomUrl,
            password: "",
            hostEmail: adminCtx.email || ""
          };
        } else if (targetProvider === "google_meet") {
          const accessToken = extractGoogleMeetToken(req);
          const space = await createMeetSpaceFn(accessToken);
          meetingResult = {
            meetingId: space.meetingCode,
            joinUrl: space.meetingUri,
            startUrl: space.meetingUri,
            password: "",
            hostEmail: adminCtx.email || "",
            meetSpaceName: space.spaceName
          };
        } else if (targetProvider === "manual") {
          const manualMeetingUrl = String(req.body?.manualMeetingUrl || "").trim();
          if (!/^https?:\/\/\S+/i.test(manualMeetingUrl)) {
            return res.status(400).json({
              error: "Please enter a valid live meeting URL starting with https:// or http://.",
              code: "MANUAL_URL_REQUIRED"
            });
          }
          meetingResult = {
            meetingId: String(req.body?.manualMeetingId || "").trim() || "Direct Link",
            joinUrl: manualMeetingUrl,
            startUrl: manualMeetingUrl,
            password: String(req.body?.manualPasscode || "").trim(),
            hostEmail: adminCtx.email || ""
          };
        } else {
          const z = await zoomApi.createMeeting({
            topic: `${data.title} \u2014 ${data.courseTitle || data.courseId}`,
            agenda: data.description || "",
            startTimeMs: Number(data.scheduledStartAt),
            durationMinutes: Number(data.durationMinutes || 40)
          });
          meetingResult = {
            meetingId: z.meetingId,
            joinUrl: z.joinUrl,
            startUrl: z.startUrl,
            password: z.password,
            hostEmail: z.hostEmail || ""
          };
        }
        const now = Date.now();
        await db.collection("liveClassSecrets").doc(classId).set({
          liveClassId: classId,
          provider: targetProvider,
          zoomMeetingId: meetingResult.meetingId,
          zoomJoinUrl: meetingResult.joinUrl,
          zoomStartUrl: meetingResult.startUrl,
          zoomPasscode: meetingResult.password,
          hostEmail: meetingResult.hostEmail || "",
          ...meetingResult.meetSpaceName ? { meetSpaceName: meetingResult.meetSpaceName } : {},
          createdAt: now,
          updatedAt: now
        });
        await classRef.set(
          {
            provider: targetProvider,
            zoomCreated: true,
            zoomMeetingStatus: "created",
            zoomMeetingIdMasked: maskMeetingId(meetingResult.meetingId),
            zoomError: "",
            updatedAt: now
          },
          { merge: true }
        );
        res.json({
          success: true,
          provider: targetProvider,
          zoomMeetingId: meetingResult.meetingId,
          zoomPasscode: meetingResult.password,
          zoomStartUrl: meetingResult.startUrl
        });
      } catch (pErr) {
        const errMsg = pErr?.message || "Meeting sync failed.";
        await classRef.set(
          {
            provider: targetProvider,
            zoomCreated: false,
            zoomMeetingStatus: "failed",
            zoomError: errMsg,
            updatedAt: Date.now()
          },
          { merge: true }
        ).catch(() => {
        });
        const statusCode = pErr instanceof GoogleMeetApiError ? pErr.statusCode : pErr instanceof ZoomApiError ? pErr.statusCode : 502;
        const code = pErr instanceof GoogleMeetApiError ? pErr.code : pErr instanceof ZoomApiError ? pErr.code : "MEETING_SYNC_FAILED";
        res.status(statusCode).json({ error: errMsg, code });
      }
    } catch (err) {
      console.error("[LiveClasses] Retry meeting sync error:", err);
      return handleRouteError(res, "Failed to retry meeting sync.", err);
    }
  });
  router.patch("/:id", adminMutationLimiter, async (req, res) => {
    try {
      const db = requireDb(res, req);
      const adminCtx = await verifyAdminIdentity(req, db, resolveAuth());
      if (!adminCtx) return res.status(403).json({ error: "Admin verification required." });
      const classId = sanitizeId(req.params.id);
      const classRef = db.collection("liveClasses").doc(classId);
      const classSnap = await classRef.get();
      if (!classSnap.exists) return res.status(404).json({ error: "Live class not found." });
      const existing = classSnap.data();
      if (adminCtx.role === "sub_admin" && adminCtx.assignedCourseId !== existing.courseId) {
        return res.status(403).json({ error: "Unauthorized for this course." });
      }
      const title = req.body?.title !== void 0 ? String(req.body.title).trim() : existing.title;
      const description = req.body?.description !== void 0 ? String(req.body.description).trim() : existing.description;
      const courseId = req.body?.courseId !== void 0 ? String(req.body.courseId).trim() : existing.courseId;
      const instructorName = req.body?.instructorName !== void 0 ? String(req.body.instructorName).trim() : existing.instructorName;
      const scheduledStartAt = req.body?.scheduledStartAt !== void 0 ? Number(req.body.scheduledStartAt) : Number(existing.scheduledStartAt);
      const durationMinutes = req.body?.durationMinutes !== void 0 ? Math.min(Math.max(Number(req.body.durationMinutes), 10), 300) : Number(existing.durationMinutes || 40);
      const maxCapacity = req.body?.maxCapacity !== void 0 ? Math.min(Math.max(Number(req.body.maxCapacity), Math.max(1, Number(existing.registeredCount || 0))), 1e3) : Number(existing.maxCapacity || 80);
      const joinWindowMinutesBefore = req.body?.joinWindowMinutesBefore !== void 0 ? Math.min(Math.max(Number(req.body.joinWindowMinutesBefore), 0), 120) : Number(existing.joinWindowMinutesBefore ?? 15);
      let courseTitle = existing.courseTitle;
      if (courseId !== existing.courseId || req.body?.courseTitle) {
        const courseSnap = await db.collection("courses").doc(courseId).get();
        courseTitle = courseSnap.exists ? String(courseSnap.data()?.title || req.body?.courseTitle || courseId) : String(req.body?.courseTitle || courseTitle);
      }
      const secSnap = await db.collection("liveClassSecrets").doc(classId).get();
      if (normalizeProvider(existing.provider, "zoom") === "zoom" && secSnap.exists && secSnap.data()?.zoomMeetingId) {
        try {
          await zoomApi.updateMeeting(secSnap.data().zoomMeetingId, {
            topic: `${title} \u2014 ${courseTitle}`,
            agenda: description,
            startTimeMs: scheduledStartAt,
            durationMinutes
          });
        } catch (zErr) {
          console.warn("[Zoom] Update meeting warning:", zErr?.message);
        }
      }
      const now = Date.now();
      const updates = {
        title,
        description,
        courseId,
        courseTitle,
        instructorName,
        scheduledStartAt,
        durationMinutes,
        scheduledEndAt: scheduledStartAt + durationMinutes * 6e4,
        maxCapacity,
        joinWindowMinutesBefore,
        sendReminder30m: req.body?.sendReminder30m !== void 0 ? Boolean(req.body.sendReminder30m) : Boolean(existing.sendReminder30m),
        sendReminder5m: req.body?.sendReminder5m !== void 0 ? Boolean(req.body.sendReminder5m) : Boolean(existing.sendReminder5m),
        updatedAt: now
      };
      await classRef.set(updates, { merge: true });
      res.json({ success: true, liveClass: { ...existing, ...updates, id: classId } });
    } catch (err) {
      console.error("[LiveClasses] Update error:", err);
      return handleRouteError(res, "Failed to update live class.", err);
    }
  });
  router.post("/:id/publish", adminMutationLimiter, async (req, res) => {
    try {
      const db = requireDb(res, req);
      const adminCtx = await verifyAdminIdentity(req, db, resolveAuth());
      if (!adminCtx) return res.status(403).json({ error: "Admin verification required." });
      const classId = sanitizeId(req.params.id);
      const classRef = db.collection("liveClasses").doc(classId);
      const classSnap = await classRef.get();
      if (!classSnap.exists) return res.status(404).json({ error: "Live class not found." });
      const data = classSnap.data();
      if (adminCtx.role === "sub_admin" && adminCtx.assignedCourseId !== data.courseId) {
        return res.status(403).json({ error: "Unauthorized for this course." });
      }
      if (!data.zoomCreated) {
        return res.status(400).json({
          error: "Cannot publish before a meeting link is created. Sync or retry first."
        });
      }
      const now = Date.now();
      await classRef.set(
        {
          status: "published",
          publishedAt: data.publishedAt || now,
          updatedAt: now
        },
        { merge: true }
      );
      const notificationResult = await dispatchLiveClassNotifications({
        db,
        messaging: resolveMessaging(),
        classData: { ...data, id: classId, status: "published" },
        reminderType: "published"
      });
      res.json({
        success: true,
        status: "published",
        notificationResult
      });
    } catch (err) {
      console.error("[LiveClasses] Publish error:", err);
      return handleRouteError(res, "Failed to publish live class.", err);
    }
  });
  router.post("/:id/notify", adminMutationLimiter, async (req, res) => {
    try {
      const db = requireDb(res, req);
      const adminCtx = await verifyAdminIdentity(req, db, resolveAuth());
      if (!adminCtx) return res.status(403).json({ error: "Admin verification required." });
      const classId = sanitizeId(req.params.id);
      const classSnap = await db.collection("liveClasses").doc(classId).get();
      if (!classSnap.exists) return res.status(404).json({ error: "Live class not found." });
      const data = classSnap.data();
      if (adminCtx.role === "sub_admin" && adminCtx.assignedCourseId !== data.courseId) {
        return res.status(403).json({ error: "Unauthorized for this course." });
      }
      const reminderType = ["published", "30m", "5m", "manual"].includes(req.body?.reminderType) ? req.body.reminderType : "manual";
      const result = await dispatchLiveClassNotifications({
        db,
        messaging: resolveMessaging(),
        classData: { ...data, id: classId },
        reminderType,
        customTitle: req.body?.title,
        customBody: req.body?.body
      });
      res.json({ success: true, ...result });
    } catch (err) {
      console.error("[LiveClasses] Notify error:", err);
      return handleRouteError(res, "Failed to send notifications.", err);
    }
  });
  router.post("/:id/cancel", adminMutationLimiter, async (req, res) => {
    try {
      const db = requireDb(res, req);
      const adminCtx = await verifyAdminIdentity(req, db, resolveAuth());
      if (!adminCtx) return res.status(403).json({ error: "Admin verification required." });
      const classId = sanitizeId(req.params.id);
      const classRef = db.collection("liveClasses").doc(classId);
      const classSnap = await classRef.get();
      if (!classSnap.exists) return res.status(404).json({ error: "Live class not found." });
      const data = classSnap.data();
      if (adminCtx.role === "sub_admin" && adminCtx.assignedCourseId !== data.courseId) {
        return res.status(403).json({ error: "Unauthorized for this course." });
      }
      await classRef.set({ status: "cancelled", updatedAt: Date.now() }, { merge: true });
      const secSnap = await db.collection("liveClassSecrets").doc(classId).get();
      if (normalizeProvider(data.provider, "zoom") === "zoom" && secSnap.exists && secSnap.data()?.zoomMeetingId) {
        await zoomApi.deleteMeeting(secSnap.data().zoomMeetingId).catch(() => {
        });
      }
      if (req.body?.notifyStudents !== false && data.status === "published") {
        const reasonSuffix = req.body?.reason ? ` Reason: ${String(req.body.reason).trim()}` : "";
        await dispatchLiveClassNotifications({
          db,
          messaging: resolveMessaging(),
          classData: { ...data, id: classId },
          reminderType: "manual",
          customTitle: `\u274C Live Class Cancelled: ${data.title}`,
          customBody: `${data.courseTitle || "Course"} live class scheduled for ${formatClassDateTime(Number(data.scheduledStartAt))} has been cancelled.${reasonSuffix}`
        });
      }
      res.json({ success: true, status: "cancelled" });
    } catch (err) {
      console.error("[LiveClasses] Cancel error:", err);
      return handleRouteError(res, "Failed to cancel live class.", err);
    }
  });
  router.delete("/:id", adminMutationLimiter, async (req, res) => {
    try {
      const db = requireDb(res, req);
      const adminCtx = await verifyAdminIdentity(req, db, resolveAuth());
      if (!adminCtx) return res.status(403).json({ error: "Admin verification required." });
      const classId = sanitizeId(req.params.id);
      const classRef = db.collection("liveClasses").doc(classId);
      const classSnap = await classRef.get();
      if (!classSnap.exists) return res.status(404).json({ error: "Live class not found." });
      const data = classSnap.data();
      if (adminCtx.role === "sub_admin" && adminCtx.assignedCourseId !== data.courseId) {
        return res.status(403).json({ error: "Unauthorized for this course." });
      }
      const secRef = db.collection("liveClassSecrets").doc(classId);
      const secSnap = await secRef.get();
      if (normalizeProvider(data.provider, "zoom") === "zoom" && secSnap.exists && secSnap.data()?.zoomMeetingId) {
        await zoomApi.deleteMeeting(secSnap.data().zoomMeetingId).catch(() => {
        });
      }
      const regSnap = await classRef.collection("registrations").limit(450).get();
      if (!regSnap.empty) {
        const batch = db.batch();
        regSnap.docs.forEach((d) => batch.delete(d.ref));
        await batch.commit();
      }
      await secRef.delete().catch(() => {
      });
      await classRef.delete();
      res.json({ success: true });
    } catch (err) {
      console.error("[LiveClasses] Delete error:", err);
      return handleRouteError(res, "Failed to delete live class.", err);
    }
  });
  router.get("/:id/participants", async (req, res) => {
    try {
      const db = requireDb(res, req);
      const adminCtx = await verifyAdminIdentity(req, db, resolveAuth());
      if (!adminCtx) return res.status(403).json({ error: "Admin verification required." });
      const classId = sanitizeId(req.params.id);
      const classSnap = await db.collection("liveClasses").doc(classId).get();
      if (!classSnap.exists) return res.status(404).json({ error: "Live class not found." });
      const classData = classSnap.data();
      if (adminCtx.role === "sub_admin" && adminCtx.assignedCourseId !== classData.courseId) {
        return res.status(403).json({ error: "Unauthorized for this course." });
      }
      const regSnap = await db.collection("liveClasses").doc(classId).collection("registrations").orderBy("registeredAt", "desc").limit(200).get();
      const registrations = regSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
      const targetCourseIds = classData.courseId && classData.courseId !== "course-all" ? [String(classData.courseId), "course-all"] : ["course-all"];
      const keysSnap = await db.collection("activation_keys").where("courseId", "in", targetCourseIds).limit(250).get();
      const now = Date.now();
      const enrolledStudents = [];
      const seenStudents = /* @__PURE__ */ new Set();
      keysSnap.forEach((docSnap) => {
        const k = docSnap.data();
        if (k.status !== "used") return;
        if (isActivationKeyExpiredServer(k, now)) return;
        if (k.courseId !== classData.courseId && k.courseId !== "course-all") return;
        const key = String(k.claimedByUid || docSnap.id);
        if (seenStudents.has(key)) return;
        seenStudents.add(key);
        enrolledStudents.push({
          code: docSnap.id,
          studentName: k.studentName || k.claimedByName || "Enrolled Student",
          studentEmail: k.claimedByEmail || "",
          courseTitle: k.courseTitle || classData.courseTitle,
          claimedAt: k.claimedAt || null,
          expiresAt: k.expiresAt || null
        });
      });
      res.json({
        liveClassId: classId,
        registeredCount: Number(classData.registeredCount || registrations.length),
        maxCapacity: Number(classData.maxCapacity || 80),
        participants: registrations,
        registrations,
        enrolledStudents
      });
    } catch (err) {
      console.error("[LiveClasses] Participants error:", err);
      return handleRouteError(res, "Failed to fetch participants.", err);
    }
  });
  router.post("/:id/register", joinLimiter, async (req, res) => {
    try {
      const db = requireDb(res, req);
      const classId = sanitizeId(req.params.id);
      const classRef = db.collection("liveClasses").doc(classId);
      const classSnap = await classRef.get();
      if (!classSnap.exists) return res.status(404).json({ error: "Live class not found." });
      const classData = classSnap.data();
      const adminAuth = resolveAuth();
      const studentCtx = await verifyStudentEnrollment(req, db, adminAuth, classData.courseId);
      if (!studentCtx.authorized) {
        return res.status(403).json({
          error: studentCtx.reason || "Access denied: Verified course enrollment is required.",
          code: "ENROLLMENT_REQUIRED"
        });
      }
      const effectiveStatus = computeEffectiveStatus(classData);
      if (effectiveStatus === "cancelled" || effectiveStatus === "completed" || effectiveStatus === "draft") {
        return res.status(400).json({ error: `Cannot register: Class is currently ${effectiveStatus}.` });
      }
      const regDocId = sanitizeId(studentCtx.userId);
      const regRef = classRef.collection("registrations").doc(regDocId);
      try {
        const txResult = await db.runTransaction(async (tx) => {
          const freshClass = await tx.get(classRef);
          if (!freshClass.exists) throw new Error("CLASS_NOT_FOUND");
          const cData = freshClass.data();
          const existingReg = await tx.get(regRef);
          if (existingReg.exists) {
            return {
              alreadyRegistered: true,
              registeredCount: Number(cData.registeredCount || 0),
              maxCapacity: Number(cData.maxCapacity || 80)
            };
          }
          const currentCount = Number(cData.registeredCount || 0);
          const maxCap = Number(cData.maxCapacity || 80);
          if (currentCount >= maxCap) {
            const capErr = new Error(`Class capacity is full (${maxCap}/${maxCap} students).`);
            capErr.code = "CAPACITY_FULL";
            throw capErr;
          }
          const nextCount = currentCount + 1;
          tx.set(regRef, {
            id: regDocId,
            liveClassId: classId,
            userId: studentCtx.userId,
            studentName: studentCtx.studentName,
            studentEmail: studentCtx.studentEmail || "",
            activationCode: studentCtx.activationCode || "",
            courseId: classData.courseId,
            status: "registered",
            registeredAt: Date.now()
          });
          tx.update(classRef, {
            registeredCount: nextCount,
            updatedAt: Date.now()
          });
          return {
            alreadyRegistered: false,
            registeredCount: nextCount,
            maxCapacity: maxCap
          };
        });
        res.json({ success: true, ...txResult });
      } catch (err) {
        if (err?.code === "CAPACITY_FULL") {
          return res.status(409).json({ error: err.message, code: "CAPACITY_FULL" });
        }
        return handleRouteError(res, "Registration failed.", err);
      }
    } catch (err) {
      console.error("[LiveClasses] Register error:", err);
      return handleRouteError(res, "Registration failed.", err);
    }
  });
  router.post("/:id/join", joinLimiter, async (req, res) => {
    try {
      const db = requireDb(res, req);
      const classId = sanitizeId(req.params.id);
      const classRef = db.collection("liveClasses").doc(classId);
      const classSnap = await classRef.get();
      if (!classSnap.exists) return res.status(404).json({ error: "Live class not found." });
      const classData = classSnap.data();
      const adminAuth = resolveAuth();
      const studentCtx = await verifyStudentEnrollment(req, db, adminAuth, classData.courseId);
      if (!studentCtx.authorized) {
        return res.status(403).json({
          error: studentCtx.reason || "Access denied: Only enrolled students can join this live class.",
          code: "ENROLLMENT_REQUIRED"
        });
      }
      const now = Date.now();
      const effectiveStatus = computeEffectiveStatus(classData, now);
      if (effectiveStatus === "cancelled") {
        return res.status(400).json({ error: "This live class has been cancelled." });
      }
      if (!studentCtx.isAdminBypass) {
        if (effectiveStatus === "draft") {
          return res.status(403).json({ error: "This live class is not published yet." });
        }
        if (effectiveStatus === "completed") {
          return res.status(400).json({ error: "This live class has already ended." });
        }
        const joinOpenAt = Number(classData.scheduledStartAt) - Number(classData.joinWindowMinutesBefore ?? 15) * 6e4;
        if (now < joinOpenAt) {
          return res.status(403).json({
            error: `Joining opens ${classData.joinWindowMinutesBefore ?? 15} minutes before class start.`,
            code: "JOIN_WINDOW_NOT_OPEN"
          });
        }
      }
      const secSnap = await db.collection("liveClassSecrets").doc(classId).get();
      if (!secSnap.exists || !secSnap.data()?.zoomJoinUrl) {
        return res.status(404).json({ error: "Meeting link is not available for this class yet." });
      }
      const sec = secSnap.data();
      let finalCount = Number(classData.registeredCount || 0);
      const maxCap = Number(classData.maxCapacity || 80);
      if (!studentCtx.isAdminBypass) {
        const regDocId = sanitizeId(studentCtx.userId);
        const regRef = classRef.collection("registrations").doc(regDocId);
        try {
          finalCount = await db.runTransaction(async (tx) => {
            const freshClass = await tx.get(classRef);
            const cData = freshClass.data();
            const currentCount = Number(cData.registeredCount || 0);
            const cap = Number(cData.maxCapacity || 80);
            const existingReg = await tx.get(regRef);
            if (existingReg.exists) {
              tx.update(regRef, { status: "joined", joinedAt: now });
              return currentCount;
            }
            if (currentCount >= cap) {
              const capErr = new Error(`Class capacity reached (${cap}/${cap} students).`);
              capErr.code = "CAPACITY_FULL";
              throw capErr;
            }
            const nextCount = currentCount + 1;
            tx.set(regRef, {
              id: regDocId,
              liveClassId: classId,
              userId: studentCtx.userId,
              studentName: studentCtx.studentName,
              studentEmail: studentCtx.studentEmail || "",
              activationCode: studentCtx.activationCode || "",
              courseId: classData.courseId,
              status: "joined",
              registeredAt: now,
              joinedAt: now
            });
            tx.update(classRef, { registeredCount: nextCount, updatedAt: now });
            return nextCount;
          });
        } catch (err) {
          if (err?.code === "CAPACITY_FULL") {
            return res.status(409).json({ error: err.message, code: "CAPACITY_FULL" });
          }
          throw err;
        }
      }
      const resolvedProvider = normalizeProvider(classData.provider, "zoom");
      const participantRole = studentCtx.isAdminBypass ? "mentor" : "student";
      const customName = String(req.body?.displayName || "").trim().slice(0, 60);
      const participantName = customName || (participantRole === "mentor" ? String(classData.instructorName || studentCtx.studentName || "Mentor") : String(studentCtx.studentName || "Student"));
      const scheduledEndAt = Number(
        classData.scheduledEndAt || Number(classData.scheduledStartAt) + Number(classData.durationMinutes || 40) * 6e4
      );
      const roomToken = resolvedProvider === "builtin" ? mintRoomToken({
        classId,
        userId: studentCtx.userId,
        displayName: participantName,
        role: participantRole,
        exp: Date.now() + 6 * 60 * 6e4
      }) : void 0;
      res.json({
        success: true,
        liveClassId: classId,
        provider: resolvedProvider,
        title: classData.title,
        courseTitle: classData.courseTitle,
        joinUrl: sec.zoomJoinUrl,
        startUrl: studentCtx.isAdminBypass ? sec.zoomStartUrl : void 0,
        meetingId: sec.zoomMeetingId,
        passcode: sec.zoomPasscode || "",
        scheduledStartAt: Number(classData.scheduledStartAt),
        scheduledEndAt,
        durationMinutes: Number(classData.durationMinutes || 40),
        registeredCount: finalCount,
        maxCapacity: maxCap,
        roomToken,
        participantName,
        participantRole,
        instructorName: classData.instructorName || "HamroLms Mentor"
      });
    } catch (err) {
      console.error("[LiveClasses] Join error:", err);
      return handleRouteError(res, "Failed to join live class.", err);
    }
  });
  router.get("/:id/room/events", (req, res) => {
    const classId = sanitizeId(req.params.id);
    const token = String(req.query?.roomToken || "").trim();
    const tokenData = verifyRoomToken(token, classId);
    if (!tokenData) {
      return res.status(401).json({ error: "Invalid or expired live room session." });
    }
    const peerId = sanitizeId(String(req.query?.peerId || `${tokenData.role}_${tokenData.userId}`)).slice(0, 80);
    const camOn = String(req.query?.camOn || "") === "1";
    const micOn = String(req.query?.micOn || "") === "1";
    subscribeRoomSse({
      tokenData,
      peerId,
      camOn,
      micOn,
      res
    });
  });
  router.post("/:id/room/signal", (req, res) => {
    const classId = sanitizeId(req.params.id);
    const tokenData = verifyRoomToken(String(req.body?.roomToken || ""), classId);
    if (!tokenData) {
      return res.status(401).json({ error: "Invalid or expired live room session." });
    }
    const fromPeerId = sanitizeId(String(req.body?.peerId || "")).slice(0, 80);
    const toPeerId = sanitizeId(String(req.body?.toPeerId || "")).slice(0, 80);
    const signal = req.body?.signal;
    if (!fromPeerId || !toPeerId || !signal || typeof signal !== "object") {
      return res.status(400).json({ error: "Valid peerId, toPeerId, and signal are required." });
    }
    const delivered = relayRoomSignal({ classId, fromPeerId, toPeerId, signal });
    res.json({ success: true, delivered });
  });
  router.post("/:id/room/media", (req, res) => {
    const classId = sanitizeId(req.params.id);
    const tokenData = verifyRoomToken(String(req.body?.roomToken || ""), classId);
    if (!tokenData) {
      return res.status(401).json({ error: "Invalid or expired live room session." });
    }
    const peerId = sanitizeId(String(req.body?.peerId || "")).slice(0, 80);
    if (!peerId) {
      return res.status(400).json({ error: "peerId is required." });
    }
    const updated = updatePeerMediaState({
      classId,
      peerId,
      camOn: typeof req.body?.camOn === "boolean" ? req.body.camOn : void 0,
      micOn: typeof req.body?.micOn === "boolean" ? req.body.micOn : void 0,
      screenSharing: typeof req.body?.screenSharing === "boolean" ? req.body.screenSharing : void 0,
      handRaised: typeof req.body?.handRaised === "boolean" ? req.body.handRaised : void 0
    });
    res.json({ success: true, peer: updated });
  });
  router.post("/:id/room/chat", (req, res) => {
    const classId = sanitizeId(req.params.id);
    const tokenData = verifyRoomToken(String(req.body?.roomToken || ""), classId);
    if (!tokenData) {
      return res.status(401).json({ error: "Invalid or expired live room session." });
    }
    const peerId = sanitizeId(String(req.body?.peerId || "")).slice(0, 80);
    const text = String(req.body?.text || "").trim();
    if (!peerId || !text) {
      return res.status(400).json({ error: "Message text is required." });
    }
    const message = postRoomChatMessage({ tokenData, peerId, text });
    res.json({ success: true, message });
  });
  router.post("/:id/room/leave", (req, res) => {
    const classId = sanitizeId(req.params.id);
    const tokenData = verifyRoomToken(String(req.body?.roomToken || ""), classId);
    if (!tokenData) {
      return res.status(401).json({ error: "Invalid or expired live room session." });
    }
    const peerId = sanitizeId(String(req.body?.peerId || "")).slice(0, 80);
    if (peerId) {
      leaveRoomPeer(classId, peerId);
    }
    res.json({ success: true });
  });
  router.post("/:id/room/end", async (req, res) => {
    const classId = sanitizeId(req.params.id);
    const tokenData = verifyRoomToken(String(req.body?.roomToken || ""), classId);
    if (!tokenData) {
      return res.status(401).json({ error: "Invalid or expired live room session." });
    }
    if (tokenData.role !== "mentor") {
      return res.status(403).json({ error: "Only the Mentor or Admin can end the live room." });
    }
    endLiveRoom(classId, tokenData.displayName);
    const db = getRequestDb(req);
    await db.collection("liveClasses").doc(classId).set({ status: "completed", updatedAt: Date.now() }, { merge: true }).catch(() => {
    });
    res.json({ success: true, ended: true });
  });
  async function handleReminderSweep(req, res) {
    try {
      const db = requireDb(res, req);
      const cronSecret = process.env.CRON_SECRET?.trim();
      const providedSecret = String(req.headers["x-cron-secret"] || "").trim() || (String(req.headers.authorization || "").startsWith("Bearer ") ? String(req.headers.authorization).slice(7).trim() : "");
      const adminCtx = await verifyAdminIdentity(req, db, resolveAuth());
      const cronAuthorized = Boolean(cronSecret && providedSecret && providedSecret === cronSecret);
      if (!cronAuthorized && !adminCtx) {
        return res.status(403).json({ error: "Unauthorized reminder trigger." });
      }
      const now = Date.now();
      const snap = await db.collection("liveClasses").where("status", "==", "published").limit(100).get();
      const messaging = resolveMessaging();
      const triggered = [];
      for (const docSnap of snap.docs) {
        const cls = docSnap.data();
        const startAt = Number(cls.scheduledStartAt || 0);
        const minsUntilStart = (startAt - now) / 6e4;
        if (cls.sendReminder30m !== false && !cls.reminder30mSent && minsUntilStart > 10 && minsUntilStart <= 35) {
          const res30 = await dispatchLiveClassNotifications({
            db,
            messaging,
            classData: { ...cls, id: docSnap.id },
            reminderType: "30m"
          });
          triggered.push({ classId: docSnap.id, reminder: "30m", ...res30 });
        }
        if (cls.sendReminder5m !== false && !cls.reminder5mSent && minsUntilStart >= -1 && minsUntilStart <= 10) {
          const res5 = await dispatchLiveClassNotifications({
            db,
            messaging,
            classData: { ...cls, id: docSnap.id },
            reminderType: "5m"
          });
          triggered.push({ classId: docSnap.id, reminder: "5m", ...res5 });
        }
      }
      res.json({
        success: true,
        checked: snap.size,
        checkedCount: snap.size,
        triggered,
        results: triggered
      });
    } catch (err) {
      console.error("[LiveClasses] Reminder sweep error:", err);
      return handleRouteError(res, "Failed to process class reminders.", err);
    }
  }
  router.get("/cron/reminders", handleReminderSweep);
  router.post("/cron/reminders", handleReminderSweep);
  return router;
}

// server/seoCatalog.js
import fs3 from "node:fs";
import path3 from "node:path";
var DEFAULT_PUBLIC_ORIGIN = "https://hamrolms.vercel.app";
var SUPPORTED_LOCALES = ["en"];
var appletConfigSafe = {};
try {
  const cfgPath = path3.join(process.cwd(), "firebase-applet-config.json");
  if (fs3.existsSync(cfgPath)) {
    appletConfigSafe = JSON.parse(fs3.readFileSync(cfgPath, "utf-8")) || {};
  }
} catch {
  appletConfigSafe = {};
}
var FIREBASE_PROJECT_ID = typeof appletConfigSafe?.projectId === "string" && appletConfigSafe.projectId.trim() || "gen-lang-client-0360487518";
var RAW_DB_ID = typeof appletConfigSafe?.firestoreDatabaseId === "string" && appletConfigSafe.firestoreDatabaseId.trim() || (typeof process !== "undefined" ? process.env?.FIREBASE_DATABASE_ID?.trim() : "");
var FIREBASE_DATABASE_ID = RAW_DB_ID && !/^https?:\/\//i.test(RAW_DB_ID) && !RAW_DB_ID.includes("/") ? RAW_DB_ID : "ai-studio-aiclipzonenepal-13e41d9c-1db8-4842-a387-8c950c1f5b2a";
var SEED_COURSES = [
  {
    id: "Ai master class course by Ai clipzone",
    slug: "ai-master-class-course-by-hamrolms",
    title: "AI Master Class Course by Hamro LMS",
    seoTitle: "AI Master Class Course in Nepal \u2013 AI Training | Hamro LMS",
    seoDescription: "Join the AI Master Class Course on Hamro LMS Nepal. Learn 30+ AI tools for video creation, image generation, AI music, presentations, and web design.",
    overview: "A practical AI training course in Nepal covering 30+ generative AI tools for AI video creation, image generation, AI song production, presentation design, and website building.",
    category: "AI Training Nepal",
    level: "All Levels",
    price: "Rs. 449",
    amount: 449,
    isFree: false,
    order: 0,
    language: "English",
    instructorSlug: "rajababu-mehta",
    instructorName: "Rajababu Mehta",
    includeCertificate: true,
    includeLive: false,
    learn: [
      "30+ AI Tools Mastery",
      "AI Video & Image Generation",
      "AI Songs Creation",
      "Presentation & Website Design"
    ],
    image: "https://blogger.googleusercontent.com/img/b/R29vZ2xl/AVvXsEiMBjnyDK0lXwuSXOriM05OQPKeCOWsX3jnnrZUrQMK-RlYRTM91s3c-tpEwRCOzGlyUUS3c3fpqMmQRtMiVweJRI2x1W7IW_7rwTv5D5cDK4h_jHUKOG2chJQEMkJA2rEoH60zX9vsZZqJlB53bn7n9DYa2_cdL67FbtC3qjzbH1EQEbjJdaigkzFgL2Zn/s1685/37585.png",
    updatedAt: "2026-11-20"
  },
  {
    id: "youtube-blueprint-course-by-al-clipzone",
    slug: "youtube-blueprint-course-by-hamrolms",
    title: "YouTube Blueprint Course by Hamro LMS",
    seoTitle: "YouTube Blueprint Course in Nepal \u2013 Creator Training | Hamro LMS",
    seoDescription: "Learn YouTube channel setup, storytelling scripts, video editing, thumbnail design, and AI content workflows on Hamro LMS online learning platform in Nepal.",
    overview: "Step-by-step creator training covering YouTube niche selection, script storytelling, high-retention editing, thumbnail strategy, growth systems, and AI-assisted content workflows.",
    category: "Creator Growth",
    level: "All Levels",
    price: "Rs. 849",
    amount: 849,
    isFree: false,
    order: 1,
    language: "English",
    instructorSlug: "rajababu-mehta",
    instructorName: "Rajababu Mehta",
    includeCertificate: true,
    includeLive: false,
    learn: [
      "Channel setup & niche selection",
      "Finding winning video ideas",
      "Script writing & storytelling",
      "Shooting & presentation",
      "Editing skills",
      "Thumbnail & title strategy",
      "YouTube growth strategy",
      "Monetization & earning methods",
      "Creating content with AI tools"
    ],
    image: "https://blogger.googleusercontent.com/img/b/R29vZ2xl/AVvXsEh0HHAMfJvAn3a08BTUd1ayj-Jo1A0C8abgyeft2SGJw_Q-AeiLwxD0DY6Ho8IcmU62EXVnzDtHJ4bZErIVuFi8vGipXH9AxO6vRwesLUcHIVLLbozUyVwq4mZFEixr2vEduC-RxIQ5q13R-tngJPDFgCA0oJr9EbVuivCA6VCTz1BLb3Y9DcZJQtcroANa/s1672/37587.png",
    updatedAt: "2026-11-20"
  }
];
var CORE_INSTRUCTORS = [
  {
    slug: "rajababu-mehta",
    name: "Rajababu Mehta",
    role: "Founder & Lead AI Instructor",
    headline: "AI Website Developer, AI Educator & Digital Skills Trainer in Nepal",
    bio: "Rajababu Mehta is the Founder of Hamro LMS and an AI Website Developer from Nepal specializing in practical generative AI workflows, educational explainer production, web development, and creator growth strategies.",
    expertise: [
      "Generative AI Tools",
      "Prompt Engineering",
      "AI Website Development",
      "Visual Storytelling & Explainers",
      "Digital Product Architecture"
    ],
    avatarUrl: "/institute-logo-512.webp",
    location: "Birgunj, Nepal",
    languages: ["English"],
    courseIds: [
      "Ai master class course by Ai clipzone",
      "youtube-blueprint-course-by-al-clipzone"
    ],
    isFounder: true,
    socialLinks: {
      website: "https://rajababumehta.com.np",
      facebook: "https://www.facebook.com/profile.php?id=61583901232576"
    }
  }
];
var BUILTIN_SUB_ADMIN_INSTRUCTORS = [];
function escapeXml(str) {
  return String(str ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&apos;");
}
function slugifyText(input) {
  const raw = String(input || "").normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  return raw || "item";
}
function normalizeLegacyBrandText(val) {
  if (!val || typeof val !== "string") return "";
  return val.replace(/AI\s*CLIPZONE\s*NEPAL/g, "Hamro LMS").replace(/AI\s*CLIPZONE/g, "Hamro LMS").replace(/a[il]\s*clipzone\s*nepal/gi, "Hamro LMS").replace(/a[il]\s*clipzone/gi, "Hamro LMS").replace(/clipzone\s*nepal/gi, "Hamro LMS").replace(/clipzone/gi, "Hamro LMS").replace(/\bHamroLms\b/g, "Hamro LMS");
}
function getCourseSlug(course) {
  if (course?.slug && String(course.slug).trim()) {
    return slugifyText(course.slug);
  }
  const normalizedTitle = normalizeLegacyBrandText(course?.title || course?.id || "course");
  return slugifyText(normalizedTitle || "course");
}
function buildLocalizedPath(cleanPath, locale = "en") {
  const normalized = cleanPath.startsWith("/") ? cleanPath : `/${cleanPath}`;
  const trimmed = normalized === "/" ? "/" : normalized.replace(/\/+$/, "");
  if (locale === "en") {
    return trimmed;
  }
  return trimmed === "/" ? `/${locale}` : `/${locale}${trimmed}`;
}
function resolvePublicOrigin(req) {
  if (!req || !req.headers) return DEFAULT_PUBLIC_ORIGIN;
  const rawHost = req.headers["x-forwarded-host"] || req.headers.host || "";
  const host = String(Array.isArray(rawHost) ? rawHost[0] : rawHost).split(",")[0].trim();
  if (!host || host.includes("localhost") || host.includes("127.0.0.1") || host.includes("0.0.0.0") || host.includes("aiclipzone.vercel.app")) {
    return DEFAULT_PUBLIC_ORIGIN;
  }
  const rawProto = req.headers["x-forwarded-proto"] || "https";
  const proto = String(Array.isArray(rawProto) ? rawProto[0] : rawProto).split(",")[0].trim() || "https";
  return `${proto === "http" ? "https" : proto}://${host}`;
}
function toIsoDateStr(val, fallback) {
  const safeFallback = /^\d{4}-\d{2}-\d{2}$/.test(String(fallback || "")) ? String(fallback) : (/* @__PURE__ */ new Date()).toISOString().slice(0, 10);
  if (val === void 0 || val === null || val === "") return safeFallback;
  if (typeof val === "number" && Number.isFinite(val)) {
    const ms = val < 1e12 ? val * 1e3 : val;
    const d = new Date(ms);
    if (!Number.isNaN(d.getTime())) return d.toISOString().slice(0, 10);
  }
  const str = String(val).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(str)) return str;
  if (/^\d+$/.test(str)) {
    const num = Number(str);
    const ms = num < 1e12 ? num * 1e3 : num;
    const d = new Date(ms);
    if (!Number.isNaN(d.getTime())) return d.toISOString().slice(0, 10);
  }
  const parsed = Date.parse(str);
  if (!Number.isNaN(parsed)) {
    return new Date(parsed).toISOString().slice(0, 10);
  }
  return safeFallback;
}
function fromFirestoreValue2(v) {
  if (!v || typeof v !== "object") return null;
  if ("nullValue" in v) return null;
  if ("booleanValue" in v) return Boolean(v.booleanValue);
  if ("integerValue" in v) return Number(v.integerValue);
  if ("doubleValue" in v) return Number(v.doubleValue);
  if ("stringValue" in v) return String(v.stringValue);
  if ("timestampValue" in v) return String(v.timestampValue);
  if ("arrayValue" in v) {
    const vals = Array.isArray(v.arrayValue?.values) ? v.arrayValue.values : [];
    return vals.map(fromFirestoreValue2);
  }
  if ("mapValue" in v) {
    const out = {};
    const fields = v.mapValue?.fields || {};
    for (const [k, fv] of Object.entries(fields)) {
      out[k] = fromFirestoreValue2(fv);
    }
    return out;
  }
  return null;
}
function fromFirestoreDoc2(docJson) {
  const out = {};
  const fields = docJson?.fields || {};
  for (const [k, v] of Object.entries(fields)) {
    out[k] = fromFirestoreValue2(v);
  }
  return out;
}
function expandServerCourseIdAliases(cid) {
  if (cid === "al-master-class-course-by-al-clipzone") {
    return [cid, "Ai master class course by Ai clipzone"];
  }
  if (cid === "Ai master class course by Ai clipzone") {
    return [cid, "al-master-class-course-by-al-clipzone"];
  }
  return [cid];
}
function normServerTitle(val) {
  return String(val || "").replace(/\s+/g, " ").trim().toLowerCase();
}
function deriveServerSubAdminProfileId(code) {
  const clean = String(code || "").trim().toUpperCase();
  if (!clean) return "";
  let h1 = 2166136261;
  let h2 = 2654435769;
  const input = `HAMROLMS_PUBLIC_SUBADMIN_PROFILE_2026:${clean}`;
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 16777619);
    h2 ^= ch + (i + 1) * 31;
    h2 = Math.imul(h2, 2246822507);
  }
  const p1 = (h1 >>> 0).toString(16).padStart(8, "0");
  const p2 = (h2 >>> 0).toString(16).padStart(8, "0");
  return `subprof_${p1}${p2}`;
}
function findServerCourseInstructor(course, instructors) {
  const safeList = Array.isArray(instructors) && instructors.length > 0 ? instructors : CORE_INSTRUCTORS;
  const aliases = expandServerCourseIdAliases(course.id);
  const hasCourse = (inst) => Array.isArray(inst?.courseIds) && aliases.some((id) => inst.courseIds.includes(id));
  const explicitSlug = course.instructorSlug ? slugifyText(course.instructorSlug) : course.instructorName && String(course.instructorName).trim() ? slugifyText(course.instructorName) : "";
  const byAssignedMatchedSlug = explicitSlug ? safeList.find((i) => !i.isFounder && hasCourse(i) && i.slug === explicitSlug) : void 0;
  if (byAssignedMatchedSlug) return byAssignedMatchedSlug;
  const byAssignedSubAdmin = safeList.find((i) => !i.isFounder && hasCourse(i));
  if (byAssignedSubAdmin) return byAssignedSubAdmin;
  const byExplicitSlug = explicitSlug ? safeList.find((i) => i.slug === explicitSlug) : void 0;
  if (byExplicitSlug) return byExplicitSlug;
  const byCourseId = safeList.find(hasCourse);
  if (byCourseId) return byCourseId;
  return null;
}
function resolveServerExplicitCourseInstructor(course, instructors) {
  const matched = findServerCourseInstructor(course, instructors);
  if (matched) return matched;
  if (course.instructorName && String(course.instructorName).trim()) {
    const cleanName = String(course.instructorName).trim();
    return {
      slug: slugifyText(course.instructorSlug || cleanName) || "instructor",
      name: cleanName,
      role: "Course Instructor",
      headline: `Instructor for ${course.title}`,
      bio: `${cleanName} teaches ${course.title} on Hamro LMS.`,
      avatarUrl: "/institute-logo-512.webp",
      languages: ["English"],
      courseIds: [course.id],
      expertise: Array.isArray(course.learn) ? course.learn.slice(0, 4) : ["Online Education"],
      isFounder: false
    };
  }
  return null;
}
function resolveServerCourseInstructor(course, instructors) {
  const explicit = resolveServerExplicitCourseInstructor(course, instructors);
  if (explicit) return explicit;
  return {
    slug: "hamro-lms",
    name: "Hamro LMS",
    role: "Course Instructor Team",
    headline: `Instructor for ${course.title}`,
    bio: `Verified instructors at Hamro LMS teach ${course.title}.`,
    avatarUrl: "/institute-logo-512.webp",
    languages: ["English"],
    courseIds: [course.id],
    expertise: Array.isArray(course.learn) ? course.learn.slice(0, 4) : ["Online Education"],
    isFounder: false
  };
}
function mergePublicInstructors(courses, subAdmins) {
  const bySlug = /* @__PURE__ */ new Map();
  const BRAND_ALIAS_SLUGS = /* @__PURE__ */ new Set([
    "ai-clipzone",
    "ai-clipzone-nepal",
    "al-clipzone",
    "hamro-lms",
    "hamrolms",
    "hamro-lms-nepal"
  ]);
  const subAdminOwnedCourseIds = /* @__PURE__ */ new Set();
  const resolvedSubEntries = [];
  const mergedSubsMap = /* @__PURE__ */ new Map();
  for (const b of BUILTIN_SUB_ADMIN_INSTRUCTORS) {
    if (b && b.status === "active" && b.name) {
      mergedSubsMap.set(b.id || slugifyText(b.name), b);
    }
  }
  for (const s of subAdmins || []) {
    if (s && s.status === "active" && s.name) {
      mergedSubsMap.set(s.publicProfileId || s.id || slugifyText(s.name), s);
    }
  }
  for (const sub of mergedSubsMap.values()) {
    if (!sub || sub.status !== "active" || !sub.name) continue;
    const cleanName = String(sub.name).trim();
    const rawSlug = slugifyText(cleanName);
    if (!rawSlug || rawSlug === "item") continue;
    const isBrandAlias = BRAND_ALIAS_SLUGS.has(rawSlug) || rawSlug === "rajababu-mehta";
    const slug = isBrandAlias ? "rajababu-mehta" : rawSlug;
    const rawIds = Array.from(
      /* @__PURE__ */ new Set([
        ...Array.isArray(sub.courseIds) ? sub.courseIds.map(String).filter(Boolean) : [],
        ...sub.courseId ? [String(sub.courseId)] : []
      ])
    );
    const expandedIds = new Set(rawIds.flatMap(expandServerCourseIdAliases));
    const rawTitles = new Set(
      [
        ...Array.isArray(sub.courseTitles) ? sub.courseTitles : [],
        ...sub.courseTitle ? [sub.courseTitle] : []
      ].map(normServerTitle).filter(Boolean)
    );
    const idMatchedCourses = courses.filter((c) => expandedIds.has(c.id));
    const assignedCourses = idMatchedCourses.length > 0 || rawIds.length > 0 ? idMatchedCourses : courses.filter((c) => rawTitles.size > 0 && rawTitles.has(normServerTitle(c.title)));
    const resolvedIds = Array.from(
      new Set(courses.length > 0 ? assignedCourses.map((c) => c.id) : rawIds)
    );
    if (!isBrandAlias) {
      for (const cid of resolvedIds) {
        for (const aliasId of expandServerCourseIdAliases(cid)) {
          subAdminOwnedCourseIds.add(aliasId);
        }
      }
    }
    resolvedSubEntries.push({
      sub,
      slug,
      cleanName,
      assignedCourses,
      courseIds: resolvedIds
    });
  }
  for (const inst of CORE_INSTRUCTORS) {
    const matchedIds = courses.length > 0 ? courses.filter(
      (c) => !subAdminOwnedCourseIds.has(c.id) && (c.instructorSlug === inst.slug || inst.courseIds.some((id) => expandServerCourseIdAliases(id).includes(c.id)))
    ).map((c) => c.id) : inst.courseIds.filter((id) => !subAdminOwnedCourseIds.has(id));
    bySlug.set(inst.slug, {
      ...inst,
      courseIds: Array.from(new Set(matchedIds))
    });
  }
  for (const { sub, slug, cleanName, assignedCourses, courseIds } of resolvedSubEntries) {
    const existing = bySlug.get(slug);
    if (existing) {
      for (const cid of courseIds) {
        if (!existing.courseIds.includes(cid)) {
          existing.courseIds.push(cid);
        }
      }
      continue;
    }
    const primaryCourse = assignedCourses[0];
    const combinedLearn = Array.from(
      new Set(
        assignedCourses.flatMap((c) => Array.isArray(c.learn) ? c.learn : []).map((item) => String(item).trim()).filter(Boolean)
      )
    ).slice(0, 6);
    bySlug.set(slug, {
      slug,
      name: cleanName,
      role: "Course Instructor & Mentor",
      headline: assignedCourses.length > 1 ? `Course Instructor for ${assignedCourses.length} Courses on Hamro LMS Nepal` : primaryCourse ? `Course Instructor for ${primaryCourse.title}` : sub.courseTitle ? `Course Instructor for ${sub.courseTitle}` : "Verified Course Instructor on Hamro LMS Nepal",
      bio: assignedCourses.length > 1 ? `${cleanName} is the Course Instructor for ${assignedCourses.length} courses on Hamro LMS Nepal, supporting students with practical feedback, project reviews, and course guidance.` : primaryCourse ? `${cleanName} is the Course Instructor for ${primaryCourse.title} on Hamro LMS Nepal, supporting students with practical feedback, project reviews, and course guidance.` : `${cleanName} teaches practical lessons and mentors students on Hamro LMS Nepal.`,
      avatarUrl: sub.avatarUrl || "/institute-logo-512.webp",
      languages: ["English"],
      courseIds,
      expertise: combinedLearn.length > 0 ? combinedLearn : ["Online Education", "Digital Skills"],
      isFounder: false
    });
  }
  for (const c of courses) {
    if (subAdminOwnedCourseIds.has(c.id)) continue;
    if (c.instructorName && String(c.instructorName).trim()) {
      const slug = slugifyText(c.instructorSlug || c.instructorName);
      if (!slug || slug === "item") continue;
      const existing = bySlug.get(slug);
      if (existing) {
        if (!existing.courseIds.includes(c.id)) existing.courseIds.push(c.id);
      } else {
        bySlug.set(slug, {
          slug,
          name: String(c.instructorName).trim(),
          role: "Course Instructor",
          headline: `Instructor for ${c.title}`,
          bio: `${String(c.instructorName).trim()} teaches ${c.title} on Hamro LMS.`,
          avatarUrl: "/institute-logo-512.webp",
          languages: c.language && !/nepali|hindi/i.test(c.language) ? [c.language] : ["English"],
          courseIds: [c.id],
          expertise: Array.isArray(c.learn) ? c.learn.slice(0, 4) : ["Online Education"],
          isFounder: false
        });
      }
    }
  }
  return Array.from(bySlug.values());
}
var CATALOG_CACHE_TTL_MS = 18e4;
var QUOTA_COOLDOWN_MS = 18e4;
var cachedCatalogSnapshot = null;
var cachedCatalogAt = 0;
var inflightCatalogPromise = null;
var quotaBlockedUntil = 0;
function createEmptyMediaRegistry() {
  return {
    logo: "",
    siteCert: {},
    coursesById: /* @__PURE__ */ new Map(),
    courseQrById: /* @__PURE__ */ new Map(),
    subAdminsById: /* @__PURE__ */ new Map()
  };
}
var cachedMediaRegistry = createEmptyMediaRegistry();
function invalidateCatalogCache() {
  cachedCatalogSnapshot = null;
  cachedCatalogAt = 0;
  cachedMediaRegistry = createEmptyMediaRegistry();
}
function isDataImageUri(val) {
  return typeof val === "string" && /^data:image\//i.test(val.trim());
}
function compactMediaField(val, proxyPath) {
  const raw = typeof val === "string" ? val.trim() : "";
  if (!raw) return "";
  if (isDataImageUri(raw)) return proxyPath;
  return raw;
}
function registerCourseMediaAssets(registry, rawCourse, docIdOverride) {
  if (!rawCourse || typeof rawCourse !== "object") return;
  const cid = String(docIdOverride || rawCourse.id || "").trim();
  if (!cid) return;
  const aliases = expandServerCourseIdAliases(cid);
  const rawImage = typeof rawCourse.image === "string" ? rawCourse.image.trim() : "";
  if (rawImage && !rawImage.startsWith("/api/media/")) {
    for (const a of aliases) registry.coursesById.set(a, rawImage);
  }
  const rawQr = typeof rawCourse.paymentConfig?.qrImageUrl === "string" ? rawCourse.paymentConfig.qrImageUrl.trim() : "";
  if (rawQr && !rawQr.startsWith("/api/media/")) {
    for (const a of aliases) registry.courseQrById.set(a, rawQr);
  }
}
function registerSubAdminMediaAssets(registry, rawSub) {
  if (!rawSub || typeof rawSub !== "object") return;
  const rawAvatar = typeof rawSub.avatarUrl === "string" ? rawSub.avatarUrl.trim() : "";
  if (!rawAvatar || rawAvatar.startsWith("/api/media/")) return;
  const keys = [
    rawSub.id,
    rawSub.publicProfileId,
    rawSub.name ? slugifyText(rawSub.name) : ""
  ].map((k) => String(k || "").trim()).filter(Boolean);
  for (const k of keys) {
    registry.subAdminsById.set(k, rawAvatar);
  }
}
function registerSiteSettingsMediaAssets(registry, siteSettings) {
  if (!siteSettings || typeof siteSettings !== "object") return;
  const logo = typeof siteSettings.instituteLogoUrl === "string" ? siteSettings.instituteLogoUrl.trim() : "";
  if (logo && !logo.startsWith("/api/media/")) {
    registry.logo = logo;
  }
  const certFields = [
    "certificateLogoUrl",
    "certificateCeoSignatureUrl",
    "certificateDirectorSignatureUrl",
    "certificateStampUrl"
  ];
  for (const field of certFields) {
    const val = typeof siteSettings[field] === "string" ? siteSettings[field].trim() : "";
    if (val && !val.startsWith("/api/media/")) {
      registry.siteCert[field] = val;
    }
  }
}
function compactSiteSettingsForPublic(siteSettings) {
  if (!siteSettings || typeof siteSettings !== "object") return null;
  const out = { ...siteSettings };
  if (isDataImageUri(out.instituteLogoUrl)) {
    out.instituteLogoUrl = "/api/media/logo";
  }
  const certFields = [
    "certificateLogoUrl",
    "certificateCeoSignatureUrl",
    "certificateDirectorSignatureUrl",
    "certificateStampUrl"
  ];
  for (const field of certFields) {
    if (isDataImageUri(out[field])) {
      out[field] = `/api/media/site-cert/${field}`;
    }
  }
  return out;
}
function compactPaymentQrForPublic(paymentQr) {
  if (!paymentQr || typeof paymentQr !== "object") return null;
  return { ...paymentQr };
}
function decodeMediaKeySafe(val) {
  const str = String(val || "").trim();
  if (!str) return "";
  try {
    return decodeURIComponent(str);
  } catch {
    return str;
  }
}
async function resolvePublicMediaAsset(kind, key = "") {
  const rawKey = String(key || "").trim();
  const decodedKey = decodeMediaKeySafe(rawKey);
  const candidateKeys = Array.from(new Set([rawKey, decodedKey].filter(Boolean)));
  const cleanKey = decodedKey || rawKey;
  const lookup = (reg) => {
    if (kind === "logo") return reg.logo || "";
    if (kind === "site-cert") {
      if (cleanKey === "certificateLogoUrl") {
        return reg.siteCert?.certificateLogoUrl || reg.logo || "";
      }
      return reg.siteCert?.[cleanKey] || "";
    }
    if (kind === "course") {
      if (candidateKeys.length === 0) return "";
      for (const k of candidateKeys) {
        if (reg.coursesById.has(k)) return reg.coursesById.get(k) || "";
        for (const alias of expandServerCourseIdAliases(k)) {
          if (reg.coursesById.has(alias)) return reg.coursesById.get(alias) || "";
        }
      }
      const slugKey = slugifyText(cleanKey);
      for (const [storedKey, val] of reg.coursesById.entries()) {
        if (slugifyText(storedKey) === slugKey) return val;
      }
      return "";
    }
    if (kind === "course-qr") {
      if (candidateKeys.length === 0) return "";
      for (const k of candidateKeys) {
        if (reg.courseQrById.has(k)) return reg.courseQrById.get(k) || "";
        for (const alias of expandServerCourseIdAliases(k)) {
          if (reg.courseQrById.has(alias)) return reg.courseQrById.get(alias) || "";
        }
      }
      const slugKey = slugifyText(cleanKey);
      for (const [storedKey, val] of reg.courseQrById.entries()) {
        if (slugifyText(storedKey) === slugKey) return val;
      }
      return "";
    }
    if (kind === "subadmin") {
      if (candidateKeys.length === 0) return "";
      for (const k of candidateKeys) {
        if (reg.subAdminsById.has(k)) return reg.subAdminsById.get(k) || "";
      }
      return reg.subAdminsById.get(slugifyText(cleanKey)) || "";
    }
    return "";
  };
  let found = lookup(cachedMediaRegistry);
  if (found) return found;
  const lookupLocalSnap = () => {
    const localSnap = readLocalSnapshotSafe();
    if (!localSnap || typeof localSnap !== "object") return "";
    const fallbackReg = createEmptyMediaRegistry();
    registerSiteSettingsMediaAssets(fallbackReg, localSnap.siteSettings);
    for (const c of Array.isArray(localSnap.courses) ? localSnap.courses : []) {
      registerCourseMediaAssets(fallbackReg, c);
    }
    for (const s of Array.isArray(localSnap.subAdmins) ? localSnap.subAdmins : []) {
      registerSubAdminMediaAssets(fallbackReg, s);
    }
    return lookup(fallbackReg);
  };
  let directCourseDocFound = false;
  if (Date.now() >= quotaBlockedUntil) {
    const baseUrl = `https://firestore.googleapis.com/v1/projects/${FIREBASE_PROJECT_ID}/databases/${FIREBASE_DATABASE_ID}/documents`;
    try {
      if (kind === "logo" || kind === "site-cert") {
        const siteJson = await fetchJsonWithTimeout(`${baseUrl}/system/site_settings`, {}, 4500);
        if (siteJson?.fields) {
          registerSiteSettingsMediaAssets(cachedMediaRegistry, fromFirestoreDoc2(siteJson));
          found = lookup(cachedMediaRegistry);
          if (found) return found;
        }
      } else if ((kind === "course" || kind === "course-qr") && candidateKeys.length > 0) {
        const courseDocCandidates = Array.from(
          new Set(candidateKeys.flatMap((k) => [k, ...expandServerCourseIdAliases(k)]))
        ).slice(0, 4);
        for (const cid of courseDocCandidates) {
          const docJson = await fetchJsonWithTimeout(`${baseUrl}/courses/${encodeURIComponent(cid)}`, {}, 4500);
          if (docJson?.fields) {
            directCourseDocFound = true;
            const parsedDoc = fromFirestoreDoc2(docJson);
            const resolvedDocId = String(docJson?.name?.split("/").pop() || parsedDoc.id || cid);
            registerCourseMediaAssets(cachedMediaRegistry, parsedDoc, resolvedDocId);
            found = lookup(cachedMediaRegistry);
            if (found) return found;
            break;
          }
        }
      } else if (kind === "subadmin" && candidateKeys.length > 0) {
        for (const k of candidateKeys) {
          if (k.startsWith("subprof_")) {
            const profJson = await fetchJsonWithTimeout(`${baseUrl}/sub_admin_profiles/${encodeURIComponent(k)}`, {}, 4500);
            if (profJson?.fields) {
              const parsedProf = fromFirestoreDoc2(profJson);
              registerSubAdminMediaAssets(cachedMediaRegistry, {
                ...parsedProf,
                id: k,
                publicProfileId: parsedProf.publicProfileId || k
              });
              found = lookup(cachedMediaRegistry);
              if (found) return found;
            }
          }
        }
        const subProfilesJson = await fetchJsonWithTimeout(`${baseUrl}:runQuery`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            structuredQuery: {
              select: {
                fields: [
                  { fieldPath: "name" },
                  { fieldPath: "publicProfileId" },
                  { fieldPath: "avatarUrl" },
                  { fieldPath: "status" }
                ]
              },
              from: [{ collectionId: "sub_admin_profiles" }],
              where: {
                fieldFilter: {
                  field: { fieldPath: "status" },
                  op: "EQUAL",
                  value: { stringValue: "active" }
                }
              },
              limit: 100
            }
          })
        }, 5e3);
        if (Array.isArray(subProfilesJson)) {
          for (const row of subProfilesJson) {
            if (!row?.document?.fields) continue;
            const d = fromFirestoreDoc2(row.document);
            if (d.status !== "active" || !d.name) continue;
            const rawDocId = String(row.document.name?.split("/").pop() || "").trim();
            const safePublicId = String(
              d.publicProfileId || (rawDocId.startsWith("subprof_") ? rawDocId : deriveServerSubAdminProfileId(rawDocId)) || slugifyText(d.name)
            );
            registerSubAdminMediaAssets(cachedMediaRegistry, {
              ...d,
              id: safePublicId,
              publicProfileId: safePublicId
            });
          }
          found = lookup(cachedMediaRegistry);
          if (found) return found;
        }
        for (const ps of readPrivateSubAdminsPublicFallbackSafe()) {
          registerSubAdminMediaAssets(cachedMediaRegistry, ps);
        }
        found = lookup(cachedMediaRegistry);
        if (found) return found;
      }
    } catch {
    }
  }
  found = lookupLocalSnap();
  if (found) return found;
  if (kind === "course" && !directCourseDocFound || kind === "course-qr" && !directCourseDocFound) {
    await fetchPublicCatalogSnapshot().catch(() => null);
    found = lookup(cachedMediaRegistry);
    if (found) return found;
  }
  return "";
}
function isCourseMarkedHidden(c) {
  return Boolean(c && (c.isHidden === true || String(c.isHidden || "").toLowerCase() === "true"));
}
function extractHiddenCourseIdsFromList(list, existingHidden = []) {
  const set = new Set((Array.isArray(existingHidden) ? existingHidden : []).map(String).filter(Boolean));
  if (Array.isArray(list)) {
    for (const c of list) {
      if (c && c.id && isCourseMarkedHidden(c)) {
        set.add(String(c.id));
      }
    }
  }
  return Array.from(set);
}
function readLocalSnapshotSafe() {
  const candidates = [
    path3.join(process.cwd(), "data", "site-snapshot.json"),
    "/tmp/hamrolms-site-snapshot.json"
  ];
  for (const filePath of candidates) {
    try {
      if (!fs3.existsSync(filePath)) continue;
      const raw = fs3.readFileSync(filePath, "utf-8");
      if (!raw.trim()) continue;
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === "object") {
        return parsed;
      }
    } catch {
    }
  }
  const globalMem = globalThis.__HAMROLMS_LOCAL_SNAPSHOT__;
  if (globalMem && typeof globalMem === "object") {
    return globalMem;
  }
  return null;
}
function readPrivateSubAdminsPublicFallbackSafe() {
  const candidates = [
    path3.join(process.cwd(), "data", "private-subadmins.json"),
    "/tmp/hamrolms-private-subadmins.json"
  ];
  for (const filePath of candidates) {
    try {
      if (!fs3.existsSync(filePath)) continue;
      const raw = fs3.readFileSync(filePath, "utf-8");
      if (!raw.trim()) continue;
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed.map(sanitizePublicSubAdminRecord).filter(Boolean);
      }
    } catch {
    }
  }
  return [];
}
function sanitizePublicSubAdminRecord(item) {
  if (!item || item.status !== "active" || !item.name) return null;
  const rawId = String(item.id || "").trim();
  const safeId = String(
    item.publicProfileId || (rawId.startsWith("subprof_") ? rawId : item.code ? deriveServerSubAdminProfileId(item.code) : rawId) || slugifyText(item.name)
  );
  const rawAvatar = item.avatarUrl ? String(item.avatarUrl) : void 0;
  return {
    id: safeId,
    publicProfileId: safeId,
    name: String(item.name).trim(),
    courseId: String(item.courseId || ""),
    courseTitle: String(item.courseTitle || ""),
    courseIds: Array.isArray(item.courseIds) ? item.courseIds.map(String).filter(Boolean) : [],
    courseTitles: Array.isArray(item.courseTitles) ? item.courseTitles.map(String).filter(Boolean) : [],
    avatarUrl: rawAvatar ? compactMediaField(rawAvatar, `/api/media/subadmin/${encodeURIComponent(safeId)}`) : void 0,
    status: "active"
  };
}
function sanitizePublicLiveSession(item, docId = "") {
  if (!item || typeof item !== "object") return null;
  const id = String(docId || item.id || "").trim();
  const title = String(item.title || "").trim();
  const courseId = String(item.courseId || "").trim();
  if (!id || !title || !courseId) return null;
  return {
    id,
    courseId,
    courseTitle: String(item.courseTitle || ""),
    title,
    ...item.description ? { description: String(item.description) } : {},
    ...item.scheduledDate ? { scheduledDate: String(item.scheduledDate) } : {},
    ...item.scheduledTime ? { scheduledTime: String(item.scheduledTime) } : {},
    ...item.durationMinutes ? { durationMinutes: String(item.durationMinutes) } : {},
    status: item.status === "live" || item.status === "ended" ? item.status : "scheduled",
    hostName: String(item.hostName || "Instructor"),
    createdByRole: item.createdByRole === "sub_admin" ? "sub_admin" : "main_admin",
    createdAt: Number(item.createdAt || 0),
    updatedAt: Number(item.updatedAt || item.createdAt || 0)
  };
}
function normalizeCompactPaymentConfig(pc, courseId) {
  if (!pc || typeof pc !== "object") return void 0;
  const out = {};
  for (const key of ["esewaId", "accountName", "whatsappNumber", "bankName", "bankAccountNo", "bankBranch", "paymentInstruction"]) {
    if (typeof pc[key] === "string" && pc[key].trim()) {
      out[key] = pc[key].trim();
    }
  }
  if (typeof pc.qrImageUrl === "string" && pc.qrImageUrl.trim()) {
    out.qrImageUrl = compactMediaField(pc.qrImageUrl, `/api/media/course-qr/${encodeURIComponent(courseId)}`);
  }
  return Object.keys(out).length > 0 ? out : void 0;
}
function normalizeServerCourseRecord(c, idx = 0) {
  const normalizedTitle = normalizeLegacyBrandText(String(c?.title || "Course")).replace(/\s+/g, " ").trim();
  const courseId = String(c?.id || `course-${idx}`);
  const compactVideos = Array.isArray(c?.videos) ? c.videos.filter((v) => v && typeof v === "object" && v.title).map((v) => ({
    title: String(v.title),
    duration: v.duration ? String(v.duration) : "",
    ...v.chapterTitle ? { chapterTitle: String(v.chapterTitle) } : {}
  })) : void 0;
  const compactPdfs = Array.isArray(c?.pdfs) ? c.pdfs.filter((p) => p && typeof p === "object" && p.title).map((p) => ({
    title: String(p.title),
    ...p.fileSize ? { fileSize: String(p.fileSize) } : {},
    ...p.chapterTitle ? { chapterTitle: String(p.chapterTitle) } : {}
  })) : void 0;
  const compactPaymentConfig = normalizeCompactPaymentConfig(c?.paymentConfig, courseId);
  return {
    id: courseId,
    slug: c?.slug ? slugifyText(c.slug) : void 0,
    title: normalizedTitle || "Course",
    seoTitle: c?.seoTitle ? String(c.seoTitle) : void 0,
    seoDescription: c?.seoDescription ? String(c.seoDescription) : void 0,
    overview: c?.overview ? String(c.overview) : void 0,
    message: c?.message ? normalizeLegacyBrandText(String(c.message)) : void 0,
    category: c?.category ? String(c.category) : "Online Course",
    level: c?.level ? String(c.level) : "All Levels",
    price: String(c?.price || "FREE"),
    amount: typeof c?.amount === "number" ? c.amount : 0,
    isFree: Boolean(c?.isFree),
    isPopular: Boolean(c?.isPopular),
    popularText: c?.popularText ? String(c.popularText) : void 0,
    order: typeof c?.order === "number" ? c.order : idx,
    language: c?.language && !/nepali|hindi/i.test(String(c.language)) ? String(c.language) : "English",
    instructorSlug: c?.instructorSlug ? String(c.instructorSlug) : void 0,
    instructorName: c?.instructorName ? String(c.instructorName) : void 0,
    includeCertificate: c?.includeCertificate !== false,
    includeLive: Boolean(c?.includeLive),
    learn: Array.isArray(c?.learn) ? c.learn.map(String) : [],
    ...compactVideos ? { videos: compactVideos } : {},
    ...compactPdfs ? { pdfs: compactPdfs } : {},
    ...compactPaymentConfig ? { paymentConfig: compactPaymentConfig } : {},
    image: c?.image ? compactMediaField(String(c.image), `/api/media/course/${encodeURIComponent(courseId)}`) : "/institute-logo-512.webp",
    updatedAt: c?.updatedAt || void 0
  };
}
function buildFallbackCatalogSnapshot() {
  if (cachedCatalogSnapshot && Date.now() - cachedCatalogAt < CATALOG_CACHE_TTL_MS) {
    return {
      ...cachedCatalogSnapshot,
      subAdminsResolved: Boolean(cachedCatalogSnapshot.subAdminsResolved)
    };
  }
  const localSnap = readLocalSnapshotSafe();
  const deletedIds = Array.isArray(localSnap?.deletedCourseIds) ? localSnap.deletedCourseIds.map(String) : [];
  const coursesSeeded = Boolean(localSnap?.coursesSeeded || Array.isArray(localSnap?.courses));
  const hiddenCourseIds = extractHiddenCourseIdsFromList(
    localSnap?.courses,
    Array.isArray(localSnap?.hiddenCourseIds) ? localSnap.hiddenCourseIds : []
  );
  const nextMediaReg = createEmptyMediaRegistry();
  registerSiteSettingsMediaAssets(nextMediaReg, localSnap?.siteSettings);
  let courses = [];
  if (Array.isArray(localSnap?.courses)) {
    for (const c of localSnap.courses) {
      registerCourseMediaAssets(nextMediaReg, c);
    }
    courses = localSnap.courses.filter((c) => c && c.id && !deletedIds.includes(c.id) && !isCourseMarkedHidden(c) && !hiddenCourseIds.includes(c.id)).map((c, idx) => normalizeServerCourseRecord(c, idx)).sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  }
  const rawSubs = Array.isArray(localSnap?.subAdmins) ? localSnap.subAdmins : [];
  for (const s of rawSubs) {
    registerSubAdminMediaAssets(nextMediaReg, s);
  }
  const subAdmins = rawSubs.map(sanitizePublicSubAdminRecord).filter(Boolean);
  const instructors = mergePublicInstructors(courses, subAdmins);
  const hasLocalSubAdmins = Boolean(localSnap && Array.isArray(localSnap.subAdmins) && localSnap.subAdmins.length > 0);
  cachedMediaRegistry = nextMediaReg;
  return {
    courses,
    instructors,
    subAdmins,
    subAdminsResolved: hasLocalSubAdmins,
    deletedCourseIds: deletedIds,
    hiddenCourseIds,
    coursesSeeded,
    siteSettings: compactSiteSettingsForPublic(localSnap?.siteSettings || null),
    paymentQr: compactPaymentQrForPublic(localSnap?.paymentQr || null),
    faqs: Array.isArray(localSnap?.faqs) ? localSnap.faqs : null,
    liveSessions: Array.isArray(localSnap?.liveSessions) ? localSnap.liveSessions : null,
    liveFetched: false,
    quotaCooldownActive: Date.now() < quotaBlockedUntil
  };
}
async function fetchJsonWithTimeout(url, init = {}, timeoutMs = 6500) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { ...init, signal: controller.signal, cache: "no-store" });
    if (res.status === 429) {
      quotaBlockedUntil = Date.now() + QUOTA_COOLDOWN_MS;
      return null;
    }
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}
async function fetchPublicCatalogSnapshot(opts = {}) {
  const forceFresh = Boolean(opts && opts.forceFresh);
  const now = Date.now();
  if (!forceFresh && cachedCatalogSnapshot && now - cachedCatalogAt < CATALOG_CACHE_TTL_MS) {
    return cachedCatalogSnapshot;
  }
  if (now < quotaBlockedUntil) {
    return cachedCatalogSnapshot || buildFallbackCatalogSnapshot();
  }
  if (!forceFresh && inflightCatalogPromise) {
    return inflightCatalogPromise;
  }
  const runFetchPromise = (async () => {
    const localSnap = readLocalSnapshotSafe();
    const nextMediaReg = createEmptyMediaRegistry();
    let deletedIds = Array.isArray(localSnap?.deletedCourseIds) ? localSnap.deletedCourseIds.map(String) : [];
    let hiddenIds = extractHiddenCourseIdsFromList(
      localSnap?.courses,
      Array.isArray(localSnap?.hiddenCourseIds) ? localSnap.hiddenCourseIds : []
    );
    let courses = [];
    for (const s of Array.isArray(localSnap?.subAdmins) ? localSnap.subAdmins : []) {
      registerSubAdminMediaAssets(nextMediaReg, s);
    }
    let subAdmins = Array.isArray(localSnap?.subAdmins) ? localSnap.subAdmins.map(sanitizePublicSubAdminRecord).filter(Boolean) : [];
    let coursesSeeded = Boolean(localSnap?.coursesSeeded || Array.isArray(localSnap?.courses));
    let rawSiteSettings = localSnap?.siteSettings || null;
    registerSiteSettingsMediaAssets(nextMediaReg, rawSiteSettings);
    let paymentQr = localSnap?.paymentQr || null;
    let faqs = Array.isArray(localSnap?.faqs) ? localSnap.faqs.slice(0, 50) : null;
    let liveSessions = Array.isArray(localSnap?.liveSessions) ? localSnap.liveSessions.map((s) => sanitizePublicLiveSession(s)).filter(Boolean).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0)).slice(0, 50) : null;
    let liveFetched = false;
    let coursesFetched = false;
    let subAdminsFetched = false;
    try {
      const baseUrl = `https://firestore.googleapis.com/v1/projects/${FIREBASE_PROJECT_ID}/databases/${FIREBASE_DATABASE_ID}/documents`;
      const [configJson, coursesJson, subAdminsJson, siteSettingsJson, paymentQrJson, faqsJson, liveSessionsJson] = await Promise.all([
        fetchJsonWithTimeout(`${baseUrl}/system/config`, {}, 6500),
        fetchJsonWithTimeout(`${baseUrl}:runQuery`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            structuredQuery: {
              from: [{ collectionId: "courses" }],
              limit: 100
            }
          })
        }, 1e4),
        fetchJsonWithTimeout(`${baseUrl}:runQuery`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            structuredQuery: {
              select: {
                fields: [
                  { fieldPath: "name" },
                  { fieldPath: "courseId" },
                  { fieldPath: "courseTitle" },
                  { fieldPath: "courseIds" },
                  { fieldPath: "courseTitles" },
                  { fieldPath: "avatarUrl" },
                  { fieldPath: "status" },
                  { fieldPath: "publicProfileId" },
                  { fieldPath: "updatedAt" },
                  { fieldPath: "createdAt" }
                ]
              },
              from: [{ collectionId: "sub_admin_profiles" }],
              where: {
                fieldFilter: {
                  field: { fieldPath: "status" },
                  op: "EQUAL",
                  value: { stringValue: "active" }
                }
              },
              limit: 100
            }
          })
        }, 8500),
        fetchJsonWithTimeout(`${baseUrl}/system/site_settings`, {}, 6500),
        fetchJsonWithTimeout(`${baseUrl}/system/payment_qr`, {}, 6500),
        fetchJsonWithTimeout(`${baseUrl}/system/faqs`, {}, 6500),
        fetchJsonWithTimeout(`${baseUrl}:runQuery`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            structuredQuery: {
              from: [{ collectionId: "live_sessions" }],
              limit: 50
            }
          })
        }, 8500)
      ]);
      let configUpdateMs = 0;
      if (configJson?.fields) {
        const cfg = fromFirestoreDoc2(configJson);
        coursesSeeded = Boolean(cfg.courses_seeded === true || coursesSeeded);
        if (Array.isArray(cfg.deletedCourseIds)) {
          deletedIds = cfg.deletedCourseIds.map(String);
        }
        const cfgMs = configJson?.updateTime ? Date.parse(String(configJson.updateTime)) : 0;
        if (Number.isFinite(cfgMs)) configUpdateMs = cfgMs;
      }
      const siteSettingsUpdateMs = siteSettingsJson?.updateTime ? Date.parse(String(siteSettingsJson.updateTime)) : 0;
      const isFreshSiteSync = Boolean(
        localSnap?.siteSettings && typeof localSnap.updatedAt === "number" && Date.now() - localSnap.updatedAt < 6e4 && (!Number.isFinite(siteSettingsUpdateMs) || siteSettingsUpdateMs <= localSnap.updatedAt)
      );
      if (!isFreshSiteSync && siteSettingsJson?.fields) {
        rawSiteSettings = fromFirestoreDoc2(siteSettingsJson);
        registerSiteSettingsMediaAssets(nextMediaReg, rawSiteSettings);
      }
      if (paymentQrJson?.fields) {
        paymentQr = fromFirestoreDoc2(paymentQrJson);
      }
      if (faqsJson?.fields) {
        const faqsDoc = fromFirestoreDoc2(faqsJson);
        if (Array.isArray(faqsDoc?.items)) {
          faqs = faqsDoc.items.slice(0, 50);
        }
      }
      if (Array.isArray(liveSessionsJson)) {
        const parsedLive = [];
        for (const row of liveSessionsJson) {
          if (!row?.document?.fields) continue;
          const d = fromFirestoreDoc2(row.document);
          const docId = String(row.document.name?.split("/").pop() || d.id || "");
          const clean = sanitizePublicLiveSession(d, docId);
          if (clean) parsedLive.push(clean);
        }
        liveSessions = parsedLive.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0)).slice(0, 50);
      }
      let maxFirestoreUpdateMs = configUpdateMs;
      if (Array.isArray(coursesJson)) {
        coursesFetched = true;
        const docList = coursesJson.map((row) => row?.document).filter((docItem) => Boolean(docItem?.fields));
        for (const docItem of docList) {
          const parsedMs = docItem?.updateTime ? Date.parse(String(docItem.updateTime)) : 0;
          if (Number.isFinite(parsedMs) && parsedMs > maxFirestoreUpdateMs) {
            maxFirestoreUpdateMs = parsedMs;
          }
        }
        const isFreshLocalSync = Boolean(
          localSnap && typeof localSnap.updatedAt === "number" && Date.now() - localSnap.updatedAt < 6e4 && (maxFirestoreUpdateMs === 0 || maxFirestoreUpdateMs <= localSnap.updatedAt)
        );
        const localCoursesAuthoritative = Boolean(
          isFreshLocalSync && Array.isArray(localSnap.courses) && localSnap.coursesSeeded === true
        );
        if (localCoursesAuthoritative) {
          hiddenIds = extractHiddenCourseIdsFromList(
            localSnap.courses,
            Array.isArray(localSnap.hiddenCourseIds) ? localSnap.hiddenCourseIds : []
          );
          for (const c of localSnap.courses) {
            registerCourseMediaAssets(nextMediaReg, c);
          }
          courses = localSnap.courses.filter(
            (c) => c && c.id && !deletedIds.includes(c.id) && !isCourseMarkedHidden(c) && !hiddenIds.includes(c.id)
          ).map((c, idx) => normalizeServerCourseRecord(c, idx)).sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
          coursesSeeded = true;
        } else if (docList.length > 0) {
          const liveCourses = [];
          const liveHiddenIds = /* @__PURE__ */ new Set();
          for (const docItem of docList) {
            const d = fromFirestoreDoc2(docItem);
            const docId = String(docItem?.name?.split("/").pop() || d.id || "");
            if (!docId || deletedIds.includes(docId)) continue;
            registerCourseMediaAssets(nextMediaReg, d, docId);
            if (isCourseMarkedHidden(d)) {
              liveHiddenIds.add(docId);
              continue;
            }
            liveCourses.push(normalizeServerCourseRecord({ ...d, id: docId, updatedAt: d.updatedAt || docItem.updateTime }));
          }
          hiddenIds = Array.from(liveHiddenIds);
          courses = liveCourses.sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
          coursesSeeded = true;
        } else if (coursesSeeded) {
          courses = [];
          hiddenIds = [];
        }
      } else if (Array.isArray(localSnap?.courses)) {
        for (const c of localSnap.courses) {
          registerCourseMediaAssets(nextMediaReg, c);
        }
        courses = localSnap.courses.filter((c) => c && c.id && !deletedIds.includes(c.id) && !isCourseMarkedHidden(c) && !hiddenIds.includes(c.id)).map((c, idx) => normalizeServerCourseRecord(c, idx)).sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
      }
      if (Array.isArray(subAdminsJson)) {
        subAdminsFetched = true;
        let maxSubUpdateMs = 0;
        for (const row of subAdminsJson) {
          const parsedMs = row?.document?.updateTime ? Date.parse(String(row.document.updateTime)) : 0;
          if (Number.isFinite(parsedMs) && parsedMs > maxSubUpdateMs) {
            maxSubUpdateMs = parsedMs;
          }
        }
        const isFreshSubSync = Boolean(
          Array.isArray(localSnap?.subAdmins) && localSnap.subAdmins.length > 0 && typeof localSnap?.updatedAt === "number" && Date.now() - localSnap.updatedAt < 6e4 && (maxSubUpdateMs === 0 || maxSubUpdateMs <= localSnap.updatedAt)
        );
        if (!isFreshSubSync) {
          const liveSubs = [];
          for (const row of subAdminsJson) {
            if (!row?.document?.fields) continue;
            const d = fromFirestoreDoc2(row.document);
            if (d.status !== "active" || !d.name) continue;
            const rawDocId = String(row.document.name?.split("/").pop() || "").trim();
            const safePublicId = String(
              d.publicProfileId || (rawDocId.startsWith("subprof_") ? rawDocId : deriveServerSubAdminProfileId(rawDocId)) || slugifyText(d.name)
            );
            const subRecord = {
              id: safePublicId,
              publicProfileId: safePublicId,
              name: String(d.name).trim(),
              courseId: String(d.courseId || ""),
              courseTitle: String(d.courseTitle || ""),
              courseIds: Array.isArray(d.courseIds) ? d.courseIds.map(String).filter(Boolean) : [],
              courseTitles: Array.isArray(d.courseTitles) ? d.courseTitles.map(String).filter(Boolean) : [],
              avatarUrl: d.avatarUrl ? String(d.avatarUrl) : void 0,
              status: "active",
              createdAt: typeof d.createdAt === "number" ? d.createdAt : 0,
              updatedAt: typeof d.updatedAt === "number" ? d.updatedAt : 0
            };
            registerSubAdminMediaAssets(nextMediaReg, subRecord);
            liveSubs.push(sanitizePublicSubAdminRecord(subRecord));
          }
          const filteredLiveSubs = liveSubs.filter(Boolean).sort((a, b) => (b.updatedAt || b.createdAt || 0) - (a.updatedAt || a.createdAt || 0));
          if (filteredLiveSubs.length > 0) {
            subAdmins = filteredLiveSubs;
          } else if (subAdmins.length === 0) {
            const privSubs = readPrivateSubAdminsPublicFallbackSafe();
            if (privSubs.length > 0) {
              for (const ps of privSubs) registerSubAdminMediaAssets(nextMediaReg, ps);
              subAdmins = privSubs;
            }
          }
        }
      }
      liveFetched = coursesFetched && subAdminsFetched;
    } catch {
    }
    if (!liveFetched && localSnap && !coursesFetched && Array.isArray(localSnap.courses)) {
      hiddenIds = extractHiddenCourseIdsFromList(
        localSnap.courses,
        Array.isArray(localSnap.hiddenCourseIds) ? localSnap.hiddenCourseIds : []
      );
      for (const c of localSnap.courses) {
        registerCourseMediaAssets(nextMediaReg, c);
      }
      courses = localSnap.courses.filter((c) => c && c.id && !deletedIds.includes(c.id) && !isCourseMarkedHidden(c) && !hiddenIds.includes(c.id)).map((c, idx) => normalizeServerCourseRecord(c, idx)).sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
    }
    cachedMediaRegistry = nextMediaReg;
    const subAdminsResolved = Boolean(
      subAdminsFetched || Array.isArray(localSnap?.subAdmins) && localSnap.subAdmins.length > 0
    );
    const instructors = mergePublicInstructors(courses, subAdmins);
    const snapshot = {
      courses,
      instructors,
      subAdmins,
      subAdminsResolved,
      deletedCourseIds: deletedIds,
      hiddenCourseIds: hiddenIds,
      coursesSeeded,
      siteSettings: compactSiteSettingsForPublic(rawSiteSettings),
      paymentQr: compactPaymentQrForPublic(paymentQr),
      faqs,
      liveSessions,
      liveFetched,
      quotaCooldownActive: Date.now() < quotaBlockedUntil
    };
    if (liveFetched) {
      cachedCatalogSnapshot = snapshot;
      cachedCatalogAt = Date.now();
    }
    return snapshot;
  })();
  if (!forceFresh) {
    inflightCatalogPromise = runFetchPromise;
  }
  try {
    return await runFetchPromise;
  } finally {
    if (!forceFresh) {
      inflightCatalogPromise = null;
    }
  }
}
function buildSitemapXmlFromCatalog(origin, courses, instructors) {
  const today = (/* @__PURE__ */ new Date()).toISOString().slice(0, 10);
  const specs = [
    { cleanPath: "/", lastmod: today, changefreq: "daily", priority: "1.0" },
    { cleanPath: "/courses", lastmod: today, changefreq: "daily", priority: "0.95" },
    { cleanPath: "/about-us", lastmod: today, changefreq: "monthly", priority: "0.85" },
    { cleanPath: "/learn", lastmod: today, changefreq: "monthly", priority: "0.85" },
    { cleanPath: "/instructors", lastmod: today, changefreq: "weekly", priority: "0.85" }
  ];
  const seenCourseSlugs = /* @__PURE__ */ new Set();
  for (const course of courses || []) {
    const slug = getCourseSlug(course);
    if (!slug || seenCourseSlugs.has(slug)) continue;
    seenCourseSlugs.add(slug);
    specs.push({
      cleanPath: `/courses/${slug}`,
      lastmod: toIsoDateStr(course.updatedAt, today),
      changefreq: "weekly",
      priority: "0.9"
    });
  }
  const seenInstructorSlugs = /* @__PURE__ */ new Set();
  for (const inst of instructors || []) {
    if (!inst?.slug || seenInstructorSlugs.has(inst.slug)) continue;
    seenInstructorSlugs.add(inst.slug);
    specs.push({
      cleanPath: `/instructors/${inst.slug}`,
      lastmod: today,
      changefreq: "monthly",
      priority: "0.75"
    });
  }
  specs.push(
    { cleanPath: "/privacy-policy", lastmod: "2026-01-01", changefreq: "yearly", priority: "0.7" },
    { cleanPath: "/terms", lastmod: "2026-01-01", changefreq: "yearly", priority: "0.5" }
  );
  const urlNodes = [];
  for (const spec of specs) {
    const alternatesXml = [
      ...SUPPORTED_LOCALES.map((loc) => {
        const href = `${origin}${buildLocalizedPath(spec.cleanPath, loc)}`;
        return `    <xhtml:link rel="alternate" hreflang="${loc}" href="${escapeXml(href)}" />`;
      }),
      `    <xhtml:link rel="alternate" hreflang="x-default" href="${escapeXml(
        `${origin}${buildLocalizedPath(spec.cleanPath, "en")}`
      )}" />`
    ].join("\n");
    const matchedCourse = spec.cleanPath.startsWith("/courses/") ? (courses || []).find((c) => `/courses/${getCourseSlug(c)}` === spec.cleanPath) : null;
    const imageXml = matchedCourse?.image ? `
    <image:image>
      <image:loc>${escapeXml(resolveAbsImg(matchedCourse.image, origin, `/api/media/course/${encodeURIComponent(matchedCourse.id)}`))}</image:loc>
      <image:title>${escapeXml(matchedCourse.title)}</image:title>
    </image:image>` : spec.cleanPath === "/" ? `
    <image:image>
      <image:loc>${escapeXml(`${origin}/institute-logo.png`)}</image:loc>
      <image:title>HamroLms \u2013 Online Learning &amp; Digital Skill Courses</image:title>
    </image:image>` : "";
    for (const loc of SUPPORTED_LOCALES) {
      const fullLoc = `${origin}${buildLocalizedPath(spec.cleanPath, loc)}`;
      urlNodes.push(
        `  <url>
    <loc>${escapeXml(fullLoc)}</loc>
    <lastmod>${escapeXml(spec.lastmod)}</lastmod>
    <changefreq>${spec.changefreq}</changefreq>
    <priority>${loc === "en" ? spec.priority : (Number(spec.priority) * 0.9).toFixed(2)}</priority>
${alternatesXml}${imageXml}
  </url>`
      );
    }
  }
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"
        xmlns:xhtml="http://www.w3.org/1999/xhtml"
        xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">
${urlNodes.join("\n")}
</urlset>
`;
}
async function generateSitemapXml(origin = DEFAULT_PUBLIC_ORIGIN) {
  try {
    const { courses, coursesSeeded, instructors } = await fetchPublicCatalogSnapshot();
    const seoCourses = courses.length > 0 || coursesSeeded ? courses : SEED_COURSES;
    return buildSitemapXmlFromCatalog(origin, seoCourses, instructors);
  } catch {
    return buildSitemapXmlFromCatalog(origin, SEED_COURSES, CORE_INSTRUCTORS);
  }
}
function generateRobotsTxt(origin = DEFAULT_PUBLIC_ORIGIN) {
  const safeOrigin = String(origin || DEFAULT_PUBLIC_ORIGIN).replace(/\/+$/, "");
  const privateDisallows = [
    "Disallow: /api/",
    "Disallow: /admin",
    "Disallow: /classroom",
    "Disallow: /account",
    "Disallow: /enroll",
    "Disallow: /live",
    "Disallow: /ask",
    "Disallow: /delete-account"
  ];
  const aiCrawlers = [
    "GPTBot",
    "OAI-SearchBot",
    "ChatGPT-User",
    "PerplexityBot",
    "ClaudeBot",
    "anthropic-ai",
    "Google-Extended",
    "Applebot-Extended"
  ];
  return [
    "User-agent: *",
    "Allow: /",
    ...privateDisallows,
    "",
    ...aiCrawlers.flatMap((bot) => [
      `User-agent: ${bot}`,
      "Allow: /",
      "Allow: /llms.txt",
      "Allow: /llms-full.txt",
      ...privateDisallows,
      ""
    ]),
    `Sitemap: ${safeOrigin}/sitemap.xml`,
    `# LLMs Context: ${safeOrigin}/llms.txt`,
    `# Full LLMs Context: ${safeOrigin}/llms-full.txt`,
    ""
  ].join("\n");
}
function buildLlmsTxtFromCatalog(origin, courses, instructors, isFull = false) {
  const safeOrigin = String(origin || DEFAULT_PUBLIC_ORIGIN).replace(/\/+$/, "");
  const safeCourses = Array.isArray(courses) ? courses : SEED_COURSES;
  const safeInstructors = Array.isArray(instructors) && instructors.length > 0 ? instructors : CORE_INSTRUCTORS;
  const lines = [
    "# HamroLms",
    "",
    "> HamroLms (also known as Hamro LMS) is an online learning management system in Nepal offering practical digital skill courses in AI tools, prompt engineering, video editing, graphic design, YouTube growth, and web development, taught in English by verified instructors with structured video modules, downloadable PDF notes, and certificates.",
    "",
    "## Platform Facts",
    `- Official Website: ${safeOrigin}/`,
    `- Course Catalog: ${safeOrigin}/courses`,
    `- Instructors Directory: ${safeOrigin}/instructors`,
    `- About Us: ${safeOrigin}/about-us`,
    `- Learning Pathway: ${safeOrigin}/learn`,
    `- Privacy Policy: ${safeOrigin}/privacy-policy`,
    `- Terms of Use: ${safeOrigin}/terms`,
    "- Primary Language: English",
    "- Support Email: support.hamrolms@gmail.com",
    "- Region Served: Nepal and global online learners",
    "- Format: Self-paced HD video chapters, downloadable PDF notes, live workshops (course-dependent), and digital certificates of completion",
    "",
    "## Online Courses"
  ];
  for (const c of safeCourses) {
    const cUrl = `${safeOrigin}/courses/${getCourseSlug(c)}`;
    const priceLabel = c.isFree || c.amount === 0 ? "Free" : c.price || "Paid";
    const resolvedInst = resolveServerCourseInstructor(c, safeInstructors);
    const instName = resolvedInst?.name || c.instructorName;
    const instLabel = instName ? ` | Instructor: ${instName}` : "";
    const desc = c.overview || c.seoDescription || `Structured online course covering ${c.category || "digital skills"}.`;
    lines.push(`- [${c.title}](${cUrl}) (${priceLabel}${instLabel}): ${desc}`);
    if (isFull && Array.isArray(c.learn) && c.learn.length > 0) {
      lines.push(`  - Key Skills Covered: ${c.learn.join("; ")}`);
    }
  }
  lines.push("", "## Verified Instructors");
  for (const inst of safeInstructors) {
    const instUrl = `${safeOrigin}/instructors/${inst.slug}`;
    lines.push(`- [${inst.name}](${instUrl}) \u2013 ${inst.role}: ${inst.bio}`);
    if (isFull && Array.isArray(inst.expertise) && inst.expertise.length > 0) {
      lines.push(`  - Expertise: ${inst.expertise.join(", ")}`);
    }
  }
  if (isFull) {
    lines.push(
      "",
      "## Frequently Asked Questions",
      "- What is HamroLms? HamroLms is an online learning platform in Nepal designed for students, creators, and professionals seeking practical digital skills in AI tools, video production, and web development.",
      "- How do students enroll in HamroLms courses? Students choose a course from the catalog, complete enrollment (free or via QR/eSewa payment), and activate their access key in the student portal to unlock HD video lessons and study notes.",
      "- Do HamroLms courses include certificates? Eligible self-paced courses include a verifiable Certificate of Completion once enrolled."
    );
  }
  lines.push("", `Sitemap: ${safeOrigin}/sitemap.xml`, "");
  return lines.join("\n");
}
async function generateLlmsDocument(origin = DEFAULT_PUBLIC_ORIGIN, isFull = false) {
  try {
    const { courses, coursesSeeded, instructors } = await fetchPublicCatalogSnapshot();
    const seoCourses = courses.length > 0 || coursesSeeded ? courses : SEED_COURSES;
    return buildLlmsTxtFromCatalog(origin, seoCourses, instructors, isFull);
  } catch {
    return buildLlmsTxtFromCatalog(origin, SEED_COURSES, CORE_INSTRUCTORS, isFull);
  }
}
function resolveAbsImg(img, origin, fallbackPath = "/institute-logo-512.webp") {
  const cleanOrigin = String(origin || DEFAULT_PUBLIC_ORIGIN).replace(/\/+$/, "");
  const raw = String(img || "").trim();
  if (!raw || /^data:/i.test(raw)) return `${cleanOrigin}${fallbackPath}`;
  if (/^https?:\/\//i.test(raw)) return raw;
  return `${cleanOrigin}${raw.startsWith("/") ? raw : `/${raw}`}`;
}

// server/seoRoutes.ts
function resolvePublicOrigin2(req) {
  return resolvePublicOrigin(req);
}
async function generateSitemapXml2(origin) {
  return generateSitemapXml(origin);
}
function generateRobotsTxt2(origin) {
  return generateRobotsTxt(origin);
}
function mountSeoRoutes(app2) {
  app2.get("/sitemap.xml", async (req, res) => {
    try {
      const origin = resolvePublicOrigin2(req);
      const xml = await generateSitemapXml2(origin);
      res.setHeader("Content-Type", "application/xml; charset=utf-8");
      res.setHeader("Cache-Control", "public, max-age=1800, s-maxage=3600, stale-while-revalidate=86400");
      res.status(200).send(xml);
    } catch {
      const fallbackOrigin = resolvePublicOrigin2(req);
      const xml = await generateSitemapXml2(fallbackOrigin);
      res.setHeader("Content-Type", "application/xml; charset=utf-8");
      res.status(200).send(xml);
    }
  });
  app2.get("/robots.txt", (req, res) => {
    const origin = resolvePublicOrigin2(req);
    res.setHeader("Content-Type", "text/plain; charset=utf-8");
    res.setHeader("Cache-Control", "public, max-age=3600");
    res.status(200).send(generateRobotsTxt2(origin));
  });
  app2.get(["/llms.txt", "/llms-full.txt"], async (req, res) => {
    const origin = resolvePublicOrigin2(req);
    const isFull = req.path.includes("llms-full.txt");
    const txt = await generateLlmsDocument(origin, isFull);
    res.setHeader("Content-Type", "text/plain; charset=utf-8");
    res.setHeader("Cache-Control", "public, max-age=1800, s-maxage=3600, stale-while-revalidate=86400");
    res.status(200).send(txt);
  });
}

// server/coreApiRoutes.ts
function getServerFirestoreForReq(req) {
  const adminDb = getAdminDb();
  if (adminDb) return adminDb;
  const authHeader = req.headers.authorization || "";
  const idToken = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
  return createRestFirestore(idToken || void 0);
}
function normalizeAdminSecret(raw) {
  return String(raw || "").trim().replace(/[–—]/g, "-").replace(/\s*-\s*/g, "-").replace(/["'“”‘’]/g, "").toUpperCase();
}
function sha256TimingEqual(expectedHex, actualInput) {
  try {
    const a = Buffer.from(expectedHex.toLowerCase(), "utf8");
    const b = Buffer.from(
      crypto5.createHash("sha256").update(actualInput).digest("hex").toLowerCase(),
      "utf8"
    );
    return a.length === b.length && crypto5.timingSafeEqual(a, b);
  } catch {
    return false;
  }
}
function deriveServerSubAdminProfileId2(code) {
  const clean = String(code || "").trim().toUpperCase();
  if (!clean) return "";
  let h1 = 2166136261;
  let h2 = 2654435769;
  const input = `HAMROLMS_PUBLIC_SUBADMIN_PROFILE_2026:${clean}`;
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 16777619);
    h2 ^= ch + (i + 1) * 31;
    h2 = Math.imul(h2, 2246822507);
  }
  const p1 = (h1 >>> 0).toString(16).padStart(8, "0");
  const p2 = (h2 >>> 0).toString(16).padStart(8, "0");
  return `subprof_${p1}${p2}`;
}
function toSanitizedPublicSubAdmin(item) {
  if (!item || item.status !== "active" || !item.name) return null;
  const courseIds = Array.isArray(item.courseIds) ? item.courseIds.map(String).filter(Boolean) : item.courseId ? [String(item.courseId)] : [];
  const courseTitles = Array.isArray(item.courseTitles) ? item.courseTitles.map(String).filter(Boolean) : item.courseTitle ? [String(item.courseTitle)] : [];
  const rawId = String(item.id || "").trim();
  const safeId = String(
    item.publicProfileId || (rawId.startsWith("subprof_") ? rawId : deriveServerSubAdminProfileId2(item.code || rawId || item.name)) || rawId
  );
  return {
    id: safeId,
    publicProfileId: safeId,
    name: String(item.name).trim(),
    courseId: String(item.courseId || courseIds[0] || ""),
    courseTitle: String(item.courseTitle || courseTitles[0] || ""),
    courseIds,
    courseTitles,
    ...item.avatarUrl ? { avatarUrl: String(item.avatarUrl) } : {},
    status: "active"
  };
}
function mountSharedApiMiddlewareAndRoutes(app2) {
  app2.use(securityHeadersMiddleware);
  app2.use("/api", async (_req, _res, next) => {
    await ensureFirebaseAdminReady().catch(() => null);
    next();
  });
  mountSeoRoutes(app2);
  app2.post("/api/local-catalog/sync", express2.json({ limit: "4mb" }), async (req, res) => {
    try {
      const db = getServerFirestoreForReq(req);
      const adminCtx = await verifyAdminIdentity(req, db, getAdminAuth());
      if (!adminCtx) {
        return res.status(403).json({ error: "Forbidden: verified Main Admin or Sub-Admin required." });
      }
      const body = req.body || {};
      const existing = readLocalCatalogSnapshot() || {};
      if (adminCtx.role === "sub_admin") {
        if (body.subAdminRecords !== void 0 || body.subAdmins !== void 0 || body.siteSettings !== void 0 || body.paymentQr !== void 0 || body.faqs !== void 0 || body.deletedCourseIds !== void 0 || body.coursesSeeded !== void 0) {
          return res.status(403).json({ error: "Forbidden: Main Admin only fields cannot be modified by Sub-Admin." });
        }
        const allowedIds = new Set(
          (adminCtx.assignedCourseIds && adminCtx.assignedCourseIds.length > 0 ? adminCtx.assignedCourseIds : adminCtx.assignedCourseId ? [adminCtx.assignedCourseId] : []).filter(Boolean)
        );
        const patch2 = {};
        let didAllowedMutation = false;
        if (Array.isArray(body.courses)) {
          const incomingAllowed = body.courses.filter((c) => c && c.id && allowedIds.has(String(c.id)));
          if (body.courses.length > 0 && incomingAllowed.length === 0) {
            return res.status(403).json({ error: "Forbidden: Course is not assigned to this Sub-Admin." });
          }
          const existingCourses = Array.isArray(existing.courses) ? [...existing.courses] : [];
          for (const updated of incomingAllowed) {
            const idx = existingCourses.findIndex((c) => c && c.id === updated.id);
            if (idx >= 0) {
              const prevCourse = existingCourses[idx];
              existingCourses[idx] = {
                ...prevCourse,
                ...updated,
                price: prevCourse.price,
                amount: prevCourse.amount,
                isFree: prevCourse.isFree,
                includeLive: prevCourse.includeLive,
                includeCertificate: prevCourse.includeCertificate,
                isHidden: prevCourse.isHidden
              };
            } else {
              existingCourses.push(updated);
            }
          }
          patch2.courses = existingCourses;
          didAllowedMutation = true;
        }
        if (Array.isArray(body.liveSessions)) {
          const incomingLive = body.liveSessions.filter(
            (s) => s && s.id && s.courseId && allowedIds.has(String(s.courseId))
          );
          if (body.liveSessions.length > 0 && incomingLive.length === 0) {
            return res.status(403).json({ error: "Forbidden: Live session course is not assigned to this Sub-Admin." });
          }
          const existingLive = Array.isArray(existing.liveSessions) ? existing.liveSessions.filter((s) => s && !allowedIds.has(String(s.courseId))) : [];
          patch2.liveSessions = [...incomingLive, ...existingLive];
          didAllowedMutation = true;
        }
        if (body.selfAvatarUpdate && typeof body.selfAvatarUpdate.avatarUrl === "string" && adminCtx.subAdminCode) {
          const cleanAvatar = body.selfAvatarUpdate.avatarUrl.trim();
          const privateSubs = readPrivateSubAdminsCache().map(
            (s) => s.code === adminCtx.subAdminCode ? { ...s, avatarUrl: cleanAvatar, updatedAt: Date.now() } : s
          );
          writePrivateSubAdminsCache(privateSubs);
          const selfProfileId = deriveServerSubAdminProfileId2(adminCtx.subAdminCode);
          const existingSubs = Array.isArray(existing.subAdmins) ? [...existing.subAdmins] : [];
          patch2.subAdmins = existingSubs.map(
            (s) => s && (s.id === selfProfileId || s.name === adminCtx.name) ? { ...s, avatarUrl: cleanAvatar } : s
          );
          didAllowedMutation = true;
        }
        if (body.courseContents && typeof body.courseContents === "object") {
          const entries = Object.entries(body.courseContents);
          const adminDb = getAdminDb();
          for (const [cid, contentVal] of entries) {
            if (!allowedIds.has(String(cid))) {
              return res.status(403).json({ error: "Forbidden: Course content outside Sub-Admin scope." });
            }
            const savedContent = writePrivateCourseContent(String(cid), contentVal || {});
            if (adminDb) {
              await adminDb.collection("course_contents").doc(String(cid)).set(savedContent, { merge: true }).catch(() => {
              });
            }
          }
          didAllowedMutation = true;
        }
        if (body.liveSessionSecrets && typeof body.liveSessionSecrets === "object") {
          for (const [sid, secVal] of Object.entries(body.liveSessionSecrets)) {
            const cId = String(secVal?.courseId || "").trim();
            if (!cId || !allowedIds.has(cId)) {
              return res.status(403).json({ error: "Forbidden: Live session secret outside Sub-Admin scope." });
            }
            if (secVal?.encryptedZoomLink) {
              writePrivateLiveSecret({
                sessionId: String(sid),
                courseId: cId,
                encryptedZoomLink: String(secVal.encryptedZoomLink)
              });
            }
          }
          didAllowedMutation = true;
        }
        if (!didAllowedMutation) {
          return res.status(403).json({ error: "Forbidden: No permitted Sub-Admin changes provided." });
        }
        const saved2 = writeLocalCatalogSnapshot(patch2);
        invalidateCatalogCache();
        res.setHeader("Cache-Control", "no-store");
        return res.json({ ok: true, updatedAt: saved2.updatedAt });
      }
      const prevByCourseId = new Map(
        (Array.isArray(existing.courses) ? existing.courses : []).filter((c) => c && c.id).map((c) => [String(c.id), c])
      );
      const isProxyUrl = (u) => typeof u === "string" && u.startsWith("/api/media/");
      const patch = {};
      if (Array.isArray(body.courses)) {
        patch.courses = body.courses.map((c) => {
          if (!c || !c.id) return c;
          const prev = prevByCourseId.get(String(c.id));
          if (!prev) return c;
          const next = { ...c };
          if (isProxyUrl(next.image) && prev.image && !isProxyUrl(prev.image)) {
            next.image = prev.image;
          }
          if (next.paymentConfig && isProxyUrl(next.paymentConfig.qrImageUrl) && prev.paymentConfig?.qrImageUrl && !isProxyUrl(prev.paymentConfig.qrImageUrl)) {
            next.paymentConfig = { ...next.paymentConfig, qrImageUrl: prev.paymentConfig.qrImageUrl };
          }
          return next;
        });
        patch.hiddenCourseIds = patch.courses.filter((c) => c && c.id && (c.isHidden === true || String(c.isHidden || "").toLowerCase() === "true")).map((c) => String(c.id));
        if (typeof body.coursesSeeded !== "boolean") {
          patch.coursesSeeded = true;
        }
      }
      if (Array.isArray(body.hiddenCourseIds)) {
        patch.hiddenCourseIds = Array.from(new Set(body.hiddenCourseIds.map(String).filter(Boolean)));
      }
      if (Array.isArray(body.subAdmins)) {
        patch.subAdmins = body.subAdmins.map(toSanitizedPublicSubAdmin).filter(Boolean);
      }
      if (Array.isArray(body.subAdminRecords)) {
        const privateRecords = body.subAdminRecords.filter((r) => r && r.code && r.name).map((r) => ({
          id: String(r.id || r.code),
          code: String(r.code).trim().toUpperCase(),
          name: String(r.name).trim(),
          courseId: String(r.courseId || ""),
          courseTitle: r.courseTitle ? String(r.courseTitle) : void 0,
          courseIds: Array.isArray(r.courseIds) ? r.courseIds.map(String).filter(Boolean) : [],
          courseTitles: Array.isArray(r.courseTitles) ? r.courseTitles.map(String).filter(Boolean) : [],
          avatarUrl: r.avatarUrl ? String(r.avatarUrl) : void 0,
          status: r.status === "disabled" ? "disabled" : "active",
          activeDeviceId: r.activeDeviceId ? String(r.activeDeviceId) : void 0,
          publicProfileId: r.publicProfileId ? String(r.publicProfileId) : deriveServerSubAdminProfileId2(String(r.code)),
          updatedAt: typeof r.updatedAt === "number" ? r.updatedAt : Date.now()
        }));
        writePrivateSubAdminsCache(privateRecords);
        if (!patch.subAdmins) {
          patch.subAdmins = privateRecords.map(toSanitizedPublicSubAdmin).filter(Boolean);
        }
      }
      if (body.siteSettings !== void 0) {
        const prevSite = existing.siteSettings || {};
        const nextSite = { ...body.siteSettings || {} };
        for (const key of ["instituteLogoUrl", "certificateLogoUrl", "certificateCeoSignatureUrl", "certificateDirectorSignatureUrl", "certificateStampUrl"]) {
          if (isProxyUrl(nextSite[key]) && prevSite[key] && !isProxyUrl(prevSite[key])) {
            nextSite[key] = prevSite[key];
          }
        }
        patch.siteSettings = nextSite;
      }
      if (body.paymentQr !== void 0) {
        patch.paymentQr = body.paymentQr;
      }
      if (Array.isArray(body.faqs)) {
        patch.faqs = body.faqs;
      }
      if (Array.isArray(body.liveSessions)) {
        patch.liveSessions = body.liveSessions;
      }
      if (Array.isArray(body.deletedCourseIds)) {
        patch.deletedCourseIds = body.deletedCourseIds.map(String);
      }
      if (typeof body.coursesSeeded === "boolean") {
        patch.coursesSeeded = body.coursesSeeded;
      }
      if (body.courseContents && typeof body.courseContents === "object") {
        const adminDb = getAdminDb();
        for (const [cid, contentVal] of Object.entries(body.courseContents)) {
          if (!cid) continue;
          const savedContent = writePrivateCourseContent(String(cid), contentVal || {});
          if (adminDb) {
            await adminDb.collection("course_contents").doc(String(cid)).set(savedContent, { merge: true }).catch(() => {
            });
          }
        }
      }
      if (body.liveSessionSecrets && typeof body.liveSessionSecrets === "object") {
        for (const [sid, secVal] of Object.entries(body.liveSessionSecrets)) {
          if (sid && secVal?.encryptedZoomLink) {
            writePrivateLiveSecret({
              sessionId: String(sid),
              courseId: String(secVal.courseId || ""),
              encryptedZoomLink: String(secVal.encryptedZoomLink)
            });
          }
        }
      }
      const saved = writeLocalCatalogSnapshot(patch);
      invalidateCatalogCache();
      res.setHeader("Cache-Control", "no-store");
      return res.json({ ok: true, updatedAt: saved.updatedAt });
    } catch (err) {
      console.error("Local catalog sync error:", err);
      return res.status(500).json({ error: "Unable to sync local catalog snapshot" });
    }
  });
  app2.use(express2.json({ limit: "150kb" }));
  const liveEncryptLimiter = createRateLimiter({
    windowMs: 6e4,
    maxRequests: 30,
    keyPrefix: "live-encrypt"
  });
  const liveJoinLimiter = createRateLimiter({
    windowMs: 6e4,
    maxRequests: 45,
    keyPrefix: "live-join"
  });
  const authLimiter = createRateLimiter({
    windowMs: 6e4,
    maxRequests: 20,
    keyPrefix: "admin-auth"
  });
  const chatLimiter = createRateLimiter({
    windowMs: 6e4,
    maxRequests: 25,
    keyPrefix: "ai-chat"
  });
  app2.get(["/api", "/api/health"], (_req, res) => {
    res.json({ status: "ok", timestamp: Date.now() });
  });
  const SAFE_IMAGE_SUBTYPES = {
    png: "image/png",
    jpeg: "image/jpeg",
    jpg: "image/jpeg",
    webp: "image/webp",
    gif: "image/gif",
    avif: "image/avif"
  };
  const sendMediaAssetOrFallback = (res, rawAsset, fallbackPath) => {
    const clean = String(rawAsset || "").trim();
    if (!clean || clean.startsWith("/api/media/")) {
      return res.redirect(302, fallbackPath);
    }
    const dataMatch = /^data:image\/([a-zA-Z0-9+.-]+);base64,([A-Za-z0-9+/=\s]+)$/i.exec(clean);
    if (dataMatch) {
      const subtype = dataMatch[1].toLowerCase();
      const contentType = SAFE_IMAGE_SUBTYPES[subtype];
      if (!contentType) {
        return res.redirect(302, fallbackPath);
      }
      const buffer = Buffer.from(dataMatch[2].replace(/\s+/g, ""), "base64");
      res.setHeader("Content-Type", contentType);
      res.setHeader("Cache-Control", "public, max-age=300, s-maxage=3600, stale-while-revalidate=86400");
      res.setHeader("X-Content-Type-Options", "nosniff");
      return res.status(200).send(buffer);
    }
    if (/^https?:\/\//i.test(clean) || clean.startsWith("/") && !clean.startsWith("//")) {
      res.setHeader("Cache-Control", "public, max-age=300, s-maxage=3600, stale-while-revalidate=86400");
      return res.redirect(302, clean);
    }
    return res.redirect(302, fallbackPath);
  };
  const safeDecodeParam = (raw) => {
    const str = String(raw || "").trim();
    try {
      return decodeURIComponent(str);
    } catch {
      return str;
    }
  };
  app2.get("/api/media/logo", async (_req, res) => {
    try {
      const raw = await resolvePublicMediaAsset("logo");
      return sendMediaAssetOrFallback(res, raw, "/logo.webp");
    } catch {
      return res.redirect(302, "/logo.webp");
    }
  });
  app2.get("/api/media/site-cert/:field", async (req, res) => {
    try {
      const field = safeDecodeParam(req.params.field);
      const raw = await resolvePublicMediaAsset("site-cert", field);
      return sendMediaAssetOrFallback(res, raw, "/logo.webp");
    } catch {
      return res.redirect(302, "/logo.webp");
    }
  });
  app2.get("/api/media/course/:courseId", async (req, res) => {
    try {
      const courseId = safeDecodeParam(req.params.courseId);
      const raw = await resolvePublicMediaAsset("course", courseId);
      return sendMediaAssetOrFallback(res, raw, "/institute-logo-512.webp");
    } catch {
      return res.redirect(302, "/institute-logo-512.webp");
    }
  });
  app2.get("/api/media/course-qr/:courseId", async (req, res) => {
    try {
      const courseId = safeDecodeParam(req.params.courseId);
      const raw = await resolvePublicMediaAsset("course-qr", courseId);
      if (!raw) {
        return res.status(404).end();
      }
      return sendMediaAssetOrFallback(res, raw, "/institute-logo-512.webp");
    } catch {
      return res.status(404).end();
    }
  });
  app2.get("/api/media/subadmin/:subAdminId", async (req, res) => {
    try {
      const subAdminId = safeDecodeParam(req.params.subAdminId);
      const raw = await resolvePublicMediaAsset("subadmin", subAdminId);
      return sendMediaAssetOrFallback(res, raw, "/institute-logo-512.webp");
    } catch {
      return res.redirect(302, "/institute-logo-512.webp");
    }
  });
  app2.get("/api/public-catalog", async (req, res) => {
    try {
      const forceFresh = String(req.query?.fresh || "") === "1";
      const [catalog, localSnap] = await Promise.all([
        fetchPublicCatalogSnapshot({ forceFresh }),
        Promise.resolve(readLocalCatalogSnapshot())
      ]);
      const publicSubAdmins = (catalog.subAdmins || []).map(toSanitizedPublicSubAdmin).filter(Boolean);
      if (forceFresh) {
        res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
      } else if (catalog.liveFetched && !catalog.quotaCooldownActive) {
        res.setHeader("Cache-Control", "public, max-age=30, s-maxage=120, stale-while-revalidate=600");
        res.setHeader("CDN-Cache-Control", "public, s-maxage=120, stale-while-revalidate=600");
      } else {
        res.setHeader("Cache-Control", "public, max-age=15, s-maxage=30, stale-while-revalidate=120");
        res.setHeader("CDN-Cache-Control", "public, s-maxage=30, stale-while-revalidate=120");
      }
      res.json({
        courses: catalog.courses || [],
        instructors: catalog.instructors || [],
        subAdmins: publicSubAdmins,
        subAdminsResolved: Boolean(catalog.subAdminsResolved),
        siteSettings: catalog.siteSettings || localSnap?.siteSettings || null,
        paymentQr: catalog.paymentQr || localSnap?.paymentQr || null,
        faqs: Array.isArray(catalog.faqs) ? catalog.faqs : Array.isArray(localSnap?.faqs) ? localSnap.faqs : null,
        liveSessions: Array.isArray(catalog.liveSessions) ? catalog.liveSessions : Array.isArray(localSnap?.liveSessions) ? localSnap.liveSessions : null,
        deletedCourseIds: catalog.deletedCourseIds || [],
        hiddenCourseIds: catalog.hiddenCourseIds || [],
        coursesSeeded: Boolean(catalog.coursesSeeded),
        liveFetched: Boolean(catalog.liveFetched),
        quotaCooldownActive: Boolean(catalog.quotaCooldownActive)
      });
    } catch {
      res.status(500).json({ error: "Unable to load public catalog" });
    }
  });
  app2.get("/api/admin/auth-status", async (req, res) => {
    try {
      const envConfigured = Boolean(
        process.env.ADMIN_SECRET_CODE?.trim() || process.env.ADMIN_SECRET_HASH?.trim()
      );
      const localCredsConfigured = Boolean(readPrivateAdminCreds()?.hash);
      let dbConfigured = false;
      if (!envConfigured && !localCredsConfigured) {
        try {
          const db = getServerFirestoreForReq(req);
          const credSnap = await db.collection("system").doc("admin_credentials").get();
          dbConfigured = Boolean(credSnap?.exists && credSnap.data()?.hash);
        } catch {
          dbConfigured = false;
        }
      }
      const configured = envConfigured || localCredsConfigured || dbConfigured;
      res.setHeader("Cache-Control", "no-store");
      res.json({
        configured,
        needsSetup: !configured
      });
    } catch {
      res.status(500).json({ error: "Unable to check admin auth status" });
    }
  });
  app2.post("/api/admin/setup", authLimiter, async (req, res) => {
    try {
      const cleanCode = normalizeAdminSecret(req.body?.code);
      if (cleanCode.length < 8 || cleanCode.length > 64) {
        return res.status(400).json({ error: "Admin secret code must be 8\u201364 characters." });
      }
      const envConfigured = Boolean(
        process.env.ADMIN_SECRET_CODE?.trim() || process.env.ADMIN_SECRET_HASH?.trim()
      );
      if (envConfigured) {
        return res.status(409).json({ error: "Admin secret is managed via server environment configuration." });
      }
      const db = getServerFirestoreForReq(req);
      const adminAuth = getAdminAuth();
      const caller = await verifyCallerFirebaseUser(req, adminAuth);
      const isGoogleAdmin = Boolean(
        caller?.email && caller.emailVerified && isEmailMainAdmin(caller.email)
      );
      const localCreds = readPrivateAdminCreds();
      if (localCreds?.hash && !isGoogleAdmin) {
        return res.status(409).json({ error: "Main Admin secret code is already configured." });
      }
      const credRef = db.collection("system").doc("admin_credentials");
      const existingCred = await credRef.get().catch(() => null);
      if (existingCred?.exists && existingCred.data()?.hash && !isGoogleAdmin) {
        return res.status(409).json({ error: "Main Admin secret code is already configured." });
      }
      const salt = crypto5.randomBytes(16).toString("hex");
      const hash = crypto5.createHash("sha256").update(`${salt}:${cleanCode}`).digest("hex");
      const now = Date.now();
      writePrivateAdminCreds({ salt, hash, updatedAt: now });
      await credRef.set({
        salt,
        hash,
        updatedAt: now
      }).catch(() => {
      });
      const deviceId = String(req.body?.deviceId || req.headers["x-device-id"] || "").trim().slice(0, 128);
      const sessionId = createSignedAdminToken(deviceId);
      await db.collection("system").doc("admin_session").set(
        {
          activeSessionId: sessionId,
          deviceId,
          loginTime: now
        },
        { merge: true }
      ).catch(() => {
      });
      let customToken = null;
      if (adminAuth) {
        const uid = "main_admin_primary";
        await db.collection("admins").doc(uid).set({ uid, role: "main_admin", createdAt: now }, { merge: true }).catch(() => {
        });
        customToken = await adminAuth.createCustomToken(uid, { role: "main_admin" }).catch(() => null);
      }
      res.setHeader("Cache-Control", "no-store");
      res.json({ ok: true, sessionId, customToken });
    } catch {
      res.status(500).json({ error: "Unable to complete initial admin setup." });
    }
  });
  app2.post("/api/admin/login", authLimiter, async (req, res) => {
    try {
      const cleanCode = normalizeAdminSecret(req.body?.code);
      const deviceId = String(req.body?.deviceId || req.headers["x-device-id"] || "").trim().slice(0, 128);
      if (!cleanCode) {
        return res.status(400).json({ error: "Activation secret code is required." });
      }
      const envCode = normalizeAdminSecret(process.env.ADMIN_SECRET_CODE || "");
      const envHash = String(process.env.ADMIN_SECRET_HASH || "").trim().toLowerCase();
      const envSalt = String(process.env.ADMIN_SALT_PREFIX || "");
      const db = getServerFirestoreForReq(req);
      let matched = false;
      let hasConfigured = false;
      if (envCode) {
        hasConfigured = true;
        matched = sha256TimingEqual(
          crypto5.createHash("sha256").update(envCode).digest("hex"),
          cleanCode
        );
      } else if (envHash) {
        hasConfigured = true;
        matched = sha256TimingEqual(envHash, `${envSalt}${cleanCode}`);
      } else {
        const credSnap = await db.collection("system").doc("admin_credentials").get().catch(() => null);
        if (credSnap?.exists && credSnap.data()?.hash && credSnap.data()?.salt) {
          hasConfigured = true;
          matched = sha256TimingEqual(
            String(credSnap.data().hash),
            `${String(credSnap.data().salt)}:${cleanCode}`
          );
        } else {
          const localCreds = readPrivateAdminCreds();
          if (localCreds?.hash && localCreds?.salt) {
            hasConfigured = true;
            matched = sha256TimingEqual(localCreds.hash, `${localCreds.salt}:${cleanCode}`);
          }
        }
      }
      if (!hasConfigured) {
        return res.status(428).json({
          ok: false,
          needsSetup: true,
          error: "Main Admin secret code is not configured yet. Complete one-time setup or sign in with Google Admin."
        });
      }
      if (!matched) {
        return res.status(401).json({ ok: false, error: "Invalid Main Admin secret code." });
      }
      const verifyOnly = Boolean(req.body?.verifyOnly);
      if (verifyOnly) {
        res.setHeader("Cache-Control", "no-store");
        return res.json({ ok: true, verified: true });
      }
      const sessionId = createSignedAdminToken(deviceId);
      const adminDb = getAdminDb();
      if (adminDb) {
        await adminDb.collection("system").doc("admin_session").set(
          {
            activeSessionId: sessionId,
            deviceId,
            loginTime: Date.now()
          },
          { merge: true }
        ).catch(() => {
        });
      }
      const adminAuth = getAdminAuth();
      let customToken = null;
      if (adminAuth) {
        const uid = "main_admin_primary";
        await db.collection("admins").doc(uid).set({ uid, role: "main_admin", createdAt: Date.now() }, { merge: true }).catch(() => {
        });
        customToken = await adminAuth.createCustomToken(uid, { role: "main_admin" }).catch(() => null);
      }
      res.setHeader("Cache-Control", "no-store");
      res.json({ ok: true, sessionId, customToken });
    } catch {
      res.status(500).json({ error: "Unable to verify Main Admin credentials." });
    }
  });
  app2.post("/api/auth/guest-token", authLimiter, async (req, res) => {
    try {
      const adminAuth = getAdminAuth();
      if (!adminAuth) {
        return res.status(503).json({
          ok: false,
          code: "SERVER_CONFIG_REQUIRED",
          error: "Firebase Anonymous Sign-In is disabled and server Admin SDK credentials are not configured."
        });
      }
      const deviceId = String(req.body?.deviceId || req.headers["x-device-id"] || "").trim().slice(0, 128);
      if (!deviceId) {
        return res.status(400).json({ ok: false, error: "Device identifier is required." });
      }
      const guestUid = `stu_${crypto5.randomBytes(12).toString("hex")}`;
      const customToken = await adminAuth.createCustomToken(guestUid, { role: "student_guest" });
      res.setHeader("Cache-Control", "no-store");
      res.json({ ok: true, customToken, uid: guestUid });
    } catch {
      res.status(500).json({ ok: false, error: "Unable to initialize guest authentication session." });
    }
  });
  app2.post("/api/subadmin/login", authLimiter, async (req, res) => {
    try {
      const code = normalizeAdminSecret(req.body?.code);
      const deviceId = String(req.body?.deviceId || req.headers["x-device-id"] || "").trim().slice(0, 128);
      if (!code || code.length > 64) {
        return res.status(400).json({ error: "Sub-Admin code is required." });
      }
      const db = getServerFirestoreForReq(req);
      const adminDb = getAdminDb();
      const adminAuth = getAdminAuth();
      const hasBearer = Boolean((req.headers.authorization || "").startsWith("Bearer "));
      const caller = await verifyCallerFirebaseUser(req, adminAuth);
      if (hasBearer && !caller) {
        return res.status(401).json({ error: "Invalid or expired authentication token." });
      }
      const callerUid = caller?.uid || "";
      let subSnap = null;
      let dbReadError = null;
      try {
        subSnap = await db.collection("sub_admins").doc(code).get();
      } catch (err) {
        dbReadError = err;
      }
      let subData = subSnap && subSnap.exists ? subSnap.data() : null;
      let subDocId = subSnap?.id || code;
      if (!subData) {
        const cachedSub = readPrivateSubAdminsCache().find((s) => s.code === code);
        if (cachedSub) {
          subData = cachedSub;
          subDocId = cachedSub.id || code;
        }
      }
      if (!subData) {
        if (dbReadError && !adminDb) {
          return res.status(503).json({
            error: "Sub-Admin verification requires Firebase Admin SDK credentials (FIREBASE_SERVICE_ACCOUNT_JSON) on the server, or Anonymous Sign-In enabled in Firebase Console.",
            code: "SERVER_CONFIG_REQUIRED"
          });
        }
        return res.status(404).json({ error: "Sub-Admin code not found." });
      }
      if (subData.status === "disabled") {
        return res.status(403).json({ error: "This Sub-Admin account is disabled.", code: "SUBADMIN_DISABLED" });
      }
      const courseIds = Array.isArray(subData.courseIds) ? subData.courseIds.map(String).filter(Boolean) : [];
      if (subData.courseId && !courseIds.includes(String(subData.courseId))) {
        courseIds.unshift(String(subData.courseId));
      }
      let customToken = null;
      let effectiveUid = callerUid;
      if (!effectiveUid && adminAuth) {
        const safeSubUid = `subadmin_${code.toLowerCase().replace(/[^a-z0-9_-]/g, "_").slice(0, 64)}`;
        customToken = await adminAuth.createCustomToken(safeSubUid, { role: "sub_admin", subAdminCode: code }).catch(() => null);
        if (customToken) {
          effectiveUid = safeSubUid;
        }
      }
      const profileId = String(subData.publicProfileId || deriveServerSubAdminProfileId2(code));
      const now = Date.now();
      const patch = {
        activeDeviceId: deviceId,
        lastLoginAt: now,
        updatedAt: now,
        publicProfileId: profileId
      };
      if (effectiveUid) patch.activeUid = effectiveUid;
      const writeDb = adminDb || db;
      await writeDb.collection("sub_admins").doc(code).set(patch, { merge: true }).catch(() => {
      });
      await writeDb.collection("sub_admin_profiles").doc(profileId).set(
        {
          id: profileId,
          name: String(subData.name || "Instructor"),
          courseId: String(subData.courseId || courseIds[0] || ""),
          courseTitle: String(subData.courseTitle || ""),
          courseIds,
          courseTitles: Array.isArray(subData.courseTitles) ? subData.courseTitles : [],
          ...subData.avatarUrl ? { avatarUrl: String(subData.avatarUrl) } : {},
          status: subData.status || "active",
          ...effectiveUid ? { activeUid: effectiveUid } : {},
          updatedAt: now
        },
        { merge: true }
      ).catch(() => {
      });
      if (effectiveUid && adminDb) {
        await adminDb.collection("sub_admin_uid_links").doc(effectiveUid).set(
          {
            uid: effectiveUid,
            subAdminCode: code,
            courseId: String(subData.courseId || courseIds[0] || ""),
            courseIds,
            status: subData.status || "active",
            updatedAt: now
          },
          { merge: true }
        ).catch(() => {
        });
      }
      const existingPrivateSubs = readPrivateSubAdminsCache();
      if (existingPrivateSubs.some((s) => s.code === code)) {
        writePrivateSubAdminsCache(
          existingPrivateSubs.map(
            (s) => s.code === code ? { ...s, activeDeviceId: deviceId, publicProfileId: profileId, updatedAt: now } : s
          )
        );
      }
      const subToken = createSignedSubAdminToken(
        code,
        deviceId,
        courseIds,
        String(subData.name || "Instructor")
      );
      res.setHeader("Cache-Control", "no-store");
      res.json({
        ok: true,
        subToken,
        customToken,
        subAdmin: {
          ...subData,
          id: subDocId,
          code,
          courseIds,
          publicProfileId: profileId,
          ...effectiveUid ? { activeUid: effectiveUid } : {},
          activeDeviceId: deviceId,
          lastLoginAt: now
        }
      });
    } catch {
      res.status(500).json({ error: "Unable to verify Sub-Admin login." });
    }
  });
  app2.post("/api/subadmin/logout", authLimiter, async (req, res) => {
    try {
      const db = getServerFirestoreForReq(req);
      const adminDb = getAdminDb();
      const adminCtx = await verifyAdminIdentity(req, db, getAdminAuth());
      const caller = await verifyCallerFirebaseUser(req, getAdminAuth());
      if (adminCtx?.role === "sub_admin" && adminCtx.subAdminCode) {
        const writeDb = adminDb || db;
        await writeDb.collection("sub_admins").doc(adminCtx.subAdminCode).set({ activeDeviceId: "", activeUid: "", updatedAt: Date.now() }, { merge: true }).catch(() => {
        });
        const existingPrivateSubs = readPrivateSubAdminsCache();
        if (existingPrivateSubs.some((s) => s.code === adminCtx.subAdminCode)) {
          writePrivateSubAdminsCache(
            existingPrivateSubs.map(
              (s) => s.code === adminCtx.subAdminCode ? { ...s, activeDeviceId: "", updatedAt: Date.now() } : s
            )
          );
        }
      }
      if (caller?.uid && adminDb) {
        await adminDb.collection("sub_admin_uid_links").doc(caller.uid).delete().catch(() => {
        });
      }
      res.setHeader("Cache-Control", "no-store");
      res.json({ ok: true });
    } catch {
      res.status(500).json({ error: "Unable to log out Sub-Admin session." });
    }
  });
  app2.get("/api/courses/:courseId/content", liveJoinLimiter, async (req, res) => {
    try {
      const courseId = safeDecodeParam(req.params.courseId);
      if (!courseId || courseId.length > 200) {
        return res.status(400).json({ error: "Invalid course ID." });
      }
      const db = getServerFirestoreForReq(req);
      const adminDb = getAdminDb();
      const readDb = adminDb || db;
      const courseSnap = await readDb.collection("courses").doc(courseId).get().catch(() => null);
      const localSnap = readLocalCatalogSnapshot();
      const localCourse = Array.isArray(localSnap?.courses) ? localSnap.courses.find((c) => c && String(c.id) === courseId) : null;
      const courseData = courseSnap?.exists ? courseSnap.data() : localCourse;
      const adminCtx = await verifyAdminIdentity(req, db, getAdminAuth());
      const isAuthorizedManager = Boolean(
        adminCtx && (adminCtx.role === "main_admin" || isSubAdminAllowedForCourse(adminCtx, courseId))
      );
      if (!isAuthorizedManager) {
        if (courseData && (courseData.isHidden === true || String(courseData.isHidden || "").toLowerCase() === "true")) {
          return res.status(404).json({ error: "Course not found." });
        }
        const isFreeCourse = Boolean(courseData?.isFree === true);
        if (!isFreeCourse) {
          const enrollmentCtx = await verifyStudentEnrollment(req, db, getAdminAuth(), courseId);
          if (!enrollmentCtx.authorized) {
            return res.status(403).json({
              error: enrollmentCtx.reason || "Enrollment verification required to access course videos and PDFs.",
              code: "ENROLLMENT_REQUIRED"
            });
          }
        }
      }
      const contentSnap = await readDb.collection("course_contents").doc(courseId).get().catch(() => null);
      const contentDoc = contentSnap?.exists ? contentSnap.data() : null;
      const privateLocal = getPrivateCourseContent(courseId);
      const rawVideos = Array.isArray(contentDoc?.videos) && contentDoc.videos.length > 0 ? contentDoc.videos : Array.isArray(privateLocal?.videos) && privateLocal.videos.length > 0 ? privateLocal.videos : Array.isArray(courseData?.videos) ? courseData.videos : [];
      const rawPdfs = Array.isArray(contentDoc?.pdfs) && contentDoc.pdfs.length > 0 ? contentDoc.pdfs : Array.isArray(privateLocal?.pdfs) && privateLocal.pdfs.length > 0 ? privateLocal.pdfs : Array.isArray(courseData?.pdfs) ? courseData.pdfs : [];
      const videos = rawVideos.filter((v) => v && v.title && v.videoUrl).map((v) => ({
        title: String(v.title),
        duration: v.duration ? String(v.duration) : "",
        videoUrl: String(v.videoUrl),
        ...v.chapterTitle ? { chapterTitle: String(v.chapterTitle) } : {}
      }));
      const pdfs = rawPdfs.filter((p) => p && p.title && (p.url || p.pdfUrl)).map((p) => ({
        title: String(p.title),
        url: String(p.url || p.pdfUrl),
        ...p.fileSize ? { fileSize: String(p.fileSize) } : {},
        ...p.chapterTitle ? { chapterTitle: String(p.chapterTitle) } : {}
      }));
      res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
      res.json({ ok: true, courseId, videos, pdfs });
    } catch {
      res.status(500).json({ error: "Unable to load course content." });
    }
  });
  app2.post("/api/activation-keys/claim", authLimiter, async (req, res) => {
    try {
      const caller = await verifyCallerFirebaseUser(req, getAdminAuth());
      if (!caller) {
        return res.status(401).json({ error: "Authentication required to activate a course key." });
      }
      const adminDb = getAdminDb();
      if (!adminDb && caller.isAnonymous) {
        return res.status(403).json({
          error: "Please sign in with Google to activate and link your course code.",
          code: "GOOGLE_SIGNIN_REQUIRED"
        });
      }
      const cleanCode = normalizeAdminSecret(req.body?.code);
      const deviceId = String(req.body?.deviceId || req.headers["x-device-id"] || "").trim().slice(0, 128);
      const cleanStudentName = String(req.body?.studentName || caller.name || "").trim().slice(0, 80);
      if (!cleanCode || cleanCode.length < 4 || cleanCode.length > 64) {
        return res.status(400).json({ error: "Valid activation key is required." });
      }
      if (!deviceId) {
        return res.status(400).json({ error: "Device identifier is required." });
      }
      const db = adminDb || getServerFirestoreForReq(req);
      const keyRef = db.collection("activation_keys").doc(cleanCode);
      let keySnap;
      try {
        keySnap = await keyRef.get();
      } catch (readErr) {
        const msg = String(readErr?.message || "");
        console.warn("[activation-keys/claim] get failed:", msg);
        if (/PERMISSION_DENIED|insufficient permissions/i.test(msg)) {
          return res.status(409).json({
            error: "This activation code is already linked to another Gmail account or device.",
            code: "KEY_OWNED_BY_OTHER"
          });
        }
        return res.status(503).json({
          error: "Activation server cannot access database right now. Please try again.",
          code: "SERVER_CONFIG_REQUIRED"
        });
      }
      if (!keySnap?.exists) {
        return res.status(404).json({ error: "Invalid activation key. Please check the code and try again." });
      }
      const keyData = keySnap.data();
      if (keyData.status === "deleted") {
        return res.status(404).json({ error: "This activation key has been revoked." });
      }
      const now = Date.now();
      const durationMs = keyData.duration === "1day" ? 24 * 60 * 60 * 1e3 : keyData.duration === "1month" ? 30 * 24 * 60 * 60 * 1e3 : 365 * 24 * 60 * 60 * 1e3;
      const computedExpiresAt = Number(keyData.expiresAt || (keyData.claimedAt ? Number(keyData.claimedAt) + durationMs : now + durationMs));
      if (keyData.status === "expired" || isActivationKeyExpiredServer({ ...keyData, expiresAt: computedExpiresAt }, now)) {
        if (keyData.status !== "expired") {
          await keyRef.set({ status: "expired", expiresAt: computedExpiresAt }, { merge: true }).catch(() => {
          });
        }
        return res.status(400).json({ error: "This activation key has expired.", code: "KEY_EXPIRED" });
      }
      const callerEmailLower = caller.email ? caller.email.toLowerCase().trim() : "";
      const keyClaimedEmailLower = keyData.claimedByEmail ? String(keyData.claimedByEmail).toLowerCase().trim() : "";
      if (keyData.status === "used") {
        const sameDevice = !keyData.activeDeviceId || keyData.activeDeviceId === deviceId;
        const sameOwner = keyData.claimedByUid === caller.uid || keyData.originalOwnerUid === caller.uid || Boolean(caller.emailVerified && callerEmailLower && keyClaimedEmailLower && callerEmailLower === keyClaimedEmailLower);
        if (!sameDevice && !sameOwner) {
          return res.status(409).json({
            error: "This activation code is currently active on another device. Log out on the old device first.",
            code: "DEVICE_CONFLICT"
          });
        }
      }
      const resolvedName = String(
        keyData.studentName || cleanStudentName || caller.name || "Enrolled Student"
      ).trim().slice(0, 120) || "Enrolled Student";
      const resolvedClaimedName = String(
        keyData.claimedByName || cleanStudentName || caller.name || "Enrolled Student"
      ).trim().slice(0, 120) || "Enrolled Student";
      const updatePayload = {
        status: "used",
        claimedByUid: caller.uid,
        originalOwnerUid: keyData.originalOwnerUid || caller.uid,
        claimedByEmail: callerEmailLower || keyClaimedEmailLower || null,
        studentName: resolvedName,
        claimedByName: resolvedClaimedName,
        claimedAt: keyData.claimedAt || now,
        activeDeviceId: deviceId,
        deviceClaimedAt: now,
        expiresAt: computedExpiresAt,
        forceLogoutAt: null
      };
      try {
        await keyRef.set(updatePayload, { merge: true });
      } catch (writeErr) {
        const msg = String(writeErr?.message || "");
        console.warn("[activation-keys/claim] set failed:", msg);
        if (/PERMISSION_DENIED|insufficient permissions/i.test(msg)) {
          return res.status(409).json({
            error: "This activation code is already linked to another Gmail account.",
            code: "KEY_OWNED_BY_OTHER"
          });
        }
        return res.status(503).json({
          error: "Unable to save activation key right now. Please try again.",
          code: "SERVER_CONFIG_REQUIRED"
        });
      }
      res.setHeader("Cache-Control", "no-store");
      res.json({
        ok: true,
        key: {
          id: cleanCode,
          code: cleanCode,
          ...keyData,
          ...updatePayload
        }
      });
    } catch {
      res.status(500).json({ error: "Unable to activate key." });
    }
  });
  app2.post("/api/activation-keys/release", authLimiter, async (req, res) => {
    try {
      const caller = await verifyCallerFirebaseUser(req, getAdminAuth());
      if (!caller) {
        return res.status(401).json({ error: "Authentication required." });
      }
      const deviceId = String(req.body?.deviceId || req.headers["x-device-id"] || "").trim();
      const logoutOnly = Boolean(req.body?.logoutOnly);
      const rawCodes = Array.isArray(req.body?.codes) ? req.body.codes : req.body?.code ? [req.body.code] : [];
      const codes = Array.from(
        new Set(rawCodes.map((c) => normalizeAdminSecret(c)).filter(Boolean))
      ).slice(0, 30);
      if (codes.length === 0) {
        return res.status(400).json({ error: "At least one activation code is required." });
      }
      const db = getAdminDb() || getServerFirestoreForReq(req);
      const released = [];
      for (const code of codes) {
        const keyRef = db.collection("activation_keys").doc(code);
        const snap = await keyRef.get().catch(() => null);
        if (!snap?.exists) continue;
        const data = snap.data();
        const callerEmailLower = caller.email ? caller.email.toLowerCase().trim() : "";
        const keyEmailLower = data.claimedByEmail ? String(data.claimedByEmail).toLowerCase().trim() : "";
        const canRelease = data.claimedByUid === caller.uid || data.originalOwnerUid === caller.uid || Boolean(caller.emailVerified && callerEmailLower && keyEmailLower && callerEmailLower === keyEmailLower) || Boolean(deviceId) && data.activeDeviceId === deviceId;
        if (!canRelease) continue;
        const patch = { activeDeviceId: "" };
        if (!logoutOnly) {
          patch.claimedByUid = "";
        }
        await keyRef.set(patch, { merge: true }).catch(() => {
        });
        released.push(code);
      }
      res.setHeader("Cache-Control", "no-store");
      res.json({ ok: true, released });
    } catch {
      res.status(500).json({ error: "Unable to release activation key." });
    }
  });
  app2.post("/api/activation-keys/sync-device", authLimiter, async (req, res) => {
    try {
      const caller = await verifyCallerFirebaseUser(req, getAdminAuth());
      if (!caller) {
        return res.status(401).json({ error: "Authentication required." });
      }
      const code = normalizeAdminSecret(req.body?.code);
      const deviceId = String(req.body?.deviceId || req.headers["x-device-id"] || "").trim().slice(0, 128);
      if (!code) return res.status(400).json({ error: "Activation code is required." });
      const db = getAdminDb() || getServerFirestoreForReq(req);
      const keyRef = db.collection("activation_keys").doc(code);
      const snap = await keyRef.get().catch(() => null);
      if (!snap?.exists) return res.status(404).json({ error: "Key not found." });
      const data = snap.data();
      const callerEmailLower = caller.email ? caller.email.toLowerCase().trim() : "";
      const keyEmailLower = data.claimedByEmail ? String(data.claimedByEmail).toLowerCase().trim() : "";
      const isOwner = data.claimedByUid === caller.uid || data.originalOwnerUid === caller.uid || Boolean(caller.emailVerified && callerEmailLower && keyEmailLower && callerEmailLower === keyEmailLower);
      if (!isOwner) return res.status(403).json({ error: "Forbidden." });
      const patch = {};
      if (deviceId) patch.activeDeviceId = deviceId;
      if (data.claimedByUid !== caller.uid && isOwner) {
        patch.claimedByUid = caller.uid;
      }
      if (callerEmailLower && !keyEmailLower) {
        patch.claimedByEmail = callerEmailLower;
      }
      if (typeof req.body?.studentAvatar === "string" && req.body.studentAvatar.length <= 512e3) {
        patch.studentAvatar = req.body.studentAvatar;
        patch.studentAvatarUpdatedAt = Date.now();
      }
      if (req.body?.markExpired === true && isActivationKeyExpiredServer(data, Date.now())) {
        patch.status = "expired";
      }
      if (Object.keys(patch).length > 0) {
        await keyRef.set(patch, { merge: true });
      }
      res.json({ ok: true });
    } catch {
      res.status(500).json({ error: "Unable to sync key state." });
    }
  });
  app2.post("/api/activation-keys/my-keys", authLimiter, async (req, res) => {
    try {
      const caller = await verifyCallerFirebaseUser(req, getAdminAuth());
      if (!caller) {
        return res.status(401).json({ error: "Authentication required." });
      }
      if (caller.isAnonymous) {
        return res.json({ ok: true, keys: [] });
      }
      const adminDb = getAdminDb();
      const db = adminDb || getServerFirestoreForReq(req);
      const callerEmailLower = caller.email ? caller.email.toLowerCase().trim() : "";
      const snapshots = await Promise.all([
        db.collection("activation_keys").where("claimedByUid", "==", caller.uid).limit(50).get().catch(() => null),
        db.collection("activation_keys").where("originalOwnerUid", "==", caller.uid).limit(50).get().catch(() => null),
        ...caller.emailVerified && callerEmailLower ? [db.collection("activation_keys").where("claimedByEmail", "==", callerEmailLower).limit(50).get().catch(() => null)] : []
      ]);
      const now = Date.now();
      const keysById = /* @__PURE__ */ new Map();
      for (const snap of snapshots) {
        if (!snap?.forEach) continue;
        snap.forEach((docSnap) => {
          if (!docSnap?.id || keysById.has(docSnap.id)) return;
          const data = docSnap.data();
          if (!data || data.status === "deleted") return;
          if (data.status !== "used" && data.status !== "expired") return;
          const durationMs = data.duration === "1day" ? 24 * 60 * 60 * 1e3 : data.duration === "1month" ? 30 * 24 * 60 * 60 * 1e3 : 365 * 24 * 60 * 60 * 1e3;
          const expiresAt = Number(data.expiresAt || (data.claimedAt ? Number(data.claimedAt) + durationMs : 0));
          const expired = data.status === "expired" || isActivationKeyExpiredServer({ ...data, expiresAt }, now);
          keysById.set(docSnap.id, {
            id: docSnap.id,
            code: docSnap.id,
            courseId: data.courseId || "",
            courseTitle: data.courseTitle || "",
            studentName: data.studentName || data.claimedByName || "",
            studentAvatar: typeof data.studentAvatar === "string" ? data.studentAvatar : "",
            claimedAt: data.claimedAt || 0,
            expiresAt,
            duration: data.duration || "1year",
            status: expired ? "expired" : "used",
            isExpired: expired,
            claimedByUid: data.claimedByUid || "",
            originalOwnerUid: data.originalOwnerUid || "",
            claimedByEmail: data.claimedByEmail || "",
            activeDeviceId: data.activeDeviceId || "",
            deviceClaimedAt: data.deviceClaimedAt || 0,
            forceLogoutAt: data.forceLogoutAt || null
          });
        });
      }
      res.setHeader("Cache-Control", "no-store");
      res.json({ ok: true, keys: Array.from(keysById.values()) });
    } catch {
      res.status(500).json({ error: "Unable to load account courses." });
    }
  });
  app2.post("/api/courses/free-enroll", authLimiter, async (req, res) => {
    try {
      const caller = await verifyCallerFirebaseUser(req, getAdminAuth());
      if (!caller) {
        return res.status(401).json({ error: "Authentication required." });
      }
      const adminDb = getAdminDb();
      if (!adminDb && caller.isAnonymous) {
        return res.status(403).json({
          error: "Please sign in with Google to enroll in this free course.",
          code: "GOOGLE_SIGNIN_REQUIRED"
        });
      }
      const courseId = String(req.body?.courseId || "").trim();
      const deviceId = String(req.body?.deviceId || req.headers["x-device-id"] || "").trim().slice(0, 128);
      const cleanStudentName = String(req.body?.studentName || caller.name || "Student").trim().slice(0, 80) || "Student";
      if (!courseId) return res.status(400).json({ error: "Course ID is required." });
      const db = adminDb || getServerFirestoreForReq(req);
      const courseSnap = await db.collection("courses").doc(courseId).get().catch(() => null);
      const localSnap = readLocalCatalogSnapshot();
      const localCourse = Array.isArray(localSnap?.courses) ? localSnap.courses.find((c) => c && String(c.id) === courseId) : null;
      const courseData = courseSnap?.exists ? courseSnap.data() : localCourse;
      if (!courseData || courseData.isHidden === true || courseData.isFree !== true) {
        return res.status(403).json({ error: "Forbidden: Only verified free courses support instant free enrollment." });
      }
      const existingFree = await db.collection("activation_keys").where("claimedByUid", "==", caller.uid).limit(50).get().catch(() => null);
      const now = Date.now();
      let reusableKey = null;
      existingFree?.forEach?.((docSnap) => {
        if (reusableKey) return;
        const d = docSnap.data();
        if (d?.courseId === courseId && d?.status === "used" && !isActivationKeyExpiredServer(d, now)) {
          reusableKey = { id: docSnap.id, code: docSnap.id, ...d };
        }
      });
      if (reusableKey) {
        res.setHeader("Cache-Control", "no-store");
        return res.json({ ok: true, code: reusableKey.code, key: reusableKey });
      }
      const suffix = crypto5.randomBytes(4).toString("hex").toUpperCase();
      const freeCode = `FREE-${suffix}`;
      const expiresAt = now + 365 * 24 * 60 * 60 * 1e3;
      const freeKeyDoc = {
        code: freeCode,
        courseId,
        courseTitle: String(courseData.title || courseId).slice(0, 220),
        studentName: cleanStudentName,
        claimedByName: cleanStudentName,
        claimedByUid: caller.uid,
        originalOwnerUid: caller.uid,
        claimedByEmail: caller.email ? caller.email.toLowerCase().trim() : null,
        isFreeEnrollment: true,
        duration: "1year",
        status: "used",
        claimedAt: now,
        deviceClaimedAt: now,
        activeDeviceId: deviceId,
        expiresAt,
        createdAt: now
      };
      try {
        await db.collection("activation_keys").doc(freeCode).set(freeKeyDoc);
      } catch (writeErr) {
        console.warn("[courses/free-enroll] set failed:", writeErr?.message || writeErr);
        return res.status(503).json({
          error: "Unable to complete free enrollment right now. Please try again.",
          code: "SERVER_CONFIG_REQUIRED"
        });
      }
      res.setHeader("Cache-Control", "no-store");
      return res.json({ ok: true, code: freeCode, key: { id: freeCode, ...freeKeyDoc } });
    } catch {
      return res.status(500).json({ error: "Unable to complete free enrollment." });
    }
  });
  app2.post("/api/admin/keys/list", authLimiter, async (req, res) => {
    try {
      const db = getServerFirestoreForReq(req);
      const adminDb = getAdminDb();
      const adminCtx = await verifyAdminIdentity(req, db, getAdminAuth());
      if (!adminCtx) {
        return res.status(403).json({ error: "Forbidden." });
      }
      const queryDb = adminDb || db;
      const body = req.body && typeof req.body === "object" ? req.body : {};
      const exactCode = typeof body.exactCode === "string" ? normalizeAdminSecret(body.exactCode) : "";
      const statusFilter = body.statusFilter === "unused" || body.statusFilter === "used" || body.statusFilter === "expired" ? body.statusFilter : "all";
      const reqCourseId = typeof body.courseId === "string" && body.courseId !== "all" ? body.courseId.trim() : "";
      const includeAll = Boolean(body.includeAll);
      const pageLimit = includeAll ? 500 : Math.max(1, Math.min(200, Number(body.limit) || 50));
      const cursorCreatedAt = typeof body.cursorCreatedAt === "number" && Number.isFinite(body.cursorCreatedAt) && body.cursorCreatedAt > 0 ? body.cursorCreatedAt : null;
      const includeStats = Boolean(body.includeStats);
      const allowedSubCourses = adminCtx.role === "sub_admin" ? (adminCtx.assignedCourseIds || []).slice(0, 10) : [];
      if (adminCtx.role === "sub_admin" && allowedSubCourses.length === 0) {
        return res.json({
          ok: true,
          keys: [],
          hasMore: false,
          nextCursorCreatedAt: null,
          ...includeStats ? { stats: { total: 0, used: 0, unused: 0, expired: 0 } } : {}
        });
      }
      if (exactCode) {
        const docSnap = await queryDb.collection("activation_keys").doc(exactCode).get().catch(() => null);
        if (!docSnap?.exists) {
          return res.json({ ok: true, keys: [], hasMore: false, nextCursorCreatedAt: null });
        }
        const d = docSnap.data() || {};
        if (adminCtx.role === "sub_admin" && !allowedSubCourses.includes(String(d.courseId || ""))) {
          return res.json({ ok: true, keys: [], hasMore: false, nextCursorCreatedAt: null });
        }
        res.setHeader("Cache-Control", "no-store");
        return res.json({
          ok: true,
          keys: [{ id: docSnap.id, code: docSnap.id, ...d }],
          hasMore: false,
          nextCursorCreatedAt: null
        });
      }
      const buildBaseQuery = (withOrder, withCursor) => {
        let q = queryDb.collection("activation_keys");
        if (adminCtx.role === "sub_admin") {
          const effectiveCourse = reqCourseId && allowedSubCourses.includes(reqCourseId) ? reqCourseId : "";
          if (effectiveCourse) {
            q = q.where("courseId", "==", effectiveCourse);
          } else if (allowedSubCourses.length === 1) {
            q = q.where("courseId", "==", allowedSubCourses[0]);
          } else {
            q = q.where("courseId", "in", allowedSubCourses);
          }
        } else if (reqCourseId) {
          q = q.where("courseId", "==", reqCourseId);
        }
        if (statusFilter !== "all") {
          q = q.where("status", "==", statusFilter);
        }
        if (withOrder) {
          if (withCursor && cursorCreatedAt !== null) {
            q = q.where("createdAt", "<", cursorCreatedAt);
          }
          q = q.orderBy("createdAt", "desc");
        }
        return q.limit(withOrder ? pageLimit + 1 : Math.max(pageLimit * 3, 150));
      };
      let snap = null;
      let usedFallback = false;
      try {
        snap = await buildBaseQuery(true, true).get();
      } catch {
        usedFallback = true;
        snap = await buildBaseQuery(false, false).get();
      }
      let rawKeys = [];
      snap.forEach((d) => rawKeys.push({ id: d.id, code: d.id, ...d.data() }));
      rawKeys.sort((a, b) => Number(b.createdAt || 0) - Number(a.createdAt || 0));
      if (usedFallback && cursorCreatedAt !== null) {
        rawKeys = rawKeys.filter((k) => Number(k.createdAt || 0) < cursorCreatedAt);
      }
      const hasMore = !includeAll && rawKeys.length > pageLimit;
      const pagedKeys = !includeAll && rawKeys.length > pageLimit ? rawKeys.slice(0, pageLimit) : rawKeys;
      const lastItem = pagedKeys.length > 0 ? pagedKeys[pagedKeys.length - 1] : null;
      const nextCursorCreatedAt = hasMore && lastItem && typeof lastItem.createdAt === "number" ? lastItem.createdAt : null;
      let stats;
      if (includeStats) {
        const col = queryDb.collection("activation_keys");
        const applyScope = (base) => {
          if (adminCtx.role === "sub_admin") {
            return allowedSubCourses.length === 1 ? base.where("courseId", "==", allowedSubCourses[0]) : base.where("courseId", "in", allowedSubCourses);
          }
          return reqCourseId ? base.where("courseId", "==", reqCourseId) : base;
        };
        if (typeof col.count === "function") {
          try {
            const scoped = applyScope(col);
            const [totS, usedS, unusedS, expS] = await Promise.all([
              scoped.count().get(),
              scoped.where("status", "==", "used").count().get(),
              scoped.where("status", "==", "unused").count().get(),
              scoped.where("status", "==", "expired").count().get()
            ]);
            stats = {
              total: Number(totS.data()?.count || 0),
              used: Number(usedS.data()?.count || 0),
              unused: Number(unusedS.data()?.count || 0),
              expired: Number(expS.data()?.count || 0)
            };
          } catch {
            stats = void 0;
          }
        }
      }
      res.setHeader("Cache-Control", "no-store");
      return res.json({
        ok: true,
        keys: pagedKeys,
        hasMore,
        nextCursorCreatedAt,
        ...stats ? { stats } : {}
      });
    } catch {
      return res.status(500).json({ error: "Unable to list activation keys." });
    }
  });
  app2.post("/api/admin/sub-admins/list", authLimiter, async (req, res) => {
    try {
      const db = getServerFirestoreForReq(req);
      const adminDb = getAdminDb();
      const adminCtx = await verifyAdminIdentity(req, db, getAdminAuth());
      if (!adminCtx || adminCtx.role !== "main_admin") {
        return res.status(403).json({ error: "Forbidden: Main Admin access required." });
      }
      const queryDb = adminDb || db;
      const snap = await queryDb.collection("sub_admins").get().catch(() => null);
      let subAdmins = [];
      if (snap && Array.isArray(snap.docs)) {
        subAdmins = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      } else if (snap && typeof snap.forEach === "function") {
        snap.forEach((d) => subAdmins.push({ id: d.id, ...d.data() }));
      }
      if (subAdmins.length === 0) {
        const cached = readPrivateSubAdminsCache();
        if (cached.length > 0) subAdmins = cached;
      }
      subAdmins.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
      res.setHeader("Cache-Control", "no-store");
      return res.json({ ok: true, subAdmins });
    } catch {
      return res.status(500).json({ error: "Unable to list Sub-Admins." });
    }
  });
  app2.post("/api/admin/mutate", authLimiter, async (req, res) => {
    try {
      const db = getServerFirestoreForReq(req);
      const adminDb = getAdminDb();
      const adminCtx = await verifyAdminIdentity(req, db, getAdminAuth());
      if (!adminCtx) {
        return res.status(403).json({ error: "Forbidden: Admin or Sub-Admin authentication required." });
      }
      const { op, collection: colName, docId, data, merge } = req.body || {};
      const allowedOps = /* @__PURE__ */ new Set(["set", "update", "delete"]);
      if (!allowedOps.has(op) || typeof colName !== "string" || typeof docId !== "string" || !docId.trim()) {
        return res.status(400).json({ error: "Invalid mutation payload." });
      }
      const writeDb = adminDb || db;
      const targetId = docId.trim();
      if (adminCtx.role === "sub_admin") {
        if (colName === "courses") {
          if (op === "delete" || !isSubAdminAllowedForCourse(adminCtx, targetId)) {
            return res.status(403).json({ error: "Forbidden: Course outside Sub-Admin scope." });
          }
          const sanitizedData = { ...data || {} };
          for (const locked of ["isFree", "amount", "price", "includeLive", "includeCertificate", "isHidden"]) {
            delete sanitizedData[locked];
          }
          if (op === "update") {
            await writeDb.collection("courses").doc(targetId).update(sanitizedData);
          } else {
            await writeDb.collection("courses").doc(targetId).set(sanitizedData, { merge: merge !== false });
          }
          invalidateCatalogCache();
          return res.json({ ok: true });
        }
        if (colName === "course_contents") {
          if (op === "delete" || !isSubAdminAllowedForCourse(adminCtx, targetId)) {
            return res.status(403).json({ error: "Forbidden: Course content outside Sub-Admin scope." });
          }
          const saved = writePrivateCourseContent(targetId, data || {});
          await writeDb.collection("course_contents").doc(targetId).set(saved, { merge: merge !== false });
          return res.json({ ok: true });
        }
        if (colName === "activation_keys") {
          const existingSnap = await writeDb.collection("activation_keys").doc(targetId).get().catch(() => null);
          const existingCourseId = existingSnap?.exists ? String(existingSnap.data()?.courseId || "") : "";
          const incomingCourseId = data?.courseId !== void 0 ? String(data.courseId || "") : "";
          const resolvedCourseId = incomingCourseId || existingCourseId;
          if (!resolvedCourseId || !isSubAdminAllowedForCourse(adminCtx, resolvedCourseId)) {
            return res.status(403).json({ error: "Forbidden: Activation key outside Sub-Admin scope." });
          }
          if (existingCourseId && incomingCourseId && incomingCourseId !== existingCourseId && !isSubAdminAllowedForCourse(adminCtx, existingCourseId)) {
            return res.status(403).json({ error: "Forbidden: Cannot reassign key across courses." });
          }
          if (op === "delete") {
            await writeDb.collection("activation_keys").doc(targetId).delete();
          } else if (op === "update") {
            await writeDb.collection("activation_keys").doc(targetId).update(data || {});
          } else {
            await writeDb.collection("activation_keys").doc(targetId).set(data || {}, { merge: merge !== false });
          }
          return res.json({ ok: true });
        }
        if (colName === "sub_admins" || colName === "sub_admin_profiles") {
          const expectedProfileId = deriveServerSubAdminProfileId2(adminCtx.subAdminCode || "");
          const isOwnDoc = colName === "sub_admins" && targetId === adminCtx.subAdminCode || colName === "sub_admin_profiles" && Boolean(expectedProfileId) && targetId === expectedProfileId;
          if (!isOwnDoc || op === "delete") {
            return res.status(403).json({ error: "Forbidden: Sub-Admins can only update their own avatar." });
          }
          const safeSelfPatch = {};
          if (data?.avatarUrl !== void 0) safeSelfPatch.avatarUrl = String(data.avatarUrl || "");
          if (data?.updatedAt !== void 0) safeSelfPatch.updatedAt = Number(data.updatedAt) || Date.now();
          if (Object.keys(safeSelfPatch).length === 0) {
            return res.status(400).json({ error: "No permitted self-update fields supplied." });
          }
          if (op === "update") {
            await writeDb.collection(colName).doc(targetId).update(safeSelfPatch);
          } else {
            await writeDb.collection(colName).doc(targetId).set(safeSelfPatch, { merge: true });
          }
          invalidateCatalogCache();
          return res.json({ ok: true });
        }
        if (colName === "live_sessions" || colName === "live_session_secrets") {
          const existingSnap = await writeDb.collection(colName).doc(targetId).get().catch(() => null);
          const resolvedCourseId = String(data?.courseId || existingSnap?.data?.()?.courseId || "");
          if (!isSubAdminAllowedForCourse(adminCtx, resolvedCourseId)) {
            return res.status(403).json({ error: "Forbidden: Live session outside Sub-Admin scope." });
          }
          if (op === "delete") {
            await writeDb.collection(colName).doc(targetId).delete();
            if (colName === "live_session_secrets") deletePrivateLiveSecret(targetId);
          } else {
            await writeDb.collection(colName).doc(targetId).set(data || {}, { merge: merge !== false });
            if (colName === "live_session_secrets" && data?.encryptedZoomLink) {
              writePrivateLiveSecret({
                sessionId: targetId,
                courseId: resolvedCourseId,
                encryptedZoomLink: String(data.encryptedZoomLink)
              });
            }
          }
          if (colName === "live_sessions") {
            invalidateCatalogCache();
          }
          return res.json({ ok: true });
        }
        return res.status(403).json({ error: "Forbidden collection for Sub-Admin." });
      }
      const mainAllowedCollections = /* @__PURE__ */ new Set([
        "courses",
        "course_contents",
        "activation_keys",
        "sub_admins",
        "sub_admin_profiles",
        "sub_admin_uid_links",
        "system",
        "notifications",
        "live_sessions",
        "live_session_secrets",
        "course_requests",
        "support_conversations"
      ]);
      if (!mainAllowedCollections.has(colName) || colName === "system" && targetId === "admin_credentials") {
        return res.status(403).json({ error: "Forbidden target collection or document." });
      }
      if (op === "delete") {
        if (colName === "activation_keys" && targetId === "__ALL__") {
          const allSnap = await writeDb.collection("activation_keys").get();
          for (const d of allSnap.docs) {
            await d.ref.delete();
          }
          return res.json({ ok: true, deletedCount: allSnap.size });
        }
        await writeDb.collection(colName).doc(targetId).delete();
        if (colName === "courses" || colName === "course_contents") deletePrivateCourseContent(targetId);
        if (colName === "live_session_secrets") deletePrivateLiveSecret(targetId);
        if (["courses", "sub_admin_profiles", "system", "live_sessions", "sub_admins"].includes(colName)) {
          invalidateCatalogCache();
        }
        return res.json({ ok: true });
      }
      const ref = writeDb.collection(colName).doc(targetId);
      if (op === "update") {
        await ref.update(data || {});
      } else {
        await ref.set(data || {}, { merge: merge !== false });
      }
      if (colName === "course_contents") {
        writePrivateCourseContent(targetId, data || {});
      } else if (colName === "live_session_secrets" && data?.encryptedZoomLink) {
        writePrivateLiveSecret({
          sessionId: targetId,
          courseId: String(data.courseId || ""),
          encryptedZoomLink: String(data.encryptedZoomLink)
        });
      }
      if (["courses", "sub_admin_profiles", "system", "live_sessions", "sub_admins"].includes(colName)) {
        invalidateCatalogCache();
      }
      return res.json({ ok: true });
    } catch (err) {
      return res.status(500).json({ error: err?.message || "Admin mutation failed." });
    }
  });
  app2.post("/api/live-encrypt", liveEncryptLimiter, async (req, res) => {
    try {
      const { zoomLink, sessionId, courseId } = req.body || {};
      const db = getServerFirestoreForReq(req);
      const verifiedAdmin = await verifyAdminIdentity(req, db, getAdminAuth());
      if (!verifiedAdmin) {
        return res.status(403).json({ error: "Forbidden: verified Main Admin or Sub-Admin required." });
      }
      if (courseId && verifiedAdmin.role === "sub_admin" && !isSubAdminAllowedForCourse(verifiedAdmin, String(courseId))) {
        return res.status(403).json({ error: "Forbidden: course not assigned to this Sub-Admin." });
      }
      const encryptedZoomLink = encryptZoomUrl(String(zoomLink || ""));
      if (!encryptedZoomLink) {
        return res.status(400).json({ error: "Invalid meeting URL. Must be a valid https:// URL." });
      }
      if (sessionId && courseId) {
        writePrivateLiveSecret({
          sessionId: String(sessionId).trim(),
          courseId: String(courseId).trim(),
          encryptedZoomLink
        });
      }
      res.setHeader("Cache-Control", "no-store");
      res.json({ encryptedZoomLink });
    } catch {
      res.status(500).json({ error: "Unable to encrypt meeting URL" });
    }
  });
  app2.post("/api/live-decrypt-admin", liveEncryptLimiter, async (req, res) => {
    try {
      const { encryptedZoomLink, sessionId, courseId } = req.body || {};
      const db = getServerFirestoreForReq(req);
      const adminDb = getAdminDb();
      const adminCtx = await verifyAdminIdentity(req, db, getAdminAuth());
      if (!adminCtx) {
        return res.status(403).json({ error: "Forbidden: verified instructor session required." });
      }
      let rawCipher = String(encryptedZoomLink || "").trim();
      let resolvedCourseId = String(courseId || "").trim();
      if (sessionId && typeof sessionId === "string") {
        const readDb = adminDb || db;
        const secSnap = await readDb.collection("live_session_secrets").doc(sessionId.trim()).get().catch(() => null);
        if (secSnap?.exists) {
          const secData = secSnap.data();
          if (!resolvedCourseId && secData?.courseId) resolvedCourseId = String(secData.courseId);
          if (!rawCipher) rawCipher = String(secData?.encryptedZoomLink || secData?.zoomLink || "");
        }
        if (!rawCipher) {
          const privSec = getPrivateLiveSecret(sessionId.trim());
          if (privSec) {
            if (!resolvedCourseId && privSec.courseId) resolvedCourseId = privSec.courseId;
            rawCipher = privSec.encryptedZoomLink;
          }
        }
      }
      if (adminCtx.role === "sub_admin" && resolvedCourseId && !isSubAdminAllowedForCourse(adminCtx, resolvedCourseId)) {
        return res.status(403).json({ error: "Forbidden: course not assigned to this Sub-Admin." });
      }
      const zoomLink = decryptZoomUrl(rawCipher);
      if (!zoomLink) {
        return res.status(400).json({ error: "Invalid or unreadable encrypted meeting URL." });
      }
      res.setHeader("Cache-Control", "no-store");
      res.json({ zoomLink });
    } catch {
      res.status(500).json({ error: "Unable to decrypt meeting URL" });
    }
  });
  app2.post("/api/live-join-token", liveJoinLimiter, async (req, res) => {
    try {
      const { sessionId, courseId, encryptedZoomLink, zoomLink, studentName, sessionTitle, courseTitle } = req.body || {};
      const targetCourseId = String(courseId || "").trim();
      if (!targetCourseId) {
        return res.status(400).json({ error: "Course ID is required." });
      }
      const db = getServerFirestoreForReq(req);
      const adminDb = getAdminDb();
      const enrollmentCtx = await verifyStudentEnrollment(req, db, getAdminAuth(), targetCourseId);
      if (!enrollmentCtx.authorized) {
        return res.status(403).json({
          error: enrollmentCtx.reason || "Enrollment verification required to join live classes.",
          code: "ENROLLMENT_REQUIRED"
        });
      }
      let rawLinkOrCipher = String(encryptedZoomLink || "").trim();
      if (!rawLinkOrCipher && enrollmentCtx.isAdminBypass && zoomLink) {
        rawLinkOrCipher = String(zoomLink).trim();
      }
      if (sessionId && typeof sessionId === "string") {
        const cleanSid = sessionId.trim();
        try {
          const readDb = adminDb || db;
          const secSnap = await readDb.collection("live_session_secrets").doc(cleanSid).get();
          if (secSnap?.exists) {
            const secData = secSnap.data();
            if (secData?.courseId && secData.courseId !== targetCourseId) {
              return res.status(403).json({ error: "Session course mismatch." });
            }
            rawLinkOrCipher = String(secData?.encryptedZoomLink || secData?.zoomLink || rawLinkOrCipher);
          }
        } catch {
        }
        if (!rawLinkOrCipher) {
          const privSec = getPrivateLiveSecret(cleanSid);
          if (privSec) {
            if (privSec.courseId && privSec.courseId !== targetCourseId) {
              return res.status(403).json({ error: "Session course mismatch." });
            }
            rawLinkOrCipher = privSec.encryptedZoomLink;
          }
        }
      }
      const decrypted = decryptZoomUrl(rawLinkOrCipher);
      if (!decrypted) {
        return res.status(400).json({ error: "Invalid meeting URL" });
      }
      const urls = buildZoomUrls(decrypted, String(enrollmentCtx.studentName || studentName || "Student"));
      if (!urls) {
        return res.status(400).json({ error: "Invalid meeting URL" });
      }
      const token = encryptLivePayload({
        w: urls.webUrl,
        e: urls.embedUrl,
        s: String(enrollmentCtx.studentName || studentName || "Student").slice(0, 60),
        t: String(sessionTitle || "Live Class Session").slice(0, 100),
        c: String(courseTitle || "HamroLms Live").slice(0, 100),
        exp: Date.now() + 15 * 60 * 1e3
      });
      const encoded = encodeURIComponent(token);
      res.setHeader("Cache-Control", "no-store");
      res.json({
        embedUrl: `/api/live-embed?t=${encoded}`,
        launchUrl: `/api/live-launch?t=${encoded}`
      });
    } catch {
      res.status(500).json({ error: "Unable to create live session pass" });
    }
  });
  app2.get("/api/live-embed", (req, res) => {
    const token = String(req.query.t || "");
    const payload = token ? decryptLivePayload(token) : null;
    const target = payload?.e || payload?.w;
    if (!payload || !target || !payload.exp || Date.now() > Number(payload.exp)) {
      res.status(410).type("html").send(
        `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Session Expired</title><style>body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#09090b;color:#f4f4f5;font-family:system-ui,-apple-system,sans-serif;padding:24px;text-align:center}.card{max-width:380px;background:#18181b;border:1px solid #27272a;border-radius:16px;padding:24px}h1{font-size:16px;margin:0 0 8px}p{font-size:13px;color:#a1a1aa;margin:0}</style></head><body><div class="card"><h1>Live Session Pass Expired</h1><p>Please click Leave Class and click Join again.</p></div></body></html>`
      );
      return;
    }
    res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
    res.setHeader("Referrer-Policy", "no-referrer");
    res.redirect(302, String(target));
  });
  app2.get("/api/live-launch", (req, res) => {
    const token = String(req.query.t || "");
    const payload = token ? decryptLivePayload(token) : null;
    const target = payload?.e || payload?.w;
    if (!payload || !target || !payload.exp || Date.now() > Number(payload.exp)) {
      res.status(410).type("html").send(
        `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Session Link Expired</title><style>body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#09090b;color:#f4f4f5;font-family:system-ui,-apple-system,sans-serif;padding:24px;text-align:center}.card{max-width:400px;background:#18181b;border:1px solid #27272a;border-radius:20px;padding:28px}h1{font-size:18px;margin:0 0 8px}p{font-size:13px;color:#a1a1aa;margin:0}</style></head><body><div class="card"><h1>Live Pass Expired</h1><p>Please return to your course section and click Join again.</p></div></body></html>`
      );
      return;
    }
    const safeTitle = escapeHtml(payload.t || "Live Class Session");
    const embedSrc = `/api/live-embed?t=${encodeURIComponent(token)}`;
    res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
    res.setHeader("Referrer-Policy", "no-referrer");
    res.type("html").send(`<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${safeTitle}</title>
  <style>html,body,iframe{margin:0;padding:0;width:100%;height:100%;border:0;background:#000;overflow:hidden}</style>
</head>
<body>
  <iframe src="${embedSrc}" allow="camera *; microphone *; display-capture *; autoplay *; clipboard-write *; fullscreen *" allowfullscreen referrerpolicy="no-referrer"></iframe>
</body>
</html>`);
  });
  app2.use("/api/live-classes", createLiveClassRouter());
  let ai = null;
  app2.post("/api/chat", chatLimiter, async (req, res) => {
    try {
      const rawMessage = req.body?.message;
      const history = req.body?.history;
      const message = typeof rawMessage === "string" ? rawMessage.trim().slice(0, 1500) : "";
      if (!message) {
        return res.status(400).json({ error: "Message is required" });
      }
      const currentApiKey = process.env.GEMINI_API_KEY;
      if (!ai && currentApiKey) {
        const { GoogleGenAI: GoogleGenAICtor } = await import("@google/genai");
        ai = new GoogleGenAICtor({
          apiKey: currentApiKey,
          httpOptions: {
            headers: {
              "User-Agent": "aistudio-build"
            }
          }
        });
      }
      if (!ai) {
        return res.json({
          reply: "Hello! Welcome to HamroLms. For information about our premium courses (AI Masterclass, YouTube Blueprint, AI Video & Song Creation), Activation Keys, or eSewa payments, please contact our official WhatsApp at 976-3323268."
        });
      }
      const contents = [];
      if (Array.isArray(history)) {
        for (const turn of history.slice(-10)) {
          const text = typeof turn?.text === "string" ? turn.text.trim().slice(0, 1500) : "";
          if (!text) continue;
          contents.push({
            role: turn.sender === "user" ? "user" : "model",
            parts: [{ text }]
          });
        }
      }
      contents.push({
        role: "user",
        parts: [{ text: message }]
      });
      const systemInstruction = `You are "HamroLms Assistant" \u{1F916}, a helpful, smart, and friendly customer support representative for "HamroLms", Nepal's premier online AI & Digital Skills Academy.

Our Course Catalog:
1. "AI Master Class by HamroLms" \u2014 Rs. 449
2. "AI Video, Image & Song Creation" \u2014 Rs. 350
3. "AI Song Creation Course" \u2014 Rs. 299
4. "AI Presentation Making Course" \u2014 Rs. 199
5. "YouTube Blueprint Course" \u2014 Rs. 549

Payment & Activation Flow:
- Payment Modes: eSewa (9763323268 - Ayush Chaurasiya), Khalti, IME Pay, Bank Transfer.
- Activation: Send payment screenshot to official WhatsApp 976-3323268 to receive instant course activation code.
- Live Classes are available inside the website classroom for live-enabled courses; recorded courses include completion certificates.

Respond concisely and politely in English.`;
      const response = await ai.models.generateContent({
        model: "gemini-2.5-flash",
        contents,
        config: {
          systemInstruction,
          temperature: 0.7,
          maxOutputTokens: 800
        }
      });
      const replyText = response.text || "For further information, please contact our official WhatsApp number at 976-3323268.";
      res.json({ reply: replyText });
    } catch (error) {
      console.error("Gemini API Error:", error);
      res.json({
        reply: "Hello! Welcome to HamroLms. For information about our premium courses (AI Masterclass, YouTube Blueprint, AI Video & Song Creation), Activation Keys, or eSewa payments, please contact our official WhatsApp at 976-3323268."
      });
    }
  });
}

// server/vercelApp.ts
var app = express3();
app.disable("x-powered-by");
mountSharedApiMiddlewareAndRoutes(app);
app.use("/api", (_req, res) => {
  res.status(404).json({ error: "API endpoint not found" });
});
function handler(req, res) {
  return app(req, res);
}
export {
  handler as default
};
