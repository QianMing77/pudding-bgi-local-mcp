import test from 'node:test';
import assert from 'node:assert/strict';
import {
  isValidConfigName,
  assertConfigName,
  exactConfigNameMatches,
  normalizeGroups,
  normalizeTarget,
  clampInt,
} from '../../lib/validate.mjs';

test('isValidConfigName accepts normal names and rejects traversal / illegal characters', () => {
  assert.equal(isValidConfigName('默认配置'), true);
  assert.equal(isValidConfigName('  my-config_1  '), true);
  assert.equal(isValidConfigName(''), false);
  assert.equal(isValidConfigName('   '), false);
  assert.equal(isValidConfigName('.'), false);
  assert.equal(isValidConfigName('..'), false);
  assert.equal(isValidConfigName('a..b'), false);
  assert.equal(isValidConfigName('a/b'), false);
  assert.equal(isValidConfigName('a\\b'), false);
  assert.equal(isValidConfigName('a"b'), false);
  assert.equal(isValidConfigName('a:b'), false);
  assert.equal(isValidConfigName('a\nb'), false);
  assert.equal(isValidConfigName('x'.repeat(121)), false);
  assert.equal(isValidConfigName(null), false);
});

test('assertConfigName trims and throws INVALID_CONFIG_NAME', () => {
  assert.equal(assertConfigName('  配置 A  '), '配置 A');
  assert.throws(() => assertConfigName(''), (err) => err.code === 'INVALID_CONFIG_NAME');
});

test('exactConfigNameMatches is case-sensitive', () => {
  assert.equal(exactConfigNameMatches('Default', 'Default'), true);
  assert.equal(exactConfigNameMatches('Default', 'default'), false);
  assert.equal(exactConfigNameMatches('Default', undefined), false);
});

test('normalizeGroups trims, deduplicates and validates', () => {
  assert.deepEqual(normalizeGroups([' 组A ', '组B', '组A']), ['组A', '组B']);
  assert.throws(() => normalizeGroups('组A'), (err) => err.code === 'INVALID_GROUPS');
  assert.throws(() => normalizeGroups([]), (err) => err.code === 'INVALID_GROUPS');
  assert.throws(() => normalizeGroups(['组A', '']), (err) => err.code === 'INVALID_GROUPS');
  assert.throws(() => normalizeGroups(['..']), (err) => err.code === 'INVALID_GROUPS');
  assert.throws(() => normalizeGroups(['a/b']), (err) => err.code === 'INVALID_GROUPS');
});

test('normalizeTarget accepts root/child case-insensitively', () => {
  assert.equal(normalizeTarget('ROOT'), 'root');
  assert.equal(normalizeTarget('Child'), 'child');
  assert.equal(normalizeTarget(undefined), 'root');
  assert.equal(normalizeTarget(undefined, 'child'), 'child');
  assert.throws(() => normalizeTarget('other'), (err) => err.code === 'INVALID_TARGET');
});

test('clampInt clamps and falls back on non-finite input', () => {
  assert.equal(clampInt('7', 0, 5, 1), 5);
  assert.equal(clampInt(-3, 0, 5, 1), 0);
  assert.equal(clampInt('abc', 0, 5, 1), 1);
  assert.equal(clampInt(2.9, 0, 5, 1), 2);
});
