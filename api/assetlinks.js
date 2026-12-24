// Configured Android TWA Digital Asset Links (env vars can still override or extend this).
const STATIC_ASSETLINKS = [
  {
    relation: ['delegate_permission/common.handle_all_urls'],
    target: {
      namespace: 'android_app',
      package_name: 'app.vercel.hamrolms.twa',
      sha256_cert_fingerprints: [
        '12:F1:9D:F0:F5:29:AA:0F:B3:50:D2:F6:45:DB:2E:E1:65:E0:1E:4F:BB:C2:B1:5D:77:71:06:82:11:35:BE:29',
      ],
    },
  },
];

function normalizeFingerprint(raw) {
  const cleaned = String(raw || '').trim().toUpperCase();
  if (!cleaned) return '';
  if (/^([0-9A-F]{2}:){31}[0-9A-F]{2}$/.test(cleaned)) {
    return cleaned;
  }
  return '';
}

function resolveAssetLinks() {
  const rawJson = String(process.env.ASSETLINKS_JSON || '').trim();
  if (rawJson) {
    try {
      const parsed = JSON.parse(rawJson);
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed;
      }
    } catch {}
  }

  const packageName = String(process.env.TWA_PACKAGE_NAME || '').trim();
  const fingerprints = String(process.env.TWA_SHA256_FINGERPRINTS || '')
    .split(/[\s,;]+/)
    .map(normalizeFingerprint)
    .filter(Boolean);

  if (packageName && fingerprints.length > 0) {
    return [
      {
        relation: ['delegate_permission/common.handle_all_urls'],
        target: {
          namespace: 'android_app',
          package_name: packageName,
          sha256_cert_fingerprints: fingerprints,
        },
      },
    ];
  }

  return STATIC_ASSETLINKS;
}

export default function handler(_req, res) {
  res.statusCode = 200;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Cache-Control', 'public, max-age=300');
  res.end(JSON.stringify(resolveAssetLinks(), null, 2));
}

