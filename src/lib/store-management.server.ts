import { randomUUID } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";
import { getDatabase } from "./orders.server";
import { isValidImageDataUrl } from "./image-validation.server";
import type { ManagedBanner, ManagedCoupon, OpeningHours, StoreSettings } from "./store-types";
import { storeDays } from "./store-types";

const maximumBannerImageSize = 3_145_728;

export type SaveBannerInput = Omit<ManagedBanner, "id" | "mobileImageDataUrl"> & {
  id?: string;
  mobileImageDataUrl: string;
};
export type SaveCouponInput = {
  code: string;
  discountType: "percent" | "fixed";
  discountValue: string;
  minimumOrder: string;
  startsAt: string | null;
  endsAt: string | null;
  usageLimit: number | null;
  active: boolean;
};

export class StoreManagementError extends Error {
  readonly code:
    | "not_found"
    | "invalid_image"
    | "invalid_banner"
    | "invalid_coupon"
    | "invalid_phone"
    | "invalid_hours";

  constructor(
    code:
      | "not_found"
      | "invalid_image"
      | "invalid_banner"
      | "invalid_coupon"
      | "invalid_phone"
      | "invalid_hours",
  ) {
    super(code);
    this.name = "StoreManagementError";
    this.code = code;
  }
}

function parseDate(value: string | null): string | null {
  if (!value) return null;
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) throw new StoreManagementError("invalid_banner");
  return date.toISOString();
}

function validateDateRange(startsAt: string | null, endsAt: string | null): void {
  if (startsAt && endsAt && startsAt > endsAt) {
    throw new StoreManagementError("invalid_banner");
  }
}

function normalizeDestination(value: string): string {
  const destination = value.trim();
  if (destination.startsWith("/") && !destination.startsWith("//") && !destination.includes("\\")) {
    return destination;
  }
  try {
    const url = new URL(destination);
    if (url.protocol === "https:") return url.href;
  } catch {
    throw new StoreManagementError("invalid_banner");
  }
  throw new StoreManagementError("invalid_banner");
}

export function listActiveBanners(db: DatabaseSync = getDatabase()): ManagedBanner[] {
  const now = new Date().toISOString();
  const rows = db
    .prepare(
      `SELECT id, title, image_data_url, mobile_image_data_url, destination, starts_at, ends_at, active
       FROM banners
       WHERE active = 1
         AND (starts_at IS NULL OR starts_at <= ?)
         AND (ends_at IS NULL OR ends_at >= ?)
       ORDER BY created_at DESC LIMIT 10`,
    )
    .all(now, now) as {
    id: string;
    title: string;
    image_data_url: string;
    mobile_image_data_url: string | null;
    destination: string;
    starts_at: string | null;
    ends_at: string | null;
    active: number;
  }[];
  return rows.map((row) => ({
    id: row.id,
    title: row.title,
    imageDataUrl: row.image_data_url,
    mobileImageDataUrl: row.mobile_image_data_url,
    destination: row.destination,
    startsAt: row.starts_at,
    endsAt: row.ends_at,
    active: row.active === 1,
  }));
}

export function listManagedBanners(db: DatabaseSync): ManagedBanner[] {
  const rows = db
    .prepare(
      `SELECT id, title, image_data_url, mobile_image_data_url, destination, starts_at, ends_at, active
       FROM banners ORDER BY created_at DESC`,
    )
    .all() as {
    id: string;
    title: string;
    image_data_url: string;
    mobile_image_data_url: string | null;
    destination: string;
    starts_at: string | null;
    ends_at: string | null;
    active: number;
  }[];
  return rows.map((row) => ({
    id: row.id,
    title: row.title,
    imageDataUrl: row.image_data_url,
    mobileImageDataUrl: row.mobile_image_data_url,
    destination: row.destination,
    startsAt: row.starts_at,
    endsAt: row.ends_at,
    active: row.active === 1,
  }));
}

export function saveBanner(db: DatabaseSync, input: SaveBannerInput): ManagedBanner {
  const title = input.title.trim();
  if (
    !title ||
    title.length > 120 ||
    input.imageDataUrl.length > 4_300_000 ||
    input.mobileImageDataUrl.length > 4_300_000
  ) {
    throw new StoreManagementError("invalid_banner");
  }
  if (
    !isValidImageDataUrl(input.imageDataUrl, maximumBannerImageSize) ||
    !isValidImageDataUrl(input.mobileImageDataUrl, maximumBannerImageSize)
  ) {
    throw new StoreManagementError("invalid_image");
  }
  const destination = normalizeDestination(input.destination);
  const startsAt = parseDate(input.startsAt);
  const endsAt = parseDate(input.endsAt);
  validateDateRange(startsAt, endsAt);
  const id = input.id ?? randomUUID();
  const now = new Date().toISOString();

  if (input.id) {
    const result = db
      .prepare(
        `UPDATE banners SET title = ?, image_data_url = ?, mobile_image_data_url = ?, destination = ?,
           starts_at = ?, ends_at = ?, active = ?, updated_at = ? WHERE id = ?`,
      )
      .run(
        title,
        input.imageDataUrl,
        input.mobileImageDataUrl,
        destination,
        startsAt,
        endsAt,
        input.active ? 1 : 0,
        now,
        input.id,
      );
    if (Number(result.changes) !== 1) throw new StoreManagementError("not_found");
  } else {
    db.prepare(
      `INSERT INTO banners
         (id, title, image_data_url, mobile_image_data_url, destination, starts_at, ends_at, active, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      id,
      title,
      input.imageDataUrl,
      input.mobileImageDataUrl,
      destination,
      startsAt,
      endsAt,
      input.active ? 1 : 0,
      now,
      now,
    );
  }

  return {
    id,
    title,
    imageDataUrl: input.imageDataUrl,
    mobileImageDataUrl: input.mobileImageDataUrl,
    destination,
    startsAt,
    endsAt,
    active: input.active,
  };
}

export function deleteBanner(db: DatabaseSync, id: string): void {
  const result = db.prepare("DELETE FROM banners WHERE id = ?").run(id);
  if (Number(result.changes) !== 1) throw new StoreManagementError("not_found");
}

function parseMoney(value: string): number {
  const normalized = value.trim().replace(",", ".");
  if (!/^(?:0|[1-9]\d*)(?:\.\d{1,2})?$/.test(normalized)) {
    throw new StoreManagementError("invalid_coupon");
  }
  const [whole, fraction = ""] = normalized.split(".");
  const cents = Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
  if (!Number.isSafeInteger(cents)) throw new StoreManagementError("invalid_coupon");
  return cents;
}

function couponDate(value: string | null): string | null {
  if (!value) return null;
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) throw new StoreManagementError("invalid_coupon");
  return date.toISOString();
}

export function listManagedCoupons(db: DatabaseSync): ManagedCoupon[] {
  const rows = db
    .prepare(
      `SELECT code, discount_type, discount_value, minimum_order_cents, starts_at,
              ends_at, usage_limit, usage_count, active
       FROM coupons ORDER BY code`,
    )
    .all() as {
    code: string;
    discount_type: "percent" | "fixed";
    discount_value: number;
    minimum_order_cents: number;
    starts_at: string | null;
    ends_at: string | null;
    usage_limit: number | null;
    usage_count: number;
    active: number;
  }[];
  return rows.map((row) => ({
    code: row.code,
    discountType: row.discount_type,
    discountValue: row.discount_value,
    minimumOrderCents: row.minimum_order_cents,
    startsAt: row.starts_at,
    endsAt: row.ends_at,
    usageLimit: row.usage_limit,
    usageCount: row.usage_count,
    active: row.active === 1,
  }));
}

export function saveCoupon(db: DatabaseSync, input: SaveCouponInput): ManagedCoupon {
  const code = input.code.trim().toUpperCase();
  if (!/^[A-Z0-9][A-Z0-9_-]{2,39}$/.test(code)) {
    throw new StoreManagementError("invalid_coupon");
  }
  const rawDiscount = input.discountValue.trim().replace(",", ".");
  const discountValue =
    input.discountType === "percent"
      ? /^\d{1,3}$/.test(rawDiscount)
        ? Number(rawDiscount)
        : NaN
      : parseMoney(rawDiscount);
  const minimumOrderCents = parseMoney(input.minimumOrder);
  const startsAt = couponDate(input.startsAt);
  const endsAt = couponDate(input.endsAt);
  if (
    !Number.isSafeInteger(discountValue) ||
    discountValue <= 0 ||
    (input.discountType === "percent" && discountValue > 100) ||
    !Number.isSafeInteger(input.usageLimit === null ? 0 : input.usageLimit) ||
    (input.usageLimit !== null && input.usageLimit < 0) ||
    (startsAt && endsAt && startsAt > endsAt)
  ) {
    throw new StoreManagementError("invalid_coupon");
  }

  db.prepare(
    `INSERT INTO coupons
       (code, discount_type, discount_value, minimum_order_cents, starts_at,
        ends_at, usage_limit, active)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(code) DO UPDATE SET
       discount_type = excluded.discount_type,
       discount_value = excluded.discount_value,
       minimum_order_cents = excluded.minimum_order_cents,
       starts_at = excluded.starts_at,
       ends_at = excluded.ends_at,
       usage_limit = excluded.usage_limit,
       active = excluded.active`,
  ).run(
    code,
    input.discountType,
    discountValue,
    minimumOrderCents,
    startsAt,
    endsAt,
    input.usageLimit,
    input.active ? 1 : 0,
  );
  const coupon = db
    .prepare(
      `SELECT code, discount_type, discount_value, minimum_order_cents, starts_at,
              ends_at, usage_limit, usage_count, active FROM coupons WHERE code = ?`,
    )
    .get(code) as {
    code: string;
    discount_type: "percent" | "fixed";
    discount_value: number;
    minimum_order_cents: number;
    starts_at: string | null;
    ends_at: string | null;
    usage_limit: number | null;
    usage_count: number;
    active: number;
  };
  return {
    code: coupon.code,
    discountType: coupon.discount_type,
    discountValue: coupon.discount_value,
    minimumOrderCents: coupon.minimum_order_cents,
    startsAt: coupon.starts_at,
    endsAt: coupon.ends_at,
    usageLimit: coupon.usage_limit,
    usageCount: coupon.usage_count,
    active: coupon.active === 1,
  };
}

export function setCouponActive(db: DatabaseSync, code: string, active: boolean): void {
  const result = db
    .prepare("UPDATE coupons SET active = ? WHERE code = ?")
    .run(active ? 1 : 0, code.toUpperCase());
  if (Number(result.changes) !== 1) throw new StoreManagementError("not_found");
}

const defaultHours: OpeningHours = Object.fromEntries(
  storeDays.map((day) => [day, { open: false, opensAt: "09:00", closesAt: "18:00" }]),
) as OpeningHours;

export function getStoreSettings(db: DatabaseSync = getDatabase()): StoreSettings {
  const row = db
    .prepare("SELECT phone, opening_hours, hours_configured FROM store_settings WHERE id = 1")
    .get() as { phone: string; opening_hours: string; hours_configured: number } | undefined;
  if (!row) return { phone: "", hours: defaultHours, hoursConfigured: false };

  let hours: unknown;
  try {
    hours = JSON.parse(row.opening_hours);
  } catch {
    throw new Error("Os horários salvos estão inválidos. Corrija-os no painel.");
  }
  if (
    typeof hours !== "object" ||
    hours === null ||
    storeDays.some((day) => {
      const value = (hours as Record<string, unknown>)[day];
      return (
        typeof value !== "object" ||
        value === null ||
        typeof (value as Record<string, unknown>).open !== "boolean" ||
        typeof (value as Record<string, unknown>).opensAt !== "string" ||
        typeof (value as Record<string, unknown>).closesAt !== "string"
      );
    })
  ) {
    throw new Error("Os horários salvos estão inválidos. Corrija-os no painel.");
  }
  return {
    phone: row.phone,
    hours: hours as OpeningHours,
    hoursConfigured: row.hours_configured === 1,
  };
}

export function saveStoreSettings(
  db: DatabaseSync,
  input: { phone: string; hours: OpeningHours },
): StoreSettings {
  const rawPhone = input.phone.replace(/\D/g, "");
  const phone =
    rawPhone.length === 10 || rawPhone.length === 11
      ? `55${rawPhone}`
      : rawPhone.length >= 12 && rawPhone.length <= 15
        ? rawPhone
        : "";
  if (input.phone.trim() && !phone) throw new StoreManagementError("invalid_phone");

  for (const day of storeDays) {
    const hours = input.hours[day];
    if (
      typeof hours.open !== "boolean" ||
      !/^([01]\d|2[0-3]):[0-5]\d$/.test(hours.opensAt) ||
      !/^([01]\d|2[0-3]):[0-5]\d$/.test(hours.closesAt) ||
      (hours.open && hours.opensAt >= hours.closesAt)
    ) {
      throw new StoreManagementError("invalid_hours");
    }
  }

  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO store_settings (id, phone, opening_hours, hours_configured, updated_at)
     VALUES (1, ?, ?, 1, ?)
     ON CONFLICT(id) DO UPDATE SET
       phone = excluded.phone,
       opening_hours = excluded.opening_hours,
       hours_configured = 1,
       updated_at = excluded.updated_at`,
  ).run(phone, JSON.stringify(input.hours), now);
  return { phone, hours: input.hours, hoursConfigured: true };
}
