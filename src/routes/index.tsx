import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowRight, ChevronLeft, ChevronRight } from "lucide-react";
import { useEffect, useState } from "react";
import { Layout } from "@/components/Layout";
import { ProductCard } from "@/components/ProductCard";
import { useCart } from "@/lib/cart";
import { getStoreSettingsFn, listActiveBannersFn } from "@/lib/api/store-management.functions";
import type { ManagedBanner, StoreSettings } from "@/lib/store-types";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Verdemar · Mercado online" },
      { name: "description", content: "Monte sua cesta no Mercado Verdemar." },
      { property: "og:title", content: "Verdemar · Mercado online" },
      { property: "og:description", content: "Escolha seus produtos e monte sua cesta." },
    ],
  }),
  component: Home,
});

function Home() {
  const { products, catalogError } = useCart();
  const promos = products.filter((product) => product.tag === "promo");
  const featured = products.slice(0, 8);
  const [banners, setBanners] = useState<ManagedBanner[]>([]);
  const [bannerIndex, setBannerIndex] = useState(0);
  const [storeSettings, setStoreSettings] = useState<StoreSettings | null>(null);
  const [storeInfoError, setStoreInfoError] = useState("");

  useEffect(() => {
    let active = true;
    void Promise.all([listActiveBannersFn(), getStoreSettingsFn()])
      .then(([activeBanners, settings]) => {
        if (!active) return;
        setBanners(activeBanners);
        setStoreSettings(settings);
      })
      .catch((error) => {
        console.error("Não foi possível carregar as informações da loja.", error);
        if (active) setStoreInfoError("As informações de atendimento não puderam ser carregadas.");
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (banners.length < 2) return;
    const timer = window.setInterval(() => {
      setBannerIndex((current) => (current + 1) % banners.length);
    }, 6_000);
    return () => window.clearInterval(timer);
  }, [banners.length]);

  const activeBanner = banners[bannerIndex] ?? banners[0];
  const availableDays = storeSettings?.hoursConfigured
    ? Object.entries(storeSettings.hours)
        .filter(([, hours]) => hours.open)
        .map(([day, hours]) => `${day} ${hours.opensAt}–${hours.closesAt}`)
    : [];

  return (
    <Layout>
      <section className="relative overflow-hidden rounded-2xl bg-card">
        {activeBanner && (
          <a
            href={activeBanner.destination}
            target={activeBanner.destination.startsWith("https://") ? "_blank" : undefined}
            rel={activeBanner.destination.startsWith("https://") ? "noreferrer" : undefined}
            className="block w-full overflow-hidden"
            aria-label={activeBanner.title}
          >
            <picture className="block w-full">
              <source
                media="(max-width: 639px)"
                srcSet={activeBanner.mobileImageDataUrl ?? activeBanner.imageDataUrl}
              />
              <img
                src={activeBanner.imageDataUrl}
                alt={activeBanner.title}
                className="block aspect-[16/9] w-full object-cover sm:aspect-[3/1]"
              />
            </picture>
          </a>
        )}
        {!activeBanner && (
          <div className="px-6 py-8 sm:px-12 sm:py-12">
            <p className="text-xs font-bold uppercase tracking-[0.16em] text-primary">
              Mercado Verdemar
            </p>
            <h1 className="mt-3 max-w-xl text-3xl font-bold leading-tight tracking-tight text-foreground sm:text-5xl">
              O melhor do mercado, pertinho de você
            </h1>
            <p className="mt-3 max-w-lg text-sm leading-6 text-foreground/80 sm:text-base">
              Escolha seus produtos, monte sua cesta e nós separamos tudo com carinho.
            </p>
            <Link
              to="/produtos"
              className="mt-6 inline-flex min-h-12 items-center gap-2 rounded-xl bg-primary px-5 py-3 text-sm font-bold text-primary-foreground transition hover:brightness-110"
            >
              Ver produtos <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        )}
        {banners.length > 1 && (
          <div className="absolute bottom-3 right-3 z-20 flex items-center gap-1.5 sm:bottom-5 sm:right-5">
            <button
              type="button"
              onClick={() =>
                setBannerIndex((current) => (current - 1 + banners.length) % banners.length)
              }
              aria-label="Banner anterior"
              className="grid h-8 w-8 place-items-center rounded-full bg-card/90 text-foreground"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <span className="px-1 text-xs font-semibold text-foreground">
              {bannerIndex + 1}/{banners.length}
            </span>
            <button
              type="button"
              onClick={() => setBannerIndex((current) => (current + 1) % banners.length)}
              aria-label="Próximo banner"
              className="grid h-8 w-8 place-items-center rounded-full bg-card/90 text-foreground"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        )}
      </section>

      <section className="mt-9">
        <div className="mb-4 flex items-end justify-between gap-3">
          <div>
            <h2 className="text-xl font-bold tracking-tight sm:text-2xl">Ofertas da semana</h2>
            <p className="mt-1 text-sm text-muted-foreground">Produtos com preço promocional.</p>
          </div>
          <Link
            to="/produtos"
            search={{ cat: "ofertas", q: undefined }}
            className="shrink-0 text-sm font-semibold text-primary hover:underline"
          >
            Ver todas
          </Link>
        </div>
        {catalogError ? (
          <p className="rounded-xl border border-destructive/30 bg-destructive/10 p-5 text-sm text-destructive">
            {catalogError}
          </p>
        ) : promos.length > 0 ? (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {promos.slice(0, 4).map((product) => (
              <ProductCard key={product.id} product={product} />
            ))}
          </div>
        ) : (
          <p className="rounded-xl border border-dashed border-border bg-card p-5 text-sm text-muted-foreground">
            As ofertas cadastradas pela loja aparecerão aqui.
          </p>
        )}
      </section>

      <section className="mt-9">
        <div className="mb-4 flex items-end justify-between gap-3">
          <div>
            <h2 className="text-xl font-bold tracking-tight sm:text-2xl">Escolha seus produtos</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Produtos disponíveis no Mercado Verdemar.
            </p>
          </div>
          <Link
            to="/produtos"
            className="shrink-0 text-sm font-semibold text-primary hover:underline"
          >
            Ver todos
          </Link>
        </div>
        {catalogError ? (
          <p className="rounded-xl border border-destructive/30 bg-destructive/10 p-5 text-sm text-destructive">
            {catalogError}
          </p>
        ) : featured.length > 0 ? (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {featured.map((product) => (
              <ProductCard key={product.id} product={product} />
            ))}
          </div>
        ) : (
          <p className="rounded-xl border border-dashed border-border bg-card p-5 text-sm text-muted-foreground">
            O catálogo será exibido aqui assim que a loja cadastrar os produtos.
          </p>
        )}
      </section>

      <footer className="mt-10 rounded-2xl bg-primary p-6 text-primary-foreground sm:p-8">
        <div className="grid gap-8 sm:grid-cols-2 lg:grid-cols-3">
          <div>
            <img src="/logo-verdemar.png" alt="Verdemar" className="h-auto w-56 max-w-full" />
            <div className="mt-6 h-14" aria-hidden="true" />
            {storeSettings?.phone && (
              <a
                href={`https://wa.me/${storeSettings.phone}`}
                target="_blank"
                rel="noreferrer"
                className="inline-flex min-h-12 items-center justify-center rounded-xl bg-accent px-5 py-3 text-sm font-bold text-accent-foreground transition hover:brightness-105"
              >
                Chamar no WhatsApp
              </a>
            )}
            {storeInfoError && (
              <p className="mt-2 text-xs text-primary-foreground/80" role="status">
                {storeInfoError}
              </p>
            )}
          </div>
          <div>
            <h2 className="text-lg font-bold text-accent">Horários</h2>
            <p className="mt-3 space-y-2 text-sm text-primary-foreground/85">
              {storeSettings?.hoursConfigured
                ? availableDays.length
                  ? availableDays.map((day) => (
                      <span key={day} className="block">
                        {day}
                      </span>
                    ))
                  : "Fechado todos os dias"
                : storeSettings
                  ? "Horários ainda não cadastrados."
                  : "Carregando horários..."}
            </p>
          </div>
          <div>
            <h2 className="text-lg font-bold text-accent">Pagamento</h2>
            <ul className="mt-3 space-y-2 text-sm text-primary-foreground/85">
              <li>Pix</li>
              <li>Cartão na entrega</li>
              <li>Dinheiro, com troco</li>
            </ul>
          </div>
        </div>
      </footer>
    </Layout>
  );
}
