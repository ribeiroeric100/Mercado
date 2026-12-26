import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { CreditCard, Banknote, QrCode, MapPin, User, Store } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Header } from "@/components/Header";
import { useCart } from "@/lib/cart";
import { formatBRL } from "@/lib/products";
import { createOrderFn, validateCouponFn } from "@/lib/api/order.functions";
import type { CashChangeMode, DeliveryMethod } from "@/lib/order-types";

export const Route = createFileRoute("/checkout")({
  head: () => ({ meta: [{ title: "Checkout · Verdemar" }] }),
  component: CheckoutPage,
});

type Payment = "pix" | "cartao" | "dinheiro";

function CheckoutPage() {
  const navigate = useNavigate();
  const { subtotal, detailed, ready, clear } = useCart();
  const orderCreated = useRef(false);
  const [discountCents, setDiscountCents] = useState(0);
  const total = Math.max(0, subtotal - discountCents / 100);

  const [form, setForm] = useState({
    nome: "",
    telefone: "",
    rua: "",
    numero: "",
    bairro: "",
    complemento: "",
    troco: "",
  });
  const [payment, setPayment] = useState<Payment>("pix");
  const [deliveryMethod, setDeliveryMethod] = useState<DeliveryMethod>("delivery");
  const [cashChangeMode, setCashChangeMode] = useState<CashChangeMode>(null);
  const [submitError, setSubmitError] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [couponCode, setCouponCode] = useState("");

  useEffect(() => {
    try {
      setCouponCode(sessionStorage.getItem("verdemar_coupon") ?? "");
    } catch (error) {
      console.error("Não foi possível ler o cupom neste dispositivo.", error);
      setSubmitError("Não foi possível ler o cupom salvo. Volte à cesta e tente novamente.");
    }
  }, []);

  useEffect(() => {
    if (ready && detailed.length === 0 && !orderCreated.current) {
      navigate({ to: "/carrinho", replace: true });
    }
  }, [ready, detailed.length, navigate]);

  useEffect(() => {
    if (!couponCode) {
      setDiscountCents(0);
      return;
    }
    const timer = window.setTimeout(() => {
      validateCouponFn({
        data: {
          code: couponCode,
          items: detailed.map(({ product, qty }) => ({ id: product.id, qty })),
        },
      })
        .then((result) => setDiscountCents(result.valid ? result.discountCents : 0))
        .catch((error) => {
          console.error("Não foi possível atualizar o desconto do checkout.", error);
          setDiscountCents(0);
        });
    }, 300);
    return () => window.clearTimeout(timer);
  }, [couponCode, detailed]);

  const update = (k: keyof typeof form, v: string) => {
    setForm((f) => ({ ...f, [k]: v }));
    setSubmitError("");
  };

  const selectPayment = (nextPayment: Payment) => {
    setPayment(nextPayment);
    setSubmitError("");
    if (nextPayment !== "dinheiro") {
      setCashChangeMode(null);
      setForm((current) => ({ ...current, troco: "" }));
    }
  };

  const selectCashChangeMode = (mode: Exclude<CashChangeMode, null>) => {
    setCashChangeMode(mode);
    setForm((current) => ({
      ...current,
      troco: mode === "none" ? "Não preciso de troco" : "",
    }));
    setSubmitError("");
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError("");
    setIsSubmitting(true);
    try {
      const result = await createOrderFn({
        data: {
          form: {
            nome: form.nome,
            telefone: form.telefone,
            rua: form.rua,
            numero: form.numero,
            bairro: form.bairro,
            complemento: form.complemento,
          },
          deliveryMethod,
          payment,
          cashChangeMode: payment === "dinheiro" ? cashChangeMode : null,
          cashAmount: payment === "dinheiro" ? form.troco : "",
          couponCode,
          items: detailed.map(({ product, qty }) => ({ id: product.id, qty })),
        },
      });
      if (!result.ok) {
        const messages = {
          empty_order: "Sua cesta está vazia.",
          product_unavailable: "Um ou mais produtos não estão mais disponíveis.",
          insufficient_stock: "O estoque mudou. Ajuste as quantidades e tente novamente.",
          invalid_coupon: "O cupom está inválido, expirado ou não atende ao pedido mínimo.",
          coupon_category_mismatch: "O cupom não se aplica aos produtos desta cesta.",
          cash_choice_required: "Escolha se precisa de troco.",
          invalid_cash_amount: "Informe uma opção e um valor de troco válidos.",
          cash_below_total: "O valor para troco não pode ser menor que o total do pedido.",
        } satisfies Record<string, string>;
        setSubmitError(messages[result.errorCode]);
        return;
      }
      try {
        sessionStorage.setItem("last_order", JSON.stringify(result.order));
        sessionStorage.removeItem("verdemar_coupon");
        orderCreated.current = true;
      } catch (error) {
        console.error("O pedido foi salvo, mas a confirmação não pôde ser preparada.", error);
        setSubmitError(
          `O pedido ${result.order.number} foi salvo, mas este navegador não conseguiu preparar a confirmação. Não confirme novamente; informe esse número à loja.`,
        );
        return;
      }
      clear();
      await navigate({ to: "/pedido-confirmado" });
    } catch (error) {
      console.error("Não foi possível salvar o pedido.", error);
      setSubmitError("Não foi possível salvar o pedido. Confira sua conexão e tente novamente.");
    } finally {
      setIsSubmitting(false);
    }
  };

  if (!ready || detailed.length === 0) {
    return (
      <div className="min-h-screen bg-background">
        <Header variant="checkout" />
        <main className="mx-auto max-w-3xl px-4 py-8 text-center">
          <p className="text-sm text-muted-foreground">Confira sua cesta antes de finalizar.</p>
          <Link
            to="/carrinho"
            className="mt-4 inline-flex rounded-lg bg-primary px-5 py-3 text-sm font-semibold text-primary-foreground"
          >
            Voltar à cesta
          </Link>
        </main>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background">
      <Header variant="checkout" />
      <main className="mx-auto max-w-3xl px-4 py-7 sm:py-10">
        <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">Finalizar pedido</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Confira sua cesta, escolha como receber e selecione como pagar.
        </p>

        <form onSubmit={submit} className="mt-6 space-y-5">
          {submitError && (
            <p
              className="rounded-xl border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive"
              role="alert"
            >
              {submitError}
            </p>
          )}

          <section className="rounded-2xl border border-border bg-card p-4 sm:p-5">
            <h2 className="text-lg font-semibold">Resumo da cesta</h2>
            <ul className="mt-3 space-y-2">
              {detailed.map(({ product, qty }) => (
                <li key={product.id} className="flex items-center justify-between gap-4 text-sm">
                  <span className="min-w-0 truncate">
                    <span className="text-muted-foreground">{qty}x</span> {product.name} (
                    {product.unit})
                  </span>
                  <span className="shrink-0 font-semibold">{formatBRL(product.price * qty)}</span>
                </li>
              ))}
            </ul>
            {discountCents > 0 && (
              <div className="mt-3 flex items-center justify-between text-sm text-primary">
                <span>Desconto {couponCode}</span>
                <span className="font-semibold">-{formatBRL(discountCents / 100)}</span>
              </div>
            )}
            <div className="mt-4 flex items-baseline justify-between border-t border-border pt-3">
              <span className="text-sm font-semibold">Total do pedido</span>
              <span className="text-xl font-bold">{formatBRL(total)}</span>
            </div>
            {couponCode && (
              <p className="mt-1 text-xs text-muted-foreground">
                Cupom {couponCode} será validado ao registrar o pedido.
              </p>
            )}
          </section>

          <Section icon={<User className="h-4 w-4" />} title="Seus dados">
            <div className="grid gap-3 sm:grid-cols-2">
              <Field
                label="Nome completo"
                value={form.nome}
                onChange={(v) => update("nome", v)}
                placeholder="Como devemos chamar?"
                required
              />
              <Field
                label="WhatsApp"
                value={form.telefone}
                onChange={(v) => update("telefone", v)}
                placeholder="(11) 99999-9999"
                required
              />
            </div>
          </Section>

          <Section icon={<MapPin className="h-4 w-4" />} title="Como deseja receber?">
            <div className="grid gap-3 sm:grid-cols-2">
              <PayOption
                active={deliveryMethod === "delivery"}
                onClick={() => setDeliveryMethod("delivery")}
                icon={<MapPin className="h-5 w-5" />}
                label="Receber em casa"
              />
              <PayOption
                active={deliveryMethod === "pickup"}
                onClick={() => setDeliveryMethod("pickup")}
                icon={<Store className="h-5 w-5" />}
                label="Buscar na loja"
              />
            </div>
            {deliveryMethod === "delivery" ? (
              <div className="mt-4">
                <h3 className="mb-3 text-sm font-semibold">Endereço de entrega</h3>
                <div className="grid gap-3 sm:grid-cols-[1fr_140px]">
                  <Field
                    label="Rua"
                    value={form.rua}
                    onChange={(v) => update("rua", v)}
                    placeholder="Nome da rua"
                    required
                  />
                  <Field
                    label="Número"
                    value={form.numero}
                    onChange={(v) => update("numero", v)}
                    placeholder="123"
                    required
                  />
                </div>
                <div className="mt-3 grid gap-3 sm:grid-cols-2">
                  <Field
                    label="Bairro"
                    value={form.bairro}
                    onChange={(v) => update("bairro", v)}
                    placeholder="Seu bairro"
                    required
                  />
                  <Field
                    label="Complemento (opcional)"
                    value={form.complemento}
                    onChange={(v) => update("complemento", v)}
                    placeholder="Apto, bloco"
                  />
                </div>
              </div>
            ) : (
              <p className="mt-4 rounded-xl bg-surface p-3 text-sm text-muted-foreground">
                Você buscará o pedido na loja. A equipe combinará pelo WhatsApp quando estiver
                pronto.
              </p>
            )}
          </Section>

          <Section icon={<CreditCard className="h-4 w-4" />} title="Forma de pagamento">
            <div className="grid grid-cols-3 gap-2 sm:gap-3">
              <PayOption
                active={payment === "pix"}
                onClick={() => selectPayment("pix")}
                icon={<QrCode className="h-5 w-5" />}
                label="Pix"
              />
              <PayOption
                active={payment === "cartao"}
                onClick={() => selectPayment("cartao")}
                icon={<CreditCard className="h-5 w-5" />}
                label="Cartão na entrega"
              />
              <PayOption
                active={payment === "dinheiro"}
                onClick={() => selectPayment("dinheiro")}
                icon={<Banknote className="h-5 w-5" />}
                label="Dinheiro"
              />
            </div>

            {payment === "dinheiro" && (
              <div className="mt-4 rounded-xl bg-primary-soft p-4">
                <p className="text-sm font-semibold">Precisa de troco?</p>
                <div className="mt-3 grid gap-2 sm:grid-cols-2">
                  <button
                    type="button"
                    aria-pressed={cashChangeMode === "change"}
                    onClick={() => selectCashChangeMode("change")}
                    className={`min-h-11 rounded-lg border px-3 text-sm font-semibold ${
                      cashChangeMode === "change"
                        ? "border-primary bg-primary text-primary-foreground"
                        : "border-border bg-card text-foreground"
                    }`}
                  >
                    Preciso de troco
                  </button>
                  <button
                    type="button"
                    aria-pressed={cashChangeMode === "none"}
                    onClick={() => selectCashChangeMode("none")}
                    className={`min-h-11 rounded-lg border px-3 text-sm font-semibold ${
                      cashChangeMode === "none"
                        ? "border-primary bg-primary text-primary-foreground"
                        : "border-border bg-card text-foreground"
                    }`}
                  >
                    Não preciso de troco
                  </button>
                </div>

                {cashChangeMode === "change" && (
                  <label className="mt-4 block">
                    <span className="mb-1 block text-sm font-semibold">Troco para quanto?</span>
                    <input
                      type="number"
                      inputMode="decimal"
                      min={(Math.round(total * 100) / 100).toFixed(2)}
                      step="0.01"
                      value={form.troco}
                      onChange={(e) => update("troco", e.target.value)}
                      placeholder="Ex.: 100,00"
                      required
                      className="h-11 w-full rounded-lg border border-border bg-card px-3.5 text-sm outline-none transition focus:border-primary focus:ring-4 focus:ring-primary-soft"
                    />
                    <span className="mt-1 block text-xs text-foreground/75">
                      O valor deve ser igual ou maior que {formatBRL(total)}.
                    </span>
                  </label>
                )}
              </div>
            )}
            {payment === "pix" && (
              <p className="mt-3 rounded-xl bg-surface p-3 text-xs text-muted-foreground">
                Depois de registrar o pedido, combine o pagamento Pix com a loja pelo WhatsApp.
              </p>
            )}
            {payment === "cartao" && (
              <p className="mt-3 rounded-xl bg-surface p-3 text-xs text-muted-foreground">
                Pagamento na maquininha no momento de{" "}
                {deliveryMethod === "pickup" ? "retirar" : "receber"} o pedido.
              </p>
            )}
          </Section>

          <p className="text-xs leading-5 text-muted-foreground">
            O pedido será registrado antes de abrir o WhatsApp. Depois, confira a mensagem e toque
            em Enviar para encaminhá-la à loja.
          </p>
          <button
            type="submit"
            disabled={isSubmitting}
            className="flex min-h-14 w-full items-center justify-center rounded-xl bg-primary px-5 py-3 text-base font-bold text-primary-foreground transition hover:brightness-110 disabled:cursor-wait disabled:opacity-60"
          >
            {isSubmitting ? "Registrando pedido..." : `Confirmar pedido · ${formatBRL(total)}`}
          </button>
        </form>
      </main>
    </div>
  );
}

function Section({
  icon,
  title,
  children,
}: {
  icon: React.ReactNode;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section className="rounded-2xl border border-border bg-card p-4">
      <div className="mb-3 flex items-center gap-2">
        <span className="grid h-7 w-7 place-items-center rounded-full bg-primary-soft text-accent-foreground">
          {icon}
        </span>
        <h3 className="text-sm font-semibold">{title}</h3>
      </div>
      {children}
    </section>
  );
}

function Field({
  label,
  value,
  onChange,
  placeholder,
  required,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  required?: boolean;
}) {
  return (
    <label className="block">
      <span className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
        {label}
      </span>
      <input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        required={required}
        className="h-11 w-full rounded-xl border border-border bg-surface px-3.5 text-sm outline-none transition focus:border-primary focus:bg-card focus:ring-4 focus:ring-primary-soft"
      />
    </label>
  );
}

function PayOption({
  active,
  onClick,
  icon,
  label,
}: {
  active: boolean;
  onClick: () => void;
  icon: React.ReactNode;
  label: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`flex flex-col items-center justify-center gap-1.5 rounded-2xl border p-4 text-xs font-semibold transition ${
        active
          ? "border-primary bg-primary-soft text-accent-foreground ring-4 ring-primary-soft"
          : "border-border bg-card text-foreground hover:border-foreground/30"
      }`}
    >
      {icon}
      {label}
    </button>
  );
}
