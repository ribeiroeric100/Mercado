export const storeDays = [
  "segunda",
  "terca",
  "quarta",
  "quinta",
  "sexta",
  "sabado",
  "domingo",
] as const;

export type StoreDay = (typeof storeDays)[number];
export type OpeningHours = Record<StoreDay, { open: boolean; opensAt: string; closesAt: string }>;
export const couponCategoryScopes = [
  "all",
  "hortifruti",
  "carnes",
  "padaria",
  "laticinios",
  "bebidas",
  "mercearia",
  "limpeza",
] as const;
export type CouponCategoryScope = (typeof couponCategoryScopes)[number];

export type ManagedBanner = {
  id: string;
  title: string;
  imageDataUrl: string;
  mobileImageDataUrl: string | null;
  destination: string;
  startsAt: string | null;
  endsAt: string | null;
  active: boolean;
};

export type ManagedCoupon = {
  code: string;
  categoryScope: CouponCategoryScope;
  discountType: "percent" | "fixed";
  discountValue: number;
  minimumOrderCents: number;
  startsAt: string | null;
  endsAt: string | null;
  usageLimit: number | null;
  usageCount: number;
  active: boolean;
};

export type StoreSettings = {
  phone: string;
  hours: OpeningHours;
  hoursConfigured: boolean;
};
