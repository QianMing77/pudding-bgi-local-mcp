import { codedError } from './protocol.mjs';

export const DEFAULT_MIN_FREE_COMMIT_GB = 6;

/** minFreeCommitGB <= 0 disables the memory check; non-finite input falls back to the default. */
export function normalizeMinFreeCommitGB(value) {
  if (value === undefined || value === null) return DEFAULT_MIN_FREE_COMMIT_GB;
  const n = Number(value);
  if (!Number.isFinite(n)) return DEFAULT_MIN_FREE_COMMIT_GB;
  return n >= 0 ? n : DEFAULT_MIN_FREE_COMMIT_GB;
}

/** Resident `--instance childSession` UI does not carry task flags and is allowed to stay open. */
export function isTaskBgiProcess(proc) {
  const cmd = String(proc?.cmd || '');
  return cmd.includes('--startOneDragon') || cmd.includes('--startGroups');
}

/**
 * Counts target-session processes and flags stale sessions (session exists, no BetterGI process in it).
 * Unknown session or missing process lists return null fields so probe failures are not reported as stale.
 */
export function evaluateChildSessionPresence(sessionId, facts = {}) {
  if (sessionId == null || !Array.isArray(facts?.bgiProcesses) || !Array.isArray(facts?.gameProcesses)) {
    return { bgiProcessCount: null, gameProcessCount: null, stale: null };
  }
  const bgiProcessCount = facts.bgiProcesses.filter((p) => p && p.sessionId === sessionId).length;
  const gameProcessCount = facts.gameProcesses.filter((p) => p && p.sessionId === sessionId).length;
  return { bgiProcessCount, gameProcessCount, stale: bgiProcessCount === 0 };
}

export function evaluateIssues(facts = {}, { minFreeCommitGB = DEFAULT_MIN_FREE_COMMIT_GB } = {}) {
  const issues = [];
  const minGb = normalizeMinFreeCommitGB(minFreeCommitGB);

  const freeGb = facts?.memory?.freeCommitGB;
  if (minGb > 0 && typeof freeGb === 'number' && freeGb < minGb) {
    issues.push({
      code: 'COMMIT_HEADROOM_LOW',
      message: `可用提交内存 ${freeGb} GB，低于要求阈值 ${minGb} GB`,
    });
  }

  const dialogs = Array.isArray(facts?.blockingDialogs) ? facts.blockingDialogs : [];
  if (dialogs.length > 0) {
    const desc = dialogs.map((d) => `${d.name}(PID ${d.pid})`).join('、');
    issues.push({ code: 'CHILD_BLOCKING_DIALOG', message: `子会话存在抢焦点窗口：${desc}` });
  }

  const sid = facts?.sessionId;
  const runningTasks = (Array.isArray(facts?.bgiProcesses) ? facts.bgiProcesses : [])
    .filter((p) => p.sessionId === sid && isTaskBgiProcess(p));
  if (runningTasks.length > 0) {
    issues.push({
      code: 'CHILD_TASK_ALREADY_RUNNING',
      message: `子会话已有任务实例运行（PID: ${runningTasks.map((p) => p.pid).join(', ')}）`,
    });
  }

  const gw = facts?.gameWindow;
  if (gw?.found && gw.minimized) {
    issues.push({ code: 'CHILD_GAME_MINIMIZED', message: '子会话内原神窗口处于最小化状态' });
  }

  if (facts?.gameGraphics?.deviceRemovedLoop) {
    issues.push({
      code: 'GAME_DEVICE_REMOVED',
      message: '原神日志尾部仍出现 0x887a0005 显卡设备移除错误，需重启游戏后再派发',
    });
  }
  return issues;
}

export function evaluateWarnings(facts = {}) {
  const warnings = [];
  const sid = facts?.sessionId;
  const hasGame = (Array.isArray(facts?.gameProcesses) ? facts.gameProcesses : [])
    .some((p) => p.sessionId === sid);
  if (hasGame && facts?.gameGraphics?.gpuClass === 'Integrated') {
    warnings.push('原神当前渲染在集成显卡上；如需独显可在原神启动参数中指定 -gpu <索引>');
  }
  return warnings;
}

export function assertDispatchAllowed(facts, arg = {}) {
  if (arg.skipPreflight === true) return;
  const minFreeCommitGB = normalizeMinFreeCommitGB(arg.minFreeCommitGB);
  const issues = evaluateIssues(facts, { minFreeCommitGB });
  if (issues.length === 0) return;
  const err = codedError(`子会话派单预检未通过：${issues.map((i) => i.message).join('；')}`, issues[0].code);
  err.data = {
    issues,
    minFreeCommitGB,
    hint: '确认风险后可传 skipPreflight: true 跳过预检，或调整 minFreeCommitGB（0 为关闭内存检查）',
  };
  throw err;
}
