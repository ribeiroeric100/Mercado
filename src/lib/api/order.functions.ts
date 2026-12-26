import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { createOrder, getDatabase, OrderCreationError, validateCoupon } from "../orders.server";
import { sendNewOrderPush } from "../push-notifications.server";

const createOrderSchema = z
  .object({
    form: z.object({
      nome: z.string().trim().min(1).max(120),
      telefone: z.string().trim().min(8).max(30),
      rua: z.string().trim().max(160),
      numero: z.string().trim().max(30),
      bairro: z.string().trim().max(120),
      complemento: z.string().trim().max(160),
    }),
    deliveryMethod: z.enum(["delivery", "pickup"]),
    payment: z.enum(["pix", "cartao", "dinheiro"]),
    cashChangeMode: z.enum(["change", "none"]).nullable(),
    cashAmount: z.string().max(20),
    couponCode: z.string().trim().max(40),
    items: z
      .array(z.object({ id: z.string().min(1).max(100), qty: z.number().int().min(1).max(99) }))
      .min(1)
      .max(100)
      .refine((items) => new Set(items.map((item) => item.id)).size === items.length),
  })
  .superRefine((order, context) => {
    if (order.deliveryMethod === "delivery") {
      for (const field of ["rua", "numero", "bairro"] as const) {
        if (!order.form[field]) {
          context.addIssue({
            code: "custom",
            path: ["form", field],
            message: "Este campo é obrigatório para entrega.",
          });
        }
      }
    }
  });

export const createOrderFn = createServerFn({ method: "POST" })
  .validator(createOrderSchema)
  .handler(async ({ data }) => {
    try {
      const order = await createOrder(getDatabase(), data);
      try {
        const notification = await sendNewOrderPush(getDatabase(), order);
        return { ok: true as const, order, notification };
      } catch (error) {
        console.error(
          "O pedido foi registrado, mas as notificações não puderam ser enviadas.",
          error,
        );
        return { ok: true as const, order, notificationError: true as const };
      }
    } catch (error) {
      if (error instanceof OrderCreationError) {
        return { ok: false as const, errorCode: error.code };
      }
      throw error;
    }
  });

export const validateCouponFn = createServerFn({ method: "POST" })
  .validator(
    z.object({
      code: z.string().trim().max(40),
      items: z
        .array(z.object({ id: z.string().min(1).max(100), qty: z.number().int().min(1).max(99) }))
        .max(100),
    }),
  )
  .handler(({ data }) => validateCoupon(getDatabase(), data.code, data.items));
