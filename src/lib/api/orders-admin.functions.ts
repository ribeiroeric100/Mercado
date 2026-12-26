import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { assertAdminSession } from "../admin-auth.server";
import {
  getDatabase,
  listManagedOrders,
  OrderManagementError,
  updateManagedOrderStatus,
} from "../orders.server";
import { getDashboardReport } from "../dashboard.server";

const orderDateRangeSchema = z
  .object({
    from: z.string().datetime().nullable(),
    to: z.string().datetime().nullable(),
  })
  .refine(
    (range) => (range.from === null) === (range.to === null),
    "Informe o início e o fim do período.",
  );

const dashboardPeriodSchema = z.object({
  period: z.enum(["daily", "weekly", "monthly"]),
  anchorDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
});

const statusSchema = z.object({
  orderNumber: z.string().regex(/^VM-[A-F0-9]{10}$/),
  status: z.enum(["separando", "saiu_para_entrega", "entregue", "cancelado"]),
});

export const listOrdersForAdminFn = createServerFn({ method: "POST" })
  .validator(orderDateRangeSchema)
  .handler(async ({ data }) => {
    await assertAdminSession();
    const range = data.from && data.to ? { from: data.from, to: data.to } : undefined;
    return listManagedOrders(getDatabase(), range);
  });

export const getDashboardReportFn = createServerFn({ method: "POST" })
  .validator(dashboardPeriodSchema)
  .handler(async ({ data }) => {
    await assertAdminSession();
    return getDashboardReport(data.period, data.anchorDate, getDatabase());
  });

export const updateOrderStatusFn = createServerFn({ method: "POST" })
  .validator(statusSchema)
  .handler(async ({ data }) => {
    await assertAdminSession();
    try {
      await updateManagedOrderStatus(getDatabase(), data.orderNumber, data.status);
      return { ok: true as const };
    } catch (error) {
      if (error instanceof OrderManagementError) {
        return { ok: false as const, errorCode: error.code };
      }
      throw error;
    }
  });
