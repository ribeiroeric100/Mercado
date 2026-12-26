import { randomUUID } from "node:crypto";
import type { SqlDatabase } from "./database.server";
export { getDatabase } from "./database.server";
import type {
  CashChangeMode,
  ManagedOrder,
  DeliveryMethod,
  OrderForm,
  OrderStatus,
  Payment,
  PersistedOrder,
} from "./order-types";

export type CreateOrderInput = {
  form: OrderForm;
  deliveryMethod: DeliveryMethod;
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
  | "cash_below_total"
  | "coupon_category_mismatch";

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

function matchesCouponScope(category: string, scope: string): boolean {
  if (scope === "all") return true;
  if (scope === "hortifruti") return category === "frutas" || category === "verduras";
  return category === scope;
}

async function getEligibleSubtotal(
  db: SqlDatabase,
  scope: string,
  items: { id: string; qty: number }[],
): Promise<{ subtotalCents: number; eligibleSubtotalCents: number; eligibleItemCount: number }> {
  const ids = [...new Set(items.map((item) => item.id))];
  if (ids.length === 0) {
    return { subtotalCents: 0, eligibleSubtotalCents: 0, eligibleItemCount: 0 };
  }
  const placeholders = ids.map((_, index) => `$${index + 1}`).join(", ");
  const { rows } = await db.query<{
    id: string;
    category: string;
    price_cents: number;
    promo_price_cents: number | null;
  }>(
    `SELECT id, category, price_cents, promo_price_cents FROM products
     WHERE active = 1 AND id IN (${placeholders})`,
    ids,
  );
  const products = new Map(rows.map((row) => [row.id, row]));
  let subtotalCents = 0;
  let eligibleSubtotalCents = 0;
  let eligibleItemCount = 0;
  for (const item of items) {
    const product = products.get(item.id);
    if (!product) continue;
    const unitPrice =
      product.promo_price_cents !== null &&
      product.promo_price_cents > 0 &&
      product.promo_price_cents < product.price_cents
        ? product.promo_price_cents
        : product.price_cents;
    const lineTotal = unitPrice * item.qty;
    subtotalCents += lineTotal;
    if (matchesCouponScope(product.category, scope)) {
      eligibleSubtotalCents += lineTotal;
      eligibleItemCount += item.qty;
    }
  }
  return { subtotalCents, eligibleSubtotalCents, eligibleItemCount };
}

export async function validateCoupon(
  db: SqlDatabase,
  code: string,
  items: { id: string; qty: number }[],
): Promise<
  | { valid: true; discountCents: number; totalCents: number; minimumOrderCents: number }
  | {
      valid: false;
      reason: "invalid" | "minimum_order" | "category_mismatch";
      minimumOrderCents: number;
    }
> {
  const normalizedCode = code.trim().toUpperCase();
  if (!normalizedCode) {
    return { valid: false, reason: "invalid", minimumOrderCents: 0 };
  }

  const now = new Date().toISOString();
  const { rows } = await db.query<{
    discount_type: "percent" | "fixed";
    discount_value: number;
    minimum_order_cents: number;
    category_scope: string;
  }>(
    `SELECT discount_type, discount_value, minimum_order_cents, category_scope
       FROM coupons
       WHERE code = $1 AND active = 1
         AND (starts_at IS NULL OR starts_at <= $2)
         AND (ends_at IS NULL OR ends_at >= $3)
         AND (usage_limit IS NULL OR usage_count < usage_limit)`,
    [normalizedCode, now, now],
  );
  const coupon = rows[0];

  if (!coupon) {
    return { valid: false, reason: "invalid", minimumOrderCents: 0 };
  }
  const { subtotalCents, eligibleSubtotalCents, eligibleItemCount } = await getEligibleSubtotal(
    db,
    coupon.category_scope,
    items,
  );
  if (coupon.category_scope !== "all" && eligibleItemCount === 0) {
    return {
      valid: false,
      reason: "category_mismatch",
      minimumOrderCents: coupon.minimum_order_cents,
    };
  }
  if (eligibleSubtotalCents < coupon.minimum_order_cents) {
    return {
      valid: false,
      reason: "minimum_order",
      minimumOrderCents: coupon.minimum_order_cents,
    };
  }

  const discountCents = calculateDiscount(
    coupon.discount_type,
    coupon.discount_value,
    eligibleSubtotalCents,
  );
  return {
    valid: true,
    discountCents,
    totalCents: subtotalCents - discountCents,
    minimumOrderCents: coupon.minimum_order_cents,
  };
}

export async function createOrder(
  db: SqlDatabase,
  input: CreateOrderInput,
): Promise<PersistedOrder> {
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

  return db.transaction(async (transaction) => {
    const orderItems: (PersistedOrder["items"][number] & { category: string })[] = [];
    let subtotalCents = 0;

    for (const [productId, qty] of quantities) {
      const { rows } = await transaction.query<{
        id: string;
        name: string;
        category: string;
        unit: string;
        price_cents: number;
        promo_price_cents: number | null;
        stock: number | null;
      }>(
        `SELECT id, name, category, unit, price_cents, promo_price_cents, stock
           FROM products WHERE id = $1 AND active = 1`,
        [productId],
      );
      const product = rows[0];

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
        category: product.category,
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
      const { rows } = await transaction.query<{
        discount_type: "percent" | "fixed";
        discount_value: number;
        minimum_order_cents: number;
        usage_limit: number | null;
        usage_count: number;
        category_scope: string;
      }>(
        `SELECT discount_type, discount_value, minimum_order_cents, usage_limit,
                  usage_count, category_scope
           FROM coupons
           WHERE code = $1 AND active = 1
             AND (starts_at IS NULL OR starts_at <= $2)
             AND (ends_at IS NULL OR ends_at >= $3)
             AND (usage_limit IS NULL OR usage_count < usage_limit)`,
        [couponCode, now, now],
      );
      const coupon = rows[0];
      const eligibleSubtotalCents =
        coupon?.category_scope === "all"
          ? subtotalCents
          : coupon
            ? orderItems
                .filter((item) => matchesCouponScope(item.category, coupon.category_scope))
                .reduce((sum, item) => sum + item.lineTotalCents, 0)
            : 0;
      if (!coupon) {
        throw new OrderCreationError("invalid_coupon");
      }
      const hasEligibleItem =
        coupon.category_scope === "all" ||
        orderItems.some((item) => matchesCouponScope(item.category, coupon.category_scope));
      if (!hasEligibleItem) {
        throw new OrderCreationError("coupon_category_mismatch");
      }
      if (eligibleSubtotalCents < coupon.minimum_order_cents) {
        throw new OrderCreationError("invalid_coupon");
      }
      discountCents = calculateDiscount(
        coupon.discount_type,
        coupon.discount_value,
        eligibleSubtotalCents,
      );
      const usage = await transaction.query(
        `UPDATE coupons SET usage_count = usage_count + 1
           WHERE code = $1 AND active = 1
             AND (usage_limit IS NULL OR usage_count < usage_limit)`,
        [couponCode],
      );
      if (usage.rowCount !== 1) throw new OrderCreationError("invalid_coupon");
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
        const { rows } = await transaction.query<{ stock: number | null }>(
          "SELECT stock FROM products WHERE id = $1",
          [item.productId],
        );
        const stock = rows[0];
        if (stock?.stock !== null && stock?.stock !== undefined) {
          const updated = await transaction.query(
            "UPDATE products SET stock = stock - $1, updated_at = $2 WHERE id = $3 AND stock >= $4",
            [item.qty, now, item.productId, item.qty],
          );
          if (updated.rowCount !== 1) {
            throw new OrderCreationError("insufficient_stock");
          }
        }
      }
    }

    const number = `VM-${randomUUID().replace(/-/g, "").slice(0, 10).toUpperCase()}`;
    const orderResult = await transaction.query<{ id: number | string }>(
      `INSERT INTO orders (
          order_number, customer_name, customer_phone, street, street_number,
          neighborhood, address_complement, payment, cash_change_mode, delivery_method,
          cash_amount_cents, subtotal_cents, discount_cents, total_cents, coupon_code, created_at
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16)
        RETURNING id`,
      [
        number,
        form.nome,
        form.telefone,
        form.rua,
        form.numero,
        form.bairro,
        form.complemento,
        input.payment,
        input.cashChangeMode,
        input.deliveryMethod,
        cashAmountCents,
        subtotalCents,
        discountCents,
        totalCents,
        couponCode,
        now,
      ],
    );
    const orderId = orderResult.rows[0]?.id;
    if (orderId === undefined) throw new Error("O banco não retornou o identificador do pedido.");
    for (const item of orderItems) {
      await transaction.query(
        `INSERT INTO order_items (
        order_id, product_id, product_name, category, unit, quantity, unit_price_cents, line_total_cents
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
        [
          orderId,
          item.productId,
          item.name,
          item.category,
          item.unit,
          item.qty,
          item.unitPriceCents,
          item.lineTotalCents,
        ],
      );
    }

    return {
      number,
      form,
      deliveryMethod: input.deliveryMethod,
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
  });
}

const orderStatuses: OrderStatus[] = [
  "novo",
  "separando",
  "saiu_para_entrega",
  "entregue",
  "cancelado",
];

export async function listManagedOrders(
  db: SqlDatabase,
  range?: { from: string; to: string },
): Promise<ManagedOrder[]> {
  const dateCondition = range ? "WHERE created_at >= $1 AND created_at < $2" : "";
  const dateValues = range ? [range.from, range.to] : [];
  const resultLimit = range ? "" : "LIMIT 200";
  const { rows } = await db.query<{
    id: number | string;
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
    delivery_method: DeliveryMethod;
    subtotal_cents: number;
    discount_cents: number;
    total_cents: number;
    coupon_code: string | null;
    status: string;
    created_at: string;
  }>(
    `SELECT id, order_number, customer_name, customer_phone, street, street_number,
              neighborhood, address_complement, payment, cash_change_mode,
              cash_amount_cents, delivery_method, subtotal_cents, discount_cents, total_cents,
              coupon_code, status, created_at
       FROM orders ${dateCondition} ORDER BY created_at DESC, id DESC ${resultLimit}`,
    dateValues,
  );
  if (rows.length === 0) return [];

  type OrderItemRow = {
    order_id: number | string;
    product_id: string;
    product_name: string;
    category: string | null;
    unit: string;
    quantity: number;
    unit_price_cents: number;
    line_total_cents: number;
  };
  const orderItems: OrderItemRow[] = [];
  for (let offset = 0; offset < rows.length; offset += 500) {
    const orderIds = rows.slice(offset, offset + 500).map((row) => row.id);
    const placeholders = orderIds.map((_, index) => `$${index + 1}`).join(", ");
    const itemResults = await db.query<OrderItemRow>(
      `SELECT order_id, product_id, product_name, category, unit, quantity, unit_price_cents, line_total_cents
       FROM order_items WHERE order_id IN (${placeholders}) ORDER BY id`,
      orderIds,
    );
    orderItems.push(...itemResults.rows);
  }
  const itemsByOrder = new Map<string, OrderItemRow[]>();
  for (const item of orderItems) {
    const key = String(item.order_id);
    const items = itemsByOrder.get(key) ?? [];
    items.push(item);
    itemsByOrder.set(key, items);
  }

  return rows.map((row) => {
    if (!orderStatuses.includes(row.status as OrderStatus)) {
      throw new Error(`O pedido ${row.order_number} contém uma situação inválida.`);
    }
    const items = itemsByOrder.get(String(row.id)) ?? [];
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
      deliveryMethod: row.delivery_method,
      cashChangeMode: row.cash_change_mode,
      cashAmountCents: row.cash_amount_cents,
      items: items.map((item) => ({
        productId: item.product_id,
        name: item.product_name,
        category: item.category ?? "",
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
  db: SqlDatabase,
  orderNumber: string,
  nextStatus: OrderStatus,
): Promise<void> {
  return db.transaction(async (transaction) => {
    const result = await transaction.query<{
      id: number | string;
      status: string;
      coupon_code: string | null;
    }>("SELECT id, status, coupon_code FROM orders WHERE order_number = $1", [orderNumber]);
    const current = result.rows[0];
    if (!current) throw new OrderManagementError("not_found");
    if (!orderStatuses.includes(current.status as OrderStatus)) {
      throw new Error(`O pedido ${orderNumber} contém uma situação inválida.`);
    }
    if (current.status === nextStatus) return;
    if (current.status === "cancelado" || current.status === "entregue" || nextStatus === "novo") {
      throw new OrderManagementError("invalid_transition");
    }

    const currentStep = orderStatuses.indexOf(current.status as OrderStatus);
    const nextStep = orderStatuses.indexOf(nextStatus);
    if (nextStatus !== "cancelado" && nextStep <= currentStep) {
      throw new OrderManagementError("invalid_transition");
    }

    if (nextStatus === "cancelado") {
      const { rows: items } = await transaction.query<{ product_id: string; quantity: number }>(
        "SELECT product_id, quantity FROM order_items WHERE order_id = $1",
        [current.id],
      );
      const now = new Date().toISOString();
      for (const item of items) {
        await transaction.query(
          "UPDATE products SET stock = stock + $1, updated_at = $2 WHERE id = $3 AND stock IS NOT NULL",
          [item.quantity, now, item.product_id],
        );
      }
      if (current.coupon_code) {
        await transaction.query(
          `UPDATE coupons SET usage_count = CASE
             WHEN usage_count > 0 THEN usage_count - 1 ELSE 0 END
           WHERE code = $1`,
          [current.coupon_code],
        );
      }
    }

    await transaction.query("UPDATE orders SET status = $1 WHERE id = $2", [
      nextStatus,
      current.id,
    ]);
  });
}
