import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { writeJsonAtomically } from '../src/store-persistence.js';

test('concurrent writes use independent temporary files and leave valid JSON', async (t) => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'devforge-store-'));
  t.after(() => fs.rm(directory, { recursive: true, force: true }));
  const filePath = path.join(directory, 'db.json');
  await fs.writeFile(filePath, '{"initial":true}', 'utf8');

  await Promise.all(Array.from({ length: 40 }, (_, index) =>
    writeJsonAtomically(filePath, { writer: index, payload: 'x'.repeat(256) })
  ));

  const saved = JSON.parse(await fs.readFile(filePath, 'utf8'));
  assert.equal(Number.isInteger(saved.writer), true);
  assert.equal(saved.payload, 'x'.repeat(256));
  assert.deepEqual(await fs.readdir(directory), ['db.json']);
});

test('failed serialization leaves no temporary file', async (t) => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'devforge-store-failure-'));
  t.after(() => fs.rm(directory, { recursive: true, force: true }));
  const filePath = path.join(directory, 'db.json');

  await assert.rejects(() => writeJsonAtomically(filePath, { invalid: 1n }));
  assert.deepEqual(await fs.readdir(directory), []);
});
