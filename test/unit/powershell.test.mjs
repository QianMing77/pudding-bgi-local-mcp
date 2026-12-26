import test from 'node:test';
import assert from 'node:assert/strict';
import { parseLastJsonLine, runHelper } from '../../lib/powershell.mjs';

test('parseLastJsonLine returns last parseable JSON object', () => {
  assert.deepEqual(parseLastJsonLine('log line\n{"ok":true,"n":1}\n'), { ok: true, n: 1 });
  assert.deepEqual(parseLastJsonLine('{"a":1}\nnoise\n{"a":2}'), { a: 2 });
  assert.equal(parseLastJsonLine(''), null);
  assert.equal(parseLastJsonLine('not json'), null);
  assert.equal(parseLastJsonLine('[1,2,3]'), null);
});

test('runHelper rejects ok:false payload with PS_FAILED', { skip: process.platform !== 'win32' }, async () => {
  await assert.rejects(
    () => runHelper('__no_such_action__', {}, 15000),
    (err) => err.code === 'PS_FAILED' && /unknown action/i.test(err.message),
  );
});
