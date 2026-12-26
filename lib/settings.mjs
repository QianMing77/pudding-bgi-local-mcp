import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from './util.mjs';
import { runHelper } from './powershell.mjs';

/** Settings defaults. Keep config.example.json strictly in sync (tested by unit test). */
export const DEFAULTS = {
  bgiHome: '',
  dataDir: 'data',
  bridgeListen: '127.0.0.1:26101',
  timeoutMs: 30000,
  helperTimeoutMs: 60000,
  backendTimeoutMs: 3600000,
  allowWrite: true,
  disabledMethods: [],
  serverName: 'pudding-bgi-local',
};

const STRING_FIELDS = new Set(['bgiHome', 'dataDir', 'bridgeListen', 'serverName']);
const POSITIVE_INT_FIELDS = new Set(['timeoutMs', 'helperTimeoutMs', 'backendTimeoutMs']);
const ALLOWED_KEYS = new Set(Object.keys(DEFAULTS));

function fieldError(field, expected, value) {
  return new Error(`配置项 "${field}" 必须是${expected}，收到: ${JSON.stringify(value)}`);
}

export function validateFileSettings(raw, file = 'config.json') {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new Error(`配置文件 ${file} 顶层必须是 JSON 对象`);
  }
  const settings = {};
  const warnings = [];
  for (const [key, value] of Object.entries(raw)) {
    if (!ALLOWED_KEYS.has(key)) {
      warnings.push(`忽略未知配置项 "${key}"（${file}）`);
      continue;
    }
    if (key === 'allowWrite') {
      if (typeof value !== 'boolean') throw fieldError(key, '布尔值 true/false', value);
      settings[key] = value;
      continue;
    }
    if (key === 'disabledMethods') {
      if (!Array.isArray(value) || value.some((item) => typeof item !== 'string')) {
        throw fieldError(key, '字符串数组', value);
      }
      settings[key] = value.map((item) => item.trim()).filter(Boolean);
      continue;
    }
    if (STRING_FIELDS.has(key)) {
      if (typeof value !== 'string') throw fieldError(key, '字符串', value);
      const trimmed = value.trim();
      if (key !== 'bgiHome' && !trimmed) throw fieldError(key, '非空字符串', value);
      if (key === 'bridgeListen' && !/^[^:\s]+:\d{1,5}$/.test(trimmed)) {
        throw fieldError(key, 'host:port 形式（例如 127.0.0.1:26101）', value);
      }
      settings[key] = trimmed;
      continue;
    }
    if (POSITIVE_INT_FIELDS.has(key)) {
      if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) {
        throw fieldError(key, '正数（毫秒）', value);
      }
      settings[key] = Math.trunc(value);
      continue;
    }
  }
  return { settings, warnings };
}

export function mergeSettings(fileSettings = {}, env = process.env, root = ROOT) {
  const merged = { ...DEFAULTS, ...fileSettings };
  if (env.BGI_HOME) merged.bgiHome = env.BGI_HOME;
  if (env.BGI_MCP_DATA_DIR) merged.dataDir = env.BGI_MCP_DATA_DIR;
  const allowWriteEnv = String(env.BGI_MCP_ALLOW_WRITE ?? '').toLowerCase();
  if (allowWriteEnv === '0' || allowWriteEnv === 'false') merged.allowWrite = false;
  merged.disabledMethods = Array.isArray(merged.disabledMethods)
    ? merged.disabledMethods.map(String)
    : [];
  merged.dataDir = path.isAbsolute(merged.dataDir) ? merged.dataDir : path.resolve(root, merged.dataDir);
  return merged;
}

export function configPath() {
  return process.env.BGI_MCP_CONFIG || path.join(ROOT, 'config.json');
}

let cached = null;

export function loadSettings(force = false) {
  if (cached && !force) return cached;
  let fileSettings = {};
  const file = configPath();
  try {
    if (fs.existsSync(file)) {
      const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
      const result = validateFileSettings(raw, file);
      for (const warning of result.warnings) {
        process.stderr.write(`[bgi-mcp] 配置警告: ${warning}\n`);
      }
      fileSettings = result.settings;
    }
  } catch (err) {
    throw new Error(`配置读取失败 ${file}: ${err.message}`);
  }
  cached = mergeSettings(fileSettings, process.env, ROOT);
  return cached;
}

export function resetSettingsCache() {
  cached = null;
}

export function exeOf(bgiHome) {
  return path.join(bgiHome, 'BetterGI.exe');
}

let resolvedHome = null;

export async function resolveBgiHome(settings = loadSettings()) {
  if (resolvedHome) return resolvedHome;
  const candidates = [];
  if (settings.bgiHome) candidates.push(settings.bgiHome);
  if (process.env.BGI_HOME) candidates.push(process.env.BGI_HOME);
  for (const candidate of candidates) {
    if (candidate && fs.existsSync(exeOf(candidate))) {
      resolvedHome = candidate;
      return resolvedHome;
    }
  }
  try {
    const found = await runHelper('discover', {}, settings.helperTimeoutMs);
    if (found && found.bgiHome && fs.existsSync(path.join(found.bgiHome, 'BetterGI.exe'))) {
      resolvedHome = found.bgiHome;
      return resolvedHome;
    }
  } catch (err) {
    throw new Error(`未找到 BetterGI 安装目录（可在 config.json 设置 bgiHome 或环境变量 BGI_HOME）: ${err.message}`);
  }
  throw new Error('未找到 BetterGI 安装目录（可在 config.json 设置 bgiHome 或环境变量 BGI_HOME）');
}

export function resetHomeCache() {
  resolvedHome = null;
}
