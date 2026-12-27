import {
  childStatus,
  childPreflight,
  ensureChildSession,
  childStartOneDragon,
  childStartGroups,
  childClose,
} from './child.mjs';

const GATE_PROPS = {
  minFreeCommitGB: { type: 'number', minimum: 0, description: '派单前要求的可用提交内存下限（GB），默认 6；传 0 关闭内存检查' },
  skipPreflight: { type: 'boolean', description: '传 true 跳过派单前预检（默认 false）' },
};

export const EXTRA_TOOLS = [
  {
    name: 'child_session.status',
    title: '子会话状态',
    description: '只读：查看 Child Session 开关、当前 Child Session ID、子会话内的 BetterGI 与原神进程，以及 childSessionStale / childBgiProcessCount / childGameProcessCount（BetterGI 0.69.0 桌面分身归属语义）。只读查询，不会启动、修改或关闭任何游戏任务。',
    inputSchema: { type: 'object', properties: {}, additionalProperties: true },
  },
  {
    name: 'child_session.preflight',
    title: '子会话环境预检',
    description: '只读：检查子会话提交内存余量、抢焦点弹窗、已运行任务实例、游戏最小化与显卡移除日志，返回 issues、warnings 与原始 facts。不启动、修改或关闭任何进程。',
    inputSchema: {
      type: 'object',
      properties: {
        sessionId: { type: 'integer', minimum: 1, description: '要检查的目标会话 ID；缺省取当前 Child Session ID' },
        minFreeCommitGB: { type: 'number', minimum: 0, description: '内存余量检查阈值（GB），默认 6；传 0 关闭该项检查' },
      },
      additionalProperties: true,
    },
  },
  {
    name: 'child_session.ensure',
    title: '创建并连接桌面分身子会话（界面自动化）',
    description: '界面自动化：启动/复用根 BetterGI，在主页「启动」中点击「BetterGI 桌面分身 → 打开 → 启动」，轮询 WTS 直到 Child Session 建立并返回其 Session ID。主桌面需已登录解锁。已有子会话时直接返回 existed:true，并追加 stale / bgiProcessCount / gameProcessCount 与提示。注意：会通过界面自动化点击根 BetterGI 界面，仅在用户明确要求创建或打开子会话时调用。',
    inputSchema: {
      type: 'object',
      properties: {
        timeoutSeconds: {
          type: 'number',
          minimum: 15,
          maximum: 600,
          default: 150,
          description: '等待子会话建立的秒数（15-600，默认 150）',
        },
      },
      additionalProperties: true,
    },
  },
  {
    name: 'child_session.start_one_dragon',
    title: '在子会话内启动一条龙',
    description: '在已存在的 Child Session 内通过临时计划任务启动 BetterGI.exe --instance childSession --startOneDragon "<配置名>"。注意：会在子会话内实际运行游戏任务，可能导致游戏协议违约与账号处罚，须由用户明确要求后方可调用。',
    inputSchema: {
      type: 'object',
      properties: {
        configName: { type: 'string', description: '一条龙配置名；缺省取 config.json 的 selectedOneDragonFlowConfigName' },
        ...GATE_PROPS,
      },
      additionalProperties: true,
    },
  },
  {
    name: 'child_session.start_groups',
    title: '在子会话内运行脚本组',
    description: '在已存在的 Child Session 内通过临时计划任务启动 BetterGI.exe --instance childSession --startGroups <组名...>。注意：会在子会话内实际运行游戏任务，可能导致游戏协议违约与账号处罚，须由用户明确要求后方可调用。',
    inputSchema: {
      type: 'object',
      properties: {
        groups: {
          type: 'array',
          items: { type: 'string' },
          minItems: 1,
          description: 'User/ScriptGroup 下的脚本组名（不含 .json 扩展名）',
        },
        ...GATE_PROPS,
      },
      required: ['groups'],
      additionalProperties: true,
    },
  },
  {
    name: 'child_session.close_game',
    title: '关闭子会话内的原神',
    description: '仅结束 Child Session 会话内的原神进程。注意：会中断子会话内正在运行的游戏与任务，仅在用户明确要求关闭时调用。',
    inputSchema: {
      type: 'object',
      properties: {
        gracefulSeconds: { type: 'number', minimum: 0, maximum: 3600, default: 5, description: '等待窗口正常关闭的秒数' },
      },
      additionalProperties: true,
    },
  },
  {
    name: 'child_session.close_tool',
    title: '关闭子会话内的 BetterGI',
    description: '仅结束 Child Session 会话内的 BetterGI 进程。注意：会关闭子会话内的 BetterGI 并中断其自动化任务，仅在用户明确要求关闭时调用。',
    inputSchema: {
      type: 'object',
      properties: {
        gracefulSeconds: { type: 'number', minimum: 0, maximum: 3600, default: 5, description: '等待窗口正常关闭的秒数' },
      },
      additionalProperties: true,
    },
  },
];

const EXTRA_NAMES = new Set(EXTRA_TOOLS.map((tool) => tool.name));

export function isExtraTool(name) {
  return EXTRA_NAMES.has(name);
}

export async function callExtraTool(name, args = {}, settings) {
  switch (name) {
    case 'child_session.status':
      return childStatus(settings);
    case 'child_session.preflight':
      return childPreflight(args, settings);
    case 'child_session.ensure':
      return ensureChildSession(args, settings);
    case 'child_session.start_one_dragon':
      return childStartOneDragon(args, settings);
    case 'child_session.start_groups':
      return childStartGroups(args, settings);
    case 'child_session.close_game':
      return childClose('game', args, settings);
    case 'child_session.close_tool':
      return childClose('tool', args, settings);
    default: {
      const err = new Error(`未知工具: ${name}`);
      err.code = 'TOOL_NOT_FOUND';
      throw err;
    }
  }
}
