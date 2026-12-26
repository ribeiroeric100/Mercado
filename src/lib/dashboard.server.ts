import type { SqlDatabase } from "./database.server";
import { getDatabase } from "./database.server";

export type DashboardPeriod = "daily" | "weekly" | "monthly";

export type DashboardCategory =
  | "hortifruti"
  | "carnes"
  | "padaria"
  | "laticinios"
  | "mercearia"
  | "bebidas"
  | "limpeza";

export type DashboardReport = {
  period: DashboardPeriod;
  startDate: string;
  endDate: string;
  dailyRevenue: { date: string; revenueCents: number; orders: number }[];
  topProducts: {
    category: DashboardCategory;
    productId: string;
    name: string;
    quantity: number;
    revenueCents: number;
  }[];
  categoryTotals: { category: DashboardCategory; revenueCents: number }[];
};

const categoryIds = new Set<DashboardCategory>([
  "hortifruti",
  "carnes",
  "padaria",
  "laticinios",
  "mercearia",
  "bebidas",
  "limpeza",
]);

function brazilDateKey(date: Date): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
  return `${values.year}-${values.month}-${values.day}`;
}

function dateKeyFromUtc(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function subtractDays(dateKey: string, days: number): string {
  const date = new Date(`${dateKey}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() - days);
  return dateKeyFromUtc(date);
}

function startOfWeek(dateKey: string): string {
  const date = new Date(`${dateKey}T00:00:00.000Z`);
  const daysSinceMonday = (date.getUTCDay() + 6) % 7;
  date.setUTCDate(date.getUTCDate() - daysSinceMonday);
  return dateKeyFromUtc(date);
}

function normalizeCategory(category: string | null): DashboardCategory | null {
  if (category === "frutas" || category === "verduras") return "hortifruti";
  if (category && categoryIds.has(category as DashboardCategory)) {
    return category as DashboardCategory;
  }
  return null;
}

export async function getDashboardReport(
  period: DashboardPeriod,
  anchorDate: string,
  db: SqlDatabase = getDatabase(),
): Promise<DashboardReport> {
  const now = new Date();
  const today = brazilDateKey(now);
  const anchor = /^\d{4}-\d{2}-\d{2}$/.test(anchorDate) ? anchorDate : today;
  const startDate =
    period === "daily"
      ? subtractDays(today, 13)
      : period === "weekly"
        ? startOfWeek(anchor)
        : `${anchor.slice(0, 7)}-01`;
  const endExclusive =
    period === "daily"
      ? Date.parse(`${subtractDays(today, -1)}T00:00:00-03:00`)
      : period === "weekly"
        ? Date.parse(`${subtractDays(startDate, -7)}T00:00:00-03:00`)
        : (() => {
            const nextMonth = new Date(`${startDate}T00:00:00.000Z`);
            nextMonth.setUTCMonth(nextMonth.getUTCMonth() + 1);
            return Date.parse(`${dateKeyFromUtc(nextMonth)}T00:00:00-03:00`);
          })();
  const from = new Date(`${startDate}T00:00:00-03:00`).toISOString();
  const rangeEndDate =
    period === "daily"
      ? today
      : period === "weekly"
        ? subtractDays(startDate, -6)
        : (() => {
            const nextMonth = new Date(`${startDate}T00:00:00.000Z`);
            nextMonth.setUTCMonth(nextMonth.getUTCMonth() + 1);
            return subtractDays(dateKeyFromUtc(nextMonth), 1);
          })();
  const to = new Date(Math.min(endExclusive, now.getTime() + 1)).toISOString();
  const dayExpression =
    db.dialect === "postgres"
      ? "TO_CHAR((created_at::timestamptz AT TIME ZONE 'America/Sao_Paulo')::date, 'YYYY-MM-DD')"
      : "SUBSTR(datetime(created_at, '-3 hours'), 1, 10)";

  const dailyResult = await db.query<{
    date: string;
    revenue_cents: number | string;
    orders: number | string;
  }>(
    `SELECT ${dayExpression} AS date, SUM(total_cents) AS revenue_cents, COUNT(*) AS orders
     FROM orders
     WHERE status <> 'cancelado' AND created_at >= $1 AND created_at <= $2
     GROUP BY ${dayExpression}
     ORDER BY date`,
    [from, to],
  );

  const categoryExpression = "COALESCE(order_items.category, products.category)";
  const productResult = await db.query<{
    category: string | null;
    product_id: string;
    product_name: string;
    quantity: number | string;
    revenue_cents: number | string;
  }>(
    `SELECT ${categoryExpression} AS category, order_items.product_id, order_items.product_name,
            SUM(order_items.quantity) AS quantity,
            SUM(order_items.line_total_cents) AS revenue_cents
     FROM order_items
     JOIN orders ON orders.id = order_items.order_id
     LEFT JOIN products ON products.id = order_items.product_id
     WHERE orders.status <> 'cancelado' AND orders.created_at >= $1 AND orders.created_at <= $2
     GROUP BY ${categoryExpression}, order_items.product_id, order_items.product_name
     ORDER BY quantity DESC, revenue_cents DESC`,
    [from, to],
  );

  const categoryTotals = new Map<DashboardCategory, number>();
  const topProducts = productResult.rows.flatMap((row) => {
    const category = normalizeCategory(row.category);
    if (!category) return [];
    const revenueCents = Number(row.revenue_cents);
    categoryTotals.set(category, (categoryTotals.get(category) ?? 0) + revenueCents);
    return [
      {
        category,
        productId: row.product_id,
        name: row.product_name,
        quantity: Number(row.quantity),
        revenueCents,
      },
    ];
  });

  return {
    period,
    startDate,
    endDate: rangeEndDate,
    dailyRevenue: dailyResult.rows.map((row) => ({
      date: row.date,
      revenueCents: Number(row.revenue_cents),
      orders: Number(row.orders),
    })),
    topProducts,
    categoryTotals: [...categoryTotals].map(([category, revenueCents]) => ({
      category,
      revenueCents,
    })),
  };
}
