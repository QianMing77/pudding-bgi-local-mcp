#!/usr/bin/env node
// Local BetterGI MCP gateway (pudding-bgi 0.1.6 injection backend + child-session automation).
// Transport: MCP stdio (newline-delimited JSON-RPC 2.0). Logs go to stderr only.
import readline from 'node:readline';
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, readPackageInfo } from './lib/util.mjs';
import { loadSettings, resolveBgiHome } from './lib/settings.mjs';
import { Backend } from './lib/backend.mjs';
import { EXTRA_TOOLS, isExtraTool, callExtraTool } from './lib/extra-tools.mjs';
import {
  normalizeName, blockReason, isReadOnlyTool, textResult, errorResult,
} from './lib/protocol.mjs';

function log(msg) {
  process.stderr.write(`${msg}\n`);
}

const NODE_MAJOR = Number(process.versions.node.split('.')[0]);
if (NODE_MAJOR < 22) {
  log(`[bgi-mcp] 需要 Node.js 22 及以上，当前: ${process.versions.node}`);
  process.exit(1);
}
if (process.platform !== 'win32') {
  log(`[bgi-mcp] 仅支持 Windows（win32），当前平台: ${process.platform}`);
  process.exit(1);
}

let settings;
let pkg;
try {
  settings = loadSettings();
  pkg = readPackageInfo();
} catch (err) {
  log(`[bgi-mcp] 启动配置失败: ${err.message}`);
  process.exit(1);
}

const SERVER_INFO = { name: settings.serverName || 'pudding-bgi-local', version: pkg.version };
const BACKEND_EXE = path.join(ROOT, 'backend', 'pudding-bgi-provider.exe');
const PUDDING_DATA = path.join(settings.dataDir, 'pudding');
const UPSTREAM_VERSION = (() => {
  try {
    return JSON.parse(fs.readFileSync(path.join(ROOT, 'backend', 'version.json'), 'utf8')).version || 'unknown';
  } catch {
    return 'unknown';
  }
})();
const SERVER_INSTRUCTIONS = '本地 BetterGI MCP：后端为注入桥（pudding-bgi 0.1.6），提供完整 BGI 内部 API/游戏状态读取/脚本组编辑能力；另附 child_session.* 工具负责界面自动化创建子会话与在子会话内派发。安全提示：本工具驱动游戏自动化，可能违反游戏服务协议并导致账号封停或虚拟物品损失；仅在用户明确要求执行游戏操作时调用写类工具，不要因工具失败而擅自重复派发，未经用户明确授权不得删除配置组、脚本资源或更改账号/通知设置。';

let backend = null;
function getBackend() {
  if (!backend) {
    backend = new Backend({
      exe: BACKEND_EXE,
      dataDir: PUDDING_DATA,
      settings,
      log,
      backendScript: process.env.BGI_MCP_BACKEND_SCRIPT || '',
      resolveHome: () => resolveBgiHome(settings),
      clientVersion: pkg.version,
    });
  }
  return backend;
}

// Serialize write operations so UI automation and provider mutations never overlap.
let mutationChain = Promise.resolve();
function withWriteLock(task) {
  const run = mutationChain.then(task, task);
  mutationChain = run.then(() => undefined, () => undefined);
  return run;
}

function send(obj) {
  process.stdout.write(`${JSON.stringify(obj)}\n`);
}
function ok(id, result) {
  send({ jsonrpc: '2.0', id, result });
}
function fail(id, code, message) {
  send({ jsonrpc: '2.0', id, error: { code, message } });
}

function blockedResult(blocked) {
  return errorResult(Object.assign(new Error(blocked.message), { code: blocked.code }), blocked.code);
}

async function handleMessage(msg) {
  if (!msg || typeof msg !== 'object' || msg.jsonrpc !== '2.0') return;
  const { id, method, params } = msg;
  const isNotification = id === undefined || id === null;
  try {
    if (method === 'initialize') {
      let backendNote = `backend=injection-provider(pudding-bgi ${UPSTREAM_VERSION} vendored)`;
      try {
        await getBackend().start();
      } catch (err) {
        backendNote = `backend=unavailable(${err.message})`;
        log(`[bgi-mcp] backend start failed: ${err.message}`);
      }
      ok(id, {
        protocolVersion: params?.protocolVersion || '2024-11-05',
        capabilities: { tools: { listChanged: false } },
        serverInfo: SERVER_INFO,
        instructions: SERVER_INSTRUCTIONS,
        backend: backendNote,
      });
      return;
    }
    if (method === 'notifications/initialized' || method === 'initialized') return;
    if (method === 'ping') {
      ok(id, {});
      return;
    }

    if (method === 'tools/list') {
      let backendTools = [];
      try {
        const b = await getBackend().start();
        backendTools = b.tools;
      } catch (err) {
        log(`[bgi-mcp] tools/list backend error: ${err.message}`);
      }
      ok(id, { tools: [...backendTools, ...EXTRA_TOOLS] });
      return;
    }

    if (method === 'tools/call') {
      const rawName = params?.name;
      const args = params?.arguments ?? {};
      const name = normalizeName(rawName);
      const blocked = blockReason(name, settings);
      if (blocked) {
        ok(id, blockedResult(blocked));
        return;
      }
      const invoke = async () => {
        if (isExtraTool(name)) {
          return textResult(await callExtraTool(name, args, settings));
        }
        const b = await getBackend().start();
        const providerNames = new Set(b.tools.map((tool) => tool.name));
        if (!providerNames.has(name)) {
          const err = new Error(`未知工具: ${name}`);
          err.code = 'TOOL_NOT_FOUND';
          throw err;
        }
        return b.callTool(name, args);
      };
      try {
        const result = isReadOnlyTool(name) ? await invoke() : await withWriteLock(invoke);
        ok(id, result);
      } catch (err) {
        ok(id, errorResult(err, isExtraTool(name) ? 'CHILD_TOOL_ERROR' : 'BACKEND_ERROR'));
      }
      return;
    }

    if (method === 'resources/list') {
      ok(id, { resources: [] });
      return;
    }
    if (method === 'prompts/list') {
      ok(id, { prompts: [] });
      return;
    }
    if (method === 'shutdown') {
      ok(id, {});
      shutdown(0);
      return;
    }
    if (!isNotification) fail(id, -32601, `Method not found: ${method}`);
  } catch (err) {
    if (!isNotification) fail(id, -32603, err.message || String(err));
  }
}

let exiting = false;
async function shutdown(code = 0) {
  if (exiting) return;
  exiting = true;
  try {
    if (backend) await backend.stop();
  } catch {}
  process.exit(code);
}

process.on('SIGINT', () => { shutdown(0); });
process.on('SIGTERM', () => { shutdown(0); });

function main() {
  log(`[bgi-mcp] started ${SERVER_INFO.name}@${SERVER_INFO.version}; backend=${BACKEND_EXE}`);
  const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
  let pending = 0;
  let closed = false;
  const maybeExit = () => {
    if (closed && pending === 0) shutdown(0);
  };
  rl.on('line', (line) => {
    const text = line.trim();
    if (!text) return;
    let msg;
    try {
      msg = JSON.parse(text);
    } catch (err) {
      log(`[bgi-mcp] bad json: ${err.message}`);
      return;
    }
    const list = Array.isArray(msg) ? msg : [msg];
    for (const item of list) {
      pending += 1;
      handleMessage(item)
        .catch((err) => log(`[bgi-mcp] handler error: ${err.message}`))
        .finally(() => {
          pending -= 1;
          maybeExit();
        });
    }
  });
  rl.on('close', () => {
    closed = true;
    maybeExit();
  });
}

main();
