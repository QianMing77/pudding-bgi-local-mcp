import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { startServer, makeFakeBgiHome, removeDir } from './helpers/harness.mjs';

const PROVIDER_TOOLS = [
  'groups.list', 'connection.status', 'connection.connect', 'connection.disconnect',
  'api.search', 'api.describe', 'api.read', 'api.invoke', 'job.get', 'job.cancel',
  'run_script_groups', 'close_game', 'close_tool',
  'recovery.list', 'recovery.status', 'recovery.preview', 'recovery.restore',
];
const EXTRA_TOOLS = [
  'child_session.status', 'child_session.preflight', 'child_session.ensure', 'child_session.start_one_dragon',
  'child_session.start_groups', 'child_session.close_game', 'child_session.close_tool',
];

test('e2e: vendored provider + gateway handshake, tools list and status calls', { skip: process.platform !== 'win32' }, async (t) => {
  const fakeHome = makeFakeBgiHome('bgi-mcp-e2e-');
  t.after(() => removeDir(fakeHome));

  const srv = startServer({
    BGI_HOME: fakeHome,
    BGI_MCP_DATA_DIR: path.join(fakeHome, 'data'),
  });
  t.after(() => { try { srv.child.kill(); } catch {} });

  srv.rpc(1, 'initialize', { protocolVersion: '2024-11-05', capabilities: {}, clientInfo: { name: 'test', version: '0' } });
  const init = await srv.waitForId(1, 30000);
  assert.equal(init.result.protocolVersion, '2024-11-05');
  assert.match(init.result.backend, /injection-provider\(pudding-bgi 0\.1\.7 vendored\)/);

  srv.rpc(2, 'tools/list', {});
  const list = await srv.waitForId(2, 30000);
  const names = list.result.tools.map((tool) => tool.name);
  for (const name of PROVIDER_TOOLS) assert.ok(names.includes(name), `missing provider tool ${name}`);
  for (const name of EXTRA_TOOLS) assert.ok(names.includes(name), `missing extra tool ${name}`);
  assert.equal(names.length, PROVIDER_TOOLS.length + EXTRA_TOOLS.length);
  assert.equal(names.length, new Set(names).size);

  const bridgeCfg = path.join(fakeHome, 'data', 'pudding', 'bridge.config.json');
  assert.ok(fs.existsSync(bridgeCfg), 'bridge.config.json should be generated');
  const cfg = JSON.parse(fs.readFileSync(bridgeCfg, 'utf8'));
  assert.equal(cfg.listen, '127.0.0.1:26101');
  assert.equal(cfg.enabled, true);
  assert.equal(cfg.bettergiPath, path.join(fakeHome, 'BetterGI.exe'));

  srv.rpc(3, 'tools/call', { name: 'connection.status', arguments: {} });
  const connectionStatus = await srv.waitForId(3, 30000);
  assert.equal(connectionStatus.result.isError, false);
  assert.match(connectionStatus.result.content[0].text, /"connected":\s*false/);

  srv.rpc(4, 'tools/call', { name: 'child_session.status', arguments: {} });
  const childStatus = await srv.waitForId(4, 30000);
  assert.equal(childStatus.result.isError, false);
  const data = JSON.parse(childStatus.result.content[0].text);
  assert.ok('childSessionId' in data);
  assert.equal(typeof data.childSessionsEnabled, 'boolean');
  assert.ok('childSessionStale' in data);
  assert.ok('childBgiProcessCount' in data);
  assert.ok('childGameProcessCount' in data);

  assert.equal(await srv.close(10000), 0);
});
