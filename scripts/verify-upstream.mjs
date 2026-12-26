#!/usr/bin/env node
// Verify vendored pudding-bgi backend files against upstream.lock.json.
// Usage:
//   node scripts/verify-upstream.mjs          # verify
//   node scripts/verify-upstream.mjs --write  # regenerate lock after an upstream upgrade
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const BACKEND_DIR = path.join(ROOT, 'backend');
const LOCK_FILE = path.join(ROOT, 'upstream.lock.json');

function sha256File(file) {
  const hash = crypto.createHash('sha256');
  hash.update(fs.readFileSync(file));
  return hash.digest('hex');
}

function listFiles(dir, base = dir) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...listFiles(full, base));
    else if (entry.isFile()) out.push(full);
  }
  return out;
}

function relativeKey(file) {
  return path.relative(ROOT, file).split(path.sep).join('/');
}

function buildLock(existing) {
  if (!fs.existsSync(BACKEND_DIR)) {
    throw new Error('缺少 backend/ 目录，无法生成 upstream.lock.json');
  }
  const versionInfo = JSON.parse(fs.readFileSync(path.join(BACKEND_DIR, 'version.json'), 'utf8'));
  const files = {};
  for (const full of listFiles(BACKEND_DIR).sort()) {
    const stat = fs.statSync(full);
    files[relativeKey(full)] = { sha256: sha256File(full), size: stat.size };
  }
  return {
    name: 'pudding-bgi',
    version: versionInfo.version,
    source: existing.source || 'https://github.com/Pudding-Player/Pudding-BGI-Bridge',
    releaseUrl: versionInfo.releaseUrl,
    downloadUrl: versionInfo.downloadUrl,
    license: existing.license || 'GPL-3.0-only',
    modified: existing.modified ?? false,
    files,
  };
}

function verify(lock) {
  const problems = [];
  const expected = new Set(Object.keys(lock.files || {}));
  for (const [rel, meta] of Object.entries(lock.files || {})) {
    const full = path.join(ROOT, rel);
    if (!fs.existsSync(full)) {
      problems.push(`缺失: ${rel}`);
      continue;
    }
    const stat = fs.statSync(full);
    if (stat.size !== meta.size) problems.push(`大小不一致: ${rel} (期望 ${meta.size}, 实际 ${stat.size})`);
    const digest = sha256File(full);
    if (digest !== meta.sha256) problems.push(`SHA256 不一致: ${rel}`);
  }
  if (fs.existsSync(BACKEND_DIR)) {
    for (const full of listFiles(BACKEND_DIR)) {
      const rel = relativeKey(full);
      if (!expected.has(rel)) problems.push(`未登记文件: ${rel}`);
    }
  }
  if (problems.length) {
    for (const problem of problems) process.stderr.write(`[verify-upstream] ${problem}\n`);
    process.exit(1);
  }
  process.stdout.write(`[verify-upstream] OK: ${lock.name}@${lock.version}, ${expected.size} 个文件与 upstream.lock.json 一致\n`);
}

const args = new Set(process.argv.slice(2));
const existing = fs.existsSync(LOCK_FILE) ? JSON.parse(fs.readFileSync(LOCK_FILE, 'utf8')) : {};
if (args.has('--write')) {
  const lock = buildLock(existing);
  fs.writeFileSync(LOCK_FILE, `${JSON.stringify(lock, null, 2)}\n`, 'utf8');
  process.stdout.write(`[verify-upstream] 已写入 upstream.lock.json（${Object.keys(lock.files).length} 个文件）\n`);
} else {
  if (!fs.existsSync(LOCK_FILE)) {
    process.stderr.write('[verify-upstream] 缺少 upstream.lock.json\n');
    process.exit(1);
  }
  verify(JSON.parse(fs.readFileSync(LOCK_FILE, 'utf8')));
}
