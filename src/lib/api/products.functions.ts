import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { assertAdminSession } from "../admin-auth.server";
import { getDatabase } from "../orders.server";
import {
  deleteProduct,
  listActiveProducts,
  listManagedProducts,
  ProductManagementError,
  saveProduct,
} from "../products.server";

const emptySchema = z.object({});

const productSchema = z.object({
  product: z.object({
    id: z.string().uuid().optional(),
    name: z.string().trim().min(1).max(120),
    description: z.string().trim().max(500),
    price: z.string().max(20),
    promoPrice: z.string().max(20),
    category: z
      .string()
      .refine(
        (value) =>
          [
            "frutas",
            "verduras",
            "carnes",
            "padaria",
            "laticinios",
            "bebidas",
            "mercearia",
            "limpeza",
          ].includes(value),
        "Categoria inválida.",
      ),
    unit: z.string().trim().min(1).max(30),
    stock: z.number().int().min(0).max(1_000_000),
    imageDataUrl: z.string().max(1_400_000).nullable(),
    active: z.boolean(),
  }),
});

export const listProductsFn = createServerFn({ method: "GET" }).handler(async () =>
  listActiveProducts(),
);

export const listManagedProductsFn = createServerFn({ method: "POST" })
  .validator(emptySchema)
  .handler(async () => {
    await assertAdminSession();
    return listManagedProducts(getDatabase());
  });

export const saveProductFn = createServerFn({ method: "POST" })
  .validator(productSchema)
  .handler(async ({ data }) => {
    await assertAdminSession();
    try {
      return { ok: true as const, product: await saveProduct(getDatabase(), data.product) };
    } catch (error) {
      if (error instanceof ProductManagementError) {
        return { ok: false as const, errorCode: error.code };
      }
      throw error;
    }
  });

export const deleteProductFn = createServerFn({ method: "POST" })
  .validator(z.object({ id: z.string().uuid() }))
  .handler(async ({ data }) => {
    await assertAdminSession();
    try {
      await deleteProduct(getDatabase(), data.id);
      return { ok: true as const };
    } catch (error) {
      if (error instanceof ProductManagementError) {
        return { ok: false as const, errorCode: error.code };
      }
      throw error;
    }
  });
