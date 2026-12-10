import fs from 'node:fs/promises';
import { randomUUID } from 'node:crypto';

let renameQueue = Promise.resolve();

async function replaceFile(sourcePath, destinationPath) {
  const operation = renameQueue.then(() => fs.rename(sourcePath, destinationPath));
  renameQueue = operation.catch(() => {});
  await operation;
}

export async function writeJsonAtomically(filePath, value) {
  const temporaryPath = `${filePath}.${randomUUID()}.tmp`;
  try {
    await fs.writeFile(temporaryPath, JSON.stringify(value, null, 2), { encoding: 'utf8', flag: 'wx' });
    await replaceFile(temporaryPath, filePath);
  } finally {
    await fs.rm(temporaryPath, { force: true }).catch(() => {});
  }
}
