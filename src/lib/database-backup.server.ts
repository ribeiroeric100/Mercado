import { randomUUID } from "node:crypto";
import { readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { backup } from "node:sqlite";
import { getDatabase } from "./orders.server";

export async function createDatabaseBackup(): Promise<Buffer> {
  const backupPath = join(tmpdir(), `verdemar-${randomUUID()}.sqlite`);
  try {
    await backup(getDatabase(), backupPath);
    return await readFile(backupPath);
  } finally {
    await rm(backupPath, { force: true });
  }
}
