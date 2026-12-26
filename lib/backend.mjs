// MCP stdio client around the vendored pudding-bgi 0.1.6 provider (injection bridge runtime).
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';

function backendError(message, code, cause) {
  const err = new Error(message);
  err.code = code;
  if (cause) err.cause = cause;
  return err;
}

export class Backend {
  constructor({ exe, dataDir, settings, log = () => {}, backendScript = '', resolveHome = async () => '' }) {
    this.exe = exe;
    this.dataDir = dataDir;
    this.settings = settings;
    this.log = log;
    this.backendScript = backendScript;
    this.resolveHome = resolveHome;
    this.child = null;
    this.nextId = 1000;
    this.pending = new Map();
    this.tools = [];
    this.ready = false;
    this.starting = null;
  }

  prepareDataDir(bgiHome) {
    fs.mkdirSync(this.dataDir, { recursive: true });
    const cfgFile = path.join(this.dataDir, 'bridge.config.json');
    const resolvedExe = bgiHome ? path.join(bgiHome, 'BetterGI.exe') : '';
    if (!fs.existsSync(cfgFile)) {
      const cfg = {
        bettergiPath: resolvedExe,
        disabledMethods: [],
        enabled: true,
        groups: {
          command: true, gametask: true, lifecycle: true, repository: true,
          runtime: true, scheduler: true, setting: true, settings: true, workflow: true,
        },
        listen: this.settings.bridgeListen || '127.0.0.1:26101',
        requireConfirmation: false,
        token: '',
        userDirectory: path.join(this.dataDir, 'user'),
      };
      fs.writeFileSync(cfgFile, JSON.stringify(cfg, null, 2), 'utf8');
      return cfgFile;
    }
    try {
      const cfg = JSON.parse(fs.readFileSync(cfgFile, 'utf8'));
      let changed = false;
      if (!cfg.bettergiPath && resolvedExe) {
        cfg.bettergiPath = resolvedExe;
        changed = true;
      }
      if (this.settings.bridgeListen && cfg.listen !== this.settings.bridgeListen) {
        this.log(`[bgi-mcp] 保留已有 bridge.config.json 的 listen=${cfg.listen}（配置项 bridgeListen=${this.settings.bridgeListen} 只在首次生成时生效）`);
      }
      if (changed) fs.writeFileSync(cfgFile, JSON.stringify(cfg, null, 2), 'utf8');
    } catch (err) {
      this.log(`[bgi-mcp] 现有 bridge.config.json 无法解析，保持原样: ${err.message}`);
    }
    return cfgFile;
  }

  _spawnSpec() {
    if (this.backendScript) {
      return {
        command: process.execPath,
        args: [this.backendScript],
        cwd: path.dirname(this.backendScript),
      };
    }
    return { command: this.exe, args: [], cwd: path.dirname(this.exe) };
  }

  _spawn() {
    const spec = this._spawnSpec();
    const child = spawn(spec.command, spec.args, {
      cwd: spec.cwd,
      env: { ...process.env, PUDDING_PLUGIN_DATA_DIR: this.dataDir },
      stdio: ['pipe', 'pipe', 'pipe'],
      windowsHide: true,
    });
    this.child = child;
    child.stderr.setEncoding('utf8');
    child.stderr.on('data', (data) => this.log(`[backend] ${String(data).trim()}`));
    child.stdin.on('error', (err) => {
      this.log(`[backend] stdin error: ${err.message}`);
      this._rejectPending(backendError(`backend stdin 错误: ${err.message}`, 'BACKEND_STDIN_ERROR', err));
    });
    const rl = readline.createInterface({ input: child.stdout, crlfDelay: Infinity });
    rl.on('line', (line) => this._onLine(line));
    child.on('error', (err) => {
      this.log(`[backend] spawn error: ${err.message}`);
      if (this.child === child) {
        this.child = null;
        this.ready = false;
        this.tools = [];
      }
      this._rejectPending(backendError(`无法启动 backend: ${err.message}`, 'BACKEND_SPAWN_FAILED', err));
    });
    child.on('exit', (code) => {
      if (this.child !== child) return;
      this.log(`[backend] provider exited code=${code}`);
      this.child = null;
      this.ready = false;
      this.tools = [];
      this._rejectPending(backendError(`backend provider 已退出（code=${code}）`, 'BACKEND_EXITED'));
    });
  }

  _rejectPending(err) {
    for (const [, pending] of this.pending) {
      clearTimeout(pending.timer);
      pending.reject(err);
    }
    this.pending.clear();
  }

  async request(method, params = {}, timeoutMs = this.settings.timeoutMs || 30000) {
    if (!this.child || this.child.killed || !this.child.stdin || this.child.stdin.destroyed) {
      throw backendError('backend provider 未运行', 'BACKEND_NOT_RUNNING');
    }
    const id = this.nextId++;
    const msg = { jsonrpc: '2.0', id, method, params };
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        if (this.pending.delete(id)) {
          reject(backendError(`backend ${method} 超时（${timeoutMs}ms）`, 'BACKEND_TIMEOUT'));
        }
      }, timeoutMs);
      this.pending.set(id, { resolve, reject, timer });
      try {
        this.child.stdin.write(`${JSON.stringify(msg)}\n`);
      } catch (err) {
        clearTimeout(timer);
        this.pending.delete(id);
        reject(backendError(`backend ${method} 写入失败: ${err.message}`, 'BACKEND_WRITE_FAILED', err));
      }
    });
  }

  notify(method, params = {}) {
    if (!this.child || this.child.killed || !this.child.stdin) return;
    try {
      this.child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', method, params })}\n`);
    } catch (err) {
      this.log(`[backend] notify ${method} failed: ${err.message}`);
    }
  }

  async _doStart() {
    let bgiHome = '';
    try {
      bgiHome = String((await this.resolveHome()) || '');
    } catch (err) {
      this.log(`[bgi-mcp] 启动时未能解析 BetterGI 目录（可稍后通过 connection.connect 指定）: ${err.message}`);
    }
    this.prepareDataDir(bgiHome);
    this._spawn();
    try {
      await this.request('initialize', {
        protocolVersion: '2024-11-05',
        capabilities: {},
        clientInfo: { name: 'pudding-bgi-gateway', version: '0.2.0' },
      }, this.settings.timeoutMs || 30000);
      this.notify('notifications/initialized');
      const list = await this.request('tools/list', {}, this.settings.timeoutMs || 30000);
      this.tools = Array.isArray(list?.tools) ? list.tools : [];
      this.ready = true;
      return this;
    } catch (err) {
      this._teardown(err);
      throw err;
    }
  }

  _teardown(reason) {
    const child = this.child;
    this.child = null;
    this.ready = false;
    this.tools = [];
    if (child && !child.killed) {
      try { child.kill(); } catch { /* ignore */ }
    }
    this._rejectPending(reason || backendError('backend 已停止', 'BACKEND_STOPPED'));
  }

  async start() {
    if (this.ready) return this;
    if (this.starting) return this.starting;
    this.starting = this._doStart().finally(() => { this.starting = null; });
    return this.starting;
  }

  _onLine(line) {
    const text = String(line || '').trim();
    if (!text) return;
    let msg;
    try {
      msg = JSON.parse(text);
    } catch (err) {
      this.log(`[backend] bad json: ${err.message}`);
      return;
    }
    if (msg.id != null && this.pending.has(msg.id)) {
      const pending = this.pending.get(msg.id);
      this.pending.delete(msg.id);
      clearTimeout(pending.timer);
      if (msg.error) {
        const err = backendError(msg.error.message || JSON.stringify(msg.error), msg.error.code ?? 'BACKEND_ERROR');
        if (msg.error.data !== undefined) err.data = msg.error.data;
        pending.reject(err);
      } else {
        pending.resolve(msg.result);
      }
    }
    // backend notifications are ignored for now
  }

  async callTool(name, args = {}, timeoutMs) {
    await this.start();
    return this.request(
      'tools/call',
      { name, arguments: args || {} },
      timeoutMs ?? (this.settings.backendTimeoutMs || 3600000),
    );
  }

  async stop() {
    const child = this.child;
    this.child = null;
    this.ready = false;
    this.tools = [];
    const stoppedError = backendError('backend 已停止', 'BACKEND_STOPPED');
    this._rejectPending(stoppedError);
    if (!child) return;
    const exited = new Promise((resolve) => child.once('exit', resolve));
    try { child.stdin.end(); } catch { /* ignore */ }
    try { child.kill(); } catch { /* ignore */ }
    await Promise.race([exited, new Promise((resolve) => setTimeout(resolve, 1500))]);
  }
}
