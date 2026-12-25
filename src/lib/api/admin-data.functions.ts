import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { assertAdminSession } from "../admin-auth.server";
import { createDatabaseBackup } from "../database-backup.server";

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
