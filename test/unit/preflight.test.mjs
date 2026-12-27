import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_MIN_FREE_COMMIT_GB,
  normalizeMinFreeCommitGB,
  isTaskBgiProcess,
  evaluateChildSessionPresence,
  evaluateIssues,
  evaluateWarnings,
  assertDispatchAllowed,
} from '../../lib/preflight.mjs';

function baseFacts(overrides = {}) {
  return {
    sessionId: 2,
    memory: { freeCommitGB: 10.5, commitLimitGB: 30 },
    bgiProcesses: [{ name: 'BetterGI.exe', pid: 100, sessionId: 2, cmd: '"C:\\bgi\\BetterGI.exe" --instance childSession' }],
    gameProcesses: [],
    blockingDialogs: [],
    gameWindow: { found: false, minimized: false },
    gameGraphics: { renderer: null, gpuClass: null, deviceRemovedLoop: false },
    ...overrides,
  };
}

test('normalizeMinFreeCommitGB defaults, keeps non-negative numbers and disables on 0', () => {
  assert.equal(normalizeMinFreeCommitGB(undefined), DEFAULT_MIN_FREE_COMMIT_GB);
  assert.equal(normalizeMinFreeCommitGB('abc'), DEFAULT_MIN_FREE_COMMIT_GB);
  assert.equal(normalizeMinFreeCommitGB(-2), DEFAULT_MIN_FREE_COMMIT_GB);
  assert.equal(normalizeMinFreeCommitGB('4.5'), 4.5);
  assert.equal(normalizeMinFreeCommitGB(0), 0);
});

test('isTaskBgiProcess matches only task CLI flags, not resident child UI', () => {
  assert.equal(isTaskBgiProcess({ cmd: 'BetterGI.exe --instance childSession' }), false);
  assert.equal(isTaskBgiProcess({ cmd: 'BetterGI.exe --instance childSession --startOneDragon "默认配置"' }), true);
  assert.equal(isTaskBgiProcess({ cmd: 'BetterGI.exe --instance childSession --startGroups A B' }), true);
  assert.equal(isTaskBgiProcess({}), false);
});

test('evaluateChildSessionPresence counts target-session processes and flags only known empty BGI sessions', () => {
  const unknown = { bgiProcessCount: null, gameProcessCount: null, stale: null };
  assert.deepEqual(evaluateChildSessionPresence(2, undefined), unknown);
  assert.deepEqual(evaluateChildSessionPresence(null, baseFacts()), unknown);
  assert.deepEqual(evaluateChildSessionPresence(2, { bgiProcesses: [] }), unknown);
  assert.deepEqual(evaluateChildSessionPresence(2, baseFacts()), {
    bgiProcessCount: 1,
    gameProcessCount: 0,
    stale: false,
  });
  assert.deepEqual(
    evaluateChildSessionPresence(2, baseFacts({
      bgiProcesses: [{ pid: 1, sessionId: 1 }],
      gameProcesses: [{ pid: 2, sessionId: 2 }],
    })),
    { bgiProcessCount: 0, gameProcessCount: 1, stale: true },
  );
  assert.deepEqual(
    evaluateChildSessionPresence(3, baseFacts({
      bgiProcesses: [null, {}, { pid: 3, sessionId: 3 }],
    })),
    { bgiProcessCount: 1, gameProcessCount: 0, stale: false },
  );
});

test('evaluateIssues blocks low commit, blocking dialogs, running task instance, minimized game and device removal', () => {
  assert.deepEqual(evaluateIssues(baseFacts()), []);

  const lowMem = evaluateIssues(baseFacts({ memory: { freeCommitGB: 5.4 } }));
  assert.deepEqual(lowMem.map((i) => i.code), ['COMMIT_HEADROOM_LOW']);

  const dialogs = evaluateIssues(baseFacts({ blockingDialogs: [{ name: 'OpenWith.exe', pid: 7 }] }));
  assert.deepEqual(dialogs.map((i) => i.code), ['CHILD_BLOCKING_DIALOG']);

  const otherSessionTask = baseFacts({
    bgiProcesses: [
      { pid: 11, sessionId: 1, cmd: 'BetterGI.exe --startOneDragon A' },
      { pid: 12, sessionId: 2, cmd: 'BetterGI.exe --startGroups X' },
    ],
  });
  assert.deepEqual(evaluateIssues(otherSessionTask).map((i) => i.code), ['CHILD_TASK_ALREADY_RUNNING']);

  const gw = evaluateIssues(baseFacts({ gameWindow: { found: true, minimized: true } }));
  assert.deepEqual(gw.map((i) => i.code), ['CHILD_GAME_MINIMIZED']);

  const dev = evaluateIssues(baseFacts({ gameGraphics: { deviceRemovedLoop: true } }));
  assert.deepEqual(dev.map((i) => i.code), ['GAME_DEVICE_REMOVED']);
});

test('evaluateIssues honors minFreeCommitGB override and 0 disable', () => {
  const facts = baseFacts({ memory: { freeCommitGB: 4.2 } });
  assert.equal(evaluateIssues(facts).length, 1);
  assert.equal(evaluateIssues(facts, { minFreeCommitGB: 4 }).length, 0);
  assert.equal(evaluateIssues(facts, { minFreeCommitGB: 0 }).length, 0);
});

test('evaluateWarnings reports integrated GPU only when game is in target session', () => {
  const facts = baseFacts({
    gameProcesses: [{ pid: 9, sessionId: 2 }],
    gameGraphics: { gpuClass: 'Integrated', deviceRemovedLoop: false },
  });
  assert.equal(evaluateWarnings(facts).length, 1);
  assert.deepEqual(evaluateWarnings({ ...facts, gameProcesses: [{ pid: 9, sessionId: 1 }] }), []);
});

test('assertDispatchAllowed throws first issue code with issues data, and honors skipPreflight', () => {
  const facts = baseFacts({
    memory: { freeCommitGB: 3 },
    blockingDialogs: [{ name: 'OpenWith.exe', pid: 7 }],
  });
  assert.throws(
    () => assertDispatchAllowed(facts, {}),
    (err) => err.code === 'COMMIT_HEADROOM_LOW' && err.data.issues.length === 2,
  );
  assert.doesNotThrow(() => assertDispatchAllowed(facts, { skipPreflight: true }));
});
