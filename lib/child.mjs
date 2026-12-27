import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from './util.mjs';
import { runHelper, runPowerShell } from './powershell.mjs';
import { loadSettings, resolveBgiHome, exeOf } from './settings.mjs';
import { assertConfigName, clampInt, exactConfigNameMatches, normalizeGroups } from './validate.mjs';
import { runNativeStatus, collectPreflightFacts } from './probe.mjs';
import { assertDispatchAllowed, evaluateChildSessionPresence, evaluateIssues, evaluateWarnings, normalizeMinFreeCommitGB } from './preflight.mjs';

const CHILD_PS = path.join(ROOT, 'ps', 'child-session.ps1');

function readJson(file) {
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

function readConfig(bgiHome) {
  const file = path.join(bgiHome, 'User', 'config.json');
  if (!fs.existsSync(file)) throw new Error(`缺少配置文件: ${file}`);
  return readJson(file);
}

function listScriptGroups(bgiHome) {
  const dir = path.join(bgiHome, 'User', 'ScriptGroup');
  const out = [];
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (!entry.isFile() || !entry.name.toLowerCase().endsWith('.json')) continue;
    const full = path.join(dir, entry.name);
    const fileName = entry.name.slice(0, -5);
    let parsed = null;
    let parseError = null;
    try { parsed = readJson(full); } catch (err) { parseError = err.message; }
    out.push({
      groupName: parsed?.name ?? fileName,
      fileName,
      path: full,
      projectCount: Array.isArray(parsed?.projects) ? parsed.projects.length : null,
      parseError,
    });
  }
  return out;
}

function assertConfigExists(bgiHome, configName) {
  const name = assertConfigName(configName);
  const file = path.join(bgiHome, 'User', 'OneDragon', `${name}.json`);
  if (!fs.existsSync(file)) {
    const err = new Error(`找不到一条龙配置: ${file}`);
    err.code = 'ONEDRAGON_CONFIG_NOT_FOUND';
    throw err;
  }
  const parsed = readJson(file);
  if (!exactConfigNameMatches(name, parsed?.Name)) {
    const err = new Error(`配置文件名 "${name}" 与 JSON 内 Name "${parsed?.Name}" 不一致（BGI 区分大小写）`);
    err.code = 'ONEDRAGON_CONFIG_NAME_MISMATCH';
    throw err;
  }
  return { name, file, parsed };
}

function assertGroupsExist(bgiHome, groups) {
  const list = normalizeGroups(groups);
  const known = new Set(listScriptGroups(bgiHome).map((group) => group.fileName));
  const missing = list.filter((group) => !known.has(group));
  if (missing.length > 0) {
    const err = new Error(`未找到脚本组: ${missing.join(', ')}（已存在: ${[...known].join(', ') || '无'}）`);
    err.code = 'SCRIPT_GROUP_NOT_FOUND';
    throw err;
  }
  return list;
}

async function runtimeStatus(settings) {
  const bgiHome = await resolveBgiHome(settings);
  let raw = null;
  try {
    raw = await runNativeStatus();
  } catch {
    raw = await runHelper('status', { bgiExe: exeOf(bgiHome) }, settings.helperTimeoutMs);
  }
  return {
    bgiHome,
    raw,
    childSessionId: raw.wts?.childSessionId ?? null,
    currentSessionId: raw.currentSessionId ?? null,
  };
}

async function runDispatchPreflight(sessionId, arg) {
  let facts = null;
  try {
    facts = await collectPreflightFacts(sessionId);
  } catch {
    return; // Probe failure must not block task dispatch.
  }
  assertDispatchAllowed(facts, arg);
}

export async function childStatus(settings = loadSettings()) {
  const status = await runtimeStatus(settings);
  const raw = status.raw;
  const childId = status.childSessionId;
  const presence = evaluateChildSessionPresence(childId, raw);
  return {
    bgiHome: status.bgiHome,
    childSessionsEnabled: Boolean(raw.wts?.enabled),
    childSessionId: childId,
    childSessionStale: presence.stale,
    childBgiProcessCount: presence.bgiProcessCount,
    childGameProcessCount: presence.gameProcessCount,
    childBgiProcesses: (raw.bgiProcesses ?? []).filter((p) => p.sessionId === childId),
    childGameProcesses: (raw.gameProcesses ?? []).filter((p) => p.sessionId === childId),
    rootBgiProcesses: (raw.bgiProcesses ?? []).filter((p) => p.sessionId === status.currentSessionId),
  };
}

export async function ensureChildSession(arg = {}, settings = loadSettings()) {
  const bgiHome = await resolveBgiHome(settings);
  const timeoutSeconds = Math.max(15, Math.min(600, Math.trunc(Number(arg.timeoutSeconds) || 150)));
  const res = await runPowerShell(CHILD_PS, [
    '-BgiExe', exeOf(bgiHome),
    '-BgiRoot', bgiHome,
    '-TimeoutSeconds', String(timeoutSeconds),
  ], {
    timeoutMs: Math.max(90000, (timeoutSeconds + 90) * 1000),
    errorPrefix: 'child_session.ensure',
  });
  if (res.existed !== true || res.childSessionId == null) {
    return { ...res, stale: null, bgiProcessCount: null, gameProcessCount: null };
  }
  try {
    const status = await runtimeStatus(settings);
    const presence = evaluateChildSessionPresence(res.childSessionId, status.raw);
    const out = {
      ...res,
      stale: presence.stale,
      bgiProcessCount: presence.bgiProcessCount,
      gameProcessCount: presence.gameProcessCount,
    };
    if (presence.stale === true) {
      out.hint = '该子会话在本次 ensure 前已存在，BetterGI 0.69.0 仅认领自己创建的桌面分身，退出时不会自动注销此会话；请在主桌面关闭/注销该子会话，或确认其中 BetterGI 状态后继续。';
    }
    return out;
  } catch {
    return { ...res, stale: null, bgiProcessCount: null, gameProcessCount: null };
  }
}

export async function childStartOneDragon(arg = {}, settings = loadSettings()) {
  const bgiHome = await resolveBgiHome(settings);
  const exe = exeOf(bgiHome);
  let configName = arg.configName;
  if (!configName) {
    const cfg = readConfig(bgiHome);
    configName = cfg?.selectedOneDragonFlowConfigName || '默认配置';
  }
  const { name } = assertConfigExists(bgiHome, configName);

  const status = await runtimeStatus(settings);
  if (status.childSessionId == null) {
    const err = new Error('当前没有可用的 Child Session；无法把一条龙派发到子会话');
    err.code = 'CHILD_SESSION_NOT_FOUND';
    throw err;
  }
  await runDispatchPreflight(status.childSessionId, arg);
  const args = ['--instance', 'childSession', '--startOneDragon', name];
  const res = await runHelper('launch-in-session', {
    sessionId: status.childSessionId,
    exe,
    args,
    workDir: bgiHome,
  }, settings.helperTimeoutMs);
  return {
    ok: true,
    target: 'child',
    configName: name,
    childSessionId: status.childSessionId,
    helper: res,
  };
}

export async function childStartGroups(arg = {}, settings = loadSettings()) {
  const bgiHome = await resolveBgiHome(settings);
  const exe = exeOf(bgiHome);
  const groups = assertGroupsExist(bgiHome, arg.groups);

  const status = await runtimeStatus(settings);
  if (status.childSessionId == null) {
    const err = new Error('当前没有可用的 Child Session；无法把脚本组派发到子会话');
    err.code = 'CHILD_SESSION_NOT_FOUND';
    throw err;
  }
  await runDispatchPreflight(status.childSessionId, arg);
  const args = ['--instance', 'childSession', '--startGroups', ...groups];
  const res = await runHelper('launch-in-session', {
    sessionId: status.childSessionId,
    exe,
    args,
    workDir: bgiHome,
  }, settings.helperTimeoutMs);
  return { ok: true, target: 'child', groups, childSessionId: status.childSessionId, helper: res };
}

export async function childPreflight(arg = {}, settings = loadSettings()) {
  let sessionId = null;
  if (arg.sessionId !== undefined && arg.sessionId !== null) {
    sessionId = Number(arg.sessionId);
    if (!Number.isInteger(sessionId) || sessionId <= 0) {
      const err = new Error('sessionId 必须是正整数');
      err.code = 'INVALID_SESSION_ID';
      throw err;
    }
  }
  const status = await runtimeStatus(settings);
  if (sessionId == null) sessionId = status.childSessionId;
  const minFreeCommitGB = normalizeMinFreeCommitGB(arg.minFreeCommitGB);
  if (sessionId == null || sessionId <= 0) {
    return {
      childSessionId: status.childSessionId ?? null,
      ok: false,
      minFreeCommitGB,
      issues: [{ code: 'CHILD_SESSION_NOT_FOUND', message: '当前没有可用的 Child Session' }],
      warnings: [],
      facts: null,
    };
  }
  const facts = await collectPreflightFacts(sessionId);
  const issues = evaluateIssues(facts, { minFreeCommitGB });
  // WTSGetChildSessionId returns null inside the child session; use the parent-session lookup.
  const childSessionId = status.childSessionId ?? facts.wts?.childSessionId ?? null;
  const normalizedFacts = { ...facts, wts: { ...(facts.wts || {}), childSessionId } };
  return {
    childSessionId,
    sessionId,
    ok: issues.length === 0,
    minFreeCommitGB,
    issues,
    warnings: evaluateWarnings(normalizedFacts),
    facts: normalizedFacts,
  };
}

export async function childClose(kind, arg = {}, settings = loadSettings()) {
  const status = await runtimeStatus(settings);
  if (status.childSessionId == null) {
    return { ok: true, target: 'child', stopped: [], failed: [], note: '当前无 Child Session，无需处理' };
  }
  const names = kind === 'game' ? ['YuanShen.exe', 'GenshinImpact.exe'] : ['BetterGI.exe'];
  const gracefulSeconds = clampInt(arg.gracefulSeconds, 0, 3600, 5);
  const sessionId = status.childSessionId;
  const res = await runHelper('stop', { names, sessionId, gracefulSeconds }, settings.helperTimeoutMs);
  return { ok: true, target: 'child', names, sessionId, ...res };
}
