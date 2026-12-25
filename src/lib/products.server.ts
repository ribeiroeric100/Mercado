import { randomUUID } from "node:crypto";
import type { SqlDatabase } from "./database.server";
import type { Product } from "./products";
import { getDatabase } from "./orders.server";
import { isValidImageDataUrl } from "./image-validation.server";

type ProductRow = {
  id: string;
  name: string;
  description: string;
  price_cents: number;
  promo_price_cents: number | null;
  category: string;
  unit: string;
  stock: number | null;
  image_url: string | null;
  active: number;
};

export type SaveProductInput = {
  id?: string;
  name: string;
  description: string;
  price: string;
  promoPrice: string;
  category: string;
  unit: string;
  stock: number;
  imageDataUrl: string | null;
  active: boolean;
};

export class ProductManagementError extends Error {
  readonly code: "not_found" | "invalid_image" | "invalid_price";

  constructor(code: "not_found" | "invalid_image" | "invalid_price") {
    super(code);
    this.name = "ProductManagementError";
    this.code = code;
  }
}

function mapProduct(row: ProductRow): Product {
  const hasPromo =
    row.promo_price_cents !== null &&
    row.promo_price_cents > 0 &&
    row.promo_price_cents < row.price_cents;
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    price: (hasPromo ? row.promo_price_cents! : row.price_cents) / 100,
    oldPrice: hasPromo ? row.price_cents / 100 : undefined,
    unit: row.unit,
    category: row.category,
    imageUrl: row.image_url ?? undefined,
    tag: hasPromo ? "promo" : undefined,
    stock: row.stock ?? 0,
    active: row.active === 1,
  };
}

function parseMoney(value: string, optional = false): number | null {
  const normalized = value.trim().replace(",", ".");
  if (optional && !normalized) return null;
  if (!/^(?:0|[1-9]\d*)(?:\.\d{1,2})?$/.test(normalized)) {
    throw new ProductManagementError("invalid_price");
  }
  const [whole, fraction = ""] = normalized.split(".");
  const cents = Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
  if (!Number.isSafeInteger(cents)) throw new ProductManagementError("invalid_price");
  return cents;
}

function validateImage(imageDataUrl: string | null): void {
  if (imageDataUrl === null) return;
  if (!isValidImageDataUrl(imageDataUrl, 1_048_576)) {
    throw new ProductManagementError("invalid_image");
  }
}

export async function listActiveProducts(db: SqlDatabase = getDatabase()): Promise<Product[]> {
  const { rows } = await db.query<ProductRow>(
    `SELECT id, name, description, price_cents, promo_price_cents, category, unit,
              stock, image_url, active
       FROM products WHERE active = 1 ORDER BY category, name`,
  );
  return rows.map(mapProduct);
}

export async function listManagedProducts(db: SqlDatabase): Promise<Product[]> {
  const { rows } = await db.query<ProductRow>(
    `SELECT id, name, description, price_cents, promo_price_cents, category, unit,
              stock, image_url, active
       FROM products ORDER BY category, name`,
  );
  return rows.map((row) => ({ ...mapProduct(row), active: row.active === 1 }));
}

export async function saveProduct(db: SqlDatabase, input: SaveProductInput): Promise<Product> {
  const priceCents = parseMoney(input.price);
  const promoPriceCents = parseMoney(input.promoPrice, true);
  if (priceCents === null || priceCents <= 0) {
    throw new ProductManagementError("invalid_price");
  }
  if (promoPriceCents !== null && (promoPriceCents <= 0 || promoPriceCents >= priceCents)) {
    throw new ProductManagementError("invalid_price");
  }
  validateImage(input.imageDataUrl);

  const id = input.id ?? randomUUID();
  const now = new Date().toISOString();
  if (input.id) {
    const result = await db.query(
      `UPDATE products SET
           name = $1, description = $2, price_cents = $3, promo_price_cents = $4,
           category = $5, unit = $6, stock = $7, image_url = $8, active = $9, updated_at = $10
         WHERE id = $11`,
      [
        input.name.trim(),
        input.description.trim(),
        priceCents,
        promoPriceCents,
        input.category,
        input.unit.trim(),
        input.stock,
        input.imageDataUrl,
        input.active ? 1 : 0,
        now,
        input.id,
      ],
    );
    if (result.rowCount !== 1) throw new ProductManagementError("not_found");
  } else {
    await db.query(
      `INSERT INTO products (
        id, name, description, price_cents, promo_price_cents, category,
        unit, stock, image_url, active, created_at, updated_at
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)`,
      [
        id,
        input.name.trim(),
        input.description.trim(),
        priceCents,
        promoPriceCents,
        input.category,
        input.unit.trim(),
        input.stock,
        input.imageDataUrl,
        input.active ? 1 : 0,
        now,
        now,
      ],
    );
  }

  const { rows } = await db.query<ProductRow>(
    `SELECT id, name, description, price_cents, promo_price_cents, category, unit,
              stock, image_url, active FROM products WHERE id = $1`,
    [id],
  );
  const row = rows[0];
  if (!row) throw new Error("O produto salvo não foi encontrado no banco de dados.");
  return mapProduct(row);
}

export async function deleteProduct(db: SqlDatabase, id: string): Promise<void> {
  const result = await db.query("DELETE FROM products WHERE id = $1", [id]);
  if (result.rowCount !== 1) throw new ProductManagementError("not_found");
}
