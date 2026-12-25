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

function startOfMonth(dateKey: string, monthsBack: number): string {
  const date = new Date(`${dateKey.slice(0, 7)}-01T00:00:00.000Z`);
  date.setUTCMonth(date.getUTCMonth() - monthsBack);
  return dateKeyFromUtc(date);
}

function periodStartKey(period: DashboardPeriod, today: string): string {
  if (period === "daily") return subtractDays(today, 13);
  if (period === "weekly") return subtractDays(startOfWeek(today), 77);
  return startOfMonth(today, 11);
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
  db: SqlDatabase = getDatabase(),
): Promise<DashboardReport> {
  const now = new Date();
  const today = brazilDateKey(now);
  const startDate = periodStartKey(period, today);
  const from = new Date(`${startDate}T03:00:00.000Z`).toISOString();
  const to = now.toISOString();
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

  return {
    period,
    startDate,
    endDate: today,
    dailyRevenue: dailyResult.rows.map((row) => ({
      date: row.date,
      revenueCents: Number(row.revenue_cents),
      orders: Number(row.orders),
    })),
    topProducts: productResult.rows.flatMap((row) => {
      const category = normalizeCategory(row.category);
      return category
        ? [
            {
              category,
              productId: row.product_id,
              name: row.product_name,
              quantity: Number(row.quantity),
              revenueCents: Number(row.revenue_cents),
            },
          ]
        : [];
    }),
  };
}
