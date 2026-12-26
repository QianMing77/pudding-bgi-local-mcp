import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

const ISOLATED_ENV_KEYS = [
  'BGI_HOME',
  'BGI_MCP_CONFIG',
  'BGI_MCP_DATA_DIR',
  'BGI_MCP_ALLOW_WRITE',
  'BGI_MCP_BACKEND_SCRIPT',
];

export function startServer(env = {}) {
  const baseEnv = { ...process.env };
  for (const key of ISOLATED_ENV_KEYS) delete baseEnv[key];

  const child = spawn(process.execPath, [path.join(ROOT, 'server.mjs')], {
    env: { ...baseEnv, ...env },
    stdio: ['pipe', 'pipe', 'pipe'],
  });
  const messages = [];
  let buffer = '';
  let stderr = '';
  child.stderr.setEncoding('utf8');
  child.stderr.on('data', (data) => { stderr += data; });
  child.stdout.setEncoding('utf8');
  child.stdout.on('data', (data) => {
    buffer += data;
    let idx;
    while ((idx = buffer.indexOf('\n')) >= 0) {
      const line = buffer.slice(0, idx).trim();
      buffer = buffer.slice(idx + 1);
      if (!line) continue;
      try { messages.push(JSON.parse(line)); } catch { /* ignore non-json stdout */ }
    }
  });

  const waitForId = async (id, timeoutMs = 20000) => {
    const started = Date.now();
    while (Date.now() - started < timeoutMs) {
      const hit = messages.find((line) => line.id === id);
      if (hit) return hit;
      await new Promise((resolve) => setTimeout(resolve, 25));
    }
    throw new Error(`timeout waiting response id=${id}; stderr=${stderr}`);
  };

  const rpc = (id, method, params = {}) => {
    child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`);
  };

  const waitForExit = (timeoutMs = 5000) => new Promise((resolve, reject) => {
    if (child.exitCode !== null) {
      resolve(child.exitCode);
      return;
    }
    const timer = setTimeout(() => reject(new Error(`timeout waiting exit; stderr=${stderr}`)), timeoutMs);
    child.once('exit', (code) => {
      clearTimeout(timer);
      resolve(code);
    });
  });

  const close = async (timeoutMs = 5000) => {
    try { child.stdin.end(); } catch { /* ignore */ }
    return waitForExit(timeoutMs);
  };

  return { child, rpc, waitForId, waitForExit, close, getStderr: () => stderr, messages };
}

export function makeFakeBgiHome(prefix = 'bgi-mcp-test-') {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  fs.writeFileSync(path.join(dir, 'BetterGI.exe'), 'stub', 'utf8');
  fs.mkdirSync(path.join(dir, 'User'), { recursive: true });
  fs.writeFileSync(
    path.join(dir, 'User', 'config.json'),
    JSON.stringify({ commonConfig: { runForVersion: '0.68.0' } }),
    'utf8',
  );
  return dir;
}

export function removeDir(dir) {
  try { fs.rmSync(dir, { recursive: true, force: true }); } catch { /* ignore */ }
}
