import { Link } from "@tanstack/react-router";
import { LogOut } from "lucide-react";
import { useState } from "react";
import { logoutAdminFn } from "@/lib/api/admin-auth.functions";

export type AdminSection = "dashboard" | "orders" | "products" | "banners" | "settings";

const links: { view: AdminSection; label: string }[] = [
  { view: "dashboard", label: "Dashboard" },
  { view: "orders", label: "Pedidos" },
  { view: "products", label: "Produtos" },
  { view: "banners", label: "Banners e cupons" },
  { view: "settings", label: "Configurações" },
];

export function AdminNavigation({ active }: { active: AdminSection }) {
  return (
    <aside className="print:hidden hidden min-h-screen flex-col bg-primary px-6 py-8 text-primary-foreground lg:flex">
      <div className="mb-12">
        <img src="/logo-verdemar.png" alt="Verdemar" className="h-auto w-52 max-w-full" />
      </div>
      <nav aria-label="Navegação do painel" className="space-y-2">
        {links.map((link) => (
          <Link
            key={link.view}
            to="/painel"
            search={{ view: link.view }}
            aria-current={active === link.view ? "page" : undefined}
            className={`block rounded-lg px-4 py-3 text-sm ${
              active === link.view
                ? "bg-white/15 font-bold text-white"
                : "text-primary-foreground/75 hover:bg-white/10 hover:text-white"
            }`}
          >
            {link.label}
          </Link>
        ))}
      </nav>
      <div className="mt-auto pt-8">
        <AdminLogoutButton />
      </div>
    </aside>
  );
}

export function AdminMobileNavigation({ active }: { active: AdminSection }) {
  return (
    <nav
      aria-label="Navegação do painel"
      className="print:hidden mb-6 flex gap-1 overflow-x-auto rounded-xl bg-primary p-1.5 text-primary-foreground lg:hidden"
    >
      {links.map((link) => (
        <Link
          key={link.view}
          to="/painel"
          search={{ view: link.view }}
          aria-current={active === link.view ? "page" : undefined}
          className={`shrink-0 rounded-lg px-3 py-2 text-xs ${
            active === link.view ? "bg-white/15 font-bold text-white" : "text-white/75"
          }`}
        >
          {link.label}
        </Link>
      ))}
      <AdminLogoutButton />
    </nav>
  );
}

function AdminLogoutButton() {
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const [error, setError] = useState(false);

  const logout = async () => {
    setIsLoggingOut(true);
    setError(false);
    try {
      await logoutAdminFn({ data: {} });
      window.location.assign("/painel");
    } catch (logoutError) {
      console.error("Não foi possível encerrar a sessão do painel.", logoutError);
      setError(true);
    } finally {
      setIsLoggingOut(false);
    }
  };

  return (
    <div className="shrink-0">
      <button
        type="button"
        onClick={() => void logout()}
        disabled={isLoggingOut}
        className="inline-flex items-center gap-2 rounded-lg px-4 py-3 text-sm text-primary-foreground/75 hover:bg-white/10 hover:text-white disabled:opacity-60"
      >
        <LogOut className="h-4 w-4" />
        {isLoggingOut ? "Saindo..." : "Sair"}
      </button>
      {error && (
        <p className="mt-1 text-xs text-red-200" role="alert">
          Não foi possível sair. Tente novamente.
        </p>
      )}
    </div>
  );
}
