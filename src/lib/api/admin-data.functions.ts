import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { assertAdminSession } from "../admin-auth.server";
import {
  createDatabaseBackup,
  DatabaseBackupError,
  restoreDatabaseBackup,
} from "../database-backup.server";

const restoreBackupSchema = z.object({
  contentBase64: z.string().max(35_000_000),
});

export const downloadDatabaseBackupFn = createServerFn({ method: "POST" })
  .validator(z.object({}))
  .handler(async () => {
    await assertAdminSession();
    const file = await createDatabaseBackup();
    const timestamp = new Date().toISOString().replace(/[:.]/g, "-");
    return {
      fileName: `verdemar-backup-${timestamp}.sqlite`,
      contentBase64: file.toString("base64"),
    };
  });

export const restoreDatabaseBackupFn = createServerFn({ method: "POST" })
  .validator(restoreBackupSchema)
  .handler(async ({ data }) => {
    await assertAdminSession();
    try {
      await restoreDatabaseBackup(data.contentBase64);
      return { ok: true as const };
    } catch (error) {
      if (error instanceof DatabaseBackupError) {
        return { ok: false as const, errorCode: "invalid_backup" as const };
      }
      throw error;
    }
  });
