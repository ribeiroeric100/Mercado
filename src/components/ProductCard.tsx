import { Link } from "@tanstack/react-router";
import { Minus, Plus } from "lucide-react";
import { useCart } from "@/lib/cart";
import { formatBRL, type Product } from "@/lib/products";
import { ProductThumb } from "./ProductThumb";

export function ProductCard({ product }: { product: Product }) {
  const { items, add, setQty } = useCart();
  const qty = items.find((i) => i.id === product.id)?.qty ?? 0;

  return (
    <div className="group flex flex-col rounded-xl border border-border bg-card p-2.5 transition-shadow hover:shadow-[var(--shadow-pop)] sm:p-3">
      <Link to="/produto/$id" params={{ id: product.id }} className="relative block">
        {product.tag && (
          <span
            className={`absolute left-1 top-1 z-10 rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${
              product.tag === "promo"
                ? "bg-primary-soft text-accent-foreground"
                : "bg-primary text-primary-foreground"
            }`}
          >
            {product.tag === "promo" ? "Oferta" : "Novo"}
          </span>
        )}
        <ProductThumb product={product} size="md" />
      </Link>

      <div className="mt-3 flex min-w-0 flex-col gap-0.5">
        <Link
          to="/produto/$id"
          params={{ id: product.id }}
          className="truncate text-sm font-semibold text-foreground sm:text-base"
        >
          {product.name}
        </Link>
        <p className="truncate text-xs text-muted-foreground">{product.description}</p>
      </div>

      <div className="mt-3 flex min-h-12 items-center justify-between gap-1 rounded-lg bg-primary-soft px-2.5 py-2">
        <div className="min-w-0">
          {product.oldPrice && (
            <span className="mr-1.5 text-[11px] text-muted-foreground line-through">
              {formatBRL(product.oldPrice)}
            </span>
          )}
          <span className="text-base font-bold text-foreground sm:text-lg">
            {formatBRL(product.price)}
          </span>
        </div>
        <span className="shrink-0 text-[11px] text-foreground/75">/{product.unit}</span>
      </div>

      <div className="mt-2.5">
        {product.stock <= 0 ? (
          <div className="flex h-10 w-full items-center justify-center rounded-lg bg-surface text-sm font-semibold text-muted-foreground">
            Indisponível
          </div>
        ) : qty === 0 ? (
          <button
            onClick={() => add(product.id)}
            className="flex h-10 w-full items-center justify-center gap-1.5 rounded-lg bg-primary text-sm font-semibold text-primary-foreground transition-all hover:opacity-90 active:scale-[0.98]"
          >
            <Plus className="h-4 w-4" /> Adicionar
          </button>
        ) : (
          <div className="flex h-10 w-full items-center justify-between rounded-lg bg-primary-soft px-1 text-primary">
            <button
              onClick={() => setQty(product.id, qty - 1)}
              className="grid h-8 w-8 place-items-center rounded-full bg-card text-foreground shadow-[var(--shadow-soft)] transition active:scale-95"
              aria-label="Diminuir"
            >
              <Minus className="h-4 w-4" />
            </button>
            <span className="text-sm font-semibold text-accent-foreground">{qty}</span>
            <button
              onClick={() => setQty(product.id, Math.min(product.stock, qty + 1))}
              disabled={qty >= product.stock}
              className="grid h-8 w-8 place-items-center rounded-full bg-primary text-primary-foreground shadow-[var(--shadow-soft)] transition active:scale-95"
              aria-label="Aumentar"
            >
              <Plus className="h-4 w-4" />
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
