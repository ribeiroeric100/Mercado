import { randomUUID } from "node:crypto";
import { readFile, rm, writeFile } from "node:fs/promises";
import { DatabaseSync, backup } from "node:sqlite";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  getDatabase,
  getDatabasePath,
  initializeSqliteDatabase,
  type SqlDatabase,
} from "./database.server";

const maximumDatabaseBackupSize = 25 * 1024 * 1024;
const maximumBase64Length = Math.ceil(maximumDatabaseBackupSize / 3) * 4;
const sqliteHeader = Buffer.from("SQLite format 3\u0000");

const backupTables = {
  products: [
    "id",
    "name",
    "description",
    "price_cents",
    "promo_price_cents",
    "category",
    "unit",
    "stock",
    "image_url",
    "active",
    "created_at",
    "updated_at",
  ],
  coupons: [
    "code",
    "discount_type",
    "discount_value",
    "minimum_order_cents",
    "starts_at",
    "ends_at",
    "usage_limit",
    "usage_count",
    "category_scope",
    "active",
  ],
  banners: [
    "id",
    "title",
    "image_data_url",
    "mobile_image_data_url",
    "destination",
    "starts_at",
    "ends_at",
    "active",
    "created_at",
    "updated_at",
  ],
  store_settings: ["id", "phone", "opening_hours", "hours_configured", "updated_at"],
  admin_push_subscriptions: ["endpoint", "p256dh", "auth", "created_at"],
  orders: [
    "id",
    "order_number",
    "customer_name",
    "customer_phone",
    "street",
    "street_number",
    "neighborhood",
    "address_complement",
    "payment",
    "cash_change_mode",
    "cash_amount_cents",
    "delivery_method",
    "subtotal_cents",
    "discount_cents",
    "total_cents",
    "coupon_code",
    "status",
    "created_at",
  ],
  order_items: [
    "id",
    "order_id",
    "product_id",
    "product_name",
    "category",
    "unit",
    "quantity",
    "unit_price_cents",
    "line_total_cents",
  ],
} as const;

type BackupTable = keyof typeof backupTables;
type SqliteValue = string | number | bigint | null | Uint8Array;
type BackupRow = Record<string, SqliteValue>;

export class DatabaseBackupError extends Error {
  constructor() {
    super("invalid_backup");
    this.name = "DatabaseBackupError";
  }
}

async function exportDatabaseToSqlite(db: SqlDatabase, destination: string): Promise<void> {
  const sqlite = new DatabaseSync(destination);
  try {
    initializeSqliteDatabase(sqlite);
    sqlite.exec("BEGIN;");
    try {
      await db.transaction(async (transaction) => {
        if (db.dialect === "postgres") {
          await transaction.query("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY");
        }
        for (const table of Object.keys(backupTables) as BackupTable[]) {
          const columns = backupTables[table];
          const { rows } = await transaction.query<Record<string, unknown>>(
            `SELECT ${columns.join(", ")} FROM ${table}`,
          );
          if (rows.length === 0) continue;
          const placeholders = columns.map(() => "?").join(", ");
          const insert = sqlite.prepare(
            `INSERT INTO ${table} (${columns.join(", ")}) VALUES (${placeholders})`,
          );
          for (const row of rows) {
            insert.run(...columns.map((column) => toSqliteValue(row[column])));
          }
        }
      });
      sqlite.exec("COMMIT;");
    } catch (error) {
      sqlite.exec("ROLLBACK;");
      throw error;
    }
  } finally {
    sqlite.close();
  }
}

function toSqliteValue(value: unknown): SqliteValue {
  if (
    value === null ||
    typeof value === "string" ||
    typeof value === "number" ||
    typeof value === "bigint" ||
    value instanceof Uint8Array
  ) {
    return value;
  }
  throw new Error("O banco retornou um valor incompatível com o formato de backup.");
}

export async function createDatabaseBackup(): Promise<Buffer> {
  const backupPath = join(tmpdir(), `verdemar-${randomUUID()}.sqlite`);
  let source: DatabaseSync | undefined;
  try {
    const db = getDatabase();
    if (db.dialect === "sqlite") {
      source = new DatabaseSync(getDatabasePath());
      await backup(source, backupPath);
    } else {
      await exportDatabaseToSqlite(db, backupPath);
    }
    return await readFile(backupPath);
  } finally {
    source?.close();
    await rm(backupPath, { force: true });
    await rm(`${backupPath}-wal`, { force: true });
    await rm(`${backupPath}-shm`, { force: true });
  }
}

function decodeBackup(contentBase64: string): Buffer {
  if (
    contentBase64.length > maximumBase64Length ||
    !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(contentBase64)
  ) {
    throw new DatabaseBackupError();
  }

  const contents = Buffer.from(contentBase64, "base64");
  if (
    contents.length > maximumDatabaseBackupSize ||
    contents.length <= sqliteHeader.length ||
    !contents.subarray(0, sqliteHeader.length).equals(sqliteHeader) ||
    contents.toString("base64") !== contentBase64
  ) {
    throw new DatabaseBackupError();
  }
  return contents;
}

function readBackupTables(path: string): Record<BackupTable, BackupRow[]> {
  const restoreDatabase = new DatabaseSync(path);
  try {
    const tables = new Set(
      (
        restoreDatabase.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all() as {
          name: string;
        }[]
      ).map((table) => table.name),
    );
    if (
      !["products", "orders", "order_items", "store_settings"].every((name) => tables.has(name))
    ) {
      throw new DatabaseBackupError();
    }

    const integrity = restoreDatabase.prepare("PRAGMA integrity_check").get() as
      | { integrity_check: string }
      | undefined;
    if (integrity?.integrity_check !== "ok") throw new DatabaseBackupError();

    initializeSqliteDatabase(restoreDatabase);
    if (restoreDatabase.prepare("PRAGMA foreign_key_check").all().length > 0) {
      throw new DatabaseBackupError();
    }

    return Object.fromEntries(
      (Object.keys(backupTables) as BackupTable[]).map((table) => {
        const columns = backupTables[table];
        const rows = restoreDatabase
          .prepare(`SELECT ${columns.join(", ")} FROM ${table}`)
          .all() as BackupRow[];
        return [table, rows];
      }),
    ) as Record<BackupTable, BackupRow[]>;
  } catch (error) {
    if (error instanceof DatabaseBackupError) throw error;
    console.error("Não foi possível validar o backup do banco.", error);
    throw new DatabaseBackupError();
  } finally {
    restoreDatabase.close();
  }
}

async function importBackup(
  db: SqlDatabase,
  tables: Record<BackupTable, BackupRow[]>,
): Promise<void> {
  await db.transaction(async (transaction) => {
    for (const table of [
      "order_items",
      "orders",
      "products",
      "coupons",
      "banners",
      "store_settings",
      "admin_push_subscriptions",
    ] as const) {
      await transaction.query(`DELETE FROM ${table}`);
    }

    for (const table of Object.keys(backupTables) as BackupTable[]) {
      const columns = backupTables[table];
      const rows = tables[table];
      const batchSize = 50;
      for (let offset = 0; offset < rows.length; offset += batchSize) {
        const values: SqliteValue[] = [];
        const records = rows.slice(offset, offset + batchSize).map((row) => {
          const placeholders = columns.map((column) => {
            values.push(row[column]);
            return `$${values.length}`;
          });
          return `(${placeholders.join(", ")})`;
        });
        await transaction.query(
          `INSERT INTO ${table} (${columns.join(", ")}) VALUES ${records.join(", ")}`,
          values,
        );
      }
    }

    if (db.dialect === "postgres") {
      await transaction.query(
        "SELECT setval(pg_get_serial_sequence('orders', 'id'), COALESCE(MAX(id), 1), MAX(id) IS NOT NULL) FROM orders",
      );
      await transaction.query(
        "SELECT setval(pg_get_serial_sequence('order_items', 'id'), COALESCE(MAX(id), 1), MAX(id) IS NOT NULL) FROM order_items",
      );
    }
  });
}

export async function restoreDatabaseBackup(contentBase64: string): Promise<void> {
  const contents = decodeBackup(contentBase64);
  const restorePath = join(tmpdir(), `verdemar-restore-${randomUUID()}.sqlite`);
  try {
    await writeFile(restorePath, contents, { flag: "wx" });
    const tables = readBackupTables(restorePath);
    await importBackup(getDatabase(), tables);
  } finally {
    await rm(restorePath, { force: true });
    await rm(`${restorePath}-wal`, { force: true });
    await rm(`${restorePath}-shm`, { force: true });
  }
}
