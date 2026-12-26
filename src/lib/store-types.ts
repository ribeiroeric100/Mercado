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

const weekdayLabels = {
  segunda: "Segunda-feira",
  terca: "Terça-feira",
  quarta: "Quarta-feira",
  quinta: "Quinta-feira",
  sexta: "Sexta-feira",
} as const;
const weekdayShortLabels = {
  segunda: "Segunda",
  terca: "Terça",
  quarta: "Quarta",
  quinta: "Quinta",
  sexta: "Sexta",
} as const;
const weekdayDays = ["segunda", "terca", "quarta", "quinta", "sexta"] as const;

export function formatOpeningHours(hours: OpeningHours): string[] {
  const lines: string[] = [];
  let index = 0;
  while (index < weekdayDays.length) {
    const day = weekdayDays[index];
    const schedule = hours[day];
    if (!schedule.open) {
      index += 1;
      continue;
    }

    let end = index;
    while (end + 1 < weekdayDays.length) {
      const nextSchedule = hours[weekdayDays[end + 1]];
      if (
        !nextSchedule.open ||
        nextSchedule.opensAt !== schedule.opensAt ||
        nextSchedule.closesAt !== schedule.closesAt
      ) {
        break;
      }
      end += 1;
    }

    const lastDay = weekdayDays[end];
    const label =
      index === 0 && end === weekdayDays.length - 1
        ? "Segunda a sexta"
        : index === end
          ? weekdayLabels[day]
          : `${weekdayShortLabels[day]} a ${weekdayShortLabels[lastDay]}`;
    lines.push(`${label} ${schedule.opensAt}–${schedule.closesAt}`);
    index = end + 1;
  }

  for (const day of ["sabado", "domingo"] as const) {
    const schedule = hours[day];
    if (schedule.open) {
      const label = day === "sabado" ? "Sábado" : "Domingo";
      lines.push(`${label} ${schedule.opensAt}–${schedule.closesAt}`);
    }
  }
  return lines;
}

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
