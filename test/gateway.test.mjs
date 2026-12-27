import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { startServer, makeFakeBgiHome, removeDir, ROOT } from './helpers/harness.mjs';

const FAKE_BACKEND = path.join(ROOT, 'test', 'fixtures', 'fake-backend.mjs');
const FAKE_HOME_PREFIX = 'bgi-mcp-gw-';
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

function gatewayEnv(fakeHome, extra = {}) {
  return {
    BGI_HOME: fakeHome,
    BGI_MCP_DATA_DIR: path.join(fakeHome, 'data'),
    BGI_MCP_BACKEND_SCRIPT: FAKE_BACKEND,
    ...extra,
  };
}

function toolError(response) {
  assert.equal(response.result.isError, true);
  return JSON.parse(response.result.content[0].text).error;
}

test('gateway handshake exposes provider + extra tools, single version source, resolved bridge config', async (t) => {
  const fakeHome = makeFakeBgiHome(FAKE_HOME_PREFIX);
  t.after(() => removeDir(fakeHome));
  const srv = startServer(gatewayEnv(fakeHome));
  t.after(() => { try { srv.child.kill(); } catch {} });

  srv.rpc(1, 'initialize', { protocolVersion: '2024-11-05', capabilities: {}, clientInfo: { name: 'test', version: '0' } });
  const init = await srv.waitForId(1);
  assert.equal(init.result.protocolVersion, '2024-11-05');
  assert.match(init.result.backend, /injection-provider\(pudding-bgi 0\.1\.7 vendored\)/);
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  assert.equal(init.result.serverInfo.version, pkg.version);
  assert.equal(init.result.serverInfo.name, 'pudding-bgi-local');

  srv.rpc(2, 'tools/list', {});
  const list = await srv.waitForId(2);
  const names = list.result.tools.map((tool) => tool.name);
  for (const name of PROVIDER_TOOLS) assert.ok(names.includes(name), `missing provider tool ${name}`);
  for (const name of EXTRA_TOOLS) assert.ok(names.includes(name), `missing extra tool ${name}`);
  assert.ok(names.includes('fake.echo'));
  assert.equal(names.length, 17 + 7 + 2);
  assert.equal(names.length, new Set(names).size);

  const bridgeCfg = path.join(fakeHome, 'data', 'pudding', 'bridge.config.json');
  assert.ok(fs.existsSync(bridgeCfg), 'bridge.config.json should be generated');
  const cfg = JSON.parse(fs.readFileSync(bridgeCfg, 'utf8'));
  assert.equal(cfg.listen, '127.0.0.1:26101');
  assert.equal(cfg.enabled, true);
  assert.equal(cfg.bettergiPath, path.join(fakeHome, 'BetterGI.exe'));

  assert.equal(await srv.close(), 0);
});

test('gateway forwards provider calls and preserves provider error code/data', async (t) => {
  const fakeHome = makeFakeBgiHome(FAKE_HOME_PREFIX);
  t.after(() => removeDir(fakeHome));
  const srv = startServer(gatewayEnv(fakeHome));
  t.after(() => { try { srv.child.kill(); } catch {} });

  srv.rpc(1, 'initialize', { protocolVersion: '2024-11-05', capabilities: {}, clientInfo: { name: 'test', version: '0' } });
  await srv.waitForId(1);

  srv.rpc(2, 'tools/call', { name: 'fake.echo', arguments: { hello: 'world' } });
  const echo = await srv.waitForId(2);
  assert.equal(echo.result.isError, false);
  assert.deepEqual(JSON.parse(echo.result.content[0].text), {
    name: 'fake.echo',
    args: { hello: 'world' },
  });

  srv.rpc(3, 'tools/call', { name: 'fake.fail', arguments: {} });
  const failure = await srv.waitForId(3);
  const error = toolError(failure);
  assert.equal(error.code, -32001);
  assert.equal(error.message, 'fake failure');
  assert.deepEqual(error.data, { detail: 'boom' });

  srv.rpc(4, 'tools/call', { name: 'no.such.tool', arguments: {} });
  const unknown = await srv.waitForId(4);
  assert.equal(toolError(unknown).code, 'TOOL_NOT_FOUND');

  assert.equal(await srv.close(), 0);
});

test('allowWrite=false blocks write tools and unknown tools but allows read-only whitelist', async (t) => {
  const fakeHome = makeFakeBgiHome(FAKE_HOME_PREFIX);
  t.after(() => removeDir(fakeHome));
  const srv = startServer(gatewayEnv(fakeHome, { BGI_MCP_ALLOW_WRITE: '0' }));
  t.after(() => { try { srv.child.kill(); } catch {} });

  srv.rpc(1, 'initialize', { protocolVersion: '2024-11-05', capabilities: {}, clientInfo: { name: 'test', version: '0' } });
  await srv.waitForId(1);

  srv.rpc(2, 'tools/call', { name: 'child_session.start_one_dragon', arguments: {} });
  assert.equal(toolError(await srv.waitForId(2)).code, 'WRITE_DISABLED');

  srv.rpc(3, 'tools/call', { name: 'mcp__bgi__run_script_groups', arguments: {} });
  assert.equal(toolError(await srv.waitForId(3)).code, 'WRITE_DISABLED');

  srv.rpc(4, 'tools/call', { name: 'fake.echo', arguments: {} });
  assert.equal(toolError(await srv.waitForId(4)).code, 'WRITE_DISABLED');

  srv.rpc(5, 'tools/call', { name: 'connection.status', arguments: {} });
  const status = await srv.waitForId(5);
  assert.equal(status.result.isError, false);
  assert.match(status.result.content[0].text, /"connected":\s*false/);

  if (process.platform === 'win32') {
    srv.rpc(6, 'tools/call', { name: 'child_session.status', arguments: {} });
    const child = await srv.waitForId(6, 30000);
    assert.equal(child.result.isError, false);
    const data = JSON.parse(child.result.content[0].text);
    assert.ok('childSessionId' in data);
    assert.ok('childSessionStale' in data);
    assert.ok('childBgiProcessCount' in data);
    assert.ok('childGameProcessCount' in data);
  }

  assert.equal(await srv.close(), 0);
});

test('disabledMethods blocks matching tool names from config file', async (t) => {
  const fakeHome = makeFakeBgiHome(FAKE_HOME_PREFIX);
  t.after(() => removeDir(fakeHome));
  const cfgPath = path.join(fakeHome, 'config.json');
  fs.writeFileSync(cfgPath, JSON.stringify({ disabledMethods: ['fake.echo'] }), 'utf8');
  const srv = startServer(gatewayEnv(fakeHome, { BGI_MCP_CONFIG: cfgPath }));
  t.after(() => { try { srv.child.kill(); } catch {} });

  srv.rpc(1, 'initialize', { protocolVersion: '2024-11-05', capabilities: {}, clientInfo: { name: 'test', version: '0' } });
  await srv.waitForId(1);

  srv.rpc(2, 'tools/call', { name: 'fake.echo', arguments: {} });
  const error = toolError(await srv.waitForId(2));
  assert.equal(error.code, 'METHOD_DISABLED');
  assert.match(error.message, /fake\.echo/);

  assert.equal(await srv.close(), 0);
});

test('gateway survives malformed JSON input and exits cleanly on stdin close', async (t) => {
  const fakeHome = makeFakeBgiHome(FAKE_HOME_PREFIX);
  t.after(() => removeDir(fakeHome));
  const srv = startServer(gatewayEnv(fakeHome));
  t.after(() => { try { srv.child.kill(); } catch {} });

  srv.child.stdin.write('{bad json\n');
  srv.rpc(1, 'ping', {});
  const pong = await srv.waitForId(1);
  assert.deepEqual(pong.result, {});
  assert.match(srv.getStderr(), /bad json/);

  assert.equal(await srv.close(), 0);
});
