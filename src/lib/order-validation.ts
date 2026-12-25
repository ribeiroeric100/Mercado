type CashChangeError = "required" | "invalid" | "below_total" | null;
export type CashChangeMode = "change" | "none" | null;
export type CashPaymentError = Exclude<CashChangeError, null> | "choice_required" | null;

function validateCashChange(total: number, cashAmount: string): CashChangeError {
  if (!cashAmount.trim()) return "required";

  const amount = Number(cashAmount);
  if (!Number.isFinite(amount)) return "invalid";

  const totalCents = Math.round(total * 100);
  const amountCents = Math.round(amount * 100);
  if (!Number.isSafeInteger(amountCents)) return "invalid";
  if (amountCents < totalCents) return "below_total";

  return null;
}

export function validateCashPayment(
  mode: CashChangeMode,
  total: number,
  cashAmount: string,
): CashPaymentError {
  if (mode === null) return "choice_required";
  if (mode === "none") return null;
  return validateCashChange(total, cashAmount);
}
