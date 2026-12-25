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
`);
db.prepare(
  `INSERT INTO products
    (id, name, description, price_cents, category, unit, stock, active)
   VALUES (?, ?, ?, ?, ?, ?, ?, 1)`,
).run("test-drink", "Refrigerante E2E", "Produto de teste", 525, "bebidas", "un", 20);
const openingHours = Object.fromEntries(
  ["segunda", "terca", "quarta", "quinta", "sexta", "sabado", "domingo"].map((day) => [
    day,
    { open: false, opensAt: "09:00", closesAt: "18:00" },
  ]),
);
db.prepare(
  `INSERT INTO store_settings (id, phone, opening_hours, hours_configured, updated_at)
   VALUES (1, ?, ?, 0, ?)`,
).run("15551234567", JSON.stringify(openingHours), new Date().toISOString());
db.close();
