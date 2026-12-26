import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { assertAdminSession } from "../admin-auth.server";
import { getDatabase } from "../orders.server";
import { storeDays } from "../store-types";
import {
  deleteBanner,
  getStoreSettings,
  listActiveBanners,
  listManagedBanners,
  listManagedCoupons,
  saveBanner,
  saveCoupon,
  saveStoreSettings,
  setCouponActive,
  StoreManagementError,
} from "../store-management.server";

const emptySchema = z.object({});

const bannerSchema = z.object({
  banner: z.object({
    id: z.string().uuid().optional(),
    title: z.string().trim().min(1).max(120),
    imageDataUrl: z.string().max(4_300_000),
    mobileImageDataUrl: z.string().max(4_300_000),
    destination: z.string().trim().min(1).max(500),
    startsAt: z.string().max(40).nullable(),
    endsAt: z.string().max(40).nullable(),
    active: z.boolean(),
  }),
});

const couponSchema = z.object({
  coupon: z.object({
    code: z.string().trim().min(3).max(40),
    categoryScope: z.enum([
      "all",
      "hortifruti",
      "carnes",
      "padaria",
      "laticinios",
      "mercearia",
      "bebidas",
      "limpeza",
    ]),
    discountType: z.enum(["percent", "fixed"]),
    discountValue: z.string().max(20),
    minimumOrder: z.string().max(20),
    startsAt: z.string().max(40).nullable(),
    endsAt: z.string().max(40).nullable(),
    usageLimit: z.number().int().min(0).max(1_000_000).nullable(),
    active: z.boolean(),
  }),
});

const dayHoursSchema = z.object({
  open: z.boolean(),
  opensAt: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
  closesAt: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
});
const hoursShape = Object.fromEntries(storeDays.map((day) => [day, dayHoursSchema])) as Record<
  (typeof storeDays)[number],
  typeof dayHoursSchema
>;
const settingsSchema = z.object({
  settings: z.object({
    phone: z.string().max(32),
    hours: z.object(hoursShape),
  }),
});

export const getStoreSettingsFn = createServerFn({ method: "GET" }).handler(async () =>
  getStoreSettings(),
);

export const listActiveBannersFn = createServerFn({ method: "GET" }).handler(async () =>
  listActiveBanners(),
);

export const listManagedBannersFn = createServerFn({ method: "POST" })
  .validator(emptySchema)
  .handler(async () => {
    await assertAdminSession();
    return listManagedBanners(getDatabase());
  });

export const saveBannerFn = createServerFn({ method: "POST" })
  .validator(bannerSchema)
  .handler(async ({ data }) => {
    await assertAdminSession();
    try {
      return { ok: true as const, banner: await saveBanner(getDatabase(), data.banner) };
    } catch (error) {
      if (error instanceof StoreManagementError) {
        return { ok: false as const, errorCode: error.code };
      }
      throw error;
    }
  });

export const deleteBannerFn = createServerFn({ method: "POST" })
  .validator(z.object({ id: z.string().uuid() }))
  .handler(async ({ data }) => {
    await assertAdminSession();
    try {
      await deleteBanner(getDatabase(), data.id);
      return { ok: true as const };
    } catch (error) {
      if (error instanceof StoreManagementError) {
        return { ok: false as const, errorCode: error.code };
      }
      throw error;
    }
  });

export const listManagedCouponsFn = createServerFn({ method: "POST" })
  .validator(emptySchema)
  .handler(async () => {
    await assertAdminSession();
    return listManagedCoupons(getDatabase());
  });

export const saveCouponFn = createServerFn({ method: "POST" })
  .validator(couponSchema)
  .handler(async ({ data }) => {
    await assertAdminSession();
    try {
      return { ok: true as const, coupon: await saveCoupon(getDatabase(), data.coupon) };
    } catch (error) {
      if (error instanceof StoreManagementError) {
        return { ok: false as const, errorCode: error.code };
      }
      throw error;
    }
  });

export const setCouponActiveFn = createServerFn({ method: "POST" })
  .validator(z.object({ code: z.string().min(3).max(40), active: z.boolean() }))
  .handler(async ({ data }) => {
    await assertAdminSession();
    try {
      await setCouponActive(getDatabase(), data.code, data.active);
      return { ok: true as const };
    } catch (error) {
      if (error instanceof StoreManagementError) {
        return { ok: false as const, errorCode: error.code };
      }
      throw error;
    }
  });

export const saveStoreSettingsFn = createServerFn({ method: "POST" })
  .validator(settingsSchema)
  .handler(async ({ data }) => {
    await assertAdminSession();
    try {
      return { ok: true as const, settings: await saveStoreSettings(getDatabase(), data.settings) };
    } catch (error) {
      if (error instanceof StoreManagementError) {
        return { ok: false as const, errorCode: error.code };
      }
      throw error;
    }
  });
