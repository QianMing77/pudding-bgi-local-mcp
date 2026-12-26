import path from 'node:path';
import { ROOT } from './util.mjs';
import { runHelper, runPowerShell } from './powershell.mjs';
import { loadSettings, resolveBgiHome, exeOf } from './settings.mjs';
import { launchOneDragon, launchScriptGroups, closeProcesses, runtimeStatus } from './bgi.mjs';

const CHILD_PS = path.join(ROOT, 'ps', 'child-session.ps1');

export async function childStatus(settings = loadSettings()) {
  const status = await runtimeStatus(settings);
  const raw = status.raw;
  const childId = status.childSessionId;
  return {
    bgiHome: status.bgiHome,
    childSessionsEnabled: Boolean(raw.wts?.enabled),
    childSessionId: childId,
    childBgiProcesses: (raw.bgiProcesses ?? []).filter((p) => p.sessionId === childId),
    childGameProcesses: (raw.gameProcesses ?? []).filter((p) => p.sessionId === childId),
    rootBgiProcesses: (raw.bgiProcesses ?? []).filter((p) => p.sessionId === status.currentSessionId),
  };
}

export async function ensureChildSession(arg = {}, settings = loadSettings()) {
  const bgiHome = await resolveBgiHome(settings);
  const timeoutSeconds = Math.max(15, Math.min(600, Math.trunc(Number(arg.timeoutSeconds) || 150)));
  return runPowerShell(CHILD_PS, [
    '-BgiExe', exeOf(bgiHome),
    '-BgiRoot', bgiHome,
    '-TimeoutSeconds', String(timeoutSeconds),
  ], {
    timeoutMs: Math.max(90000, (timeoutSeconds + 90) * 1000),
    errorPrefix: 'child_session.ensure',
  });
}

export async function childStartOneDragon(arg = {}, settings = loadSettings()) {
  return launchOneDragon({ configName: arg.configName, target: 'child' }, settings);
}

export async function childStartGroups(arg = {}, settings = loadSettings()) {
  return launchScriptGroups({ groups: arg.groups, target: 'child' }, settings);
}

export async function childClose(kind, arg = {}, settings = loadSettings()) {
  return closeProcesses(kind, { ...arg, target: 'child' }, settings);
}
