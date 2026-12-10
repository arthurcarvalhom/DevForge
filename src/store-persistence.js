import fs from 'node:fs/promises';
import { randomUUID } from 'node:crypto';

let renameQueue = Promise.resolve();

async function replaceFile(sourcePath, destinationPath, expectedContent) {
  const operation = renameQueue.then(async () => {
    if (expectedContent !== undefined) {
      let currentContent;
      try {
        currentContent = await fs.readFile(destinationPath, 'utf8');
      } catch (error) {
        if (error.code !== 'ENOENT') throw error;
        currentContent = null;
      }
      if (currentContent !== expectedContent) {
        const conflict = new Error('Os dados foram alterados por outra operação. Atualize a tela e tente novamente.');
        conflict.statusCode = 409;
        conflict.code = 'STORE_WRITE_CONFLICT';
        throw conflict;
      }
    }
    await fs.rename(sourcePath, destinationPath);
  });
  renameQueue = operation.catch(() => {});
  await operation;
}

export async function writeJsonAtomically(filePath, value, options = {}) {
  const serialized = JSON.stringify(value, null, 2);
  const temporaryPath = `${filePath}.${randomUUID()}.tmp`;
  try {
    await fs.writeFile(temporaryPath, serialized, { encoding: 'utf8', flag: 'wx' });
    await replaceFile(temporaryPath, filePath, options.expectedContent);
    return serialized;
  } finally {
    await fs.rm(temporaryPath, { force: true }).catch(() => {});
  }
}
