import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import {
  Check,
  MessageCircle,
  Home as HomeIcon,
  MapPin,
  CreditCard,
  Copy,
  Download,
} from "lucide-react";
import { useEffect, useState } from "react";
import { useCart } from "@/lib/cart";
import { formatBRL } from "@/lib/products";
import type { PersistedOrder } from "@/lib/order-types";
import { Header } from "@/components/Header";
import { getStoreSettingsFn } from "@/lib/api/store-management.functions";
import { buildOrderWhatsAppMessage, buildOrderWhatsAppUrl } from "@/lib/order-message";
import { createOrderReceiptImage } from "@/lib/order-receipt";

export const Route = createFileRoute("/pedido-confirmado")({
  head: () => ({ meta: [{ title: "Pedido confirmado · Verdemar" }] }),
  component: ConfirmedPage,
});

const paymentLabel = { pix: "Pix", cartao: "Cartão na entrega", dinheiro: "Dinheiro" };

function ConfirmedPage() {
  const navigate = useNavigate();
  const { clear } = useCart();
  const [order, setOrder] = useState<PersistedOrder | null>(null);
  const [storePhone, setStorePhone] = useState<string | null>(null);
  const [storeSettingsError, setStoreSettingsError] = useState("");
  const [whatsappLaunchError, setWhatsappLaunchError] = useState("");
  const [copyNotice, setCopyNotice] = useState("");
  const [receiptUrl, setReceiptUrl] = useState("");
  const [receiptError, setReceiptError] = useState("");
  const [receiptReady, setReceiptReady] = useState(false);

  useEffect(() => {
    try {
      const raw = sessionStorage.getItem("last_order");
      if (!raw) {
        navigate({ to: "/" });
        return;
      }
      setOrder(JSON.parse(raw) as PersistedOrder);
      clear();
    } catch {
      navigate({ to: "/" });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    void getStoreSettingsFn()
      .then((settings) => setStorePhone(settings.phone))
      .catch((error) => {
        console.error("Não foi possível carregar o WhatsApp da loja.", error);
        setStoreSettingsError("Não foi possível carregar o contato da loja.");
      });
  }, []);

  useEffect(() => {
    if (!order) return;
    let active = true;
    let objectUrl: string | undefined;
    void createOrderReceiptImage(order)
      .then((blob) => {
        objectUrl = URL.createObjectURL(blob);
        if (active) setReceiptUrl(objectUrl);
      })
      .catch((error) => {
        console.error("Não foi possível gerar a imagem do comprovante.", error);
        if (active) setReceiptError("Não foi possível gerar a imagem do pedido.");
      })
      .finally(() => {
        if (active) setReceiptReady(true);
      });
    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [order]);

  useEffect(() => {
    if (!order || !storePhone || !receiptReady) return;
    try {
      if (sessionStorage.getItem("last_order_whatsapp_opened") === order.number) return;
      sessionStorage.setItem("last_order_whatsapp_opened", order.number);
    } catch (error) {
      console.error("Não foi possível preparar a abertura do WhatsApp.", error);
      setWhatsappLaunchError("Use o botão abaixo para abrir e enviar a mensagem à loja.");
      return;
    }
    window.location.assign(buildOrderWhatsAppUrl(storePhone, order));
  }, [order, storePhone, receiptReady]);

  if (!order) return null;

  const messageText = buildOrderWhatsAppMessage(order);
  const whatsappUrl = storePhone ? buildOrderWhatsAppUrl(storePhone, order) : null;

  const copyOrderMessage = async () => {
    try {
      await navigator.clipboard.writeText(messageText);
      setCopyNotice("Mensagem copiada.");
    } catch (error) {
      console.error("Não foi possível copiar a mensagem do pedido.", error);
      setCopyNotice("Não foi possível copiar a mensagem. Tente novamente.");
    }
  };

  return (
    <div className="min-h-screen bg-background">
      <Header variant="checkout" />
      <main className="mx-auto max-w-xl px-4 py-10">
        <div className="rounded-3xl border border-border bg-card p-6 text-center shadow-[var(--shadow-soft)]">
          <div className="mx-auto grid h-16 w-16 place-items-center rounded-full bg-primary text-primary-foreground animate-in zoom-in-50 duration-300">
            <Check className="h-8 w-8" strokeWidth={3} />
          </div>
          <h1 className="mt-5 text-2xl font-bold tracking-tight">Pedido registrado com sucesso!</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            O pedido <strong className="text-foreground">{order.number}</strong> foi registrado.
            {storePhone
              ? " Abrimos o WhatsApp para você enviar a mensagem à loja. Depois, volte aqui para conferir os detalhes ou retornar ao site."
              : " Abra o WhatsApp pelo botão abaixo para enviar a mensagem à loja."}
          </p>

          <div className="mt-5 rounded-2xl bg-surface p-4 text-left">
            <h3 className="mb-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              Resumo do pedido
            </h3>
            <ul className="space-y-1.5 text-sm">
              {order.items.map((i, idx) => (
                <li key={idx} className="flex justify-between gap-3">
                  <span className="truncate">
                    <span className="text-muted-foreground">{i.qty}x</span> {i.name} ({i.unit})
                  </span>
                  <span className="shrink-0 font-medium">{formatBRL(i.lineTotalCents / 100)}</span>
                </li>
              ))}
            </ul>
            <div className="mt-3 space-y-1 border-t border-border pt-3 text-sm">
              <div className="flex justify-between text-muted-foreground">
                <span>Subtotal</span>
                <span>{formatBRL(order.subtotalCents / 100)}</span>
              </div>
              {order.discountCents > 0 && (
                <div className="flex justify-between text-muted-foreground">
                  <span>Desconto ({order.couponCode})</span>
                  <span>-{formatBRL(order.discountCents / 100)}</span>
                </div>
              )}
              <div className="flex justify-between pt-1 text-base font-bold">
                <span>Total</span>
                <span>{formatBRL(order.totalCents / 100)}</span>
              </div>
            </div>
          </div>

          <div className="mt-4 grid gap-3 text-left sm:grid-cols-2">
            <InfoCard
              icon={<MapPin className="h-4 w-4" />}
              title={order.deliveryMethod === "pickup" ? "Retirada na loja" : "Entrega"}
            >
              <p>{order.form.nome}</p>
              {order.deliveryMethod === "pickup" ? (
                <p className="text-muted-foreground">O cliente buscará o pedido na loja.</p>
              ) : (
                <p className="text-muted-foreground">
                  {order.form.rua}, {order.form.numero}
                  <br />
                  {order.form.bairro}
                  {order.form.complemento ? ` · ${order.form.complemento}` : ""}
                </p>
              )}
            </InfoCard>
            <InfoCard icon={<CreditCard className="h-4 w-4" />} title="Pagamento">
              <p>{paymentLabel[order.payment]}</p>
              {order.payment === "dinheiro" && (
                <p className="text-muted-foreground">
                  {order.cashChangeMode === "none"
                    ? "Não precisa de troco"
                    : `Troco para ${formatBRL((order.cashAmountCents ?? 0) / 100)}`}
                </p>
              )}
            </InfoCard>
          </div>

          <div className="mt-6 space-y-2">
            {receiptError && (
              <p className="text-sm text-destructive" role="alert">
                {receiptError}
              </p>
            )}
            {receiptUrl && (
              <>
                <img
                  src={receiptUrl}
                  alt={`Comprovante do pedido ${order.number}`}
                  className="mx-auto max-h-[520px] w-full rounded-xl border border-border object-contain"
                />
                <a
                  href={receiptUrl}
                  download={`pedido-${order.number}.png`}
                  className="flex h-12 w-full items-center justify-center gap-2 rounded-full border border-primary text-sm font-semibold text-primary transition hover:bg-primary-soft"
                >
                  <Download className="h-4 w-4" /> Baixar imagem para anexar no WhatsApp
                </a>
              </>
            )}
            {whatsappLaunchError && (
              <p className="text-sm text-muted-foreground" role="status">
                {whatsappLaunchError}
              </p>
            )}
            {whatsappUrl ? (
              <a
                href={whatsappUrl}
                className="flex h-12 w-full items-center justify-center gap-2 rounded-full bg-primary text-sm font-semibold text-primary-foreground transition hover:opacity-90"
              >
                <MessageCircle className="h-4 w-4" /> Abrir WhatsApp e enviar pedido
              </a>
            ) : (
              <div className="rounded-xl border border-primary/30 bg-primary-soft p-3 text-left">
                <p className="text-sm font-semibold">
                  {storeSettingsError ||
                    (storePhone === null
                      ? "Carregando o contato da loja..."
                      : "O WhatsApp da loja ainda não foi configurado.")}
                </p>
                {storePhone === "" && (
                  <p className="mt-1 text-xs">
                    O pedido está registrado, mas não foi enviado. Você pode copiar a mensagem e
                    encaminhá-la quando tiver o contato.
                  </p>
                )}
                <button
                  type="button"
                  onClick={() => void copyOrderMessage()}
                  className="mt-3 inline-flex h-10 items-center gap-2 rounded-lg bg-primary px-3 text-sm font-semibold text-primary-foreground"
                >
                  <Copy className="h-4 w-4" /> Copiar mensagem do pedido
                </button>
                {copyNotice && (
                  <p className="mt-2 text-xs" role="status">
                    {copyNotice}
                  </p>
                )}
              </div>
            )}
            <Link
              to="/"
              className="flex h-12 w-full items-center justify-center gap-2 rounded-full border border-border bg-card text-sm font-semibold text-foreground transition hover:bg-surface"
            >
              <HomeIcon className="h-4 w-4" /> Voltar ao site
            </Link>
          </div>
        </div>
      </main>
    </div>
  );
}

function InfoCard({
  icon,
  title,
  children,
}: {
  icon: React.ReactNode;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <div className="rounded-2xl border border-border bg-card p-3 text-sm">
      <div className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-muted-foreground">
        {icon} {title}
      </div>
      {children}
    </div>
  );
}
