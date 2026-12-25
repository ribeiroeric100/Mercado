import { createFileRoute, Link } from "@tanstack/react-router";
import { ShoppingBag } from "lucide-react";
import { Layout } from "@/components/Layout";

export const Route = createFileRoute("/conta")({
  head: () => ({ meta: [{ title: "Comprar sem conta · Verdemar" }] }),
  component: GuestPage,
});

function GuestPage() {
  return (
    <Layout>
      <section className="mx-auto max-w-xl rounded-2xl border border-border bg-card p-6 text-center sm:p-10">
        <ShoppingBag className="mx-auto h-10 w-10 text-primary" />
        <h1 className="mt-4 text-2xl font-bold">Compre sem conta</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Não é necessário criar uma conta. Monte sua cesta e informe seus dados na finalização do
          pedido.
        </p>
        <Link
          to="/produtos"
          className="mt-5 inline-flex rounded-lg bg-primary px-5 py-3 text-sm font-semibold text-primary-foreground"
        >
          Ver produtos
        </Link>
      </section>
    </Layout>
  );
}
