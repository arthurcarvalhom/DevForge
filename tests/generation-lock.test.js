import assert from 'node:assert/strict';
import test from 'node:test';
import { createExclusiveGate } from '../src/exclusive-gate.js';

test('only one asynchronous generation can reserve the exclusive gate', async () => {
  const gate = createExclusiveGate();
  let running = 0;
  let maximumRunning = 0;

  const attempts = Array.from({ length: 25 }, async () => {
    if (!gate.tryAcquire()) return false;

    running += 1;
    maximumRunning = Math.max(maximumRunning, running);
    try {
      await Promise.resolve();
      return true;
    } finally {
      running -= 1;
      gate.release();
    }
  });

  const accepted = await Promise.all(attempts);
  assert.equal(accepted.filter(Boolean).length, 1);
  assert.equal(maximumRunning, 1);
  assert.equal(gate.tryAcquire(), true);
  gate.release();
});
