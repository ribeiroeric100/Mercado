import { mkdirSync, rmSync } from "node:fs";
import { resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";

const dataDirectory = resolve("data");
const databasePath = resolve(dataDirectory, "e2e.sqlite");
const adminDataDirectory = resolve(dataDirectory, "e2e-admin");
const vapidKeysPath = resolve(dataDirectory, "e2e-vapid-keys.json");

mkdirSync(dataDirectory, { recursive: true });
rmSync(adminDataDirectory, { recursive: true, force: true });
mkdirSync(adminDataDirectory, { recursive: true });
for (const path of [databasePath, `${databasePath}-shm`, `${databasePath}-wal`, vapidKeysPath]) {
  rmSync(path, { force: true });
}

const db = new DatabaseSync(databasePath);
db.exec(`
  CREATE TABLE products (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    price_cents INTEGER NOT NULL CHECK (price_cents >= 0),
    promo_price_cents INTEGER,
    category TEXT NOT NULL,
    unit TEXT NOT NULL,
    stock INTEGER,
    image_url TEXT,
    active INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );
  CREATE TABLE store_settings (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    phone TEXT NOT NULL DEFAULT '',
    opening_hours TEXT NOT NULL DEFAULT '{}',
    hours_configured INTEGER NOT NULL DEFAULT 0,
    updated_at TEXT NOT NULL
  );
  CREATE TABLE coupons (
    code TEXT PRIMARY KEY,
    discount_type TEXT NOT NULL CHECK (discount_type IN ('percent', 'fixed')),
    discount_value INTEGER NOT NULL CHECK (
      discount_value > 0 AND (discount_type = 'fixed' OR discount_value <= 100)
    ),
    minimum_order_cents INTEGER NOT NULL DEFAULT 0 CHECK (minimum_order_cents >= 0),
    category_scope TEXT NOT NULL DEFAULT 'all',
    starts_at TEXT,
    ends_at TEXT,
    usage_limit INTEGER CHECK (usage_limit IS NULL OR usage_limit >= 0),
    usage_count INTEGER NOT NULL DEFAULT 0 CHECK (usage_count >= 0),
    active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1))
  );
  CREATE TABLE banners (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    image_data_url TEXT NOT NULL,
    destination TEXT NOT NULL,
    starts_at TEXT,
    ends_at TEXT,
    active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
`);
db.prepare(
  `INSERT INTO products
    (id, name, description, price_cents, category, unit, stock, active)
   VALUES (?, ?, ?, ?, ?, ?, ?, 1)`,
).run("test-drink", "Refrigerante E2E", "Produto de teste", 525, "bebidas", "un", 20);
db.prepare(
  `INSERT INTO products
    (id, name, description, price_cents, category, unit, stock, active)
   VALUES (?, ?, ?, ?, ?, ?, ?, 1)`,
).run("test-bread", "Pão E2E", "Produto de teste", 700, "padaria", "un", 20);
const openingHours = Object.fromEntries(
  ["segunda", "terca", "quarta", "quinta", "sexta", "sabado", "domingo"].map((day) => [
    day,
    { open: true, opensAt: "09:00", closesAt: "18:00" },
  ]),
);
db.prepare(
  `INSERT INTO store_settings (id, phone, opening_hours, hours_configured, updated_at)
   VALUES (1, ?, ?, ?, ?)`,
).run("15551234567", JSON.stringify(openingHours), 1, new Date().toISOString());
db.prepare(
  `INSERT INTO coupons (code, discount_type, discount_value, minimum_order_cents)
   VALUES (?, ?, ?, ?)`,
).run("E2E10", "percent", 10, 0);
db.prepare(
  `INSERT INTO coupons (code, discount_type, discount_value, minimum_order_cents, category_scope)
   VALUES (?, ?, ?, ?, ?)`,
).run("E2EBEBIDAS", "percent", 10, 0, "bebidas");
db.close();
