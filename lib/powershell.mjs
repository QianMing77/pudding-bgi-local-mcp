// Unified Windows PowerShell 5.1 runner for helper.ps1 and child-session.ps1.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ROOT } from './util.mjs';

export const PS_EXE = 'C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe';
export const HELPER = path.join(ROOT, 'ps', 'helper.ps1');

/** Extract the last parseable JSON object from mixed stdout (logs may precede it). */
export function parseLastJsonLine(text) {
  const lines = String(text || '').split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  for (let i = lines.length - 1; i >= 0; i -= 1) {
    try {
      const parsed = JSON.parse(lines[i]);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) return parsed;
    } catch { /* keep scanning upwards */ }
  }
  return null;
}

function fail(message, code, cause) {
  const err = new Error(message);
  err.code = code;
  if (cause) err.cause = cause;
  return err;
}

/**
 * Run a PowerShell script and resolve its last JSON line.
 * Rejects on timeout, spawn failure, non-zero exit code, or `{ ok: false }` payload.
 */
export function runPowerShell(script, args = [], { timeoutMs = 60000, errorPrefix = 'powershell' } = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(
      PS_EXE,
      ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', script, ...args],
      { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] },
    );
    let stdout = '';
    let stderr = '';
    let timedOut = false;
    let settled = false;

    const finish = (err, value) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (err) reject(err);
      else resolve(value);
    };

    const timer = setTimeout(() => {
      timedOut = true;
      try { child.kill(); } catch { /* ignore */ }
      // If the process somehow never emits close, fail deterministically anyway.
      setTimeout(() => finish(fail(`${errorPrefix} 超时（${timeoutMs}ms）`, 'PS_TIMEOUT')), 2000).unref();
    }, timeoutMs);

    child.stdout.setEncoding('utf8');
    child.stderr.setEncoding('utf8');
    child.stdout.on('data', (chunk) => { stdout += chunk; });
    child.stderr.on('data', (chunk) => { stderr += chunk; });
    child.on('error', (err) => {
      finish(fail(`无法启动 PowerShell（${path.basename(script)}）: ${err.message}`, 'PS_SPAWN_FAILED', err));
    });
    child.on('close', (code) => {
      if (timedOut) {
        finish(fail(`${errorPrefix} 超时（${timeoutMs}ms）`, 'PS_TIMEOUT'));
        return;
      }
      const parsed = parseLastJsonLine(stdout);
      if (parsed && parsed.ok === false) {
        finish(fail(parsed.error || `${errorPrefix} 执行失败`, 'PS_FAILED'));
        return;
      }
      if (code !== 0) {
        const detail = (stderr || stdout || 'no output').trim().slice(0, 400);
        finish(fail(`${errorPrefix} 失败（exit=${code}）: ${detail}`, 'PS_EXIT_NONZERO'));
        return;
      }
      if (!parsed) {
        const detail = (stdout || stderr || 'no output').trim().slice(0, 400);
        finish(fail(`${errorPrefix} 未返回 JSON: ${detail}`, 'PS_BAD_OUTPUT'));
        return;
      }
      finish(null, parsed);
    });
  });
}

/** Run ps/helper.ps1 with a temporary JSON payload file (deleted afterwards). */
export async function runHelper(action, payload = {}, timeoutMs = 60000) {
  const tmp = path.join(
    os.tmpdir(),
    `bgi-mcp-payload-${process.pid}-${Date.now()}-${Math.random().toString(16).slice(2)}.json`,
  );
  fs.writeFileSync(tmp, JSON.stringify(payload ?? {}), 'utf8');
  try {
    return await runPowerShell(HELPER, ['-Action', action, '-PayloadFile', tmp], {
      timeoutMs,
      errorPrefix: `helper ${action}`,
    });
  } finally {
    try { fs.unlinkSync(tmp); } catch { /* ignore */ }
  }
}
