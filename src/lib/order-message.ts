import { formatBRL } from "./products";
import type { PersistedOrder } from "./order-types";

const paymentLabel = { pix: "Pix", cartao: "Cartão na entrega", dinheiro: "Dinheiro" };

export function buildOrderWhatsAppMessage(order: PersistedOrder): string {
  const items = order.items.map(
    (item) => `${item.qty}x ${item.name} — ${formatBRL(item.lineTotalCents / 100)}`,
  );
  const deliveryDetails =
    order.deliveryMethod === "pickup"
      ? "Retirada na loja"
      : `${order.form.rua}, ${order.form.numero} - ${order.form.bairro}` +
        (order.form.complemento ? ` (${order.form.complemento})` : "");
  const couponLine =
    order.couponCode && order.discountCents > 0
      ? `\nCupom ${order.couponCode}: -${formatBRL(order.discountCents / 100)}`
      : "";
  const cashLine =
    order.payment !== "dinheiro"
      ? ""
      : order.cashChangeMode === "none"
        ? "\nSem troco"
        : `\nTroco para ${formatBRL((order.cashAmountCents ?? order.totalCents) / 100)} (levar ${formatBRL(
            Math.max(0, (order.cashAmountCents ?? order.totalCents) - order.totalCents) / 100,
          )})`;
  return (
    `*NOVO PEDIDO - VERDEMAR*\n` +
    `Pedido ${order.number}\n\n` +
    `*ITENS*\n${items.join("\n")}\n\n` +
    `Subtotal: ${formatBRL(order.subtotalCents / 100)}` +
    couponLine +
    `\n*TOTAL: ${formatBRL(order.totalCents / 100)}*\n\n` +
    `*ENTREGA*\n${order.form.nome}\n${deliveryDetails}\n\n` +
    `*PAGAMENTO*\n${paymentLabel[order.payment]}` +
    cashLine
  );
}

export function buildOrderWhatsAppUrl(phone: string, order: PersistedOrder): string {
  return `https://wa.me/${phone}?text=${encodeURIComponent(buildOrderWhatsAppMessage(order))}`;
}
