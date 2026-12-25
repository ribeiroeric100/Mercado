import { Link, useNavigate } from "@tanstack/react-router";
import { Search } from "lucide-react";
import { useEffect, useState } from "react";

export function Header({
  defaultQuery = "",
  variant = "store",
}: {
  defaultQuery?: string;
  variant?: "store" | "checkout";
}) {
  const navigate = useNavigate();
  const [q, setQ] = useState(defaultQuery);

  useEffect(() => setQ(defaultQuery), [defaultQuery]);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    navigate({ to: "/produtos", search: { q: q || undefined, cat: undefined } });
  };

  if (variant === "checkout") {
    return (
      <header className="bg-primary text-primary-foreground">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-4 sm:py-6">
          <Link to="/" className="shrink-0" aria-label="Mercado Verdemar - início">
            <img src="/logo-verdemar.png" alt="Mercado Verdemar" className="h-auto w-44 sm:w-56" />
          </Link>
          <Link
            to="/"
            className="shrink-0 text-sm font-semibold underline underline-offset-4 sm:text-base"
          >
            Voltar à loja
          </Link>
        </div>
      </header>
    );
  }

  return (
    <header className="sticky top-0 z-30 bg-primary text-primary-foreground">
      <div className="mx-auto flex max-w-6xl flex-col gap-3 px-4 py-3 sm:py-5">
        <div className="flex items-center justify-between gap-3 lg:gap-5">
          <Link to="/" className="shrink-0" aria-label="Mercado Verdemar - início">
            <img src="/logo-verdemar.png" alt="Mercado Verdemar" className="h-auto w-40 sm:w-52" />
          </Link>

          <form onSubmit={submit} className="relative hidden min-w-0 flex-1 lg:block">
            <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="O que você precisa hoje?"
              className="h-12 w-full rounded-xl border-0 bg-card pl-12 pr-4 text-base text-foreground outline-none transition focus:ring-4 focus:ring-primary-soft"
            />
          </form>
        </div>

        <form onSubmit={submit} className="relative lg:hidden">
          <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="O que você precisa hoje?"
            className="h-11 w-full rounded-xl border-0 bg-card pl-11 pr-4 text-sm text-foreground outline-none transition focus:ring-4 focus:ring-primary-soft"
          />
        </form>
      </div>
    </header>
  );
}
