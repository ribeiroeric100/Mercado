import { createFileRoute, Link } from "@tanstack/react-router";
import { Minus, Plus, Trash2, Tag, ShoppingBag, ArrowRight } from "lucide-react";
import { useEffect, useState } from "react";
import { Header } from "@/components/Header";
import { BottomNav } from "@/components/BottomNav";
import { ProductThumb } from "@/components/ProductThumb";
import { useCart } from "@/lib/cart";
import { formatBRL } from "@/lib/products";
import { validateCouponFn } from "@/lib/api/order.functions";

export const Route = createFileRoute("/carrinho")({
  head: () => ({ meta: [{ title: "Carrinho · Verdemar" }] }),
  component: CartPage,
});

function CartPage() {
  const { detailed, subtotal, setQty, remove, count } = useCart();
  const [coupon, setCoupon] = useState("");
  const [applied, setApplied] = useState<string | null>(null);
  const [couponError, setCouponError] = useState("");
  const [couponPreview, setCouponPreview] = useState<
    | { valid: true; discountCents: number; totalCents: number }
    | {
        valid: false;
        reason: "invalid" | "minimum_order" | "category_mismatch";
        minimumOrderCents: number;
      }
    | null
  >(null);

  useEffect(() => {
    try {
      const savedCoupon = sessionStorage.getItem("verdemar_coupon");
      if (savedCoupon) {
        setCoupon(savedCoupon);
        setApplied(savedCoupon);
      }
    } catch (error) {
      console.error("Não foi possível ler o cupom salvo.", error);
      setCouponError("Não foi possível ler o cupom salvo. Tente novamente.");
    }
  }, []);

  useEffect(() => {
    const code = coupon.trim().toUpperCase();
    if (!code) {
      setCouponPreview(null);
      setCouponError("");
      try {
        sessionStorage.removeItem("verdemar_coupon");
      } catch {
        // The cart remains usable even if session storage is unavailable.
      }
      setApplied(null);
      return;
    }

    const timer = window.setTimeout(() => {
      validateCouponFn({
        data: { code, items: detailed.map(({ product, qty }) => ({ id: product.id, qty })) },
      })
        .then((result) => {
          setCouponPreview(result);
          if (result.valid) {
            setApplied(code);
            setCouponError("");
            try {
              sessionStorage.setItem("verdemar_coupon", code);
            } catch (error) {
              console.error("Não foi possível guardar o cupom neste dispositivo.", error);
            }
          } else {
            setApplied(null);
            try {
              sessionStorage.removeItem("verdemar_coupon");
            } catch {
              // Ignore storage failures; validation feedback still works.
            }
            setCouponError(
              result.reason === "minimum_order"
                ? `Pedido mínimo de ${formatBRL(result.minimumOrderCents / 100)}.`
                : result.reason === "category_mismatch"
                  ? "O cupom não se aplica aos produtos desta cesta."
                  : "Cupom inválido, expirado ou esgotado.",
            );
          }
        })
        .catch((error) => {
          console.error("Não foi possível validar o cupom.", error);
          setCouponPreview(null);
          setCouponError("Não foi possível validar o cupom.");
        });
    }, 300);

    return () => window.clearTimeout(timer);
  }, [coupon, detailed]);

  const applyCoupon = () => {
    const code = coupon.trim().toUpperCase();
    try {
      if (code) {
        sessionStorage.setItem("verdemar_coupon", code);
        setApplied(code);
      } else {
        sessionStorage.removeItem("verdemar_coupon");
        setApplied(null);
      }
      setCouponError("");
    } catch (error) {
      console.error("Não foi possível guardar o cupom neste dispositivo.", error);
      setCouponError("Não foi possível guardar o cupom. Tente novamente.");
    }
  };

  return (
    <div className="min-h-screen bg-background pb-28 md:pb-12">
      <Header />
      <main className="mx-auto max-w-4xl px-4 py-5">
        <h1 className="text-2xl font-bold tracking-tight">Seu carrinho</h1>
        <p className="text-xs text-muted-foreground">
          {count} {count === 1 ? "item" : "itens"}
        </p>

        {detailed.length === 0 ? (
          <div className="mt-8 rounded-3xl border border-dashed border-border bg-surface py-16 text-center">
            <div className="mx-auto grid h-14 w-14 place-items-center rounded-full bg-card text-muted-foreground">
              <ShoppingBag className="h-6 w-6" />
            </div>
            <p className="mt-4 text-sm font-semibold">Seu carrinho está vazio</p>
            <p className="text-xs text-muted-foreground">Adicione produtos para continuar.</p>
            <Link
              to="/produtos"
              className="mt-5 inline-flex items-center gap-1.5 rounded-full bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground"
            >
              Explorar produtos <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        ) : (
          <div className="mt-5 grid gap-5 md:grid-cols-[1fr_360px]">
            <ul className="space-y-3">
              {detailed.map(({ product, qty }) => (
                <li
                  key={product.id}
                  className="flex gap-3 rounded-2xl border border-border bg-card p-3"
                >
                  <div className="w-20 shrink-0">
                    <ProductThumb product={product} size="sm" />
                  </div>
                  <div className="flex min-w-0 flex-1 flex-col">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="truncate text-sm font-semibold">{product.name}</div>
                        <div className="truncate text-xs text-muted-foreground">
                          {product.description}
                        </div>
                      </div>
                      <button
                        onClick={() => remove(product.id)}
                        className="shrink-0 rounded-full p-1.5 text-muted-foreground hover:bg-surface hover:text-destructive"
                        aria-label="Remover"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                    <div className="mt-auto flex items-center justify-between pt-2">
                      <div className="flex items-center gap-1 rounded-full bg-surface p-1">
                        <button
                          onClick={() => setQty(product.id, qty - 1)}
                          className="grid h-7 w-7 place-items-center rounded-full bg-card shadow-[var(--shadow-soft)]"
                          aria-label="Diminuir"
                        >
                          <Minus className="h-3.5 w-3.5" />
                        </button>
                        <span className="w-6 text-center text-sm font-semibold">{qty}</span>
                        <button
                          onClick={() => setQty(product.id, qty + 1)}
                          disabled={qty >= product.stock}
                          className="grid h-7 w-7 place-items-center rounded-full bg-primary text-primary-foreground"
                          aria-label="Aumentar"
                        >
                          <Plus className="h-3.5 w-3.5" />
                        </button>
                      </div>
                      <div className="text-sm font-bold">{formatBRL(product.price * qty)}</div>
                    </div>
                  </div>
                </li>
              ))}
            </ul>

            <aside className="space-y-4">
              <div className="rounded-2xl border border-border bg-card p-4">
                <div className="mb-2 flex items-center gap-2 text-xs font-semibold text-muted-foreground">
                  <Tag className="h-3.5 w-3.5" /> Cupom de desconto
                </div>
                <div className="flex gap-2">
                  <input
                    value={coupon}
                    onChange={(e) => setCoupon(e.target.value.toUpperCase())}
                    placeholder="Código do cupom"
                    className="h-11 flex-1 rounded-full border border-border bg-surface px-4 text-sm outline-none focus:border-primary focus:bg-card focus:ring-4 focus:ring-primary-soft"
                  />
                  <button
                    onClick={applyCoupon}
                    className="h-11 rounded-full bg-foreground px-4 text-sm font-semibold text-background transition hover:opacity-90"
                  >
                    Usar no pedido
                  </button>
                </div>
                {couponError && (
                  <p className="mt-2 text-[11px] text-destructive" role="alert">
                    {couponError}
                  </p>
                )}
                {applied && (
                  <p className="mt-2 text-[11px] font-semibold text-primary">
                    Cupom {applied} aplicado.
                  </p>
                )}
              </div>

              <div className="rounded-2xl border border-border bg-card p-4">
                <div className="space-y-1.5 text-sm">
                  <Row label="Subtotal" value={formatBRL(subtotal)} />
                  {couponPreview?.valid && couponPreview.discountCents > 0 && (
                    <Row
                      label={`Desconto (${applied})`}
                      value={`-${formatBRL(couponPreview.discountCents / 100)}`}
                    />
                  )}
                </div>
                <div className="my-3 h-px bg-border" />
                <div className="flex items-baseline justify-between">
                  <span className="text-sm text-muted-foreground">Total do pedido</span>
                  <span className="text-xl font-bold">
                    {formatBRL(couponPreview?.valid ? couponPreview.totalCents / 100 : subtotal)}
                  </span>
                </div>
                <p className="mt-1 text-[11px] text-muted-foreground">
                  Preços, cupom e total serão calculados pelo servidor na confirmação.
                </p>
                <Link
                  to="/checkout"
                  className="mt-4 flex h-12 items-center justify-center gap-2 rounded-full bg-primary text-sm font-semibold text-primary-foreground transition hover:opacity-90"
                >
                  Continuar <ArrowRight className="h-4 w-4" />
                </Link>
              </div>
            </aside>
          </div>
        )}
      </main>
      <BottomNav />
    </div>
  );
}

function Row({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between">
      <span className="text-muted-foreground">{label}</span>
      <span className="font-medium">{value}</span>
    </div>
  );
}
