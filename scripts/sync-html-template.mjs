import fs from 'fs';
import path from 'path';

const distDir = path.join(process.cwd(), 'dist');
const distIndexPath = path.join(distDir, 'index.html');
const distAppShellPath = path.join(distDir, '_app_shell.html');
const fallbackIndexPath = path.join(process.cwd(), 'index.html');
const targetPath = path.join(process.cwd(), 'api', '_htmlTemplate.js');

const sourcePath = fs.existsSync(distIndexPath)
  ? distIndexPath
  : fs.existsSync(distAppShellPath)
  ? distAppShellPath
  : fallbackIndexPath;

const htmlContent = fs.readFileSync(sourcePath, 'utf-8');

const output = `// Auto-generated during npm run build from dist/index.html — do not edit manually.\nexport const INDEX_HTML = ${JSON.stringify(htmlContent)};\n`;
fs.writeFileSync(targetPath, output, 'utf-8');

// Move dist/index.html -> dist/_app_shell.html so Vercel routes "/" through /api/page.js
// with live SSR bootstrap data instead of serving an unhydrated static index.html.
if (fs.existsSync(distIndexPath)) {
  fs.writeFileSync(distAppShellPath, htmlContent, 'utf-8');
  fs.unlinkSync(distIndexPath);
  console.log('[sync-html-template] Moved dist/index.html -> dist/_app_shell.html for SSR routing');
}

console.log(`[sync-html-template] Embedded ${path.relative(process.cwd(), sourcePath)} -> api/_htmlTemplate.js`);
