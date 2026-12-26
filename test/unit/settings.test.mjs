import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DEFAULTS, validateFileSettings, mergeSettings } from '../../lib/settings.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

test('DEFAULTS matches config.example.json exactly', () => {
  const example = JSON.parse(fs.readFileSync(path.join(ROOT, 'config.example.json'), 'utf8'));
  assert.deepEqual(example, DEFAULTS);
});

test('validateFileSettings keeps known keys, warns on unknown keys', () => {
  const result = validateFileSettings({ dataDir: ' my-data ', allowWrite: false, bogus: 1 }, 'test.json');
  assert.deepEqual(result.settings, { dataDir: 'my-data', allowWrite: false });
  assert.equal(result.warnings.length, 1);
  assert.match(result.warnings[0], /unknown|bogus/i);
});

test('validateFileSettings rejects wrong types and invalid bridgeListen', () => {
  assert.throws(() => validateFileSettings(null), /顶层必须是 JSON 对象/);
  assert.throws(() => validateFileSettings({ allowWrite: 'false' }), /allowWrite/);
  assert.throws(() => validateFileSettings({ disabledMethods: [1] }), /disabledMethods/);
  assert.throws(() => validateFileSettings({ timeoutMs: 0 }), /timeoutMs/);
  assert.throws(() => validateFileSettings({ timeoutMs: '100' }), /timeoutMs/);
  assert.throws(() => validateFileSettings({ dataDir: '   ' }), /dataDir/);
  assert.throws(() => validateFileSettings({ bridgeListen: '127.0.0.1' }), /bridgeListen/);
  assert.equal(validateFileSettings({ timeoutMs: 1500.9 }).settings.timeoutMs, 1500);
});

test('mergeSettings applies env overrides and resolves dataDir against repo root', () => {
  const merged = mergeSettings(
    { dataDir: 'from-file', timeoutMs: 1234, allowWrite: true },
    { BGI_HOME: 'D:/BGI', BGI_MCP_DATA_DIR: 'from-env', BGI_MCP_ALLOW_WRITE: '0' },
    'G:/demo-root',
  );
  assert.equal(merged.bgiHome, 'D:/BGI');
  assert.equal(merged.timeoutMs, 1234);
  assert.equal(merged.allowWrite, false);
  assert.equal(merged.dataDir, path.resolve('G:/demo-root', 'from-env'));
  assert.equal(merged.bridgeListen, '127.0.0.1:26101');
});

test('mergeSettings accepts absolute BGI_MCP_DATA_DIR and BGI_MCP_ALLOW_WRITE=false', () => {
  const abs = path.resolve('G:/demo-root', 'absolute-data');
  const merged = mergeSettings({}, {
    BGI_MCP_DATA_DIR: abs,
    BGI_MCP_ALLOW_WRITE: 'false',
  }, 'G:/demo-root');
  assert.equal(merged.dataDir, abs);
  assert.equal(merged.allowWrite, false);
  assert.equal(merged.bgiHome, '');
});
