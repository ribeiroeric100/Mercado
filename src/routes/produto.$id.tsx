import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { ArrowLeft, Heart, Minus, Plus, ShoppingBag } from "lucide-react";
import { useState } from "react";
import { Header } from "@/components/Header";
import { BottomNav } from "@/components/BottomNav";
import { ProductThumb } from "@/components/ProductThumb";
import { ProductCard } from "@/components/ProductCard";
import { useCart } from "@/lib/cart";
import { formatBRL } from "@/lib/products";

export const Route = createFileRoute("/produto/$id")({
  head: () => ({ meta: [{ title: "Produto · Verdemar" }] }),
  component: ProductDetail,
});

function ProductDetail() {
  const { id } = Route.useParams();
  const navigate = useNavigate();
  const { add, products, ready, catalogError } = useCart();
  const product = products.find((candidate) => candidate.id === id);
  const [qty, setQty] = useState(1);

  if (!ready) {
    return (
      <div className="min-h-screen bg-background">
        <Header />
        <main className="mx-auto max-w-2xl p-10 text-center text-sm text-muted-foreground">
          Carregando produto...
        </main>
      </div>
    );
  }

  if (!product) {
    return (
      <div className="min-h-screen bg-background">
        <Header />
        <main className="mx-auto max-w-2xl p-10 text-center">
          <p className="text-sm text-muted-foreground">
            {catalogError ?? "Produto não encontrado."}
          </p>
          <Link to="/produtos" className="mt-3 inline-block text-sm font-semibold text-primary">
            Voltar à loja
          </Link>
        </main>
      </div>
    );
  }

  const related = products
    .filter((p) => p.category === product.category && p.id !== product.id)
    .slice(0, 4);
  const total = product.price * qty;

  return (
    <div className="min-h-screen bg-background pb-32 md:pb-12">
      <Header />
      <main className="mx-auto max-w-5xl px-4 py-5">
        <button
          onClick={() => navigate({ to: "/produtos" })}
          className="mb-4 inline-flex items-center gap-1.5 text-sm font-medium text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="h-4 w-4" /> Voltar
        </button>

        <div className="grid gap-6 md:grid-cols-2 md:gap-10">
          <div>
            <div className="relative overflow-hidden rounded-3xl border border-border bg-card p-6">
              {product.tag && (
                <span
                  className={`absolute left-4 top-4 rounded-full px-3 py-1 text-[11px] font-semibold uppercase tracking-wide ${
                    product.tag === "promo"
                      ? "bg-destructive text-destructive-foreground"
                      : "bg-primary text-primary-foreground"
                  }`}
                >
                  {product.tag === "promo" ? "Promoção" : "Novo"}
                </span>
              )}
              <button
                aria-label="Favoritar"
                className="absolute right-4 top-4 grid h-10 w-10 place-items-center rounded-full bg-card text-muted-foreground shadow-[var(--shadow-soft)] transition hover:text-foreground"
              >
                <Heart className="h-4 w-4" />
              </button>
              <ProductThumb product={product} size="xl" />
            </div>
          </div>

          <div className="flex flex-col">
            <span className="text-xs font-semibold uppercase tracking-wide text-primary">
              {product.category}
            </span>
            <h1 className="mt-1 text-3xl font-bold tracking-tight">{product.name}</h1>
            <p className="mt-1 text-sm text-muted-foreground">{product.description}</p>

            <div className="mt-5 flex items-baseline gap-3">
              <span className="text-3xl font-bold">{formatBRL(product.price)}</span>
              {product.oldPrice && (
                <span className="text-base text-muted-foreground line-through">
                  {formatBRL(product.oldPrice)}
                </span>
              )}
              <span className="text-xs text-muted-foreground">/ {product.unit}</span>
            </div>

            <div className="mt-6">
              <h3 className="text-sm font-semibold">Descrição</h3>
              <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
                {product.name} de alta qualidade, selecionado a dedo pela nossa equipe. Ideal para o
                dia a dia da sua família, com sabor fresco e procedência confiável.
              </p>
            </div>

            {/* Desktop add-to-cart */}
            <div className="mt-6 hidden items-center gap-3 md:flex">
              <div className="flex h-12 items-center gap-1 rounded-full border border-border bg-card px-1">
                <button
                  onClick={() => setQty((q) => Math.max(1, q - 1))}
                  className="grid h-10 w-10 place-items-center rounded-full hover:bg-surface"
                >
                  <Minus className="h-4 w-4" />
                </button>
                <span className="w-8 text-center text-sm font-semibold">{qty}</span>
                <button
                  onClick={() => setQty((q) => Math.min(product.stock, q + 1))}
                  disabled={qty >= product.stock}
                  className="grid h-10 w-10 place-items-center rounded-full hover:bg-surface"
                >
                  <Plus className="h-4 w-4" />
                </button>
              </div>
              <button
                disabled={product.stock <= 0}
                onClick={() => add(product.id, qty)}
                className="flex h-12 flex-1 items-center justify-center gap-2 rounded-full bg-primary text-sm font-semibold text-primary-foreground transition hover:opacity-90 disabled:opacity-50"
              >
                <ShoppingBag className="h-4 w-4" />
                {product.stock > 0 ? `Colocar na cesta · ${formatBRL(total)}` : "Indisponível"}
              </button>
            </div>
          </div>
        </div>

        {related.length > 0 && (
          <section className="mt-12">
            <h3 className="mb-3 text-lg font-bold tracking-tight">Você também pode gostar</h3>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {related.map((p) => (
                <ProductCard key={p.id} product={p} />
              ))}
            </div>
          </section>
        )}
      </main>

      {/* Mobile add-to-cart bar */}
      <div className="fixed inset-x-0 bottom-16 z-30 border-t border-border bg-background/95 px-4 py-3 backdrop-blur md:hidden">
        <div className="flex items-center gap-3">
          <div className="flex h-12 items-center gap-1 rounded-full border border-border bg-card px-1">
            <button
              onClick={() => setQty((q) => Math.max(1, q - 1))}
              className="grid h-10 w-10 place-items-center rounded-full"
            >
              <Minus className="h-4 w-4" />
            </button>
            <span className="w-6 text-center text-sm font-semibold">{qty}</span>
            <button
              onClick={() => setQty((q) => Math.min(product.stock, q + 1))}
              disabled={qty >= product.stock}
              className="grid h-10 w-10 place-items-center rounded-full"
            >
              <Plus className="h-4 w-4" />
            </button>
          </div>
          <button
            disabled={product.stock <= 0}
            onClick={() => add(product.id, qty)}
            className="flex h-12 flex-1 items-center justify-center gap-2 rounded-full bg-primary text-sm font-semibold text-primary-foreground disabled:opacity-50"
          >
            {product.stock > 0 ? `Colocar na cesta · ${formatBRL(total)}` : "Indisponível"}
          </button>
        </div>
      </div>

      <BottomNav />
    </div>
  );
}
