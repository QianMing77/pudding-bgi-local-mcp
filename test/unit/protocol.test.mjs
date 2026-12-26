import test from 'node:test';
import assert from 'node:assert/strict';
import {
  normalizeName,
  isReadOnlyTool,
  blockReason,
  textResult,
  errorResult,
} from '../../lib/protocol.mjs';

test('normalizeName strips host/client prefixes', () => {
  assert.equal(normalizeName('mcp__bgi__connection.status'), 'connection.status');
  assert.equal(normalizeName('bgi.api.read'), 'api.read');
  assert.equal(normalizeName('  child_session.status  '), 'child_session.status');
  assert.equal(normalizeName(null), '');
});

test('isReadOnlyTool whitelists known read-only tools only', () => {
  assert.equal(isReadOnlyTool('api.read'), true);
  assert.equal(isReadOnlyTool('child_session.status'), true);
  assert.equal(isReadOnlyTool('child_session.preflight'), true);
  assert.equal(isReadOnlyTool('api.invoke'), false);
  assert.equal(isReadOnlyTool('child_session.ensure'), false);
  assert.equal(isReadOnlyTool('some.future.tool'), false);
});

test('blockReason enforces disabledMethods and allowWrite whitelist', () => {
  assert.equal(blockReason('api.read', { allowWrite: false, disabledMethods: [] }), null);
  assert.equal(blockReason('child_session.preflight', { allowWrite: false, disabledMethods: [] }), null);
  const writeBlocked = blockReason('api.invoke', { allowWrite: false, disabledMethods: [] });
  assert.equal(writeBlocked.code, 'WRITE_DISABLED');
  const unknownBlocked = blockReason('future.write', { allowWrite: false, disabledMethods: [] });
  assert.equal(unknownBlocked.code, 'WRITE_DISABLED');
  const disabled = blockReason('api.read', { allowWrite: true, disabledMethods: ['api.read'] });
  assert.equal(disabled.code, 'METHOD_DISABLED');
  assert.equal(blockReason('api.read', { allowWrite: true, disabledMethods: [] }), null);
});

test('textResult / errorResult envelopes', () => {
  assert.deepEqual(textResult({ ok: true }), {
    content: [{ type: 'text', text: JSON.stringify({ ok: true }, null, 2) }],
    isError: false,
  });
  const err = Object.assign(new Error('boom'), { code: 'E_TEST', data: { x: 1 } });
  const result = errorResult(err, 'FALLBACK');
  assert.equal(result.isError, true);
  assert.deepEqual(JSON.parse(result.content[0].text), {
    error: { code: 'E_TEST', message: 'boom', data: { x: 1 } },
  });
  const fallback = errorResult(new Error('plain'), 'FALLBACK');
  assert.equal(JSON.parse(fallback.content[0].text).error.code, 'FALLBACK');
});
