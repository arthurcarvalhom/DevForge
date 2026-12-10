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

test('stale snapshot is rejected without overwriting the latest data', async (t) => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'devforge-store-conflict-'));
  t.after(() => fs.rm(directory, { recursive: true, force: true }));
  const filePath = path.join(directory, 'db.json');
  const original = '{"projects":[],"assets":[]}';
  await fs.writeFile(filePath, original, 'utf8');

  const staleSnapshot = await fs.readFile(filePath, 'utf8');
  const firstSaved = await writeJsonAtomically(filePath, { projects: [{ id: 'new-project' }], assets: [] }, {
    expectedContent: staleSnapshot
  });

  await assert.rejects(
    () => writeJsonAtomically(filePath, { projects: [], assets: [{ id: 'new-asset' }] }, {
      expectedContent: staleSnapshot
    }),
    error => error.code === 'STORE_WRITE_CONFLICT' && error.statusCode === 409
  );

  assert.equal(await fs.readFile(filePath, 'utf8'), firstSaved);
  assert.deepEqual(await fs.readdir(directory), ['db.json']);
});
