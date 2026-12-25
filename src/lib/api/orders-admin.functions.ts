import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { assertAdminSession } from "../admin-auth.server";
import {
  getDatabase,
  listManagedOrders,
  OrderManagementError,
  updateManagedOrderStatus,
} from "../orders.server";

const emptySchema = z.object({});

const statusSchema = z.object({
  orderNumber: z.string().regex(/^VM-[A-F0-9]{10}$/),
  status: z.enum(["separando", "saiu_para_entrega", "entregue", "cancelado"]),
});

export const listOrdersForAdminFn = createServerFn({ method: "POST" })
  .validator(emptySchema)
  .handler(async () => {
    await assertAdminSession();
    return listManagedOrders(getDatabase());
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
