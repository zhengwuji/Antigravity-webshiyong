import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const distDir = path.join(repoRoot, 'dist');
const workspaceRoot = path.resolve(repoRoot, '..');
const targetDir = path.join(workspaceRoot, '扩展', 'MCP-SuperAssistant-G');

if (!fs.existsSync(path.join(distDir, 'manifest.json'))) {
  console.error('[sync-ext] dist/manifest.json not found; skipping sync.');
  process.exit(0);
}

fs.rmSync(targetDir, { recursive: true, force: true });
fs.mkdirSync(targetDir, { recursive: true });
fs.cpSync(distDir, targetDir, { recursive: true, force: true });
console.log(`[sync-ext] Synced built extension to ${targetDir}`);
