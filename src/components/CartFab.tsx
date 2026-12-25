import { useNavigate, useRouterState } from "@tanstack/react-router";
import { Minus, Plus, ShoppingBag } from "lucide-react";
import { useState } from "react";
import { useCart } from "@/lib/cart";
import { formatBRL } from "@/lib/products";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";

export function CartFab() {
  const navigate = useNavigate();
  const { count, detailed, subtotal, setQty } = useCart();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const [open, setOpen] = useState(false);
  if (
    pathname.startsWith("/carrinho") ||
    pathname.startsWith("/checkout") ||
    pathname.startsWith("/pedido-confirmado")
  )
    return null;

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      {count > 0 && (
        <DialogTrigger asChild>
          <button
            type="button"
            className="fixed bottom-[calc(5.25rem+env(safe-area-inset-bottom))] right-4 z-40 flex min-h-14 items-center gap-2.5 rounded-full bg-foreground px-3.5 py-3 text-sm font-semibold text-background shadow-[0_10px_30px_-8px_oklch(0_0_0/0.35)] transition hover:scale-[1.02] sm:right-6 md:bottom-6"
            aria-label={`Abrir cesta com ${count} ${count === 1 ? "item" : "itens"}, total ${formatBRL(subtotal)}`}
          >
            <span className="grid h-6 w-6 place-items-center rounded-full bg-primary text-[11px] font-bold text-primary-foreground">
              {count}
            </span>
            <span className="flex items-center gap-1.5">
              <ShoppingBag className="h-4 w-4" />
              Ver carrinho
            </span>
            <span className="h-4 w-px bg-background/30" />
            <span>{formatBRL(subtotal)}</span>
          </button>
        </DialogTrigger>
      )}
      <DialogContent className="flex max-h-[90dvh] w-[calc(100%-2rem)] max-w-lg flex-col gap-0 overflow-hidden rounded-2xl p-0">
        <DialogHeader className="shrink-0 border-b border-border px-5 py-4 pr-12">
          <DialogTitle>Minha cesta</DialogTitle>
          <DialogDescription>
            {count} {count === 1 ? "item" : "itens"} na sua cesta
          </DialogDescription>
        </DialogHeader>

        {detailed.length === 0 ? (
          <p className="px-5 py-8 text-center text-sm text-muted-foreground">
            Sua cesta está vazia. Adicione produtos para continuar.
          </p>
        ) : (
          <>
            <ul className="min-h-0 flex-1 divide-y divide-border overflow-y-auto px-5">
              {detailed.map(({ product, qty }) => (
                <li key={product.id} className="flex items-center justify-between gap-3 py-3">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold">{product.name}</p>
                    <p className="text-xs text-muted-foreground">
                      {formatBRL(product.price)} / {product.unit}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <div className="flex items-center gap-1 rounded-full bg-surface p-1">
                      <button
                        type="button"
                        onClick={() => setQty(product.id, qty - 1)}
                        className="grid h-8 w-8 place-items-center rounded-full bg-card"
                        aria-label={`Diminuir ${product.name}`}
                      >
                        <Minus className="h-3.5 w-3.5" />
                      </button>
                      <span className="w-5 text-center text-sm font-semibold">{qty}</span>
                      <button
                        type="button"
                        onClick={() => setQty(product.id, qty + 1)}
                        disabled={qty >= product.stock}
                        className="grid h-8 w-8 place-items-center rounded-full bg-primary text-primary-foreground disabled:opacity-50"
                        aria-label={`Aumentar ${product.name}`}
                      >
                        <Plus className="h-3.5 w-3.5" />
                      </button>
                    </div>
                    <span className="w-20 text-right text-sm font-bold">
                      {formatBRL(product.price * qty)}
                    </span>
                  </div>
                </li>
              ))}
            </ul>

            {detailed.length > 0 && (
              <div className="shrink-0 border-t border-border px-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] pt-4 sm:pb-5">
                <div className="mb-3 flex items-center justify-between">
                  <span className="text-sm text-muted-foreground">Total</span>
                  <span className="text-lg font-bold">{formatBRL(subtotal)}</span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setOpen(false);
                    void navigate({ to: "/carrinho" });
                  }}
                  className="flex min-h-12 w-full items-center justify-center rounded-full bg-primary px-4 py-3 text-sm font-semibold text-primary-foreground transition hover:opacity-90"
                >
                  Confirmar compra
                </button>
              </div>
            )}
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
