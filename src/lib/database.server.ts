import { mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { Pool } from "pg";

type SqliteInputValue = string | number | bigint | null | Uint8Array;

export type QueryResult<Row extends object> = {
  rows: Row[];
  rowCount: number;
};

export type SqlExecutor = {
  query<Row extends object = Record<string, unknown>>(
    statement: string,
    values?: readonly unknown[],
  ): Promise<QueryResult<Row>>;
};

export type SqlDatabase = SqlExecutor & {
  readonly dialect: "sqlite" | "postgres";
  transaction<Result>(operation: (transaction: SqlExecutor) => Promise<Result>): Promise<Result>;
};

const sqliteSchema = `
  PRAGMA foreign_keys = ON;
  CREATE TABLE IF NOT EXISTS products (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    price_cents INTEGER NOT NULL CHECK (price_cents >= 0),
    promo_price_cents INTEGER CHECK (promo_price_cents IS NULL OR promo_price_cents >= 0),
    category TEXT NOT NULL,
    unit TEXT NOT NULL,
    stock INTEGER CHECK (stock IS NULL OR stock >= 0),
    image_url TEXT,
    active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );
  CREATE TABLE IF NOT EXISTS coupons (
    code TEXT PRIMARY KEY,
    discount_type TEXT NOT NULL CHECK (discount_type IN ('percent', 'fixed')),
    discount_value INTEGER NOT NULL CHECK (
      discount_value > 0 AND (discount_type = 'fixed' OR discount_value <= 100)
    ),
    minimum_order_cents INTEGER NOT NULL DEFAULT 0 CHECK (minimum_order_cents >= 0),
    starts_at TEXT,
    ends_at TEXT,
    usage_limit INTEGER CHECK (usage_limit IS NULL OR usage_limit >= 0),
    usage_count INTEGER NOT NULL DEFAULT 0 CHECK (usage_count >= 0),
    category_scope TEXT NOT NULL DEFAULT 'all',
    active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1))
  );
  CREATE TABLE IF NOT EXISTS banners (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    image_data_url TEXT NOT NULL,
    mobile_image_data_url TEXT,
    destination TEXT NOT NULL,
    starts_at TEXT,
    ends_at TEXT,
    active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS store_settings (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    phone TEXT NOT NULL DEFAULT '',
    opening_hours TEXT NOT NULL DEFAULT '{}',
    hours_configured INTEGER NOT NULL DEFAULT 0 CHECK (hours_configured IN (0, 1)),
    updated_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS admin_push_subscriptions (
    endpoint TEXT PRIMARY KEY,
    p256dh TEXT NOT NULL,
    auth TEXT NOT NULL,
    created_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS orders (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    order_number TEXT NOT NULL UNIQUE,
    customer_name TEXT NOT NULL,
    customer_phone TEXT NOT NULL,
    street TEXT NOT NULL,
    street_number TEXT NOT NULL,
    neighborhood TEXT NOT NULL,
    address_complement TEXT NOT NULL DEFAULT '',
    payment TEXT NOT NULL CHECK (payment IN ('pix', 'cartao', 'dinheiro')),
    cash_change_mode TEXT CHECK (cash_change_mode IN ('change', 'none')),
    cash_amount_cents INTEGER,
    delivery_method TEXT NOT NULL DEFAULT 'delivery',
    subtotal_cents INTEGER NOT NULL CHECK (subtotal_cents >= 0),
    discount_cents INTEGER NOT NULL DEFAULT 0 CHECK (discount_cents >= 0),
    total_cents INTEGER NOT NULL CHECK (total_cents >= 0),
    coupon_code TEXT,
    status TEXT NOT NULL DEFAULT 'novo',
    created_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS order_items (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
    product_id TEXT NOT NULL,
    product_name TEXT NOT NULL,
    category TEXT,
    unit TEXT NOT NULL,
    quantity INTEGER NOT NULL CHECK (quantity > 0),
    unit_price_cents INTEGER NOT NULL CHECK (unit_price_cents >= 0),
    line_total_cents INTEGER NOT NULL CHECK (line_total_cents >= 0)
  );
`;

const postgresSchema = [
  `CREATE TABLE IF NOT EXISTS products (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    price_cents INTEGER NOT NULL CHECK (price_cents >= 0),
    promo_price_cents INTEGER CHECK (promo_price_cents IS NULL OR promo_price_cents >= 0),
    category TEXT NOT NULL,
    unit TEXT NOT NULL,
    stock INTEGER CHECK (stock IS NULL OR stock >= 0),
    image_url TEXT,
    active SMALLINT NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  )`,
  `CREATE TABLE IF NOT EXISTS coupons (
    code TEXT PRIMARY KEY,
    discount_type TEXT NOT NULL CHECK (discount_type IN ('percent', 'fixed')),
    discount_value INTEGER NOT NULL CHECK (
      discount_value > 0 AND (discount_type = 'fixed' OR discount_value <= 100)
    ),
    minimum_order_cents INTEGER NOT NULL DEFAULT 0 CHECK (minimum_order_cents >= 0),
    starts_at TEXT,
    ends_at TEXT,
    usage_limit INTEGER CHECK (usage_limit IS NULL OR usage_limit >= 0),
    usage_count INTEGER NOT NULL DEFAULT 0 CHECK (usage_count >= 0),
    category_scope TEXT NOT NULL DEFAULT 'all',
    active SMALLINT NOT NULL DEFAULT 1 CHECK (active IN (0, 1))
  )`,
  `CREATE TABLE IF NOT EXISTS banners (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    image_data_url TEXT NOT NULL,
    mobile_image_data_url TEXT,
    destination TEXT NOT NULL,
    starts_at TEXT,
    ends_at TEXT,
    active SMALLINT NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS store_settings (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    phone TEXT NOT NULL DEFAULT '',
    opening_hours TEXT NOT NULL DEFAULT '{}',
    hours_configured SMALLINT NOT NULL DEFAULT 0 CHECK (hours_configured IN (0, 1)),
    updated_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS admin_push_subscriptions (
    endpoint TEXT PRIMARY KEY,
    p256dh TEXT NOT NULL,
    auth TEXT NOT NULL,
    created_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS orders (
    id BIGSERIAL PRIMARY KEY,
    order_number TEXT NOT NULL UNIQUE,
    customer_name TEXT NOT NULL,
    customer_phone TEXT NOT NULL,
    street TEXT NOT NULL,
    street_number TEXT NOT NULL,
    neighborhood TEXT NOT NULL,
    address_complement TEXT NOT NULL DEFAULT '',
    payment TEXT NOT NULL CHECK (payment IN ('pix', 'cartao', 'dinheiro')),
    cash_change_mode TEXT CHECK (cash_change_mode IN ('change', 'none')),
    cash_amount_cents INTEGER,
    delivery_method TEXT NOT NULL DEFAULT 'delivery',
    subtotal_cents INTEGER NOT NULL CHECK (subtotal_cents >= 0),
    discount_cents INTEGER NOT NULL DEFAULT 0 CHECK (discount_cents >= 0),
    total_cents INTEGER NOT NULL CHECK (total_cents >= 0),
    coupon_code TEXT,
    status TEXT NOT NULL DEFAULT 'novo',
    created_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS order_items (
    id BIGSERIAL PRIMARY KEY,
    order_id BIGINT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
    product_id TEXT NOT NULL,
    product_name TEXT NOT NULL,
    category TEXT,
    unit TEXT NOT NULL,
    quantity INTEGER NOT NULL CHECK (quantity > 0),
    unit_price_cents INTEGER NOT NULL CHECK (unit_price_cents >= 0),
    line_total_cents INTEGER NOT NULL CHECK (line_total_cents >= 0)
  )`,
  "CREATE INDEX IF NOT EXISTS order_items_order_id_id_idx ON order_items(order_id, id)",
];

export function getDatabasePath(): string {
  const configuredPath = process.env.VERDEMAR_DATABASE_PATH?.trim();
  return configuredPath
    ? resolve(configuredPath)
    : resolve(process.cwd(), "data", "verdemar.sqlite");
}

export function initializeSqliteDatabase(db: DatabaseSync): void {
  db.exec(sqliteSchema);
  const bannerColumns = db.prepare("PRAGMA table_info(banners)").all() as { name: string }[];
  if (!bannerColumns.some((column) => column.name === "mobile_image_data_url")) {
    db.exec("ALTER TABLE banners ADD COLUMN mobile_image_data_url TEXT");
  }
  const orderItemColumns = db.prepare("PRAGMA table_info(order_items)").all() as { name: string }[];
  if (!orderItemColumns.some((column) => column.name === "category")) {
    db.exec("ALTER TABLE order_items ADD COLUMN category TEXT");
  }
  const orderColumns = db.prepare("PRAGMA table_info(orders)").all() as { name: string }[];
  if (!orderColumns.some((column) => column.name === "delivery_method")) {
    db.exec("ALTER TABLE orders ADD COLUMN delivery_method TEXT NOT NULL DEFAULT 'delivery'");
  }
  const couponColumns = db.prepare("PRAGMA table_info(coupons)").all() as { name: string }[];
  if (!couponColumns.some((column) => column.name === "category_scope")) {
    db.exec("ALTER TABLE coupons ADD COLUMN category_scope TEXT NOT NULL DEFAULT 'all'");
  }
}

class SqliteDatabase implements SqlDatabase {
  readonly dialect = "sqlite" as const;
  private readonly connection: DatabaseSync;
  private queue: Promise<unknown> = Promise.resolve();

  constructor() {
    const path = getDatabasePath();
    mkdirSync(dirname(path), { recursive: true });
    this.connection = new DatabaseSync(path);
    this.connection.exec("PRAGMA journal_mode = WAL;");
    initializeSqliteDatabase(this.connection);
  }

  query<Row extends object = Record<string, unknown>>(
    statement: string,
    values: readonly unknown[] = [],
  ): Promise<QueryResult<Row>> {
    return this.enqueue(() => this.queryDirect<Row>(statement, values));
  }

  transaction<Result>(operation: (transaction: SqlExecutor) => Promise<Result>): Promise<Result> {
    return this.enqueue(async () => {
      this.connection.exec("BEGIN IMMEDIATE;");
      try {
        const result = await operation({
          query: <Row extends object = Record<string, unknown>>(
            statement: string,
            values: readonly unknown[] = [],
          ) => this.queryDirect<Row>(statement, values),
        });
        this.connection.exec("COMMIT;");
        return result;
      } catch (error) {
        this.connection.exec("ROLLBACK;");
        throw error;
      }
    });
  }

  private enqueue<Result>(operation: () => Promise<Result>): Promise<Result> {
    const next = this.queue.then(operation, operation);
    this.queue = next.then(
      () => undefined,
      () => undefined,
    );
    return next;
  }

  private async queryDirect<Row extends object>(
    statement: string,
    values: readonly unknown[],
  ): Promise<QueryResult<Row>> {
    const boundValues: SqliteInputValue[] = [];
    const sqliteStatement = statement.replace(/\$(\d+)/g, (_match, index: string) => {
      boundValues.push(toSqliteInputValue(values[Number(index) - 1]));
      return "?";
    });
    const prepared = this.connection.prepare(sqliteStatement);
    if (prepared.columns().length > 0) {
      const rows = prepared.all(...boundValues) as Row[];
      return { rows, rowCount: rows.length };
    }
    const result = prepared.run(...boundValues);
    return { rows: [], rowCount: Number(result.changes) };
  }
}

function toSqliteInputValue(value: unknown): SqliteInputValue {
  if (
    value === null ||
    typeof value === "string" ||
    typeof value === "number" ||
    typeof value === "bigint" ||
    value instanceof Uint8Array
  ) {
    return value;
  }
  throw new Error("A consulta contém um parâmetro incompatível com o banco SQLite.");
}

class PostgresDatabase implements SqlDatabase {
  readonly dialect = "postgres" as const;
  private readonly pool: Pool;
  private initialization: Promise<void> | undefined;

  constructor(connectionString: string) {
    this.pool = new Pool({ connectionString, max: 5, connectionTimeoutMillis: 5_000 });
  }

  async query<Row extends object = Record<string, unknown>>(
    statement: string,
    values: readonly unknown[] = [],
  ): Promise<QueryResult<Row>> {
    await this.ensureInitialized();
    const result = await this.pool.query(statement, [...values]);
    return { rows: result.rows as Row[], rowCount: result.rowCount ?? result.rows.length };
  }

  async transaction<Result>(
    operation: (transaction: SqlExecutor) => Promise<Result>,
  ): Promise<Result> {
    await this.ensureInitialized();
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      const result = await operation({
        query: async <Row extends object = Record<string, unknown>>(
          statement: string,
          values: readonly unknown[] = [],
        ) => {
          const queryResult = await client.query(statement, [...values]);
          return {
            rows: queryResult.rows as Row[],
            rowCount: queryResult.rowCount ?? queryResult.rows.length,
          };
        },
      });
      await client.query("COMMIT");
      return result;
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }

  private ensureInitialized(): Promise<void> {
    this.initialization ??= this.initialize();
    return this.initialization;
  }

  private async initialize(): Promise<void> {
    for (const statement of postgresSchema) await this.pool.query(statement);
    await this.pool.query(
      "ALTER TABLE banners ADD COLUMN IF NOT EXISTS mobile_image_data_url TEXT",
    );
    await this.pool.query("ALTER TABLE order_items ADD COLUMN IF NOT EXISTS category TEXT");
    await this.pool.query(
      "ALTER TABLE orders ADD COLUMN IF NOT EXISTS delivery_method TEXT NOT NULL DEFAULT 'delivery'",
    );
    await this.pool.query(
      "ALTER TABLE coupons ADD COLUMN IF NOT EXISTS category_scope TEXT NOT NULL DEFAULT 'all'",
    );
  }
}

let database: SqlDatabase | undefined;

export function getDatabase(): SqlDatabase {
  if (database) return database;
  const connectionString = process.env.DATABASE_URL?.trim();
  if (connectionString) {
    database = new PostgresDatabase(connectionString);
    return database;
  }
  if (process.env.NODE_ENV === "production") {
    throw new Error("DATABASE_URL precisa ser configurada para usar o banco PostgreSQL.");
  }
  database = new SqliteDatabase();
  return database;
}

export { sqliteSchema };
