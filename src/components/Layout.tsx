import type { ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { Header } from "./Header";
import { BottomNav } from "./BottomNav";
import { categoryTabs } from "@/lib/products";

export function Layout({
  children,
  query,
  category = "ofertas",
}: {
  children: ReactNode;
  query?: string;
  category?: string;
}) {
  return (
    <div className="min-h-screen bg-background pb-24 md:pb-12">
      <Header defaultQuery={query} />
      <nav className="border-b border-border bg-card" aria-label="Categorias">
        <ul className="no-scrollbar mx-auto flex max-w-6xl gap-7 overflow-x-auto px-4 md:justify-center">
          {categoryTabs.map((item) => (
            <li key={item.id} className="shrink-0">
              <Link
                to="/produtos"
                search={{
                  cat: item.id,
                  q: undefined,
                }}
                aria-current={category === item.id ? "page" : undefined}
                className={`flex h-14 items-center border-b-2 text-sm font-semibold ${
                  category === item.id
                    ? "border-destructive text-destructive"
                    : "border-transparent text-foreground hover:text-primary"
                }`}
              >
                {item.name}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
      <main className="mx-auto max-w-6xl px-4 py-5">{children}</main>
      <BottomNav />
    </div>
  );
}
