import { randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import type {
  CashChangeMode,
  ManagedOrder,
  OrderForm,
  OrderStatus,
  Payment,
  PersistedOrder,
} from "./order-types";

export type CreateOrderInput = {
  form: OrderForm;
  payment: Payment;
  cashChangeMode: CashChangeMode;
  cashAmount: string;
  couponCode: string;
  items: { id: string; qty: number }[];
};

export type OrderErrorCode =
  | "empty_order"
  | "product_unavailable"
  | "insufficient_stock"
  | "invalid_coupon"
  | "cash_choice_required"
  | "invalid_cash_amount"
  | "cash_below_total";

export class OrderCreationError extends Error {
  readonly code: OrderErrorCode;

  constructor(code: OrderErrorCode) {
    super(code);
    this.name = "OrderCreationError";
    this.code = code;
  }
}

export class OrderManagementError extends Error {
  readonly code: "not_found" | "invalid_transition";

  constructor(code: "not_found" | "invalid_transition") {
    super(code);
    this.name = "OrderManagementError";
    this.code = code;
  }
}

const schema = `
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
    unit TEXT NOT NULL,
    quantity INTEGER NOT NULL CHECK (quantity > 0),
    unit_price_cents INTEGER NOT NULL CHECK (unit_price_cents >= 0),
    line_total_cents INTEGER NOT NULL CHECK (line_total_cents >= 0)
  );
`;

let database: DatabaseSync | undefined;

export function initializeDatabase(db: DatabaseSync): void {
  db.exec(schema);
  const bannerColumns = db.prepare("PRAGMA table_info(banners)").all() as { name: string }[];
  if (!bannerColumns.some((column) => column.name === "mobile_image_data_url")) {
    db.exec("ALTER TABLE banners ADD COLUMN mobile_image_data_url TEXT");
  }
}

export function getDatabase(): DatabaseSync {
  if (database) return database;
  const configuredPath = process.env.VERDEMAR_DATABASE_PATH?.trim();
  const databasePath = configuredPath
    ? resolve(configuredPath)
    : resolve(process.cwd(), "data", "verdemar.sqlite");
  mkdirSync(dirname(databasePath), { recursive: true });
  database = new DatabaseSync(databasePath);
  database.exec("PRAGMA journal_mode = WAL;");
  initializeDatabase(database);
  return database;
}

function parseCashAmount(value: string): number | null {
  const normalized = value.trim().replace(",", ".");
  if (!/^(?:0|[1-9]\d*)(?:\.\d{1,2})?$/.test(normalized)) return null;
  const [whole, fraction = ""] = normalized.split(".");
  const cents = Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
  return Number.isSafeInteger(cents) ? cents : null;
}

function calculateDiscount(
  discountType: "percent" | "fixed",
  discountValue: number,
  subtotalCents: number,
): number {
  if (discountType === "fixed") return Math.min(discountValue, subtotalCents);
  return Math.min(Math.floor((subtotalCents * discountValue) / 100), subtotalCents);
}

export function validateCoupon(
  db: DatabaseSync,
  code: string,
  subtotalCents: number,
):
  | { valid: true; discountCents: number; totalCents: number; minimumOrderCents: number }
  | {
      valid: false;
      reason: "invalid" | "minimum_order";
      minimumOrderCents: number;
    } {
  const normalizedCode = code.trim().toUpperCase();
  if (!normalizedCode) {
    return { valid: false, reason: "invalid", minimumOrderCents: 0 };
  }

  const now = new Date().toISOString();
  const coupon = db
    .prepare(
      `SELECT discount_type, discount_value, minimum_order_cents, usage_limit,
              usage_count, starts_at, ends_at
       FROM coupons
       WHERE code = ? AND active = 1
         AND (starts_at IS NULL OR starts_at <= ?)
         AND (ends_at IS NULL OR ends_at >= ?)
         AND (usage_limit IS NULL OR usage_count < usage_limit)`,
    )
    .get(normalizedCode, now, now) as
    | {
        discount_type: "percent" | "fixed";
        discount_value: number;
        minimum_order_cents: number;
      }
    | undefined;

  if (!coupon) {
    return { valid: false, reason: "invalid", minimumOrderCents: 0 };
  }
  if (subtotalCents < coupon.minimum_order_cents) {
    return {
      valid: false,
      reason: "minimum_order",
      minimumOrderCents: coupon.minimum_order_cents,
    };
  }

  const discountCents = calculateDiscount(
    coupon.discount_type,
    coupon.discount_value,
    subtotalCents,
  );
  return {
    valid: true,
    discountCents,
    totalCents: subtotalCents - discountCents,
    minimumOrderCents: coupon.minimum_order_cents,
  };
}

export function createOrder(db: DatabaseSync, input: CreateOrderInput): PersistedOrder {
  if (input.items.length === 0) throw new OrderCreationError("empty_order");
  if (input.payment === "dinheiro" && input.cashChangeMode === null) {
    throw new OrderCreationError("cash_choice_required");
  }

  if (input.payment !== "dinheiro" && (input.cashChangeMode !== null || input.cashAmount.trim())) {
    throw new OrderCreationError("invalid_cash_amount");
  }

  const quantities = new Map<string, number>();
  for (const item of input.items) {
    quantities.set(item.id, (quantities.get(item.id) ?? 0) + item.qty);
  }

  const now = new Date().toISOString();
  const form = Object.fromEntries(
    Object.entries(input.form).map(([key, value]) => [key, value.trim()]),
  ) as OrderForm;
  const couponCode = input.couponCode.trim().toUpperCase() || null;

  db.exec("BEGIN IMMEDIATE;");
  try {
    const orderItems: PersistedOrder["items"] = [];
    let subtotalCents = 0;

    for (const [productId, qty] of quantities) {
      const product = db
        .prepare(
          `SELECT id, name, unit, price_cents, promo_price_cents, stock
           FROM products WHERE id = ? AND active = 1`,
        )
        .get(productId) as
        | {
            id: string;
            name: string;
            unit: string;
            price_cents: number;
            promo_price_cents: number | null;
            stock: number | null;
          }
        | undefined;

      if (!product) throw new OrderCreationError("product_unavailable");
      if (product.stock !== null && product.stock < qty) {
        throw new OrderCreationError("insufficient_stock");
      }

      const unitPriceCents =
        product.promo_price_cents !== null &&
        product.promo_price_cents > 0 &&
        product.promo_price_cents < product.price_cents
          ? product.promo_price_cents
          : product.price_cents;
      const lineTotalCents = unitPriceCents * qty;
      if (!Number.isSafeInteger(lineTotalCents)) {
        throw new OrderCreationError("product_unavailable");
      }
      subtotalCents += lineTotalCents;
      orderItems.push({
        productId,
        name: product.name,
        unit: product.unit,
        qty,
        unitPriceCents,
        lineTotalCents,
      });
    }

    if (!Number.isSafeInteger(subtotalCents)) {
      throw new OrderCreationError("product_unavailable");
    }

    let discountCents = 0;
    if (couponCode) {
      const coupon = db
        .prepare(
          `SELECT discount_type, discount_value, minimum_order_cents, usage_limit,
                  usage_count, starts_at, ends_at
           FROM coupons
           WHERE code = ? AND active = 1
             AND (starts_at IS NULL OR starts_at <= ?)
             AND (ends_at IS NULL OR ends_at >= ?)
             AND (usage_limit IS NULL OR usage_count < usage_limit)`,
        )
        .get(couponCode, now, now) as
        | {
            discount_type: "percent" | "fixed";
            discount_value: number;
            minimum_order_cents: number;
            usage_limit: number | null;
            usage_count: number;
          }
        | undefined;
      if (!coupon || subtotalCents < coupon.minimum_order_cents) {
        throw new OrderCreationError("invalid_coupon");
      }
      discountCents = calculateDiscount(coupon.discount_type, coupon.discount_value, subtotalCents);
      const usage = db
        .prepare(
          `UPDATE coupons SET usage_count = usage_count + 1
           WHERE code = ? AND active = 1
             AND (usage_limit IS NULL OR usage_count < usage_limit)`,
        )
        .run(couponCode);
      if (Number(usage.changes) !== 1) throw new OrderCreationError("invalid_coupon");
    }

    const totalCents = subtotalCents - discountCents;
    const cashAmountCents =
      input.payment === "dinheiro" && input.cashChangeMode === "change"
        ? parseCashAmount(input.cashAmount)
        : null;
    if (input.payment === "dinheiro" && input.cashChangeMode === "change") {
      if (cashAmountCents === null) throw new OrderCreationError("invalid_cash_amount");
      if (cashAmountCents < totalCents) throw new OrderCreationError("cash_below_total");
    }

    if (
      input.payment === "dinheiro" &&
      input.cashChangeMode === "none" &&
      input.cashAmount.trim()
    ) {
      throw new OrderCreationError("invalid_cash_amount");
    }

    for (const item of orderItems) {
      if (item.qty > 0) {
        const stock = db.prepare("SELECT stock FROM products WHERE id = ?").get(item.productId) as
          | { stock: number | null }
          | undefined;
        if (stock?.stock !== null && stock?.stock !== undefined) {
          const updated = db
            .prepare(
              "UPDATE products SET stock = stock - ?, updated_at = ? WHERE id = ? AND stock >= ?",
            )
            .run(item.qty, now, item.productId, item.qty);
          if (Number(updated.changes) !== 1) {
            throw new OrderCreationError("insufficient_stock");
          }
        }
      }
    }

    const number = `VM-${randomUUID().replace(/-/g, "").slice(0, 10).toUpperCase()}`;
    const orderResult = db
      .prepare(
        `INSERT INTO orders (
          order_number, customer_name, customer_phone, street, street_number,
          neighborhood, address_complement, payment, cash_change_mode,
          cash_amount_cents, subtotal_cents, discount_cents, total_cents,
          coupon_code, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        number,
        form.nome,
        form.telefone,
        form.rua,
        form.numero,
        form.bairro,
        form.complemento,
        input.payment,
        input.cashChangeMode,
        cashAmountCents,
        subtotalCents,
        discountCents,
        totalCents,
        couponCode,
        now,
      );
    const orderId = Number(orderResult.lastInsertRowid);
    const insertItem = db.prepare(
      `INSERT INTO order_items (
        order_id, product_id, product_name, unit, quantity, unit_price_cents, line_total_cents
      ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
    );
    for (const item of orderItems) {
      insertItem.run(
        orderId,
        item.productId,
        item.name,
        item.unit,
        item.qty,
        item.unitPriceCents,
        item.lineTotalCents,
      );
    }

    db.exec("COMMIT;");
    return {
      number,
      form,
      payment: input.payment,
      cashChangeMode: input.cashChangeMode,
      cashAmountCents,
      items: orderItems,
      subtotalCents,
      discountCents,
      totalCents,
      couponCode,
      createdAt: now,
    };
  } catch (error) {
    db.exec("ROLLBACK;");
    throw error;
  }
}

const orderStatuses: OrderStatus[] = [
  "novo",
  "separando",
  "saiu_para_entrega",
  "entregue",
  "cancelado",
];

export function listManagedOrders(db: DatabaseSync): ManagedOrder[] {
  const rows = db
    .prepare(
      `SELECT id, order_number, customer_name, customer_phone, street, street_number,
              neighborhood, address_complement, payment, cash_change_mode,
              cash_amount_cents, subtotal_cents, discount_cents, total_cents,
              coupon_code, status, created_at
       FROM orders ORDER BY created_at DESC, id DESC LIMIT 200`,
    )
    .all() as {
    id: number;
    order_number: string;
    customer_name: string;
    customer_phone: string;
    street: string;
    street_number: string;
    neighborhood: string;
    address_complement: string;
    payment: Payment;
    cash_change_mode: CashChangeMode;
    cash_amount_cents: number | null;
    subtotal_cents: number;
    discount_cents: number;
    total_cents: number;
    coupon_code: string | null;
    status: string;
    created_at: string;
  }[];
  const getItems = db.prepare(
    `SELECT product_id, product_name, unit, quantity, unit_price_cents, line_total_cents
     FROM order_items WHERE order_id = ? ORDER BY id`,
  );

  return rows.map((row) => {
    if (!orderStatuses.includes(row.status as OrderStatus)) {
      throw new Error(`O pedido ${row.order_number} contém uma situação inválida.`);
    }
    const items = getItems.all(row.id) as {
      product_id: string;
      product_name: string;
      unit: string;
      quantity: number;
      unit_price_cents: number;
      line_total_cents: number;
    }[];
    return {
      number: row.order_number,
      form: {
        nome: row.customer_name,
        telefone: row.customer_phone,
        rua: row.street,
        numero: row.street_number,
        bairro: row.neighborhood,
        complemento: row.address_complement,
      },
      payment: row.payment,
      cashChangeMode: row.cash_change_mode,
      cashAmountCents: row.cash_amount_cents,
      items: items.map((item) => ({
        productId: item.product_id,
        name: item.product_name,
        unit: item.unit,
        qty: item.quantity,
        unitPriceCents: item.unit_price_cents,
        lineTotalCents: item.line_total_cents,
      })),
      subtotalCents: row.subtotal_cents,
      discountCents: row.discount_cents,
      totalCents: row.total_cents,
      couponCode: row.coupon_code,
      status: row.status as OrderStatus,
      createdAt: row.created_at,
    };
  });
}

export function updateManagedOrderStatus(
  db: DatabaseSync,
  orderNumber: string,
  nextStatus: OrderStatus,
): void {
  db.exec("BEGIN IMMEDIATE;");
  try {
    const current = db
      .prepare("SELECT id, status, coupon_code FROM orders WHERE order_number = ?")
      .get(orderNumber) as { id: number; status: string; coupon_code: string | null } | undefined;
    if (!current) throw new OrderManagementError("not_found");
    if (!orderStatuses.includes(current.status as OrderStatus)) {
      throw new Error(`O pedido ${orderNumber} contém uma situação inválida.`);
    }
    if (current.status === nextStatus) {
      db.exec("COMMIT;");
      return;
    }
    if (current.status === "cancelado" || current.status === "entregue" || nextStatus === "novo") {
      throw new OrderManagementError("invalid_transition");
    }

    const currentStep = orderStatuses.indexOf(current.status as OrderStatus);
    const nextStep = orderStatuses.indexOf(nextStatus);
    if (nextStatus !== "cancelado" && nextStep <= currentStep) {
      throw new OrderManagementError("invalid_transition");
    }

    if (nextStatus === "cancelado") {
      const items = db
        .prepare("SELECT product_id, quantity FROM order_items WHERE order_id = ?")
        .all(current.id) as { product_id: string; quantity: number }[];
      const restock = db.prepare(
        "UPDATE products SET stock = stock + ?, updated_at = ? WHERE id = ? AND stock IS NOT NULL",
      );
      const now = new Date().toISOString();
      for (const item of items) restock.run(item.quantity, now, item.product_id);
      if (current.coupon_code) {
        db.prepare("UPDATE coupons SET usage_count = MAX(0, usage_count - 1) WHERE code = ?").run(
          current.coupon_code,
        );
      }
    }

    db.prepare("UPDATE orders SET status = ? WHERE id = ?").run(nextStatus, current.id);
    db.exec("COMMIT;");
  } catch (error) {
    db.exec("ROLLBACK;");
    throw error;
  }
}
