import { useState, type FormEvent } from "react";
import { Link } from "@tanstack/react-router";
import { loginAdminFn } from "@/lib/api/admin-auth.functions";

export function AdminLogin({ onAuthenticated }: { onAuthenticated: () => void }) {
  const [pin, setPin] = useState("");
  const [error, setError] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!/^\d{6}$/.test(pin)) {
      setError("Digite os seis números do PIN.");
      return;
    }

    setIsSubmitting(true);
    setError("");
    try {
      const result = await loginAdminFn({ data: { pin } });
      if (!result.ok) {
        setError(
          result.locked
            ? "Muitas tentativas. Aguarde 15 minutos e tente novamente."
            : "PIN incorreto. Confira os números e tente de novo.",
        );
        return;
      }
      onAuthenticated();
    } catch (loginError) {
      console.error("Não foi possível iniciar a sessão do painel.", loginError);
      setError("Não foi possível entrar agora. Tente novamente.");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <main className="grid min-h-screen place-items-center bg-background px-4 py-10">
      <section className="w-full max-w-sm rounded-2xl border border-border bg-card p-6 shadow-sm sm:p-8">
        <p className="text-xs font-semibold uppercase tracking-wider text-primary">Verdemar</p>
        <h1 className="mt-2 text-2xl font-bold">Acesso do lojista</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Digite o PIN de seis números fornecido para acessar o painel.
        </p>
        <form onSubmit={submit} className="mt-6 space-y-4">
          <label className="block">
            <span className="mb-1.5 block text-sm font-semibold">PIN</span>
            <input
              type="password"
              inputMode="numeric"
              autoComplete="current-password"
              pattern="[0-9]{6}"
              maxLength={6}
              value={pin}
              onChange={(event) => {
                setPin(event.target.value.replace(/\D/g, "").slice(0, 6));
                setError("");
              }}
              className="h-12 w-full rounded-lg border border-border bg-background px-4 text-center text-lg tracking-[0.4em] outline-none focus:border-primary focus:ring-4 focus:ring-primary-soft"
              aria-describedby={error ? "admin-login-error" : undefined}
              required
            />
          </label>
          {error && (
            <p id="admin-login-error" className="text-sm text-destructive" role="alert">
              {error}
            </p>
          )}
          <button
            type="submit"
            disabled={isSubmitting || pin.length !== 6}
            className="h-12 w-full rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {isSubmitting ? "Verificando..." : "Entrar no painel"}
          </button>
        </form>
        <p className="mt-5 text-xs text-muted-foreground">
          Esqueceu ou não recebeu o PIN? Fale com quem administra sua loja.
        </p>
        <Link
          to="/"
          className="mt-5 inline-flex text-sm font-semibold text-primary hover:underline"
        >
          Voltar para a loja
        </Link>
      </section>
    </main>
  );
}
