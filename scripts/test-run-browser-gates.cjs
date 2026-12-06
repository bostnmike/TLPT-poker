const assert = require('node:assert/strict');
const { test } = require('node:test');
const { runChecks, scripts } = require('./run-browser-gates.cjs');

test('runs every functional script once with no more than two active at a time', async () => {
  const started = [];
  let active = 0;
  let maxActive = 0;
  await runChecks(scripts, async script => {
    started.push(script);
    maxActive = Math.max(maxActive, ++active);
    await new Promise(setImmediate);
    active--;
  }, 2);
  assert.equal(scripts.length, 14);
  assert.equal(new Set(scripts).size, scripts.length);
  assert.deepEqual(started, scripts);
  assert.equal(maxActive, 2);
  assert.equal(active, 0);
});

test('waits for all checks and propagates failures from either worker', async () => {
  const completed = [];
  await assert.rejects(runChecks(scripts, async script => {
    await new Promise(setImmediate);
    completed.push(script);
    if (scripts.indexOf(script) < 2) throw Error(script);
  }, 2), error => {
    assert.ok(error instanceof AggregateError);
    assert.deepEqual(error.errors.map(item => item.message).sort(), scripts.slice(0, 2).sort());
    return true;
  });
  assert.deepEqual(completed.sort(), [...scripts].sort());
});

test('the local serial runner retains fail-fast ordering', async () => {
  const checked = [];
  await assert.rejects(runChecks(scripts, async script => {
    checked.push(script);
    if (script === scripts[1]) throw Error('failed');
  }, 1), /failed/);
  assert.deepEqual(checked, scripts.slice(0, 2));
});
