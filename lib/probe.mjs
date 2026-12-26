// Optional native ChildProbe runner with PowerShell fallback so clones without .NET SDK work unchanged.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { ROOT } from './util.mjs';
import { runHelper, runPowerShell } from './powershell.mjs';

const execFileAsync = promisify(execFile);
const PROBE_EXE = path.join(ROOT, 'native', 'ChildProbe', 'publish', 'ChildProbe.exe');
const PREFLIGHT_PS = path.join(ROOT, 'ps', 'preflight.ps1');
const PROBE_TIMEOUT_MS = 8000;

export function nativeProbePath() {
  return fs.existsSync(PROBE_EXE) ? PROBE_EXE : null;
}

export function defaultOutputLogPath() {
  return path.join(os.homedir(), 'AppData', 'LocalLow', 'miHoYo', '原神', 'output_log.txt');
}

/** Runs `ChildProbe status` from the current session; throws on failure so caller can fall back. */
export async function runNativeStatus() {
  const exe = nativeProbePath();
  if (!exe) throw new Error('ChildProbe not built');
  const { stdout } = await execFileAsync(exe, ['status'], {
    timeout: PROBE_TIMEOUT_MS,
    windowsHide: true,
    encoding: 'utf8',
    maxBuffer: 4 * 1024 * 1024,
  });
  const parsed = JSON.parse(String(stdout).trim());
  if (!parsed || typeof parsed.currentSessionId !== 'number' || !Array.isArray(parsed.bgiProcesses)) {
    throw new Error('ChildProbe status returned unexpected payload');
  }
  return parsed;
}

async function runPreflightViaNative(sessionId) {
  const exe = nativeProbePath();
  if (!exe) throw new Error('ChildProbe not built');
  const outFile = path.join(
    os.tmpdir(),
    `bgi-mcp-preflight-${process.pid}-${Date.now()}-${Math.random().toString(16).slice(2)}.json`,
  );
  try {
    await runHelper('launch-in-session', {
      sessionId,
      exe,
      args: ['preflight', '--session', String(sessionId), '--out', outFile, '--log', defaultOutputLogPath()],
      workDir: path.dirname(exe),
    }, PROBE_TIMEOUT_MS * 2);
    const deadline = Date.now() + PROBE_TIMEOUT_MS * 2;
    while (Date.now() < deadline) {
      if (fs.existsSync(outFile)) {
        const text = fs.readFileSync(outFile, 'utf8');
        if (text.trim()) return JSON.parse(text);
      }
      await new Promise((r) => setTimeout(r, 150));
    }
    throw new Error('等待 ChildProbe 预检结果超时');
  } finally {
    try { fs.rmSync(outFile, { force: true }); } catch {}
  }
}

async function runPreflightViaPowerShell(sessionId) {
  const res = await runPowerShell(PREFLIGHT_PS, ['-SessionId', String(sessionId), '-LogPath', defaultOutputLogPath()], {
    timeoutMs: 45000,
    errorPrefix: 'preflight',
  });
  return res;
}

/** Collects preflight facts for a target session, preferring the native probe in-session worker. */
export async function collectPreflightFacts(sessionId) {
  try {
    return await runPreflightViaNative(sessionId);
  } catch {
    return runPreflightViaPowerShell(sessionId);
  }
}
