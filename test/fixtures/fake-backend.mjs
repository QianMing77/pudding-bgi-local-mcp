#!/usr/bin/env node
// Minimal pudding-bgi-provider stand-in for gateway tests (stdio JSON-RPC 2.0).
import readline from 'node:readline';

const TOOL_NAMES = [
  'groups.list', 'connection.status', 'connection.connect', 'connection.disconnect',
  'api.search', 'api.describe', 'api.read', 'api.invoke', 'job.get', 'job.cancel',
  'run_script_groups', 'close_game', 'close_tool',
  'recovery.list', 'recovery.status', 'recovery.preview', 'recovery.restore',
  'fake.echo', 'fake.fail',
];

const tools = TOOL_NAMES.map((name) => ({
  name,
  description: `fake tool ${name}`,
  inputSchema: { type: 'object', properties: {}, additionalProperties: true },
}));

function send(obj) {
  process.stdout.write(`${JSON.stringify(obj)}\n`);
}

function handle(msg) {
  if (!msg || msg.jsonrpc !== '2.0') return;
  const { id, method, params } = msg;
  if (method === 'initialize') {
    send({
      jsonrpc: '2.0',
      id,
      result: {
        protocolVersion: '2024-11-05',
        capabilities: { tools: {} },
        serverInfo: { name: 'fake-backend', version: '0.0.0' },
      },
    });
    return;
  }
  if (method === 'notifications/initialized') return;
  if (method === 'tools/list') {
    send({ jsonrpc: '2.0', id, result: { tools } });
    return;
  }
  if (method === 'tools/call') {
    const name = params?.name;
    const args = params?.arguments ?? {};
    if (name === 'fake.fail') {
      send({
        jsonrpc: '2.0',
        id,
        error: { code: -32001, message: 'fake failure', data: { detail: 'boom' } },
      });
      return;
    }
    if (name === 'connection.status') {
      send({
        jsonrpc: '2.0',
        id,
        result: { content: [{ type: 'text', text: JSON.stringify({ connected: false }) }], isError: false },
      });
      return;
    }
    send({
      jsonrpc: '2.0',
      id,
      result: { content: [{ type: 'text', text: JSON.stringify({ name, args }) }], isError: false },
    });
    return;
  }
  if (id !== undefined && id !== null) {
    send({ jsonrpc: '2.0', id, error: { code: -32601, message: `Method not found: ${method}` } });
  }
}

const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
rl.on('line', (line) => {
  const text = String(line || '').trim();
  if (!text) return;
  try {
    handle(JSON.parse(text));
  } catch { /* ignore malformed input in fake backend */ }
});
rl.on('close', () => process.exit(0));
